const express = require('express');
const { rpc, from } = require('../config/database');
const { logEvent } = require('../activityLog');
const { validateDocument, isAllowedStatus, statusesThatCanMoveTo } = require('../documentValidation');
const { searchDocuments } = require('../documentSearch');
const router = express.Router();

const allowed = new Set([
  'purchase-order',
  'purchase-request',
  'supplies-ledger-card',
  'stock-card',
  'liquidation-report',
  'general-ledger',
  'journal-entry-voucher',
  'disbursement-voucher',
  'subsidiary-ledger'
]);
const formTypes = [...allowed];

// Documents without a date are reported under the day they were created, in this time zone.
const timeZone = /^[A-Za-z_]+(?:\/[A-Za-z_+\-0-9]+)*$/.test(process.env.APP_TIMEZONE || '')
  ? process.env.APP_TIMEZONE
  : 'Asia/Manila';

function actorOf(req) {
  return req.actor || 'Local workspace';
}

function sendError(res, error, status = 500) {
  console.error(error);
  // Do not show database error text to users on the public site.
  const message = process.env.VERCEL ? 'Something went wrong. Please try again.' : error.message;
  return res.status(status).json({ message });
}

function isValidDate(value) {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

// Fields the server controls. Clients may not set or change these directly.
const serverManagedKeys = ['owner', 'paid', 'paidAt', 'paidBy', 'deletedAt', 'deletedBy', 'deletedFromStatus'];

// Lightweight metadata for every document, used to scope lists to the signed-in account.
async function documentMetaById() {
  const { data, error } = await from('documents')
    .select('id,owner:payload->>owner,paid:payload->>paid,deletedAt:payload->>deletedAt');
  if (error) throw new Error(error.message);
  const meta = new Map();
  for (const row of data || []) {
    meta.set(Number(row.id), {
      owner: row.owner || null,
      paid: row.paid === 'true',
      trashed: row.deletedAt != null
    });
  }
  return meta;
}

// Returns a document only when it belongs to `actor`; otherwise null (callers respond 404).
async function getOwnedDocument(id, actor) {
  const { data: doc, error } = await from('documents').select('*').eq('id', Number(id)).single();
  if (error) {
    if (error.code === 'PGRST116') return null;
    throw new Error(error.message);
  }
  if (!doc || !allowed.has(doc.form_type)) return null;
  if ((doc.payload || {}).owner !== actor) return null;
  return doc;
}

// Rebuilds the dashboard analytics from per-document rows so documents in the Bin are excluded.
function buildAnalytics(rows) {
  const summary = {
    total_documents: 0, ledger_count: 0, voucher_count: 0, other_form_count: 0,
    draft_count: 0, for_review_count: 0, approved_count: 0, completed_count: 0, archived_count: 0,
    disbursement_total: 0, ledger_debit_total: 0
  };
  const year = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric' }).format(new Date());
  const months = new Map();
  for (const row of rows) {
    summary.total_documents += 1;
    if (row.form_type === 'subsidiary-ledger') summary.ledger_count += 1;
    else if (row.form_type === 'disbursement-voucher') summary.voucher_count += 1;
    else summary.other_form_count += 1;
    if (row.status === 'Draft') summary.draft_count += 1;
    else if (row.status === 'For Review') summary.for_review_count += 1;
    else if (row.status === 'Approved') summary.approved_count += 1;
    else if (row.status === 'Completed') summary.completed_count += 1;
    else if (row.status === 'Archived') summary.archived_count += 1;

    const dvAmount = Number(row.amount_due || 0);
    const ledgerDebit = Number(row.ledger_debit || 0);
    summary.disbursement_total += dvAmount;
    summary.ledger_debit_total += ledgerDebit;

    const reportDate = row.report_date ? String(row.report_date) : '';
    if (reportDate.startsWith(`${year}-`)) {
      const month = reportDate.slice(0, 7);
      if (!months.has(month)) {
        months.set(month, { month, document_count: 0, ledger_count: 0, voucher_count: 0, voucher_amount_due: 0, ledger_debit_total: 0 });
      }
      const entry = months.get(month);
      entry.document_count += 1;
      if (row.form_type === 'subsidiary-ledger') entry.ledger_count += 1;
      if (row.form_type === 'disbursement-voucher') { entry.voucher_count += 1; entry.voucher_amount_due += dvAmount; }
      entry.ledger_debit_total += ledgerDebit;
    }
  }
  summary.disbursement_total = Number(summary.disbursement_total.toFixed(2));
  summary.ledger_debit_total = Number(summary.ledger_debit_total.toFixed(2));
  const monthly = [...months.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      voucher_amount_due: Number(m.voucher_amount_due.toFixed(2)),
      ledger_debit_total: Number(m.ledger_debit_total.toFixed(2))
    }));
  return { summary, monthly };
}

