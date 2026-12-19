/**
 * Hicks India — Credit Card Payment Tracker Backend (Google Apps Script)
 *
 * Bind this script to your Google Sheet (Extensions -> Apps Script).
 * Replace the two <<REPLACE_ME>> values below before deploying as a Web App.
 *
 * Security notes:
 * - Every request (except health check) MUST include a valid Google ID token (JWT).
 * - verifyIdToken() verifies the JWT signature via Google's tokeninfo endpoint,
 *   checks audience (aud), issuer (iss), expiration (exp), email_verified,
 *   and re-checks the email against the "Allowlist" sheet tab on EVERY call.
 * - created_by is always taken from the verified token email, never from client input.
 * - Note on CORS & HTTP status codes: Google Apps Script ContentService always wraps
 *   responses in HTTP 200 and does not support custom headers or OPTIONS preflight.
 *   Therefore the frontend sends POST requests with Content-Type: text/plain;charset=utf-8
 *   (a CORS-safelisted request that needs no preflight) and inspects `response.status`
 *   (which is 403 on auth/allowlist failure).
 */

var CONFIG = {
  // Google Sheet ID (from https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit)
  SPREADSHEET_ID: '1enyPw717pN0g3ZHSuHZ6St7NGE7iJZ8RuUW92moLDYs',

  // 1. Paste your Google OAuth 2.0 Web Client ID from GCP Console
  //    Example: '1234567890-abcdefg.apps.googleusercontent.com'
  GOOGLE_CLIENT_ID: '192631701899-18524cjion4qq8kc7bnlfl46mo0b5nnk.apps.googleusercontent.com',

  // 2. Paste the Google Drive Folder ID where invoices should be stored
  //    (From the folder URL: https://drive.google.com/drive/folders/<FOLDER_ID>)
  INVOICE_FOLDER_ID: '1II_mBkqB66u4cAQy3Yvfwq0mvUhQccW_',

  SHEET_NAMES: {
    PAYMENTS: 'Payments',
    CREDIT_CARDS: 'CreditCards',
    ALLOWLIST: 'Allowlist',
  },

  ALLOWED_MIME_TYPES: [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
  ],

  MAX_FILE_BYTES: 10 * 1024 * 1024, // 10 MB
  TOKEN_CACHE_TTL_SECONDS: 60,
};

var PAYMENT_HEADERS = [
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
];

/**
 * Handles HTTP GET requests.
 * Supports:
 * - ?action=health (public liveness check, returns no sensitive data)
 * - ?action=listPayments&idToken=...
 * - ?action=listCreditCards&idToken=...
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = params.action || 'health';

    if (action === 'health') {
      return jsonResponse({
        ok: true,
        status: 200,
        message: 'Hicks India Credit Card Payment Tracker API is running.',
        timestamp: new Date().toISOString(),
      });
    }

    var idToken = params.idToken || '';
    var user;
    try {
      user = verifyIdToken(idToken);
    } catch (authErr) {
      return jsonResponse({
        ok: false,
        status: 403,
        error: authErr.message || 'Forbidden',
      });
    }

    return dispatchAction(action, user, params);
  } catch (err) {
    return jsonResponse({
      ok: false,
      status: err.statusCode || 500,
      error: err.message || 'Internal server error',
    });
  }
}

/**
 * Handles HTTP POST requests.
 * Expects JSON body sent as text/plain;charset=utf-8:
 * { "action": "...", "idToken": "...", "payload": { ... } }
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({
        ok: false,
        status: 400,
        error: 'Missing request body.',
      });
    }

    var body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (_parseErr) {
      return jsonResponse({
        ok: false,
        status: 400,
        error: 'Invalid JSON request body.',
      });
    }

    var action = body.action || '';
    var idToken = body.idToken || '';
    var payload = body.payload || {};

    var user;
    try {
      user = verifyIdToken(idToken);
    } catch (authErr) {
      return jsonResponse({
        ok: false,
        status: 403,
        error: authErr.message || 'Forbidden',
      });
    }

    return dispatchAction(action, user, payload);
  } catch (err) {
    return jsonResponse({
      ok: false,
      status: err.statusCode || 500,
      error: err.message || 'Internal server error',
    });
  }
}

/**
 * Routes authenticated requests to the appropriate handler.
 */
