import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const CODE_GS = fs.readFileSync(path.join(ROOT, 'apps-script/Code.gs'), 'utf8');
const REPORT_GS = fs.readFileSync(path.join(ROOT, 'apps-script/DailyReport.gs'), 'utf8');

function createMockSheet(initialRows) {
  const rows = initialRows.map((r) => [...r]);

  const ensureCell = (rIdx, cIdx) => {
    while (rows.length <= rIdx) rows.push([]);
    while (rows[rIdx].length <= cIdx) rows[rIdx].push('');
  };

  return {
    rows,
    getLastColumn() {
      return rows.reduce((max, r) => Math.max(max, r.length), 0);
    },
    getLastRow() {
      return rows.length;
    },
    getDataRange() {
      return {
        getValues: () => rows.map((r) => [...r]),
      };
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      return {
        getValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const line = [];
            for (let c = 0; c < numCols; c++) {
              const rIdx = row - 1 + r;
              const cIdx = col - 1 + c;
              line.push(rows[rIdx]?.[cIdx] ?? '');
            }
            out.push(line);
          }
          return out;
        },
        setValue: (val) => {
          ensureCell(row - 1, col - 1);
          rows[row - 1][col - 1] = val;
        },
        setNumberFormat: () => {},
      };
    },
    appendRow(values) {
      rows.push([...values]);
    },
  };
}

function loadAppsScriptContext({ paymentRows, cardsRows, scriptProps = {} } = {}) {
  const paymentsSheet = createMockSheet(
    paymentRows || [
      [
        'id',
        'timestamp',
        'date',
        'amount',
        'credit_card',
        'purpose',
        'status',
        'invoice_url',
        'otp',
        'created_by',
        'requested_by',
      ],
    ]
  );

  const creditCardsSheet = createMockSheet(
    cardsRows || [
      ['card_name', 'last4', 'issuer', 'active'],
      ['HDFC Regalia Gold', '1234', 'HDFC', true],
      ['Axis Atlas', '5678', 'Axis', true],
    ]
  );

  const sentEmails = [];
  const triggers = [];
  const deletedTriggers = [];

  const mockSpreadsheet = {
    getSpreadsheetTimeZone: () => 'Asia/Kolkata',
    getSheetByName: (name) => {
      if (name === 'Payments') return paymentsSheet;
      if (name === 'CreditCards') return creditCardsSheet;
      return null;
    },
  };

  let uuidCounter = 0;
  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    RegExp,
    Error,
    isFinite,
    isNaN,
    SpreadsheetApp: {
      openById: () => mockSpreadsheet,
      getActiveSpreadsheet: () => mockSpreadsheet,
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {},
        releaseLock: () => {},
      }),
    },
    DriveApp: {
      getFolderById: () => ({
        createFile: (blob) => ({
          getId: () => 'file-123',
          getName: () => blob.getName(),
          getUrl: () => 'https://drive.google.com/file/d/file-123/view',
        }),
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(scriptProps, k) ? scriptProps[k] : null),
      }),
    },
    GmailApp: {
      sendEmail: (to, subject, body, options) => {
        sentEmails.push({ to, subject, body, options });
      },
    },
    ScriptApp: {
      getProjectTriggers: () => [...triggers],
      deleteTrigger: (t) => {
        deletedTriggers.push(t);
        const idx = triggers.indexOf(t);
        if (idx !== -1) triggers.splice(idx, 1);
      },
      newTrigger: (handlerName) => {
        const spec = { handlerName, id: `trig-${triggers.length + 1}` };
        const builder = {
          timeBased: () => builder,
          everyDays: (d) => {
            spec.days = d;
            return builder;
          },
          atHour: (h) => {
            spec.hour = h;
            return builder;
          },
          nearMinute: (m) => {
            spec.minute = m;
            return builder;
          },
          inTimezone: (tz) => {
            spec.timeZone = tz;
            return builder;
          },
          create: () => {
            const trigger = {
              ...spec,
              getHandlerFunction: () => spec.handlerName,
              getUniqueId: () => spec.id,
            };
            triggers.push(trigger);
            return trigger;
          },
        };
        return builder;
      },
    },
    Utilities: {
      getUuid: () => {
        uuidCounter += 1;
        return `0000000${uuidCounter}-0000-0000-0000-000000000000`;
      },
      base64Decode: (b64) => Buffer.from(b64, 'base64'),
      formatDate: (dateObj, _tz, fmt) => {
        if (fmt === 'yyyy-MM-dd') return '2026-12-19';
        return `${dateObj.toISOString().slice(0, 16).replace('T', ' ')}`;
      },
      newBlob: (content, contentType, name) => {
        const makeBlob = (data, type, blobName) => ({
          data,
          contentType: type,
          name: blobName,
          getName: () => blobName,
          setName: (nextName) => makeBlob(data, type, nextName),
          getAs: (targetType) => makeBlob(data, targetType, blobName),
          getContentType: () => type,
        });
        return makeBlob(content, contentType, name);
      },
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(CODE_GS, sandbox, { filename: 'Code.gs' });
  vm.runInContext(REPORT_GS, sandbox, { filename: 'DailyReport.gs' });

  return { sandbox, paymentsSheet, sentEmails, triggers, deletedTriggers };
}

