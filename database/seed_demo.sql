-- Financial Forms System: demo users + sample documents
-- Paste this whole file into Supabase > SQL Editor > New query, then click Run.
-- It is safe to run more than once: accounts and documents are only added when missing.
--
-- Demo sign-ins created by this script (change or disable them before going live):
--   demo  / Demo1234    (Demo Account - owns the sample documents)
--   admin / Admin1234   (System Administrator)
--   staff / Staff1234   (Staff Member)
--
-- Requires database/supabase_schema.sql to have been run first.
--
-- Note: everything runs inside DO blocks on purpose. The Supabase SQL Editor may run each
-- statement separately, so temporary tables created in one statement are not visible in the next.

-- ---------------------------------------------------------------------------
-- 1. Demo accounts (passwords are the same salted scrypt format the app uses)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  PERFORM ffs_create_user(
    'demo', 'Demo Account',
    'scrypt$16384$8$1$btBRcQXKOZiFdlKfVFeKVw==$+8JGJWzpK/l7T97iOwdY1FbHMwxaUhHVU+neh7ICOmoOA/s5grfS85h0n5WXzXLW3HHN8BBYX8zaQUgrGllC+Q=='
  );
  PERFORM ffs_create_user(
    'admin', 'System Administrator',
    'scrypt$16384$8$1$n0Ayrmi2YLsC8NJpuTz/iw==$ZrI2eMCkztQfR6zSRKhLbccyB7W/N1OBHxTdKi3+4/DfwZuy2VXTTs30kF+qy/B3vrwhYvJmi5pKimPKtYkDsg=='
  );
  PERFORM ffs_create_user(
    'staff', 'Staff Member',
    'scrypt$16384$8$1$5XxxcC3XWtj3a2cT1Ljkpw==$w13P5CbWHouaSIVSY7vFONARz9EiBHLHgLl6ZnW0oB5XI/GuI/z8rX7fjZseb868OphBrKUQ6ibMJcycizZn+g=='
  );
END $$;

