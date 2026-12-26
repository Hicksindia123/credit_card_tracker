/**
 * Hicks India — Automated Daily Credit Card Payment Report (Google Apps Script)
 *
 * Generates a single-page A4 PDF summarizing:
 *   (a) All payments recorded on the report date (with totals and requested_by)
 *   (b) Month-to-date (MTD) summary with totals and breakdowns by requested_by & credit card
 *
 * Transport & Scheduling:
 * - Uses Apps Script's native time-driven trigger (ScriptApp) and GmailApp.sendEmail().
 * - Google Apps Script does not support raw TCP/SMTP sockets; email auth is handled
 *   via Google Workspace OAuth scopes (gmail.send). For a custom "From" address such as
 *   mis@hicksindia.com, add and verify it under Gmail -> Settings -> Accounts ->
 *   "Send mail as" for the account deploying this script (or deploy from that account).
 *
 * Configuration (Apps Script -> Project Settings -> Script Properties):
 * - REPORT_FROM            Sender address (e.g. mis@hicksindia.com)
 * - REPORT_RECIPIENTS      Comma-separated recipients (e.g. yatharth@hicksindia.com,sg@hicksindia.com)
 * - REPORT_SCHEDULE_HOUR   24-hour clock hour in REPORT_TIMEZONE (default: 19)
 * - REPORT_SCHEDULE_MINUTE Minute near which to run (default: 0; Apps Script runs within +/-15 min)
 * - REPORT_TIMEZONE        IANA timezone (default: Asia/Kolkata)
 * - REPORT_ENABLED         'true' or 'false' (default: true)
 */

var REPORT_DEFAULTS = {
  TIMEZONE: 'Asia/Kolkata',
  SCHEDULE_HOUR: 19,
  SCHEDULE_MINUTE: 0,
  MAX_DAILY_ROWS: 12,
  MAX_MTD_BREAKDOWN_ROWS: 9,
  REPORT_HANDLER_NAME: 'sendDailyPaymentReport',
};

/**
 * Reads daily report settings from Script Properties (no secrets or recipients hardcoded).
 */
function getReportConfig() {
  var props = PropertiesService.getScriptProperties();

  var enabledRaw = String(props.getProperty('REPORT_ENABLED') || 'true').trim().toLowerCase();
  var enabled = enabledRaw !== 'false' && enabledRaw !== '0' && enabledRaw !== 'no';

  var from = String(props.getProperty('REPORT_FROM') || '').trim();

  var recipientsRaw = String(props.getProperty('REPORT_RECIPIENTS') || '').trim();
  var recipients = recipientsRaw
    ? recipientsRaw
        .split(',')
        .map(function (r) {
          return r.trim();
        })
        .filter(Boolean)
    : [];

  var hourProp = props.getProperty('REPORT_SCHEDULE_HOUR');
  var parsedHour = hourProp === null || hourProp === '' ? NaN : Number(hourProp);
  var scheduleHour =
    isFinite(parsedHour) && parsedHour >= 0 && parsedHour <= 23
      ? Math.floor(parsedHour)
      : REPORT_DEFAULTS.SCHEDULE_HOUR;

  var minProp = props.getProperty('REPORT_SCHEDULE_MINUTE');
  var parsedMin = minProp === null || minProp === '' ? NaN : Number(minProp);
  var scheduleMinute =
    isFinite(parsedMin) && parsedMin >= 0 && parsedMin <= 59
      ? Math.floor(parsedMin)
      : REPORT_DEFAULTS.SCHEDULE_MINUTE;

  var timeZone = String(props.getProperty('REPORT_TIMEZONE') || '').trim() || REPORT_DEFAULTS.TIMEZONE;

  return {
    enabled: enabled,
    from: from,
    recipients: recipients,
    scheduleHour: scheduleHour,
    scheduleMinute: scheduleMinute,
    timeZone: timeZone,
  };
}

/**
 * Installs (or replaces) the daily time-driven trigger for sendDailyPaymentReport().
 * Idempotent: removes any existing trigger for the same handler first.
 */