test('PAYMENT_HEADERS includes requested_by at column K', () => {
  const { sandbox } = loadAppsScriptContext();
  assert.equal(sandbox.PAYMENT_HEADERS.length, 11);
  assert.equal(sandbox.PAYMENT_HEADERS[10], 'requested_by');
});

test('ensureRequestedByColumn migrates legacy 10-column sheet and is idempotent', () => {
  const legacyHeaders = [
    'id',
    'timestamp',
    'date',
    'amount',
    'credit_card',
    'purpose',
    'status',
    'invoice_url',
    'otp',
    'created_by',
  ];
  const { sandbox, paymentsSheet } = loadAppsScriptContext({ paymentRows: [legacyHeaders] });

  const first = sandbox.ensureRequestedByColumn();
  assert.equal(first.length, 11);
  assert.equal(first[10], 'requested_by');
  assert.equal(paymentsSheet.rows[0][10], 'requested_by');

  const second = sandbox.ensureRequestedByColumn();
  assert.equal(second.length, 11);
  assert.equal(paymentsSheet.rows[0].length, 11);
});

test('addPayment validates and persists requested_by; listPayments & attachInvoice keep it', () => {
  const { sandbox } = loadAppsScriptContext();
  const user = { email: 'sg@hicksindia.com' };

  assert.throws(
    () =>
      sandbox.addPayment(user, {
        date: '2026-12-19',
        amount: 5000,
        credit_card: 'HDFC Regalia Gold',
        purpose: 'Flipkart Ads Wallet',
        requested_by: '   ',
        status: 'Pending',
        otp: '012345',
      }),
    /Payment Requested By is required/
  );

  assert.throws(
    () =>
      sandbox.addPayment(user, {
        date: '2026-12-19',
        amount: 5000,
        credit_card: 'HDFC Regalia Gold',
        purpose: 'Flipkart Ads Wallet',
        requested_by: 'A'.repeat(121),
        status: 'Pending',
        otp: '',
      }),
    /max 120 characters/
  );

  const created = sandbox.addPayment(user, {
    date: '2026-12-19',
    amount: 12500.5,
    credit_card: 'HDFC Regalia Gold',
    purpose: 'Flipkart Advertisement Wallet',
    requested_by: '  Himanshu  ',
    status: 'Pending',
    otp: '048291',
  });

  assert.equal(created.requested_by, 'Himanshu');
  assert.equal(created.status, 'Pending');

  const list = sandbox.listPayments();
  assert.equal(list.length, 1);
  assert.equal(list[0].requested_by, 'Himanshu');

  const updated = sandbox.attachInvoice(user, {
    id: created.id,
    file: {
      fileName: 'inv.pdf',
      mimeType: 'application/pdf',
      base64: Buffer.from('fake-pdf').toString('base64'),
    },
  });
  assert.equal(updated.status, 'Done');
  assert.equal(updated.requested_by, 'Himanshu');
});

test('listPayments safely defaults requested_by to empty string on legacy sheets', () => {
  const { sandbox } = loadAppsScriptContext({
    paymentRows: [
      ['id', 'timestamp', 'date', 'amount', 'credit_card', 'purpose', 'status', 'invoice_url', 'otp', 'created_by'],
      ['PAY-LEGACY', '2026-12-10T10:00:00.000Z', '2026-12-10', 1000, 'Axis Atlas', 'Legacy', 'Done', '', '111111', 'sg@hicksindia.com'],
    ],
  });

  const rows = sandbox.listPayments();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].requested_by, '');
});