-- ---------------------------------------------------------------------------
-- 2. Sample documents (Disbursement Vouchers, Journal Entry Vouchers,
--    Subsidiary Ledgers). Created through the app's own functions so the
--    detail tables and activity history stay consistent.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  v_id bigint;
  v_docs jsonb := $docs$[
    {
      "form_type": "disbursement-voucher",
      "document_no": "DV-2026-001",
      "document_date": "2026-11-05",
      "status": "Approved",
      "payload": {
        "fundCluster": "101",
        "paymentMode": "MDS Check",
        "payee": "ACME Office Supplies Trading",
        "tinEmployeeNo": "123-456-789-000",
        "orsBursNo": "ORS-2026-001",
        "address": "Poblacion, San Francisco, Agusan del Sur",
        "fundSourceCode": "10101010",
        "organizationalCode": "ADSSU-01",
        "supervisorName": "Maria L. Santos",
        "supervisorDesignation": "Head, Procurement Office",
        "items": [
          { "particulars": "A4 Multipurpose Bond Paper (20 reams)", "responsibilityCenter": "ADSSU-01", "mfoPap": "MFO-100", "amount": "4500.00" },
          { "particulars": "Epson 003 Ink Cartridge, black (5 pcs)", "responsibilityCenter": "ADSSU-01", "mfoPap": "MFO-100", "amount": "3500.00" }
        ],
        "amountDue": "8000.00",
        "tables": {
          "accountingEntries": [
            { "accountTitle": "Office Supplies Expense", "uacsCode": "5-02-03-010", "debit": "8000.00", "credit": "" },
            { "accountTitle": "Cash - MDS, Regular", "uacsCode": "1-01-02-010", "debit": "", "credit": "8000.00" }
          ]
        },
        "fields": {
          "documentNo": "DV-2026-001", "documentDate": "2026-11-05", "entityName": "Agusan del Sur State University", "fundCluster": "101",
          "payee": "ACME Office Supplies Trading", "tinEmployeeNo": "123-456-789-000", "orsBursNo": "ORS-2026-001",
          "address": "Poblacion, San Francisco, Agusan del Sur", "fundSourceCode": "10101010", "organizationalCode": "ADSSU-01",
          "supervisorName": "Maria L. Santos", "supervisorDesignation": "Head, Procurement Office", "supervisorDate": "2026-11-05",
          "paymentAmountWords": "EIGHT THOUSAND PESOS AND 00/100"
        }
      }
    },
    {
      "form_type": "disbursement-voucher",
      "document_no": "DV-2026-002",
      "document_date": "2026-11-12",
      "status": "For Review",
      "payload": {
        "fundCluster": "101",
        "paymentMode": "Commercial Check",
        "payee": "Juan Dela Cruz",
        "tinEmployeeNo": "987-654-321-000",
        "orsBursNo": "ORS-2026-002",
        "address": "Barangay 3, Prosperidad, Agusan del Sur",
        "fundSourceCode": "10101010",
        "organizationalCode": "ADSSU-02",
        "supervisorName": "Pedro M. Reyes",
        "supervisorDesignation": "Dean, College of Education",
        "items": [
          { "particulars": "Travel expenses - regional seminar", "responsibilityCenter": "ADSSU-02", "mfoPap": "MFO-200", "amount": "6250.50" }
        ],
        "amountDue": "6250.50",
        "tables": {
          "accountingEntries": [
            { "accountTitle": "Traveling Expenses - Local", "uacsCode": "5-01-02-010", "debit": "6250.50", "credit": "" },
            { "accountTitle": "Cash - MDS, Regular", "uacsCode": "1-01-02-010", "debit": "", "credit": "6250.50" }
          ]
        },
        "fields": {
          "documentNo": "DV-2026-002", "documentDate": "2026-11-12", "entityName": "Agusan del Sur State University", "fundCluster": "101",
          "payee": "Juan Dela Cruz", "tinEmployeeNo": "987-654-321-000", "orsBursNo": "ORS-2026-002",
          "address": "Barangay 3, Prosperidad, Agusan del Sur", "fundSourceCode": "10101010", "organizationalCode": "ADSSU-02",
          "supervisorName": "Pedro M. Reyes", "supervisorDesignation": "Dean, College of Education", "supervisorDate": "2026-11-12",
          "paymentAmountWords": "SIX THOUSAND TWO HUNDRED FIFTY PESOS AND 50/100"
        }
      }
    },
    {
      "form_type": "disbursement-voucher",
      "document_no": "DV-2026-003",
      "document_date": "2026-11-20",
      "status": "Draft",
      "payload": {
        "fundCluster": "101",
        "paymentMode": "ADA",
        "payee": "ASELCO Electric Cooperative",
        "tinEmployeeNo": "000-111-222-000",
        "orsBursNo": "ORS-2026-003",
        "address": "Patin-ay, Prosperidad, Agusan del Sur",
        "fundSourceCode": "10101010",
        "organizationalCode": "ADSSU-03",
        "supervisorName": "Ana B. Lim",
        "supervisorDesignation": "Administrative Officer",
        "items": [
          { "particulars": "Electricity bill - October 2026", "responsibilityCenter": "ADSSU-03", "mfoPap": "MFO-300", "amount": "18750.75" }
        ],
        "amountDue": "18750.75",
        "tables": {
          "accountingEntries": [
            { "accountTitle": "Electricity Expenses", "uacsCode": "5-02-04-010", "debit": "18750.75", "credit": "" },
            { "accountTitle": "Cash - MDS, Regular", "uacsCode": "1-01-02-010", "debit": "", "credit": "18750.75" }
          ]
        },
        "fields": {
          "documentNo": "DV-2026-003", "documentDate": "2026-11-20", "entityName": "Agusan del Sur State University", "fundCluster": "101",
          "payee": "ASELCO Electric Cooperative", "tinEmployeeNo": "000-111-222-000", "orsBursNo": "ORS-2026-003",
          "address": "Patin-ay, Prosperidad, Agusan del Sur", "fundSourceCode": "10101010", "organizationalCode": "ADSSU-03",
          "supervisorName": "Ana B. Lim", "supervisorDesignation": "Administrative Officer", "supervisorDate": "2026-11-20",
          "paymentAmountWords": "EIGHTEEN THOUSAND SEVEN HUNDRED FIFTY PESOS AND 75/100"
        }
      }
    },
    {
      "form_type": "journal-entry-voucher",
      "document_no": "JEV-2026-001",
      "document_date": "2026-11-08",
      "status": "Approved",
      "payload": {
        "fundCluster": "101",
        "tables": {
          "entries": [
            { "responsibilityCenter": "ADSSU-01", "accountExplanation": "Office Equipment", "uacsObjectCode": "5-07-03-010", "debit": "125000.00", "credit": "" },
            { "responsibilityCenter": "ADSSU-01", "accountExplanation": "Accounts Payable", "uacsObjectCode": "2-01-01-010", "debit": "", "credit": "125000.00" }
          ]
        },
        "fields": {
          "entityName": "Agusan del Sur State University", "fundCluster": "101", "documentNo": "JEV-2026-001", "documentDate": "2026-11-08",
          "explanation": "To record the purchase of office equipment per PO No. 2026-014. Reference: JEV-2026-001.",
          "preparedName": "Maria L. Santos", "preparedDesignation": "Head, Procurement Office",
          "certifiedName": "Ricardo S. Bautista", "certifiedDesignation": "University Accountant"
        }
      }
    },
    {
      "form_type": "journal-entry-voucher",
      "document_no": "JEV-2026-002",
      "document_date": "2026-11-18",
      "status": "Draft",
      "payload": {
        "fundCluster": "101",
        "tables": {
          "entries": [
            { "responsibilityCenter": "ADSSU-02", "accountExplanation": "Traveling Expenses - Local", "uacsObjectCode": "5-01-02-010", "debit": "6250.50", "credit": "" },
            { "responsibilityCenter": "ADSSU-02", "accountExplanation": "Cash - MDS, Regular", "uacsObjectCode": "1-01-02-010", "debit": "", "credit": "6250.50" }
          ]
        },
        "fields": {
          "entityName": "Agusan del Sur State University", "fundCluster": "101", "documentNo": "JEV-2026-002", "documentDate": "2026-11-18",
          "explanation": "To record liquidation of travel expenses per DV No. DV-2026-002. Reference: JEV-2026-002.",
          "preparedName": "Pedro M. Reyes", "preparedDesignation": "Dean, College of Education",
          "certifiedName": "Ricardo S. Bautista", "certifiedDesignation": "University Accountant"
        }
      }
    },
    {
      "form_type": "subsidiary-ledger",
      "document_no": "SL-2026-001",
      "document_date": "2026-11-01",
      "status": "For Review",
      "payload": {
        "fundCluster": "101",
        "accountOf": "Cash - MDS, Regular",
        "officeAddress": "Patin-ay, Prosperidad, Agusan del Sur",
        "contactPerson": "Ricardo S. Bautista",
        "contactDetails": "accounting@adssu.edu.ph",
        "glCode": "1-01-02-010",
        "slCode": "1-01-02-010-001",
        "rows": [
          { "date": "2026-11-01", "particulars": "Beginning balance", "ref": "", "debit": "", "credit": "", "balance": "0.00" },
          { "date": "2026-11-05", "particulars": "Purchase of office supplies - DV-2026-001", "ref": "DV-2026-001", "debit": "8000.00", "credit": "", "balance": "8000.00" },
          { "date": "2026-11-12", "particulars": "Reimbursement of travel expenses - DV-2026-002", "ref": "DV-2026-002", "debit": "", "credit": "6250.50", "balance": "1749.50" }
        ],
        "totalDebit": "8000.00", "totalCredit": "6250.50", "endingBalance": "1749.50",
        "fields": {
          "entityName": "Agusan del Sur State University", "fundCluster": "101", "documentNo": "SL-2026-001", "documentDate": "2026-11-01",
          "accountOf": "Cash - MDS, Regular", "officeAddress": "Patin-ay, Prosperidad, Agusan del Sur",
          "contactPerson": "Ricardo S. Bautista", "contactDetails": "accounting@adssu.edu.ph",
          "glCode": "1-01-02-010", "slCode": "1-01-02-010-001"
        }
      }
    },
    {
      "form_type": "subsidiary-ledger",
      "document_no": "SL-2026-002",
      "document_date": "2026-11-01",
      "status": "Approved",
      "payload": {
        "fundCluster": "101",
        "accountOf": "Cashier - Collecting Officer",
        "officeAddress": "Patin-ay, Prosperidad, Agusan del Sur",
        "contactPerson": "Ana B. Lim",
        "contactDetails": "cashier@adssu.edu.ph",
        "glCode": "1-01-02-020",
        "slCode": "1-01-02-020-001",
        "rows": [
          { "date": "2026-11-01", "particulars": "Beginning balance", "ref": "", "debit": "50000.00", "credit": "", "balance": "50000.00" },
          { "date": "2026-11-20", "particulars": "Payment of electricity bill - DV-2026-003", "ref": "DV-2026-003", "debit": "", "credit": "18750.75", "balance": "31249.25" }
        ],
        "totalDebit": "50000.00", "totalCredit": "18750.75", "endingBalance": "31249.25",
        "fields": {
          "entityName": "Agusan del Sur State University", "fundCluster": "101", "documentNo": "SL-2026-002", "documentDate": "2026-11-01",
          "accountOf": "Cashier - Collecting Officer", "officeAddress": "Patin-ay, Prosperidad, Agusan del Sur",
          "contactPerson": "Ana B. Lim", "contactDetails": "cashier@adssu.edu.ph",
          "glCode": "1-01-02-020", "slCode": "1-01-02-020-001"
        }
      }
    }
  ]$docs$::jsonb;
