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

// ---------------------------------------------------------------- checks issued
// Source: "for DV.xlsx" - Report of Checks Issued, June 1-30, 2026 (checks 1001-1018,
// total 1,682,700.00). Each row becomes a Completed Disbursement Voucher.
const checksIssued = [
  { checkDate: '2026-06-04', checkNo: '1001', dvNo: '26-06-0765', orsNo: '2026-06-0614', payee: 'Jake Yacapin', uacs: '50207020-00', nature: 'CA, Salary of Project Staff for May 16-31, 2026', amount: '9900.00' },
  { checkDate: '2026-06-04', checkNo: '1002', dvNo: '26-06-0770', orsNo: '2026-06-0615', payee: 'Jake Yacapin', uacs: '50212990-00', nature: 'CA, Salary of JO Staff for May 16-31, 2026', amount: '16800.00' },
  { checkDate: '2026-06-05', checkNo: '1003', dvNo: '26-04-0592', orsNo: '2026-04-0467', payee: 'Jake Yacapin', uacs: '50206010-00', nature: 'CA, Payroll for Student Prizes', amount: '12800.00' },
  { checkDate: '2026-06-05', checkNo: '1004', dvNo: '26-06-0782', orsNo: '2026-06-0644', payee: 'Suarez Sister Metal Arts', uacs: '50203990-00', nature: 'Pymt., PO#26-05-265A, Service Ring for Retirees', amount: '91000.00' },
  { checkDate: '2026-06-13', checkNo: '1005', dvNo: '26-06-0778', orsNo: '2026-06-0631', payee: 'Jake Yacapin', uacs: '50207020-00', nature: 'CA, Payment for Farm Tractor Operator for Soybean Project', amount: '13500.00' },
  { checkDate: '2026-06-13', checkNo: '1006', dvNo: '26-06-0781', orsNo: '2026-06-0623', payee: 'Bora bora Resort', uacs: '50203990-00', nature: 'Pymt., PO#26-03-102, Catering Services', amount: '104400.00' },
  { checkDate: '2026-06-13', checkNo: '1007', dvNo: '26-06-0793', orsNo: '2026-06-0652', payee: 'Emcorrect, Inc.', uacs: '50207020-00', nature: 'Pymt. PO#26-05-220, Refrigerator Inverter', amount: '41200.00' },
  { checkDate: '2026-06-13', checkNo: '1008', dvNo: '26-06-0780', orsNo: '2026-06-0622', payee: 'U and I Catering Services', uacs: '50203990-00', nature: 'Pymt., PO#26-05-263, Catering Services for TESDA Visit', amount: '2000.00' },
  { checkDate: '2026-06-13', checkNo: '1009', dvNo: '26-06-0783', orsNo: '2026-06-0624', payee: 'U and I Catering Services', uacs: '50203990-00', nature: "Pymt., PO#26-03-107, Catering Services for 2026 Women's Month", amount: '4300.00' },
  { checkDate: '2026-06-18', checkNo: '1010', dvNo: '26-06-0816', orsNo: '2026-06-0667', payee: 'Jake Yacapin', uacs: '50207020-00', nature: 'CA, Estrablishment of solar panel mounting structure', amount: '27600.00' },
  { checkDate: '2026-06-18', checkNo: '1011', dvNo: '26-06-0801', orsNo: '2026-06-0669', payee: 'Landbank of the Philippines', uacs: '', nature: 'Remitt., LBP Loan for June 2026', amount: '1207200.00' },
  { checkDate: '2026-06-18', checkNo: '1012', dvNo: '26-06-0809', orsNo: '2026-06-0641', payee: 'PHIC', uacs: '', nature: 'Remitt., Newly Hired Personnel for Dec. 2024 - Apr. 2026', amount: '58500.00' },
  { checkDate: '2026-06-18', checkNo: '1013', dvNo: '26-06-0834', orsNo: '2026-06-0675', payee: 'SK Auto Parts Trading', uacs: '50213060-01', nature: 'Pymt., PO#26-04-151, Engine Parts', amount: '20100.00' },
  { checkDate: '2026-06-18', checkNo: '1014', dvNo: '26-06-0787', orsNo: '2026-06-0606', payee: 'U and I Catering Services', uacs: '50203990-00', nature: "Pymt., PO#26-03-106, Catering Services for 2026 Women's Month", amount: '42800.00' },
  { checkDate: '2026-06-20', checkNo: '1015', dvNo: '26-06-0864', orsNo: '2026-06-0695', payee: 'Jake Yacapin', uacs: '50207020-00', nature: 'CA, Salary of Project Staff for June 1 - 15, 2026', amount: '10600.00' },
  { checkDate: '2026-06-20', checkNo: '1016', dvNo: '26-06-0876', orsNo: '2026-05-0604', payee: 'Jake Yacapin', uacs: '50216010-00', nature: 'CA, Labor and wagees of Student Assistant', amount: '3900.00' },
  { checkDate: '2026-06-20', checkNo: '1017', dvNo: '26-06-0867', orsNo: '2026-06-0700', payee: 'Jake Yacapin', uacs: '50212990-00', nature: 'CA, Salary of JO Staff for June 1 - 15, 2026', amount: '5400.00' },
  { checkDate: '2026-06-20', checkNo: '1018', dvNo: '26-06-0838', orsNo: '2026-06-0701', payee: 'HDMF', uacs: '', nature: 'Remitt., Premiums and Loan Payment of JO Staff for April 2026', amount: '10700.00' }
].map((row) => ({
  documentNo: row.dvNo,
  documentDate: row.checkDate,
  status: 'Completed',
  payload: {
    fundCluster: 'MDS Current',
    paymentMode: 'MDS Check',
    payee: row.payee,
    tinEmployeeNo: '',
    orsBursNo: row.orsNo,
    address: '',
    fundSourceCode: '',
    organizationalCode: '',
    supervisorName: '',
    supervisorDesignation: '',
    checkAdaNo: row.checkNo,
    bankAccount: '2452-9000-00',
    items: [{ particulars: row.nature, responsibilityCenter: '', mfoPap: '', amount: row.amount }],
    amountDue: row.amount,
    tables: {
      accountingEntries: [
        { accountTitle: row.nature, uacsCode: row.uacs, debit: row.amount, credit: '' },
        { accountTitle: 'Cash - MDS, Current', uacsCode: '', debit: '', credit: row.amount }
      ]
    },
    fields: {
      entityName: ENTITY,
      fundCluster: 'MDS Current',
      documentNo: row.dvNo,
      documentDate: row.checkDate,
      payee: row.payee,
      tinEmployeeNo: '',
      orsBursNo: row.orsNo,
      address: '',
      fundSourceCode: '',
      organizationalCode: '',
      supervisorName: '',
      supervisorDesignation: '',
      supervisorDate: row.checkDate,
      paymentAmountWords: ''
    }
  }
}));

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
    const checks = await seedGroup('disbursement-voucher', checksIssued, seen);

    console.log(`\nDone. Added ${dv + checks} disbursement voucher(s), ${jev} journal entry voucher(s), ${sl} subsidiary ledger(s).`);
    console.log(`\nDemo sign-in:\n  username: ${DEMO_USERNAME}\n  password: ${DEMO_PASSWORD}`);
  } catch (error) {
    console.error(`\nSeeding failed: ${error.message}`);
    process.exitCode = 1;
  }
})();