test('buildDailyReportData and buildDailyReportHtml compute daily + MTD summaries and fit on 1 page', () => {
  const { sandbox } = loadAppsScriptContext();
  const payments = [
    { id: 'PAY-1', date: '2026-12-19', amount: 15000, credit_card: 'HDFC Regalia Gold', purpose: 'Flipkart Ads <script>alert(1)</script>', requested_by: 'Himanshu', status: 'Pending' },
    { id: 'PAY-2', date: '2026-12-19', amount: 5000, credit_card: 'Axis Atlas', purpose: 'AWS Topup', requested_by: 'Saurabh', status: 'Done' },
    { id: 'PAY-3', date: '2026-12-05', amount: 10000, credit_card: 'HDFC Regalia Gold', purpose: 'Meta Ads', requested_by: 'Himanshu', status: 'Done' },
    { id: 'PAY-4', date: '2026-12-02', amount: 2500, credit_card: 'Axis Atlas', purpose: 'Stationery', requested_by: '', status: 'Done' },
    { id: 'PAY-OLD', date: '2026-11-30', amount: 99999, credit_card: 'Axis Atlas', purpose: 'Last Month', requested_by: 'Old', status: 'Done' },
    { id: 'PAY-FUTURE', date: '2026-12-25', amount: 88888, credit_card: 'Axis Atlas', purpose: 'Future', requested_by: 'Future', status: 'Done' },
  ];

  const data = sandbox.buildDailyReportData(payments, '2026-12-19', 'Asia/Kolkata');
  assert.equal(data.daily.count, 2);
  assert.equal(data.daily.totalAmount, 20000);
  assert.equal(data.daily.pendingCount, 1);
  assert.equal(data.daily.pendingAmount, 15000);
  assert.equal(data.daily.doneCount, 1);

  assert.equal(data.mtd.count, 4);
  assert.equal(data.mtd.totalAmount, 32500);
  assert.equal(data.mtd.byRequestedBy[0].label, 'Himanshu');
  assert.equal(data.mtd.byRequestedBy[0].amount, 25000);
  assert.ok(data.mtd.byRequestedBy.some((r) => r.label === 'Unspecified' && r.amount === 2500));

  const html = sandbox.buildDailyReportHtml(data);
  assert.match(html, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*10mm;\s*\}/);
  assert.match(html, /A\. Daily Payment Details/);
  assert.match(html, /B\. Month-to-Date \(MTD\) Summary/);
  assert.match(html, /Payment Requested By/);
  assert.match(html, /Himanshu/);
  assert.match(html, /₹32,500\.00/);
  assert.match(html, /₹20,000\.00/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);

  // High-volume day should cap visible rows with an overflow row to stay on 1 page
  const manyDaily = Array.from({ length: 18 }, (_, i) => ({
    id: `PAY-${i + 1}`,
    date: '2026-12-19',
    amount: 1000 + i,
    credit_card: 'HDFC Regalia Gold',
    purpose: `Payment ${i + 1}`,
    requested_by: 'Himanshu',
    status: i % 2 === 0 ? 'Done' : 'Pending',
  }));
  const bigHtml = sandbox.buildDailyReportHtml(
    sandbox.buildDailyReportData(manyDaily, '2026-12-19', 'Asia/Kolkata')
  );
  assert.match(bigHtml, /\+7 additional payments/);
});

test('daily report shows card last 4 digits and omits missing or ambiguous ones', () => {
  const header = ['card_name', 'last4', 'issuer', 'active'];
  const { sandbox } = loadAppsScriptContext({
    cardsRows: [
      header,
      ['Card A', 42, 'HDFC', true],
      ['Card B', '1111', 'Axis', true],
      ['Card B', '2222', 'Axis', true],
      ['Card C', '', 'Axis', true],
    ],
  });
  const payments = ['Card A', 'Card B', 'Card C'].map((credit_card, i) => ({
    id: `PAY-${i}`, date: '2026-12-19', amount: 100, credit_card, purpose: 'x', requested_by: 'y', status: 'Done',
  }));
  const html = sandbox.buildDailyReportHtml(
    sandbox.buildDailyReportData(payments, '2026-12-19', 'Asia/Kolkata', sandbox.getReportCardLast4Map())
  );
  // Once in the daily table and once in the MTD breakdown
  assert.equal(html.split('•••• 0042').length - 1, 2);
  assert.equal(html.split('••••').length - 1, 2);

  // A CreditCards sheet failure must not block the report
  sandbox.listCreditCards = () => {
    throw new Error('missing sheet');
  };
  sandbox.console = { error() {} };
  assert.equal(Object.keys(sandbox.getReportCardLast4Map()).length, 0);
});