function setupDailyReportTrigger() {
  var config = getReportConfig();
  if (!config.recipients.length) {
    throw new Error(
      'Missing Script Property REPORT_RECIPIENTS. Set it before installing the daily trigger.'
    );
  }

  removeDailyReportTrigger();

  var trigger = ScriptApp.newTrigger(REPORT_DEFAULTS.REPORT_HANDLER_NAME)
    .timeBased()
    .everyDays(1)
    .atHour(config.scheduleHour)
    .nearMinute(config.scheduleMinute)
    .inTimezone(config.timeZone)
    .create();

  return {
    triggerId: trigger.getUniqueId(),
    handler: REPORT_DEFAULTS.REPORT_HANDLER_NAME,
    scheduleHour: config.scheduleHour,
    scheduleMinute: config.scheduleMinute,
    timeZone: config.timeZone,
    recipients: config.recipients,
    from: config.from,
  };
}

/**
 * Removes all existing time-driven triggers for sendDailyPaymentReport().
 */
function removeDailyReportTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === REPORT_DEFAULTS.REPORT_HANDLER_NAME) {
      ScriptApp.deleteTrigger(triggers[i]);
      removed += 1;
    }
  }
  return { removed: removed };
}

/**
 * Trigger entry point: compiles the single-page daily + MTD PDF report and emails it.
 * Optional arg `{ reportDate: 'YYYY-MM-DD' }` for manual backfills/testing.
 */
function sendDailyPaymentReport(options) {
  var config = getReportConfig();
  if (!config.enabled) {
    return { skipped: true, reason: 'REPORT_ENABLED is false' };
  }

  if (!config.recipients.length) {
    throw new Error(
      'REPORT_RECIPIENTS Script Property is not configured. Add comma-separated emails in Project Settings -> Script Properties.'
    );
  }

  var opts = options && typeof options === 'object' ? options : {};
  var reportDateStr =
    typeof opts.reportDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.reportDate.trim())
      ? opts.reportDate.trim()
      : getTodayInTimeZone(config.timeZone);

  var payments = listPayments();
  var reportData = buildDailyReportData(payments, reportDateStr, config.timeZone, getReportCardLast4Map());
  var pdfBlob = generateDailyReportPdfFromData(reportData);

  var subject =
    'Hicks India — Credit Card Payments Report (' +
    formatReportDate(reportData.reportDate) +
    ')';

  var textBody = buildPlainTextReportSummary(reportData);
  var htmlEmailBody = buildEmailHtmlBody(reportData);

  var mailOptions = {
    attachments: [pdfBlob],
    htmlBody: htmlEmailBody,
    name: 'Hicks India MIS',
  };

  if (config.from) {
    mailOptions.from = config.from;
  }

  GmailApp.sendEmail(config.recipients.join(','), subject, textBody, mailOptions);

  return {
    sent: true,
    reportDate: reportData.reportDate,
    from: config.from || '(default account)',
    recipients: config.recipients,
    dailyCount: reportData.daily.count,
    dailyTotal: reportData.daily.totalAmount,
    mtdCount: reportData.mtd.count,
    mtdTotal: reportData.mtd.totalAmount,
    pdfName: pdfBlob.getName(),
  };
}

/**
 * Helper for manual previewing in Apps Script editor without sending email.
 */
function previewDailyReportHtml(reportDateStr) {
  var config = getReportConfig();
  var targetDate =
    typeof reportDateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(reportDateStr.trim())
      ? reportDateStr.trim()
      : getTodayInTimeZone(config.timeZone);
  var payments = listPayments();
  var data = buildDailyReportData(payments, targetDate, config.timeZone, getReportCardLast4Map());
  return buildDailyReportHtml(data);
}

/**
 * Maps card name -> last 4 digits for active cards. Names shared by cards with different
 * digits are left out rather than showing the wrong number.
 */
function buildCardLast4Map(cards) {
  var map = Object.create(null);
  var ambiguous = [];
  for (var i = 0; i < cards.length; i++) {
    var name = cards[i].card_name;
    var last4 = cards[i].last4;
    if (!last4) continue;
    if (map[name] && map[name] !== last4) ambiguous.push(name);
    map[name] = last4;
  }
  for (var j = 0; j < ambiguous.length; j++) {
    delete map[ambiguous[j]];
  }
  return map;
}

/**
 * Card digits are optional detail, so a CreditCards sheet problem must not block the report.
 */
function getReportCardLast4Map() {
  try {
    return buildCardLast4Map(listCreditCards());
  } catch (err) {
    console.error('Daily report: could not load card last 4 digits. ' + err);
    return Object.create(null);
  }
}

function renderCardCell(cardName, last4) {
  return (
    escapeHtml(truncateText(cardName || '—', 22)) +
    (last4 ? ' <span class="card-digits">•••• ' + escapeHtml(last4) + '</span>' : '')
  );
}

