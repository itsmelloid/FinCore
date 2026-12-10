#!/usr/bin/env node
// Creates a demo account and sample records for the Disbursement Voucher, Journal Entry
// Voucher and Subsidiary Ledger forms. Run from the project folder (uses .env):
//
//   npm run seed-demo
//
// It is safe to run more than once: a document is skipped if its number already exists.

require('dotenv').config();
const { rpc } = require('../backend/config/database');
const { hashPassword } = require('../backend/passwords');

const DEMO_USERNAME = 'demo';
const DEMO_PASSWORD = 'Demo1234';
const DEMO_FULL_NAME = 'Demo Account';
const ENTITY = 'Agusan del Sur State University';
const FUND = '101';

// ---------------------------------------------------------------- helpers
async function ensureDemoUser() {
  const created = await rpc('ffs_create_user', {
    p_username: DEMO_USERNAME,
    p_full_name: DEMO_FULL_NAME,
    p_hash: await hashPassword(DEMO_PASSWORD)
  });
  if (created && created.result === 'exists') {
    console.log(`User "${DEMO_USERNAME}" already exists (left as-is).`);
  } else {
    console.log(`Created user "${DEMO_USERNAME}".`);
  }
}

async function existingNumbers(formTypes) {
  const rows = (await rpc('ffs_list_documents', { p_form_types: formTypes })) || [];
  return new Set(rows.map((row) => String(row.document_no || '').toLowerCase()));
}

// Moves a freshly created (Draft) document through the workflow to the wanted status.
async function applyStatus(id, target) {
  const path = {
    Draft: [],
    'For Review': ['For Review'],
    Approved: ['For Review', 'Approved'],
    Completed: ['For Review', 'Approved', 'Completed']
  }[target] || [];
  const allowedFrom = { 'For Review': ['Draft'], Approved: ['For Review'], Completed: ['Approved'] };
  for (const step of path) {
    await rpc('ffs_change_status', {
      p_id: id,
      p_form_types: ['disbursement-voucher', 'journal-entry-voucher', 'subsidiary-ledger'],
      p_target: step,
      p_allowed_from: allowedFrom[step] || [],
      p_actor: DEMO_USERNAME
    });
  }
}