test('sendDailyPaymentReport sends single PDF email using Script Properties config', () => {
  const { sandbox, sentEmails } = loadAppsScriptContext({
    paymentRows: [
      ['id', 'timestamp', 'date', 'amount', 'credit_card', 'purpose', 'status', 'invoice_url', 'otp', 'created_by', 'requested_by'],
      ['PAY-1', '2026-12-19T10:00:00.000Z', '2026-12-19', 15000, 'HDFC Regalia Gold', 'Flipkart Ads', 'Done', '', '123456', 'sg@hicksindia.com', 'Himanshu'],
    ],
    scriptProps: {
      REPORT_FROM: 'mis@hicksindia.com',
      REPORT_RECIPIENTS: 'yatharth@hicksindia.com, sg@hicksindia.com',
      REPORT_SCHEDULE_HOUR: '19',
      REPORT_SCHEDULE_MINUTE: '30',
      REPORT_TIMEZONE: 'Asia/Kolkata',
      REPORT_ENABLED: 'true',
    },
  });

  const result = sandbox.sendDailyPaymentReport({ reportDate: '2026-12-19' });
  assert.equal(result.sent, true);
  assert.equal(result.pdfName, 'Hicks-CC-Daily-Report-2026-12-19.pdf');
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'yatharth@hicksindia.com,sg@hicksindia.com');
  assert.equal(sentEmails[0].options.from, 'mis@hicksindia.com');
  assert.equal(sentEmails[0].options.attachments.length, 1);
  assert.equal(sentEmails[0].options.attachments[0].getContentType(), 'application/pdf');
  assert.equal(sentEmails[0].options.attachments[0].getName(), 'Hicks-CC-Daily-Report-2026-12-19.pdf');
});

test('sendDailyPaymentReport respects REPORT_ENABLED=false and rejects missing recipients', () => {
  const disabledCtx = loadAppsScriptContext({
    scriptProps: { REPORT_ENABLED: 'false', REPORT_RECIPIENTS: 'yatharth@hicksindia.com' },
  });
  const skipped = disabledCtx.sandbox.sendDailyPaymentReport();
  assert.equal(skipped.skipped, true);
  assert.equal(disabledCtx.sentEmails.length, 0);

  const missingRecipCtx = loadAppsScriptContext({ scriptProps: { REPORT_ENABLED: 'true' } });
  assert.throws(() => missingRecipCtx.sandbox.sendDailyPaymentReport(), /REPORT_RECIPIENTS/);
});

test('setupDailyReportTrigger replaces existing triggers idempotently', () => {
  const { sandbox, triggers, deletedTriggers } = loadAppsScriptContext({
    scriptProps: {
      REPORT_FROM: 'mis@hicksindia.com',
      REPORT_RECIPIENTS: 'yatharth@hicksindia.com,sg@hicksindia.com',
      REPORT_SCHEDULE_HOUR: '20',
      REPORT_SCHEDULE_MINUTE: '15',
      REPORT_TIMEZONE: 'Asia/Kolkata',
    },
  });

  sandbox.setupDailyReportTrigger();
  assert.equal(triggers.length, 1);
  assert.equal(triggers[0].hour, 20);
  assert.equal(triggers[0].minute, 15);
  assert.equal(triggers[0].timeZone, 'Asia/Kolkata');

  sandbox.setupDailyReportTrigger();
  assert.equal(triggers.length, 1);
  assert.equal(deletedTriggers.length, 1);
});

test('seed-data/Payments.csv includes requested_by column with matching row widths', () => {
  const csv = fs.readFileSync(path.join(ROOT, 'seed-data/Payments.csv'), 'utf8').trim();
  const lines = csv.split(/\r?\n/);
  const headers = lines[0].split(',');
  assert.ok(headers.includes('requested_by'));
  for (let i = 1; i < lines.length; i++) {
    assert.equal(lines[i].split(',').length, headers.length, `Row ${i + 1} column mismatch`);
  }
});