/**
 * Pure aggregation function: computes daily and MTD metrics and breakdowns.
 * Optional last4ByCard (card name -> last 4 digits) adds the digits next to card names.
 */
function buildDailyReportData(payments, reportDateStr, timeZone, last4ByCard) {
  var cardDigits = last4ByCard || Object.create(null);
  var safePayments = Array.isArray(payments) ? payments : [];
  var monthPrefix = reportDateStr.slice(0, 7);
  var mtdStartDate = monthPrefix + '-01';

  var dailyPayments = [];
  var mtdPayments = [];

  for (var i = 0; i < safePayments.length; i++) {
    var p = safePayments[i];
    if (!p || !p.date) continue;
    var pDate = String(p.date).slice(0, 10);
    if (pDate === reportDateStr) {
      dailyPayments.push(p);
    }
    if (pDate >= mtdStartDate && pDate <= reportDateStr) {
      mtdPayments.push(p);
    }
  }

  // Sort daily payments largest first for executive readability
  dailyPayments.sort(function (a, b) {
    var diff = (Number(b.amount) || 0) - (Number(a.amount) || 0);
    if (diff !== 0) return diff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  var dailyTotals = summarizePayments(dailyPayments);
  var mtdTotals = summarizePayments(mtdPayments);
  var mtdByCard = groupPaymentsByField(mtdPayments, 'credit_card', 'Unknown Card', mtdTotals.totalAmount);
  mtdByCard.forEach(function (row) {
    row.last4 = cardDigits[row.label] || '';
  });

  return {
    reportDate: reportDateStr,
    mtdStartDate: mtdStartDate,
    monthPrefix: monthPrefix,
    last4ByCard: cardDigits,
    timeZone: timeZone || REPORT_DEFAULTS.TIMEZONE,
    generatedAt: formatGeneratedAt(new Date(), timeZone || REPORT_DEFAULTS.TIMEZONE),
    daily: {
      payments: dailyPayments,
      count: dailyTotals.count,
      totalAmount: dailyTotals.totalAmount,
      doneCount: dailyTotals.doneCount,
      doneAmount: dailyTotals.doneAmount,
      pendingCount: dailyTotals.pendingCount,
      pendingAmount: dailyTotals.pendingAmount,
      byRequestedBy: groupPaymentsByField(dailyPayments, 'requested_by', 'Unspecified', dailyTotals.totalAmount),
    },
    mtd: {
      count: mtdTotals.count,
      totalAmount: mtdTotals.totalAmount,
      doneCount: mtdTotals.doneCount,
      doneAmount: mtdTotals.doneAmount,
      pendingCount: mtdTotals.pendingCount,
      pendingAmount: mtdTotals.pendingAmount,
      byRequestedBy: groupPaymentsByField(mtdPayments, 'requested_by', 'Unspecified', mtdTotals.totalAmount),
      byCard: mtdByCard,
    },
  };
}

function summarizePayments(list) {
  var totalAmount = 0;
  var doneCount = 0;
  var doneAmount = 0;
  var pendingCount = 0;
  var pendingAmount = 0;

  for (var i = 0; i < list.length; i++) {
    var amt = Number(list[i].amount) || 0;
    totalAmount += amt;
    if (String(list[i].status || '').trim().toLowerCase() === 'done') {
      doneCount += 1;
      doneAmount += amt;
    } else {
      pendingCount += 1;
      pendingAmount += amt;
    }
  }

  return {
    count: list.length,
    totalAmount: roundMoney(totalAmount),
    doneCount: doneCount,
    doneAmount: roundMoney(doneAmount),
    pendingCount: pendingCount,
    pendingAmount: roundMoney(pendingAmount),
  };
}

function groupPaymentsByField(list, fieldName, fallbackLabel, grandTotal) {
  var map = {};
  for (var i = 0; i < list.length; i++) {
    var p = list[i];
    var raw = p && p[fieldName] != null ? String(p[fieldName]).trim() : '';
    var key = raw || fallbackLabel;
    if (!map[key]) {
      map[key] = {
        label: key,
        count: 0,
        pendingCount: 0,
        amount: 0,
      };
    }
    map[key].count += 1;
    map[key].amount += Number(p.amount) || 0;
    if (String(p.status || '').trim().toLowerCase() !== 'done') {
      map[key].pendingCount += 1;
    }
  }

  var rows = Object.keys(map).map(function (k) {
    var item = map[k];
    var rounded = roundMoney(item.amount);
    return {
      label: item.label,
      count: item.count,
      pendingCount: item.pendingCount,
      amount: rounded,
      sharePct: grandTotal > 0 ? Math.round((rounded / grandTotal) * 1000) / 10 : 0,
    };
  });

  rows.sort(function (a, b) {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return a.label.localeCompare(b.label);
  });

  return rows;
}

/**
 * Generates a single-page PDF Blob from aggregated report data.
 */
function generateDailyReportPdfFromData(reportData) {
  var html = buildDailyReportHtml(reportData);
  var fileName = 'Hicks-CC-Daily-Report-' + reportData.reportDate + '.pdf';
  var htmlBlob = Utilities.newBlob(html, 'text/html', 'daily-report.html');
  return htmlBlob.getAs('application/pdf').setName(fileName);
}

/**
 * Convenience helper to generate a PDF Blob directly from a payments array and date.
 */
function generateDailyReportPdf(payments, reportDateStr, timeZone) {
  var data = buildDailyReportData(payments, reportDateStr, timeZone, getReportCardLast4Map());
  return generateDailyReportPdfFromData(data);
}

/**
 * Renders the single-page A4 HTML template for PDF conversion.
 * Automatically caps row counts with an overflow summary row so the output
 * always fits on exactly one page even on high-volume days.
 */
function buildDailyReportHtml(data) {
  var dailyRows = data.daily.payments;
  var maxDaily = REPORT_DEFAULTS.MAX_DAILY_ROWS;
  var visibleDaily = dailyRows;
  var overflowDaily = null;

  if (dailyRows.length > maxDaily) {
    var keepCount = maxDaily - 1;
    visibleDaily = dailyRows.slice(0, keepCount);
    var rest = dailyRows.slice(keepCount);
    var restSummary = summarizePayments(rest);
    overflowDaily = {
      count: restSummary.count,
      pendingCount: restSummary.pendingCount,
      amount: restSummary.totalAmount,
    };
  }

  var dailyTableBodyHtml = '';
  if (dailyRows.length === 0) {
    dailyTableBodyHtml =
      '<tr><td colspan="7" class="empty-cell">No credit card payments recorded on ' +
      escapeHtml(formatReportDate(data.reportDate)) +
      '.</td></tr>';
  } else {
    for (var i = 0; i < visibleDaily.length; i++) {
      var p = visibleDaily[i];
      var isDone = String(p.status || '').trim().toLowerCase() === 'done';
      var requestedBy = String(p.requested_by || '').trim() || 'Unspecified';
      dailyTableBodyHtml +=
        '<tr>' +
        '<td class="col-idx">' + (i + 1) + '</td>' +
        '<td class="mono">' + escapeHtml(p.id || '—') + '</td>' +
        '<td>' + renderCardCell(p.credit_card, data.last4ByCard[p.credit_card]) + '</td>' +
        '<td>' + escapeHtml(truncateText(p.purpose || '—', 38)) + '</td>' +
        '<td>' + escapeHtml(truncateText(requestedBy, 20)) + '</td>' +
        '<td class="col-status"><span class="badge ' + (isDone ? 'badge-done' : 'badge-pending') + '">' +
        (isDone ? 'Done' : 'Pending') +
        '</span></td>' +
        '<td class="num">' + escapeHtml(formatInrReport(p.amount)) + '</td>' +
        '</tr>';
    }

    if (overflowDaily) {
      dailyTableBodyHtml +=
        '<tr class="overflow-row">' +
        '<td class="col-idx">…</td>' +
        '<td colspan="4">+' + overflowDaily.count + ' additional payment' +
        (overflowDaily.count === 1 ? '' : 's') +
        ' (omitted to fit single page' +
        (overflowDaily.pendingCount > 0 ? ', ' + overflowDaily.pendingCount + ' pending' : '') +
        ')</td>' +
        '<td class="col-status">—</td>' +
        '<td class="num">' + escapeHtml(formatInrReport(overflowDaily.amount)) + '</td>' +
        '</tr>';
    }
  }

  var mtdReqHtml = renderBreakdownTableRows(
    data.mtd.byRequestedBy,
    REPORT_DEFAULTS.MAX_MTD_BREAKDOWN_ROWS,
    data.mtd.totalAmount,
    'No MTD payments recorded yet.'
  );

  var mtdCardHtml = renderBreakdownTableRows(
    data.mtd.byCard,
    REPORT_DEFAULTS.MAX_MTD_BREAKDOWN_ROWS,
    data.mtd.totalAmount,
    'No MTD payments recorded yet.'
  );

  var fontSizePx = dailyRows.length >= 10 ? 8.2 : 8.8;
  var cellPad = dailyRows.length >= 10 ? '3.5px 5px' : '4.5px 6px';

  return (
    '<!DOCTYPE html>' +
    '<html lang="en">' +
    '<head>' +
    '<meta charset="UTF-8">' +
    '<title>Hicks India Daily Credit Card Report - ' + escapeHtml(data.reportDate) + '</title>' +
    '<style>' +
    '@page { size: A4 portrait; margin: 10mm; }' +
    '* { box-sizing: border-box; margin: 0; padding: 0; }' +
    'body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #ffffff; font-size: ' + fontSizePx + 'pt; line-height: 1.3; }' +
    '.page { width: 100%; }' +
    '.header { background: #1e293b; color: #ffffff; padding: 11px 14px; border-radius: 6px; margin-bottom: 10px; }' +
    '.header-table { width: 100%; border-collapse: collapse; }' +
    '.brand-title { font-size: 13pt; font-weight: bold; letter-spacing: -0.2px; }' +
    '.brand-sub { font-size: 7.8pt; color: #cbd5e1; margin-top: 2px; }' +
    '.meta-right { text-align: right; font-size: 7.6pt; color: #e2e8f0; vertical-align: middle; }' +
    '.meta-date { font-size: 10pt; font-weight: bold; color: #ffffff; }' +
    '.kpi-table { width: 100%; border-collapse: separate; border-spacing: 6px 0; margin: 0 -6px 10px -6px; }' +
    '.kpi-card { width: 25%; border: 1px solid #e2e8f0; border-radius: 6px; padding: 7px 9px; background: #f8fafc; vertical-align: top; }' +
    '.kpi-card.accent { border-top: 3px solid #4f46e5; }' +
    '.kpi-card.warn { border-top: 3px solid #f59e0b; }' +
    '.kpi-card.good { border-top: 3px solid #0ea5e9; }' +
    '.kpi-label { font-size: 6.7pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.4px; color: #64748b; }' +
    '.kpi-val { font-size: 11.5pt; font-weight: bold; color: #0f172a; margin-top: 2px; }' +
    '.kpi-sub { font-size: 6.9pt; color: #475569; margin-top: 1px; }' +
    '.section { margin-bottom: 10px; }' +
    '.section-title { font-size: 8.8pt; font-weight: bold; color: #1e293b; border-left: 3px solid #4f46e5; padding-left: 6px; margin-bottom: 5px; }' +
    '.section-sub { font-weight: normal; font-size: 7.4pt; color: #64748b; }' +
    'table.data { width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; }' +
    'table.data th { background: #f1f5f9; color: #334155; font-size: 6.9pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.3px; text-align: left; padding: 4.5px 5px; border-bottom: 1px solid #cbd5e1; }' +
    'table.data td { padding: ' + cellPad + '; border-bottom: 1px solid #e2e8f0; vertical-align: middle; font-size: 7.5pt; }' +
    'table.data tr:nth-child(even) td { background: #f8fafc; }' +
    'table.data tr.total-row td { background: #eef2ff; font-weight: bold; color: #1e1b4b; border-top: 1.5px solid #4f46e5; border-bottom: none; padding: 4.5px 5px; }' +
    'table.data tr.overflow-row td { background: #fffbeb; color: #92400e; font-style: italic; }' +
    '.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }' +
    '.mono { font-family: "Courier New", monospace; font-size: 7pt; color: #475569; white-space: nowrap; }' +
    '.card-digits { color: #64748b; font-size: 6.8pt; white-space: nowrap; }' +
    '.col-idx { width: 18px; text-align: center; color: #64748b; }' +
    '.col-status { text-align: center; width: 46px; }' +
    '.badge { display: inline-block; padding: 1px 5px; border-radius: 8px; font-size: 6.6pt; font-weight: bold; }' +
    '.badge-done { background: #dcfce7; color: #166534; }' +
    '.badge-pending { background: #fef3c7; color: #92400e; }' +
    '.empty-cell { text-align: center; color: #64748b; font-style: italic; padding: 10px; }' +
    '.split-table { width: 100%; border-collapse: separate; border-spacing: 8px 0; margin: 0 -8px; }' +
    '.split-col { width: 50%; vertical-align: top; }' +
    '.sub-heading { font-size: 7.6pt; font-weight: bold; color: #334155; margin-bottom: 3px; }' +
    '.mtd-bar { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; padding: 5px 8px; margin-bottom: 6px; font-size: 7.4pt; color: #334155; }' +
    '.footer { margin-top: 8px; padding-top: 5px; border-top: 1px solid #e2e8f0; font-size: 6.7pt; color: #64748b; }' +
    '.footer-table { width: 100%; border-collapse: collapse; }' +
    '</style>' +
    '</head>' +
    '<body>' +
    '<div class="page">' +
    // Header
    '<div class="header">' +
    '<table class="header-table"><tr>' +
    '<td>' +
    '<div class="brand-title">Hicks India — Daily Credit Card Payments Report</div>' +
    '<div class="brand-sub">Automated End-of-Day Summary &amp; Month-to-Date (MTD) Breakdown</div>' +
    '</td>' +
    '<td class="meta-right">' +
    '<div class="meta-date">' + escapeHtml(formatReportDate(data.reportDate)) + '</div>' +
    '<div>MTD Window: ' + escapeHtml(formatReportDate(data.mtdStartDate)) + ' – ' + escapeHtml(formatReportDate(data.reportDate)) + '</div>' +
    '</td>' +
    '</tr></table>' +
    '</div>' +
    // KPI Strip
    '<table class="kpi-table"><tr>' +
    '<td class="kpi-card accent">' +
    '<div class="kpi-label">Today\'s Spend</div>' +
    '<div class="kpi-val">' + escapeHtml(formatInrReport(data.daily.totalAmount)) + '</div>' +
    '<div class="kpi-sub">' + data.daily.count + ' txn' + (data.daily.count === 1 ? '' : 's') + ' · ' + data.daily.doneCount + ' done</div>' +
    '</td>' +
    '<td class="kpi-card warn">' +
    '<div class="kpi-label">Today Pending Invoices</div>' +
    '<div class="kpi-val">' + data.daily.pendingCount + '</div>' +
    '<div class="kpi-sub">' + escapeHtml(formatInrReport(data.daily.pendingAmount)) + ' awaiting invoice</div>' +
    '</td>' +
    '<td class="kpi-card good">' +
    '<div class="kpi-label">MTD Total Spend</div>' +
    '<div class="kpi-val">' + escapeHtml(formatInrReport(data.mtd.totalAmount)) + '</div>' +
    '<div class="kpi-sub">' + data.mtd.count + ' txn' + (data.mtd.count === 1 ? '' : 's') + ' · ' + data.mtd.doneCount + ' done</div>' +
    '</td>' +
    '<td class="kpi-card warn">' +
    '<div class="kpi-label">MTD Pending Invoices</div>' +
    '<div class="kpi-val">' + data.mtd.pendingCount + '</div>' +
    '<div class="kpi-sub">' + escapeHtml(formatInrReport(data.mtd.pendingAmount)) + ' awaiting invoice</div>' +
    '</td>' +
    '</tr></table>' +
    // Section A: Daily Payment Details
    '<div class="section">' +
    '<div class="section-title">A. Daily Payment Details <span class="section-sub">(' + escapeHtml(formatReportDate(data.reportDate)) + ')</span></div>' +
    '<table class="data">' +
    '<thead><tr>' +
    '<th class="col-idx">#</th>' +
    '<th>ID</th>' +
    '<th>Credit Card</th>' +
    '<th>Purpose / Merchant</th>' +
    '<th>Payment Requested By</th>' +
    '<th class="col-status">Status</th>' +
    '<th class="num">Amount (INR)</th>' +
    '</tr></thead>' +
    '<tbody>' +
    dailyTableBodyHtml +
    '<tr class="total-row">' +
    '<td colspan="6">Daily Total (' + data.daily.count + ' payment' + (data.daily.count === 1 ? '' : 's') +
    ' · Done: ' + escapeHtml(formatInrReport(data.daily.doneAmount)) +
    ' · Pending: ' + escapeHtml(formatInrReport(data.daily.pendingAmount)) + ')</td>' +
    '<td class="num">' + escapeHtml(formatInrReport(data.daily.totalAmount)) + '</td>' +
    '</tr>' +
    '</tbody></table>' +
    '</div>' +
    // Section B: MTD Summary
    '<div class="section">' +
    '<div class="section-title">B. Month-to-Date (MTD) Summary <span class="section-sub">(' + escapeHtml(formatReportDate(data.mtdStartDate)) + ' – ' + escapeHtml(formatReportDate(data.reportDate)) + ')</span></div>' +
    '<div class="mtd-bar">' +
    '<strong>Total MTD:</strong> ' + escapeHtml(formatInrReport(data.mtd.totalAmount)) +
    ' &nbsp;|&nbsp; <strong>Transactions:</strong> ' + data.mtd.count +
    ' &nbsp;|&nbsp; <strong>Invoices Done:</strong> ' + data.mtd.doneCount + ' (' + escapeHtml(formatInrReport(data.mtd.doneAmount)) + ')' +
    ' &nbsp;|&nbsp; <strong>Pending:</strong> ' + data.mtd.pendingCount + ' (' + escapeHtml(formatInrReport(data.mtd.pendingAmount)) + ')' +
    '</div>' +
    '<table class="split-table"><tr>' +
    // Left: By Payment Requested By
    '<td class="split-col">' +
    '<div class="sub-heading">By Payment Requested By</div>' +
    '<table class="data">' +
    '<thead><tr>' +
    '<th>Requested By</th>' +
    '<th class="num">Txns</th>' +
    '<th class="num">Pend.</th>' +
    '<th class="num">MTD Spend</th>' +
    '<th class="num">%</th>' +
    '</tr></thead>' +
    '<tbody>' +
    mtdReqHtml +
    '<tr class="total-row">' +
    '<td>Total</td>' +
    '<td class="num">' + data.mtd.count + '</td>' +
    '<td class="num">' + data.mtd.pendingCount + '</td>' +
    '<td class="num">' + escapeHtml(formatInrReport(data.mtd.totalAmount)) + '</td>' +
    '<td class="num">' + (data.mtd.totalAmount > 0 ? '100%' : '—') + '</td>' +
    '</tr>' +
    '</tbody></table>' +
    '</td>' +
    // Right: By Credit Card
    '<td class="split-col">' +
    '<div class="sub-heading">By Credit Card</div>' +
    '<table class="data">' +
    '<thead><tr>' +
    '<th>Credit Card</th>' +
    '<th class="num">Txns</th>' +
    '<th class="num">Pend.</th>' +
    '<th class="num">MTD Spend</th>' +
    '<th class="num">%</th>' +
    '</tr></thead>' +
    '<tbody>' +
    mtdCardHtml +
    '<tr class="total-row">' +
    '<td>Total</td>' +
    '<td class="num">' + data.mtd.count + '</td>' +
    '<td class="num">' + data.mtd.pendingCount + '</td>' +
    '<td class="num">' + escapeHtml(formatInrReport(data.mtd.totalAmount)) + '</td>' +
    '<td class="num">' + (data.mtd.totalAmount > 0 ? '100%' : '—') + '</td>' +
    '</tr>' +
    '</tbody></table>' +
    '</td>' +
    '</tr></table>' +
    '</div>' +
    // Footer
    '<div class="footer">' +
    '<table class="footer-table"><tr>' +
    '<td>Hicks India · CardPay Tracker Automated MIS Report · Confidential Internal Document</td>' +
    '<td style="text-align:right;">Generated: ' + escapeHtml(data.generatedAt) + '</td>' +
    '</tr></table>' +
    '</div>' +
    '</div>' +
    '</body>' +
    '</html>'
  );
}

function renderBreakdownTableRows(rows, maxRows, grandTotal, emptyMessage) {
  if (!rows || rows.length === 0) {
    return '<tr><td colspan="5" class="empty-cell">' + escapeHtml(emptyMessage) + '</td></tr>';
  }

  var visible = rows;
  var others = null;

  if (rows.length > maxRows) {
    var keep = maxRows - 1;
    visible = rows.slice(0, keep);
    var rest = rows.slice(keep);
    var restCount = 0;
    var restPending = 0;
    var restAmt = 0;
    for (var r = 0; r < rest.length; r++) {
      restCount += rest[r].count;
      restPending += rest[r].pendingCount;
      restAmt += rest[r].amount;
    }
    restAmt = roundMoney(restAmt);
    others = {
      label: 'Others (' + rest.length + ')',
      count: restCount,
      pendingCount: restPending,
      amount: restAmt,
      sharePct: grandTotal > 0 ? Math.round((restAmt / grandTotal) * 1000) / 10 : 0,
    };
  }

  var html = '';
  for (var i = 0; i < visible.length; i++) {
    var item = visible[i];
    html +=
      '<tr>' +
      '<td>' + renderCardCell(item.label, item.last4) + '</td>' +
      '<td class="num">' + item.count + '</td>' +
      '<td class="num">' + item.pendingCount + '</td>' +
      '<td class="num">' + escapeHtml(formatInrReport(item.amount)) + '</td>' +
      '<td class="num">' + item.sharePct.toFixed(1) + '%</td>' +
      '</tr>';
  }

  if (others) {
    html +=
      '<tr class="overflow-row">' +
      '<td>' + escapeHtml(others.label) + '</td>' +
      '<td class="num">' + others.count + '</td>' +
      '<td class="num">' + others.pendingCount + '</td>' +
      '<td class="num">' + escapeHtml(formatInrReport(others.amount)) + '</td>' +
      '<td class="num">' + others.sharePct.toFixed(1) + '%</td>' +
      '</tr>';
  }

  return html;
}

function buildPlainTextReportSummary(data) {
  return [
    'Hicks India — Daily Credit Card Payments Report (' + formatReportDate(data.reportDate) + ')',
    '',
    'Today (' + data.reportDate + '): ' + formatInrReport(data.daily.totalAmount) +
      ' across ' + data.daily.count + ' payment(s) (' + data.daily.pendingCount + ' pending invoice).',
    'MTD (' + data.mtdStartDate + ' to ' + data.reportDate + '): ' + formatInrReport(data.mtd.totalAmount) +
      ' across ' + data.mtd.count + ' payment(s) (' + data.mtd.pendingCount + ' pending invoice).',
    '',
    'Please find the single-page PDF summary attached.',
    '',
    '— Hicks India MIS',
  ].join('\n');
}

function buildEmailHtmlBody(data) {
  return (
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:13px;line-height:1.5;">' +
    '<p style="margin:0 0 8px 0;"><strong>Hicks India — Daily Credit Card Payments Report</strong> (' +
    escapeHtml(formatReportDate(data.reportDate)) + ')</p>' +
    '<table style="border-collapse:collapse;margin:8px 0 12px 0;font-size:12px;">' +
    '<tr><td style="padding:4px 12px 4px 0;color:#475569;">Today\'s Total:</td>' +
    '<td style="padding:4px 0;"><strong>' + escapeHtml(formatInrReport(data.daily.totalAmount)) + '</strong> (' +
    data.daily.count + ' txn' + (data.daily.count === 1 ? '' : 's') + ', ' + data.daily.pendingCount + ' pending)</td></tr>' +
    '<tr><td style="padding:4px 12px 4px 0;color:#475569;">MTD Total:</td>' +
    '<td style="padding:4px 0;"><strong>' + escapeHtml(formatInrReport(data.mtd.totalAmount)) + '</strong> (' +
    data.mtd.count + ' txn' + (data.mtd.count === 1 ? '' : 's') + ', ' + data.mtd.pendingCount + ' pending)</td></tr>' +
    '</table>' +
    '<p style="margin:0;color:#475569;">The detailed single-page PDF report (including the <em>Payment Requested By</em> breakdown) is attached.</p>' +
    '<p style="margin:12px 0 0 0;color:#64748b;font-size:11px;">— Hicks India MIS (CardPay Tracker)</p>' +
    '</div>'
  );
}

/* ==================== REPORT HELPERS ==================== */

function getTodayInTimeZone(timeZone) {
  return Utilities.formatDate(new Date(), timeZone || REPORT_DEFAULTS.TIMEZONE, 'yyyy-MM-dd');
}

function formatGeneratedAt(dateObj, timeZone) {
  var tz = timeZone || REPORT_DEFAULTS.TIMEZONE;
  return Utilities.formatDate(dateObj, tz, 'dd MMM yyyy, HH:mm') + ' (' + tz + ')';
}

function formatReportDate(yyyyMmDd) {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return String(yyyyMmDd || '—');
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var parts = yyyyMmDd.split('-');
  var monthIdx = Number(parts[1]) - 1;
  return parts[2] + ' ' + (months[monthIdx] || parts[1]) + ' ' + parts[0];
}

function formatInrReport(value) {
  var num = Number(value);
  if (!isFinite(num)) num = 0;
  var negative = num < 0;
  var absStr = Math.abs(num).toFixed(2);
  var split = absStr.split('.');
  var intPart = split[0];
  var decPart = split[1];

  var formattedInt = intPart;
  if (intPart.length > 3) {
    var lastThree = intPart.slice(-3);
    var rest = intPart.slice(0, -3);
    rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = rest + ',' + lastThree;
  }

  return (negative ? '-₹' : '₹') + formattedInt + '.' + decPart;
}

function roundMoney(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

function truncateText(str, maxLen) {
  var s = String(str || '');
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(1, maxLen - 1)) + '…';
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