function validateRequestBody(body) {
  if (!body || !allowed.has(body.formType)) return 'Invalid form type.';
  if (body.documentDate && !isValidDate(body.documentDate)) return 'Document date must be a valid calendar date.';
  return validateDocument(body);
}

// Ids are database numbers; anything else is simply "not found".
router.param('id', (req, res, next, id) => {
  if (!/^\d{1,15}$/.test(id)) return res.status(404).json({ message: 'Document not found.' });
  return next();
});

async function changeDocumentStatus(id, targetStatus, actor, res) {
  if (!isAllowedStatus(targetStatus)) {
    return res.status(400).json({ message: 'Invalid document status.' });
  }
  try {
    const result = await rpc('ffs_change_status', {
      p_id: Number(id), p_form_types: formTypes, p_target: targetStatus,
      p_allowed_from: statusesThatCanMoveTo(targetStatus), p_actor: actor
    });
    if (result?.result === 'not_found') return res.status(404).json({ message: 'Document not found.' });
    if (result?.result === 'bad_transition') {
      return res.status(409).json({ message: `Cannot change status from ${result.from} to ${targetStatus}.` });
    }
    return res.json({ message: `Document status changed to ${targetStatus}.`, status: targetStatus });
  } catch (error) {
    return sendError(res, error);
  }
}

router.get('/', async (req, res) => {
  try {
    const { q = '', formType = '', status = '' } = req.query;
    if (formType && !allowed.has(formType)) return res.status(400).json({ message: 'Invalid form type.' });
    if (status && !isAllowedStatus(status)) return res.status(400).json({ message: 'Invalid document status.' });
    // The text search is done here (not in SQL) so "dv 3" / "DV-003" style queries work.
    const rows = await rpc('ffs_list_documents', {
      p_form_types: formTypes, p_q: null, p_form_type: formType || null, p_status: status || null
    });
    const actor = actorOf(req);
    const meta = await documentMetaById();
    const list = searchDocuments(rows || [], String(q))
      .filter((row) => {
        const entry = meta.get(Number(row.id));
        return entry && entry.owner === actor && !entry.trashed;
      })
      .map((row) => ({ ...row, paid: meta.get(Number(row.id)).paid }));
    res.json(list);
  } catch (error) { sendError(res, error); }
});

router.get('/reports', async (req, res) => {
  try {
    const { from = '', to = '', formType = '', status = '' } = req.query;
    if (from && !isValidDate(from)) return res.status(400).json({ message: 'Start date must be a valid calendar date.' });
    if (to && !isValidDate(to)) return res.status(400).json({ message: 'End date must be a valid calendar date.' });
    if (from && to && from > to) return res.status(400).json({ message: 'Start date cannot be after end date.' });
    if (formType && !allowed.has(formType)) return res.status(400).json({ message: 'Invalid form type.' });
    if (status && !isAllowedStatus(status)) return res.status(400).json({ message: 'Invalid document status.' });

    const actor = actorOf(req);
    const meta = await documentMetaById();
    const rows = ((await rpc('ffs_report', {
      p_form_types: formTypes, p_from: from || null, p_to: to || null,
      p_form_type: formType || null, p_status: status || null, p_tz: timeZone
    })) || []).filter((row) => {
      const entry = meta.get(Number(row.id));
      return entry && entry.owner === actor && !entry.trashed;
    });
    const summary = rows.reduce((result, row) => {
      result.document_count += 1;
      result.disbursement_total += Number(row.amount_due || 0);
      result.ledger_debit_total += Number(row.ledger_debit || 0);
      return result;
    }, { document_count: 0, disbursement_total: 0, ledger_debit_total: 0 });
    res.json({ summary, rows });
  } catch (error) { sendError(res, error); }
});

router.get('/analytics', async (req, res) => {
  try {
    const rows = (await rpc('ffs_report', {
      p_form_types: formTypes, p_from: null, p_to: null, p_form_type: null, p_status: null, p_tz: timeZone
    })) || [];
    const actor = actorOf(req);
    const meta = await documentMetaById();
    res.json(buildAnalytics(rows.filter((row) => {
      const entry = meta.get(Number(row.id));
      return entry && entry.owner === actor && !entry.trashed;
    })));
  } catch (error) { sendError(res, error); }
});