function dispatchAction(action, user, payload) {
  switch (action) {
    case 'whoami':
      return jsonResponse({
        ok: true,
        status: 200,
        data: { user: user },
      });

    case 'listPayments':
      return jsonResponse({
        ok: true,
        status: 200,
        data: listPayments(),
      });

    case 'listCreditCards':
      return jsonResponse({
        ok: true,
        status: 200,
        data: listCreditCards(),
      });

    case 'addPayment':
      return jsonResponse({
        ok: true,
        status: 200,
        data: addPayment(user, payload),
      });

    case 'attachInvoice':
      return jsonResponse({
        ok: true,
        status: 200,
        data: attachInvoice(user, payload),
      });

    case 'uploadToDrive':
      return jsonResponse({
        ok: true,
        status: 200,
        data: uploadToDrive(payload),
      });

    default:
      return jsonResponse({
        ok: false,
        status: 400,
        error: 'Unknown action: ' + action,
      });
  }
}

/**
 * Verifies a Google ID Token (JWT) and checks the user's email against the Allowlist tab.
 * Throws an Error on any validation failure (resulting in a 403 response).
 *
 * @param {string} token - Google GIS credential JWT
 * @returns {{ email: string, name: string, picture: string, sub: string }}
 */
function verifyIdToken(token) {
  if (!CONFIG.GOOGLE_CLIENT_ID || CONFIG.GOOGLE_CLIENT_ID === '<<REPLACE_ME>>') {
    throw new Error('Backend misconfigured: GOOGLE_CLIENT_ID is not set.');
  }

  if (!token || typeof token !== 'string') {
    throw new Error('Missing authentication token.');
  }

  var parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }

  // 1. Decode payload locally first for fast-fail checks
  var localPayload;
  try {
    var payloadBytes = Utilities.base64DecodeWebSafe(parts[1]);
    var payloadStr = Utilities.newBlob(payloadBytes).getDataAsString('UTF-8');
    localPayload = JSON.parse(payloadStr);
  } catch (_e) {
    throw new Error('Unable to decode authentication token.');
  }

  if (!localPayload || !localPayload.exp || Number(localPayload.exp) * 1000 <= Date.now()) {
    throw new Error('Authentication token has expired. Please sign in again.');
  }

  if (localPayload.aud !== CONFIG.GOOGLE_CLIENT_ID) {
    throw new Error('Token audience mismatch.');
  }

  // 2. Cryptographically verify the JWT signature via Google's tokeninfo endpoint
  //    (with short-lived cache keyed by SHA-256 hash of the token)
  var verifiedClaims = getVerifiedTokenClaims(token);

  if (verifiedClaims.aud !== CONFIG.GOOGLE_CLIENT_ID) {
    throw new Error('Verified token audience mismatch.');
  }

  var validIssuers = ['accounts.google.com', 'https://accounts.google.com'];
  if (validIssuers.indexOf(verifiedClaims.iss) === -1) {
    throw new Error('Invalid token issuer.');
  }

  var isEmailVerified =
    verifiedClaims.email_verified === true || verifiedClaims.email_verified === 'true';
  if (!isEmailVerified || !verifiedClaims.email) {
    throw new Error('Google account email is not verified.');
  }

  if (Number(verifiedClaims.exp) * 1000 <= Date.now()) {
    throw new Error('Authentication token has expired.');
  }

  // 3. Re-check Allowlist tab fresh on EVERY request (never cached)
  var email = String(verifiedClaims.email).trim().toLowerCase();
  var allowlist = getAllowlistEmails();
  if (allowlist.indexOf(email) === -1) {
    throw new Error('Access denied: ' + email + ' is not in the allowlist.');
  }

  return {
    email: email,
    name: verifiedClaims.name || email,
    picture: verifiedClaims.picture || '',
    sub: verifiedClaims.sub || '',
  };
}