BEGIN
  FOR r IN
    SELECT * FROM jsonb_to_recordset(v_docs)
      AS x(form_type text, document_no text, document_date date, status text, payload jsonb)
    ORDER BY document_no
  LOOP
    IF EXISTS (SELECT 1 FROM documents WHERE document_no = r.document_no) THEN
      RAISE NOTICE 'skip % (already exists)', r.document_no;
      CONTINUE;
    END IF;

    v_id := ffs_create_document(
      r.form_type,
      r.document_no,
      'Agusan del Sur State University',
      r.document_date,
      jsonb_set(r.payload, '{owner}', '"demo"', true),
      'demo'
    );

    IF r.status IN ('For Review', 'Approved', 'Completed') THEN
      PERFORM ffs_change_status(v_id, ARRAY[r.form_type], 'For Review', ARRAY['Draft'], 'demo');
    END IF;
    IF r.status IN ('Approved', 'Completed') THEN
      PERFORM ffs_change_status(v_id, ARRAY[r.form_type], 'Approved', ARRAY['For Review'], 'demo');
    END IF;
    IF r.status = 'Completed' THEN
      PERFORM ffs_change_status(v_id, ARRAY[r.form_type], 'Completed', ARRAY['Approved'], 'demo');
    END IF;

    RAISE NOTICE 'added % (%, %)', r.document_no, r.form_type, r.status;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Summary
-- ---------------------------------------------------------------------------
SELECT 'demo users' AS kind, count(*) AS added
FROM app_users WHERE lower(username) IN ('demo', 'admin', 'staff')
UNION ALL
SELECT 'sample documents', count(*)
FROM documents
WHERE document_no IN ('DV-2026-001', 'DV-2026-002', 'DV-2026-003',
                      'JEV-2026-001', 'JEV-2026-002', 'SL-2026-001', 'SL-2026-002');