// Lists the documents currently in the Bin (soft deleted), newest first.
router.get('/bin', async (req, res) => {
  try {
    const actor = actorOf(req);
    const q = String(req.query.q || '').trim().toLowerCase();
    const { data, error } = await from('documents')
      .select('id, form_type, document_no, entity_name, document_date, status, created_at, updated_at, payload')
      .filter('payload->>deletedAt', 'not.is', null)
      .filter('payload->>owner', 'eq', actor)
      .order('updated_at', { ascending: false });
    if (error) throw new Error(error.message);
    const rows = (data || [])
      .filter((doc) => allowed.has(doc.form_type))
      .filter((doc) => !q || [doc.document_no, doc.entity_name, doc.form_type].some((value) => String(value || '').toLowerCase().includes(q)))
      .map((doc) => ({
        id: doc.id, form_type: doc.form_type, document_no: doc.document_no, entity_name: doc.entity_name,
        document_date: doc.document_date, status: doc.status, created_at: doc.created_at, updated_at: doc.updated_at,
        deletedAt: doc.payload?.deletedAt || null, deletedBy: doc.payload?.deletedBy || null, paid: Boolean(doc.payload?.paid)
      }));
    res.json(rows);
  } catch (error) { sendError(res, error); }
});

router.get('/:id/activity', async (req, res) => {
  try {
    const doc = await getOwnedDocument(req.params.id, actorOf(req));
    if (!doc) return res.status(404).json({ message: 'Document not found.' });
    const rows = await rpc('ffs_document_activity', { p_id: Number(req.params.id), p_form_types: formTypes });
    if (rows === null || rows === undefined) return res.status(404).json({ message: 'Document not found.' });
    res.json(rows);
  } catch (error) { sendError(res, error); }
});

router.patch('/:id/status', async (req, res) => {
  try {
    const doc = await getOwnedDocument(req.params.id, actorOf(req));
    if (!doc) return res.status(404).json({ message: 'Document not found.' });
    return changeDocumentStatus(req.params.id, req.body?.status, actorOf(req), res);
  } catch (error) {
    return sendError(res, error);
  }
});