/**
 * Calls Google's tokeninfo endpoint to cryptographically verify the ID token signature.
 * Caches verified claims briefly (up to 60s, never past token exp) to reduce latency.
 */
function getVerifiedTokenClaims(token) {
  var cache = CacheService.getScriptCache();
  var hashBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token);
  var cacheKey =
    'idtok_' +
    hashBytes
      .map(function (b) {
        var v = b < 0 ? b + 256 : b;
        return ('0' + v.toString(16)).slice(-2);
      })
      .join('');

  var cached = cache.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (_e) {
      // Ignore corrupt cache entry and re-verify
    }
  }

  var url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token);
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Google token verification failed.');
  }

  var claims = JSON.parse(resp.getContentText());
  var ttl = Math.min(
    CONFIG.TOKEN_CACHE_TTL_SECONDS,
    Math.max(1, Math.floor((Number(claims.exp) * 1000 - Date.now()) / 1000) - 5)
  );
  if (ttl > 0) {
    cache.put(cacheKey, JSON.stringify(claims), ttl);
  }

  return claims;
}

/**
 * Reads all allowed emails from the "Allowlist" sheet tab.
 * @returns {string[]}
 */
function getAllowlistEmails() {
  var sheet = getRequiredSheet(CONFIG.SHEET_NAMES.ALLOWLIST);
  var values = sheet.getDataRange().getValues();
  if (values.length <= 1) {
    return [];
  }

  var emails = [];
  for (var i = 1; i < values.length; i++) {
    var cell = String(values[i][0] || '').trim().toLowerCase();
    if (cell) {
      emails.push(cell);
    }
  }
  return emails;
}

/**
 * Lists all active credit cards from the "CreditCards" tab.
 */
function listCreditCards() {
  var sheet = getRequiredSheet(CONFIG.SHEET_NAMES.CREDIT_CARDS);
  var values = sheet.getDataRange().getValues();
  if (values.length <= 1) {
    return [];
  }

  var headers = values[0].map(function (h) {
    return String(h).trim().toLowerCase();
  });

  var idxName = headers.indexOf('card_name');
  var idxLast4 = headers.indexOf('last4');
  var idxIssuer = headers.indexOf('issuer');
  var idxActive = headers.indexOf('active');

  var cards = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var cardName = String(row[idxName] || '').trim();
    if (!cardName) continue;

    var rawActive = row[idxActive];
    var isActive =
      rawActive === true || String(rawActive).trim().toUpperCase() === 'TRUE';

    if (isActive) {
      cards.push({
        card_name: cardName,
        last4: formatLast4(row[idxLast4]),
        issuer: String(row[idxIssuer] || '').trim(),
        active: true,
      });
    }
  }

  return cards;
}

/**
 * Lists all payment rows from the "Payments" tab, sorted newest first.
 */
