// Per-account activity log. The activity_logs table already stores document actions written by the
// SQL functions (CREATE / UPDATE / STATUS / ARCHIVE / RESTORE); here we also record account events
// (sign in, sign out, registration) and expose a paginated, filterable list to the web app.
// Each caller only ever sees the entries for their own account.
const { from } = require('./config/database');

// Writes one entry. Never throws: a logging failure must not break the action being logged.
async function logEvent({ action, details = null, actor, documentId = null }) {
  if (!process.env.SUPABASE_URL || !(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)) return;
  try {
    const { error } = await from('activity_logs').insert([{
      action: String(action).toUpperCase(),
      details: details == null ? null : String(details),
      actor: actor ? String(actor) : 'System',
      document_id: documentId == null ? null : documentId
    }]);
    if (error) console.error('Could not write activity log:', error.message);
  } catch (error) {
    console.error('Could not write activity log:', error.message);
  }
}

// Returns { entries, total, hasMore }. Each entry includes the related document when it has one.
async function listActivity({ limit = 50, offset = 0, actor = '', action = '', fromDate = '', toDate = '' } = {}) {
  let query = from('activity_logs')
    .select('id, document_id, action, details, actor, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });

  if (actor) query = query.eq('actor', actor);
  if (action) query = query.eq('action', action);
  if (fromDate) query = query.gte('created_at', `${fromDate}T00:00:00`);
  if (toDate) query = query.lte('created_at', `${toDate}T23:59:59.999`);

  const { data, count, error } = await query.range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);

  const rows = data || [];
  const ids = [...new Set(rows.map((row) => row.document_id).filter(Boolean))];
  const documents = {};
  if (ids.length) {
    const docs = await from('documents').select('id, document_no, entity_name, form_type').in('id', ids);
    if (!docs.error) for (const doc of docs.data || []) documents[doc.id] = doc;
  }

  const entries = rows.map((row) => ({ ...row, document: documents[row.document_id] || null }));
  const total = count == null ? entries.length : count;
  return { entries, total, hasMore: offset + entries.length < total };
}

module.exports = { logEvent, listActivity };