// Marks a document paid (or unpaid). The flag lives in the document payload, so a "PAID" seal can be
// shown when it is printed. This works regardless of workflow status.
router.patch('/:id/paid', async (req, res) => {
  const paid = Boolean(req.body?.paid);
  const actor = actorOf(req);
  try {
    const doc = await getOwnedDocument(req.params.id, actor);
    if (!doc) return res.status(404).json({ message: 'Document not found.' });

    const payload = { ...(doc.payload || {}) };
    if (paid) {
      payload.paid = true;
      payload.paidAt = new Date().toISOString();
      payload.paidBy = actor;
    } else {
      payload.paid = false;
      delete payload.paidAt;
      delete payload.paidBy;
    }

    const { error: updateError } = await from('documents').update({ payload }).eq('id', doc.id);
    if (updateError) throw new Error(updateError.message);

    logEvent({
      action: paid ? 'PAID' : 'UNPAID',
      details: paid ? 'Marked the document as paid.' : 'Marked the document as unpaid.',
      actor,
      documentId: doc.id
    });
    return res.json({ message: paid ? 'Document marked as paid.' : 'Document marked as unpaid.', paid });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/:id', async (req, res) => {
  try {
    const doc = await getOwnedDocument(req.params.id, actorOf(req));
    if (!doc) return res.status(404).json({ message: 'Document not found.' });
    res.json(doc);
  } catch (error) { sendError(res, error); }
});

router.post('/', async (req, res) => {
  const issue = validateRequestBody(req.body);
  if (issue) return res.status(400).json({ message: issue });
  try {
    const b = req.body;
    const actor = actorOf(req);
    // The document belongs to the signed-in account; clients cannot set ownership or status flags.
    const payload = { ...(b.payload || {}) };
    for (const key of serverManagedKeys) delete payload[key];
    payload.owner = actor;
    const id = await rpc('ffs_create_document', {
      p_form_type: b.formType, p_document_no: b.documentNo || null, p_entity_name: b.entityName,
      p_document_date: b.documentDate || null, p_payload: payload, p_actor: actor
    });
    res.status(201).json({ id: Number(id), message: 'Document saved.' });
  } catch (error) { sendError(res, error); }
});

router.put('/:id', async (req, res) => {
  const issue = validateRequestBody(req.body);
  if (issue) return res.status(400).json({ message: issue });
  try {
    const b = req.body;
    const actor = actorOf(req);
    const doc = await getOwnedDocument(req.params.id, actor);
    if (!doc) return res.status(404).json({ message: 'Document not found.' });
    if ((doc.payload || {}).deletedAt) {
      return res.status(409).json({ message: 'This document is in the Bin. Restore it before editing.' });
    }

    // Keep server-controlled metadata from the stored document; only form data comes from the client.
    const payload = { ...(b.payload || {}) };
    for (const key of serverManagedKeys) delete payload[key];
    const existing = doc.payload || {};
    for (const key of ['paid', 'paidAt', 'paidBy']) {
      if (existing[key] !== undefined) payload[key] = existing[key];
    }
    payload.owner = existing.owner || actor;

    const outcome = await rpc('ffs_update_document', {
      p_id: Number(req.params.id), p_form_types: formTypes, p_form_type: b.formType,
      p_document_no: b.documentNo || null, p_entity_name: b.entityName,
      p_document_date: b.documentDate || null, p_payload: payload, p_actor: actor
    });
    switch (outcome?.result) {
      case 'ok': return res.json({ message: 'Document updated.' });
      case 'not_found': return res.status(404).json({ message: 'Document not found.' });
      case 'not_draft':
        return res.status(409).json({ message: 'Only draft documents can be edited. Return the document to Draft first.' });
      case 'type_mismatch':
        return res.status(400).json({ message: 'A saved document cannot be changed to a different form type.' });
      default: throw new Error('Unexpected response from the database.');
    }
  } catch (error) { sendError(res, error); }
});

// Permanently deletes every document in the signed-in account's Bin.
router.delete('/bin', async (req, res) => {
  try {
    const actor = actorOf(req);
    const { data, error } = await from('documents').select('id, form_type')
      .filter('payload->>deletedAt', 'not.is', null)
      .filter('payload->>owner', 'eq', actor);
    if (error) throw new Error(error.message);
    const ids = (data || []).filter((doc) => allowed.has(doc.form_type)).map((doc) => doc.id);
    if (!ids.length) return res.json({ message: 'The Bin is already empty.', count: 0 });

    const { error: deleteError } = await from('documents').delete().in('id', ids);
    if (deleteError) throw new Error(deleteError.message);

    logEvent({
      action: 'PURGE',
      details: `Emptied the Bin: permanently deleted ${ids.length} document${ids.length === 1 ? '' : 's'}.`,
      actor
    });
    return res.json({ message: `Emptied the Bin (${ids.length} document${ids.length === 1 ? '' : 's'} deleted).`, count: ids.length });
  } catch (error) {
    return sendError(res, error);
  }
});

// Moves a document to the Bin (soft delete). It can be restored later or deleted permanently.
router.delete('/:id', async (req, res) => {
  try {
    const actor = actorOf(req);
    const doc = await getOwnedDocument(req.params.id, actor);
    if (!doc) return res.status(404).json({ message: 'Document not found.' });

    const payload = { ...(doc.payload || {}) };
    if (payload.deletedAt) return res.status(409).json({ message: 'This document is already in the Bin.' });
    payload.deletedAt = new Date().toISOString();
    payload.deletedBy = actor;
    payload.deletedFromStatus = doc.status || null;

    const { error: updateError } = await from('documents').update({ payload }).eq('id', doc.id);
    if (updateError) throw new Error(updateError.message);

    logEvent({
      action: 'DELETE',
      details: `Moved ${doc.form_type}${doc.document_no ? ` ${doc.document_no}` : ''} to the Bin.`,
      actor,
      documentId: doc.id
    });
    return res.json({ message: 'Document moved to the Bin.', id: doc.id });
  } catch (error) {
    return sendError(res, error);
  }
});

// Restores a document from the Bin.
router.patch('/:id/restore', async (req, res) => {
  try {
    const actor = actorOf(req);
    const doc = await getOwnedDocument(req.params.id, actor);
    if (!doc) return res.status(404).json({ message: 'Document not found.' });

    const payload = { ...(doc.payload || {}) };
    if (!payload.deletedAt) return res.status(409).json({ message: 'This document is not in the Bin.' });
    delete payload.deletedAt;
    delete payload.deletedBy;
    delete payload.deletedFromStatus;

    const { error: updateError } = await from('documents').update({ payload }).eq('id', doc.id);
    if (updateError) throw new Error(updateError.message);

    logEvent({
      action: 'RESTORE',
      details: `Restored ${doc.form_type}${doc.document_no ? ` ${doc.document_no}` : ''} from the Bin.`,
      actor,
      documentId: doc.id
    });
    return res.json({ message: 'Document restored from the Bin.', id: doc.id });
  } catch (error) {
    return sendError(res, error);
  }
});

// Permanently deletes one document. Only documents already in the Bin can be purged.
router.delete('/:id/permanent', async (req, res) => {
  try {
    const actor = actorOf(req);
    const doc = await getOwnedDocument(req.params.id, actor);
    if (!doc) return res.status(404).json({ message: 'Document not found.' });
    if (!(doc.payload || {}).deletedAt) {
      return res.status(409).json({ message: 'Move the document to the Bin before deleting it permanently.' });
    }

    const { error: deleteError } = await from('documents').delete().eq('id', doc.id);
    if (deleteError) throw new Error(deleteError.message);

    logEvent({
      action: 'PURGE',
      details: `Permanently deleted ${doc.form_type}${doc.document_no ? ` ${doc.document_no}` : ''}${doc.entity_name ? ` (${doc.entity_name})` : ''} from the Bin.`,
      actor
    });
    return res.json({ message: 'Document permanently deleted.', id: doc.id });
  } catch (error) {
    return sendError(res, error);
  }
});

module.exports = router;