function listPayments() {
  var ss = getSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone();
  var sheet = getRequiredSheet(CONFIG.SHEET_NAMES.PAYMENTS);
  var values = sheet.getDataRange().getValues();

  if (values.length <= 1) {
    return [];
  }

  var headers = values[0].map(function (h) {
    return String(h).trim().toLowerCase();
  });
  var idxRequestedBy = headers.indexOf('requested_by');

  var payments = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var id = String(row[headers.indexOf('id')] || '').trim();
    if (!id) continue;

    payments.push({
      id: id,
      timestamp: normalizeTimestamp(row[headers.indexOf('timestamp')]),
      date: normalizeDate(row[headers.indexOf('date')], tz),
      amount: Number(row[headers.indexOf('amount')]) || 0,
      credit_card: String(row[headers.indexOf('credit_card')] || '').trim(),
      purpose: String(row[headers.indexOf('purpose')] || '').trim(),
      status: normalizeStatus(row[headers.indexOf('status')]),
      invoice_url: String(row[headers.indexOf('invoice_url')] || '').trim(),
      otp: String(row[headers.indexOf('otp')] == null ? '' : row[headers.indexOf('otp')]).trim(),
      created_by: String(row[headers.indexOf('created_by')] || '').trim().toLowerCase(),
      requested_by: idxRequestedBy !== -1 ? String(row[idxRequestedBy] || '').trim() : '',
    });
  }

  // Sort by date descending, then timestamp descending
  payments.sort(function (a, b) {
    if (a.date !== b.date) {
      return a.date < b.date ? 1 : -1;
    }
    return a.timestamp < b.timestamp ? 1 : -1;
  });

  return payments;
}

/**
 * Validates and creates a new payment row in the "Payments" tab.
 * Uploads invoice file to Google Drive if status is "Done".
 */