// ---------------------------------------------------------------- sample data
const disbursementVouchers = [
  {
    documentNo: 'DV-2026-001', documentDate: '2026-11-05', status: 'Approved',
    payload: {
      fundCluster: FUND,
      paymentMode: 'MDS Check',
      payee: 'ACME Office Supplies Trading',
      tinEmployeeNo: '123-456-789-000',
      orsBursNo: 'ORS-2026-001',
      address: 'Poblacion, San Francisco, Agusan del Sur',
      fundSourceCode: '10101010',
      organizationalCode: 'ADSSU-01',
      supervisorName: 'Maria L. Santos',
      supervisorDesignation: 'Head, Procurement Office',
      items: [
        { particulars: 'A4 Multipurpose Bond Paper (20 reams)', responsibilityCenter: 'ADSSU-01', mfoPap: 'MFO-100', amount: '4500.00' },
        { particulars: 'Epson 003 Ink Cartridge, black (5 pcs)', responsibilityCenter: 'ADSSU-01', mfoPap: 'MFO-100', amount: '3500.00' }
      ],
      amountDue: '8000.00',
      tables: {
        accountingEntries: [
          { accountTitle: 'Office Supplies Expense', uacsCode: '5-02-03-010', debit: '8000.00', credit: '' },
          { accountTitle: 'Cash - MDS, Regular', uacsCode: '1-01-02-010', debit: '', credit: '8000.00' }
        ]
      },
      fields: {
        documentNo: 'DV-2026-001', documentDate: '2026-11-05', entityName: ENTITY, fundCluster: FUND,
        payee: 'ACME Office Supplies Trading', tinEmployeeNo: '123-456-789-000', orsBursNo: 'ORS-2026-001',
        address: 'Poblacion, San Francisco, Agusan del Sur', fundSourceCode: '10101010', organizationalCode: 'ADSSU-01',
        supervisorName: 'Maria L. Santos', supervisorDesignation: 'Head, Procurement Office', supervisorDate: '2026-11-05',
        paymentAmountWords: 'EIGHT THOUSAND PESOS AND 00/100'
      }
    }
  },
  {
    documentNo: 'DV-2026-002', documentDate: '2026-11-12', status: 'For Review',
    payload: {
      fundCluster: FUND,
      paymentMode: 'Commercial Check',
      payee: 'Juan Dela Cruz',
      tinEmployeeNo: '987-654-321-000',
      orsBursNo: 'ORS-2026-002',
      address: 'Barangay 3, Prosperidad, Agusan del Sur',
      fundSourceCode: '10101010',
      organizationalCode: 'ADSSU-02',
      supervisorName: 'Pedro M. Reyes',
      supervisorDesignation: 'Dean, College of Education',
      items: [
        { particulars: 'Travel expenses - regional seminar', responsibilityCenter: 'ADSSU-02', mfoPap: 'MFO-200', amount: '6250.50' }
      ],
      amountDue: '6250.50',
      tables: {
        accountingEntries: [
          { accountTitle: 'Traveling Expenses - Local', uacsCode: '5-01-02-010', debit: '6250.50', credit: '' },
          { accountTitle: 'Cash - MDS, Regular', uacsCode: '1-01-02-010', debit: '', credit: '6250.50' }
        ]
      },
      fields: {
        documentNo: 'DV-2026-002', documentDate: '2026-11-12', entityName: ENTITY, fundCluster: FUND,
        payee: 'Juan Dela Cruz', tinEmployeeNo: '987-654-321-000', orsBursNo: 'ORS-2026-002',
        address: 'Barangay 3, Prosperidad, Agusan del Sur', fundSourceCode: '10101010', organizationalCode: 'ADSSU-02',
        supervisorName: 'Pedro M. Reyes', supervisorDesignation: 'Dean, College of Education', supervisorDate: '2026-11-12',
        paymentAmountWords: 'SIX THOUSAND TWO HUNDRED FIFTY PESOS AND 50/100'
      }
    }
  },
  {
    documentNo: 'DV-2026-003', documentDate: '2026-11-20', status: 'Draft',
    payload: {
      fundCluster: FUND,
      paymentMode: 'ADA',
      payee: 'ASELCO Electric Cooperative',
      tinEmployeeNo: '000-111-222-000',
      orsBursNo: 'ORS-2026-003',
      address: 'Patin-ay, Prosperidad, Agusan del Sur',
      fundSourceCode: '10101010',
      organizationalCode: 'ADSSU-03',
      supervisorName: 'Ana B. Lim',
      supervisorDesignation: 'Administrative Officer',
      items: [
        { particulars: 'Electricity bill - October 2026', responsibilityCenter: 'ADSSU-03', mfoPap: 'MFO-300', amount: '18750.75' }
      ],
      amountDue: '18750.75',
      tables: {
        accountingEntries: [
          { accountTitle: 'Electricity Expenses', uacsCode: '5-02-04-010', debit: '18750.75', credit: '' },
          { accountTitle: 'Cash - MDS, Regular', uacsCode: '1-01-02-010', debit: '', credit: '18750.75' }
        ]
      },
      fields: {
        documentNo: 'DV-2026-003', documentDate: '2026-11-20', entityName: ENTITY, fundCluster: FUND,
        payee: 'ASELCO Electric Cooperative', tinEmployeeNo: '000-111-222-000', orsBursNo: 'ORS-2026-003',
        address: 'Patin-ay, Prosperidad, Agusan del Sur', fundSourceCode: '10101010', organizationalCode: 'ADSSU-03',
        supervisorName: 'Ana B. Lim', supervisorDesignation: 'Administrative Officer', supervisorDate: '2026-11-20',
        paymentAmountWords: 'EIGHTEEN THOUSAND SEVEN HUNDRED FIFTY PESOS AND 75/100'
      }
    }
  }
];

const journalEntryVouchers = [
  {
    documentNo: 'JEV-2026-001', documentDate: '2026-11-08', status: 'Approved',
    payload: {
      fundCluster: FUND,
      tables: {
        entries: [
          { responsibilityCenter: 'ADSSU-01', accountExplanation: 'Office Equipment', uacsObjectCode: '5-07-03-010', debit: '125000.00', credit: '' },
          { responsibilityCenter: 'ADSSU-01', accountExplanation: 'Accounts Payable', uacsObjectCode: '2-01-01-010', debit: '', credit: '125000.00' }
        ]
      },
      fields: {
        entityName: ENTITY, fundCluster: FUND, documentNo: 'JEV-2026-001', documentDate: '2026-11-08',
        explanation: 'To record the purchase of office equipment per PO No. 2026-014. Reference: JEV-2026-001.',
        preparedName: 'Maria L. Santos', preparedDesignation: 'Head, Procurement Office',
        certifiedName: 'Ricardo S. Bautista', certifiedDesignation: 'University Accountant'
      }
    }
  },
  {
    documentNo: 'JEV-2026-002', documentDate: '2026-11-18', status: 'Draft',
    payload: {
      fundCluster: FUND,
      tables: {
        entries: [
          { responsibilityCenter: 'ADSSU-02', accountExplanation: 'Traveling Expenses - Local', uacsObjectCode: '5-01-02-010', debit: '6250.50', credit: '' },
          { responsibilityCenter: 'ADSSU-02', accountExplanation: 'Cash - MDS, Regular', uacsObjectCode: '1-01-02-010', debit: '', credit: '6250.50' }
        ]
      },
      fields: {
        entityName: ENTITY, fundCluster: FUND, documentNo: 'JEV-2026-002', documentDate: '2026-11-18',
        explanation: 'To record liquidation of travel expenses per DV No. DV-2026-002. Reference: JEV-2026-002.',
        preparedName: 'Pedro M. Reyes', preparedDesignation: 'Dean, College of Education',
        certifiedName: 'Ricardo S. Bautista', certifiedDesignation: 'University Accountant'
      }
    }
  }
];