function addPayment(user, payload) {
  if (!payload || typeof payload !== 'object') {
    throw createHttpError(400, 'Missing payment payload.');
  }

  var dateStr = String(payload.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw createHttpError(400, 'Date must be in YYYY-MM-DD format.');
  }

  var amount = Number(payload.amount);
  if (!isFinite(amount) || amount <= 0) {
    throw createHttpError(400, 'Amount must be a positive number.');
  }
  amount = Math.round(amount * 100) / 100;

  var creditCard = String(payload.credit_card || '').trim();
  if (!creditCard) {
    throw createHttpError(400, 'Credit card is required.');
  }

  var activeCards = listCreditCards().map(function (c) {
    return c.card_name;
  });
  if (activeCards.indexOf(creditCard) === -1) {
    throw createHttpError(400, 'Selected credit card is not active or does not exist.');
  }

  var purpose = String(payload.purpose || '').trim();
  if (!purpose || purpose.length > 500) {
    throw createHttpError(400, 'Purpose is required (max 500 characters).');
  }

  var requestedBy = String(payload.requested_by || '').trim();
  if (!requestedBy || requestedBy.length > 120) {
    throw createHttpError(400, 'Payment Requested By is required (max 120 characters).');
  }

  var hasInvoice = payload.status === 'Done' || payload.hasInvoice === true;
  var otp = String(payload.otp == null ? '' : payload.otp).trim();
  if (otp.length > 50) {
    throw createHttpError(400, 'OTP is too long.');
  }

  var invoiceUrl = '';
  var status = 'Pending';

  if (hasInvoice) {
    if (!payload.file || !payload.file.base64) {
      throw createHttpError(400, 'Invoice file is required when marking payment as Done.');
    }
    var uploadResult = uploadToDrive({
      fileName: payload.file.fileName,
      mimeType: payload.file.mimeType,
      base64: payload.file.base64,
      date: dateStr,
      creditCard: creditCard,
    });
    invoiceUrl = uploadResult.url;
    status = 'Done';
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getRequiredSheet(CONFIG.SHEET_NAMES.PAYMENTS);
    var headers = ensureRequestedByColumn(sheet);
    var id = 'PAY-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    var timestamp = new Date().toISOString();

    var record = {
      id: id,
      timestamp: timestamp,
      date: dateStr,
      amount: amount,
      credit_card: creditCard,
      purpose: purpose,
      status: status,
      invoice_url: invoiceUrl,
      otp: otp,
      created_by: user.email,
      requested_by: requestedBy,
    };

    var rowValues = headers.map(function (h) {
      return Object.prototype.hasOwnProperty.call(record, h) ? record[h] : '';
    });

    sheet.appendRow(rowValues);
    var lastRow = sheet.getLastRow();

    // Preserve timestamp, date string, and OTP leading zeros as plain text
    var idxTimestamp = headers.indexOf('timestamp');
    var idxDate = headers.indexOf('date');
    var idxAmount = headers.indexOf('amount');
    var idxOtp = headers.indexOf('otp');

    if (idxTimestamp !== -1) {
      sheet.getRange(lastRow, idxTimestamp + 1).setNumberFormat('@');
      sheet.getRange(lastRow, idxTimestamp + 1).setValue(timestamp);
    }
    if (idxDate !== -1) {
      sheet.getRange(lastRow, idxDate + 1).setNumberFormat('@');
      sheet.getRange(lastRow, idxDate + 1).setValue(dateStr);
    }
    if (idxAmount !== -1) {
      sheet.getRange(lastRow, idxAmount + 1).setNumberFormat('#,##0.00');
    }
    if (idxOtp !== -1) {
      sheet.getRange(lastRow, idxOtp + 1).setNumberFormat('@');
      sheet.getRange(lastRow, idxOtp + 1).setValue(otp);
    }

    return record;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Attaches an invoice file to an existing Pending payment row and flips status to "Done".
 */
function attachInvoice(user, payload) {
  if (!payload || !payload.id) {
    throw createHttpError(400, 'Payment ID is required.');
  }
  if (!payload.file || !payload.file.base64) {
    throw createHttpError(400, 'Invoice file is required.');
  }

  var targetId = String(payload.id).trim();
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();
    var tz = ss.getSpreadsheetTimeZone();
    var sheet = getRequiredSheet(CONFIG.SHEET_NAMES.PAYMENTS);
    var values = sheet.getDataRange().getValues();
    if (values.length <= 1) {
      throw createHttpError(404, 'Payment not found.');
    }

    var headers = values[0].map(function (h) {
      return String(h).trim().toLowerCase();
    });
    var idxId = headers.indexOf('id');
    var idxDate = headers.indexOf('date');
    var idxCard = headers.indexOf('credit_card');
    var idxStatus = headers.indexOf('status');
    var idxUrl = headers.indexOf('invoice_url');

    var targetRowNumber = -1;
    var rowData = null;
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][idxId] || '').trim() === targetId) {
        targetRowNumber = i + 1;
        rowData = values[i];
        break;
      }
    }

    if (targetRowNumber === -1) {
      throw createHttpError(404, 'Payment ID not found: ' + targetId);
    }

    var uploadResult = uploadToDrive({
      fileName: payload.file.fileName,
      mimeType: payload.file.mimeType,
      base64: payload.file.base64,
      date: normalizeDate(rowData[idxDate], tz),
      creditCard: String(rowData[idxCard] || '').trim(),
      paymentId: targetId,
    });

    sheet.getRange(targetRowNumber, idxStatus + 1).setValue('Done');
    sheet.getRange(targetRowNumber, idxUrl + 1).setValue(uploadResult.url);

    var idxRequestedBy = headers.indexOf('requested_by');

    return {
      id: targetId,
      timestamp: normalizeTimestamp(rowData[headers.indexOf('timestamp')]),
      date: normalizeDate(rowData[idxDate], tz),
      amount: Number(rowData[headers.indexOf('amount')]) || 0,
      credit_card: String(rowData[idxCard] || '').trim(),
      purpose: String(rowData[headers.indexOf('purpose')] || '').trim(),
      status: 'Done',
      invoice_url: uploadResult.url,
      otp: String(rowData[headers.indexOf('otp')] || '').trim(),
      created_by: String(rowData[headers.indexOf('created_by')] || '').trim().toLowerCase(),
      requested_by: idxRequestedBy !== -1 ? String(rowData[idxRequestedBy] || '').trim() : '',
      updated_by: user.email,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Uploads a base64-encoded image or PDF to the configured private Google Drive folder.
 * Does NOT make the file public; access remains restricted to users who have access
 * to the Drive folder (the 3 team members).
 */
function uploadToDrive(filePayload) {
  if (!CONFIG.INVOICE_FOLDER_ID || CONFIG.INVOICE_FOLDER_ID === '<<REPLACE_ME>>') {
    throw createHttpError(500, 'Backend misconfigured: INVOICE_FOLDER_ID is not set.');
  }

  var mimeType = String(filePayload.mimeType || '').trim().toLowerCase();
  if (CONFIG.ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
    throw createHttpError(
      400,
      'Unsupported file type. Only JPG, PNG, WEBP, GIF, and PDF files are allowed.'
    );
  }

  var base64 = String(filePayload.base64 || '');
  // Strip optional data URL prefix if present
  var commaIdx = base64.indexOf(',');
  if (commaIdx !== -1) {
    base64 = base64.slice(commaIdx + 1);
  }

  if (!base64) {
    throw createHttpError(400, 'Empty file data.');
  }

  var bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.MAX_FILE_BYTES) {
    throw createHttpError(400, 'File exceeds maximum allowed size of 10 MB.');
  }

  var safeOriginalName = String(filePayload.fileName || 'invoice')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);

  var prefixParts = [];
  if (filePayload.date) prefixParts.push(filePayload.date);
  if (filePayload.paymentId) prefixParts.push(filePayload.paymentId);
  if (filePayload.creditCard) {
    prefixParts.push(String(filePayload.creditCard).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24));
  }

  var finalName =
    (prefixParts.length > 0 ? prefixParts.join('_') + '_' : '') + safeOriginalName;

  var folder = DriveApp.getFolderById(CONFIG.INVOICE_FOLDER_ID);
  var blob = Utilities.newBlob(bytes, mimeType, finalName);
  var createdFile = folder.createFile(blob);

  return {
    fileId: createdFile.getId(),
    fileName: createdFile.getName(),
    url: createdFile.getUrl(),
  };
}

/* ==================== HELPERS ==================== */

function getSpreadsheet() {
  if (CONFIG.SPREADSHEET_ID && CONFIG.SPREADSHEET_ID !== '<<REPLACE_ME>>') {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw createHttpError(500, 'SPREADSHEET_ID is not set and script is not bound to a Sheet.');
  }
  return ss;
}

function getRequiredSheet(name) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw createHttpError(500, 'Missing required sheet tab: "' + name + '".');
  }
  return sheet;
}

/**
 * Idempotent migration helper: ensures the `requested_by` column header exists on
 * the Payments sheet without shifting any existing columns.
 * Can be run manually once from the Apps Script editor or automatically on addPayment().
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} [sheetArg]
 * @returns {string[]} Lowercased header names in sheet column order
 */
function ensureRequestedByColumn(sheetArg) {
  var sheet = sheetArg || getRequiredSheet(CONFIG.SHEET_NAMES.PAYMENTS);
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var headers = headerRow.map(function (h) {
    return String(h || '').trim().toLowerCase();
  });

  // Strip trailing empty header cells when finding insertion column
  while (headers.length > 0 && !headers[headers.length - 1]) {
    headers.pop();
  }

  if (headers.indexOf('requested_by') === -1) {
    var nextCol = headers.length + 1;
    sheet.getRange(1, nextCol).setValue('requested_by');
    headers.push('requested_by');
  }

  return headers;
}

function formatLast4(value) {
  if (value === null || value === undefined || value === '') return '';
  var str = String(value).trim();
  while (str.length < 4 && /^\d+$/.test(str)) {
    str = '0' + str;
  }
  return str;
}

function normalizeDate(value, timeZone) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, timeZone || 'Asia/Kolkata', 'yyyy-MM-dd');
  }
  var str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  var parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, timeZone || 'Asia/Kolkata', 'yyyy-MM-dd');
  }
  return str;
}

function normalizeTimestamp(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return value.toISOString();
  }
  return String(value).trim();
}

function normalizeStatus(value) {
  var s = String(value || '').trim().toLowerCase();
  return s === 'done' ? 'Done' : 'Pending';
}

function createHttpError(statusCode, message) {
  var err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