const subsidiaryLedgers = [
  {
    documentNo: 'SL-2026-001', documentDate: '2026-11-01', status: 'For Review',
    payload: {
      fundCluster: FUND,
      accountOf: 'Cash - MDS, Regular',
      officeAddress: 'Patin-ay, Prosperidad, Agusan del Sur',
      contactPerson: 'Ricardo S. Bautista',
      contactDetails: 'accounting@adssu.edu.ph',
      glCode: '1-01-02-010',
      slCode: '1-01-02-010-001',
      rows: [
        { date: '2026-11-01', particulars: 'Beginning balance', ref: '', debit: '', credit: '', balance: '0.00' },
        { date: '2026-11-05', particulars: 'Purchase of office supplies - DV-2026-001', ref: 'DV-2026-001', debit: '8000.00', credit: '', balance: '8000.00' },
        { date: '2026-11-12', particulars: 'Reimbursement of travel expenses - DV-2026-002', ref: 'DV-2026-002', debit: '', credit: '6250.50', balance: '1749.50' }
      ],
      totalDebit: '8000.00', totalCredit: '6250.50', endingBalance: '1749.50',
      fields: {
        entityName: ENTITY, fundCluster: FUND, documentNo: 'SL-2026-001', documentDate: '2026-11-01',
        accountOf: 'Cash - MDS, Regular', officeAddress: 'Patin-ay, Prosperidad, Agusan del Sur',
        contactPerson: 'Ricardo S. Bautista', contactDetails: 'accounting@adssu.edu.ph',
        glCode: '1-01-02-010', slCode: '1-01-02-010-001'
      }
    }
  },
  {
    documentNo: 'SL-2026-002', documentDate: '2026-11-01', status: 'Approved',
    payload: {
      fundCluster: FUND,
      accountOf: 'Cashier - Collecting Officer',
      officeAddress: 'Patin-ay, Prosperidad, Agusan del Sur',
      contactPerson: 'Ana B. Lim',
      contactDetails: 'cashier@adssu.edu.ph',
      glCode: '1-01-02-020',
      slCode: '1-01-02-020-001',
      rows: [
        { date: '2026-11-01', particulars: 'Beginning balance', ref: '', debit: '50000.00', credit: '', balance: '50000.00' },
        { date: '2026-11-20', particulars: 'Payment of electricity bill - DV-2026-003', ref: 'DV-2026-003', debit: '', credit: '18750.75', balance: '31249.25' }
      ],
      totalDebit: '50000.00', totalCredit: '18750.75', endingBalance: '31249.25',
      fields: {
        entityName: ENTITY, fundCluster: FUND, documentNo: 'SL-2026-002', documentDate: '2026-11-01',
        accountOf: 'Cashier - Collecting Officer', officeAddress: 'Patin-ay, Prosperidad, Agusan del Sur',
        contactPerson: 'Ana B. Lim', contactDetails: 'cashier@adssu.edu.ph',
        glCode: '1-01-02-020', slCode: '1-01-02-020-001'
      }
    }
  }
];

// ---------------------------------------------------------------- run
async function seedGroup(formType, records, seen) {
  let added = 0;
  for (const record of records) {
    if (seen.has(record.documentNo.toLowerCase())) {
      console.log(`  skip ${record.documentNo} (already exists)`);
      continue;
    }
    const id = await rpc('ffs_create_document', {
      p_form_type: formType,
      p_document_no: record.documentNo,
      p_entity_name: ENTITY,
      p_document_date: record.documentDate,
      p_payload: { ...record.payload, owner: DEMO_USERNAME },
      p_actor: DEMO_USERNAME
    });
    await applyStatus(Number(id), record.status);
    seen.add(record.documentNo.toLowerCase());
    added += 1;
    console.log(`  + ${record.documentNo} (${formType}, ${record.status})`);
  }
  return added;
}

(async () => {
  try {
    console.log('Seeding demo account and sample records…\n');
    await ensureDemoUser();

    const formTypes = ['disbursement-voucher', 'journal-entry-voucher', 'subsidiary-ledger'];
    const seen = await existingNumbers(formTypes);

    const dv = await seedGroup('disbursement-voucher', disbursementVouchers, seen);
    const jev = await seedGroup('journal-entry-voucher', journalEntryVouchers, seen);
    const sl = await seedGroup('subsidiary-ledger', subsidiaryLedgers, seen);

    console.log(`\nDone. Added ${dv} disbursement voucher(s), ${jev} journal entry voucher(s), ${sl} subsidiary ledger(s).`);
    console.log(`\nDemo sign-in:\n  username: ${DEMO_USERNAME}\n  password: ${DEMO_PASSWORD}`);
  } catch (error) {
    console.error(`\nSeeding failed: ${error.message}`);
    process.exitCode = 1;
  }
})();
