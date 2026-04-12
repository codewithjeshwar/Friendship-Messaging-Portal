// =====================================================
// SECURE ANONYMOUS FRIENDSHIP MESSAGING PORTAL
// Google Apps Script Backend
// =====================================================
// SETUP INSTRUCTIONS:
//   1. Open https://script.google.com
//   2. Create a new project
//   3. Paste this entire file
//   4. Update CONFIG section below with your values
//   5. Deploy as Web App (Execute as: Me, Who has access: Anyone)
//   6. Copy the deployed URL into script.js APPS_SCRIPT_URL
// =====================================================

// ── CONFIGURATION ──────────────────────────────────
const CONFIG = {
  SHEET_ID:        '1XbxPVa-w1OHcl1Uvm8QGWhOlB1f2FulCa_jUkxFAFbE',
  DRIVE_FOLDER_ID: '12vYsSkQ6CkuEPpAJCGtcgYtSq30uePY1',
  NOTIFY_EMAIL:    'codewithjeshwar@gmail.com',
  SHEET_NAME_CODES: 'access_codes',
  SHEET_NAME_MSGS:  'messages',
  SHEET_NAME_REPLY: 'replies',
  SHEET_LINK:      'https://docs.google.com/spreadsheets/d/1XbxPVa-w1OHcl1Uvm8QGWhOlB1f2FulCa_jUkxFAFbE/edit',
};

// NOTE: setCorsHeaders() is NOT needed.
// Google Apps Script Web Apps deployed with "Anyone" access
// automatically add CORS headers. ContentService.TextOutput
// does NOT support .setHeader() — only HtmlOutput does.

// ── MAIN ROUTER ────────────────────────────────────
function doPost(e) {
  try {
    const params = JSON.parse(e.postData.contents);
    const action = params.action;

    let result;
    switch (action) {
      case 'validateCode': result = validateCode(params);  break;
      case 'saveMessage':  result = saveMessage(params);   break;
      case 'saveReply':    result = saveReply(params);     break;
      case 'uploadFile':   result = uploadFile(params);    break;
      case 'getReply':     result = getReply(params);      break;
      default:
        result = { success: false, error: 'Unknown action: ' + action };
    }

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  // Support GET for validateCode (easy browser testing)
  try {
    const action = e.parameter.action;
    const params = e.parameter;
    let result;

    if (action === 'validateCode') {
      result = validateCode(params);
    } else {
      result = { success: false, error: 'Use POST for this action' };
    }

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── HELPER: Get Sheet ──────────────────────────────
function getSheet(sheetName) {
  const ss = SpreadsheetApp.openById(CONFIG.SHEET_ID);
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    initSheetHeaders(sheet, sheetName);
  }
  return sheet;
}

// ── HELPER: Init Headers ───────────────────────────
function initSheetHeaders(sheet, sheetName) {
  const headers = {
    access_codes: ['timestamp', 'code'],
    messages:     ['id', 'access_code', 'location_status', 'latitude', 'longitude',
                   'maps_link', 'enc_message', 'msg_iv', 'enc_file_key',
                   'file_url', 'file_iv', 'timestamp'],
    replies:      ['id', 'access_code', 'enc_reply', 'msg_iv', 'enc_file_key',
                   'file_url', 'file_iv', 'timestamp'],
  };
  if (headers[sheetName]) {
    sheet.appendRow(headers[sheetName]);
    sheet.getRange(1, 1, 1, headers[sheetName].length)
         .setFontWeight('bold')
         .setBackground('#1a1a3c')
         .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
}

// ── HELPER: Generate UUID ──────────────────────────
function generateId() {
  return Utilities.getUuid();
}

// ── HELPER: Timestamp ─────────────────────────────
function now() {
  return new Date().toISOString();
}

// =====================================================
// 1. VALIDATE CODE
// =====================================================
// Checks if the submitted code matches the most recent
// code generated in the last 1 hour.
// =====================================================
function validateCode(params) {
  const submitted = (params.code || '').toString().trim();
  if (!submitted) {
    return { success: false, error: 'No code provided' };
  }

  const sheet = getSheet(CONFIG.SHEET_NAME_CODES);
  const data  = sheet.getDataRange().getValues();

  // Skip header row, search from newest to oldest
  const now_ms = Date.now();
  const ONE_HOUR_MS = 60 * 60 * 1000;

  for (let i = data.length - 1; i >= 1; i--) {
    const rowTimestamp = new Date(data[i][0]).getTime();
    const rowCode      = data[i][1].toString().trim();

    // Only consider codes created within the last 1 hour
    if ((now_ms - rowTimestamp) > ONE_HOUR_MS) continue;

    if (rowCode === submitted) {
      return { success: true, message: 'Code validated successfully' };
    }
  }

  return { success: false, error: 'Invalid or expired access code' };
}

// =====================================================
// 2. SAVE MESSAGE (with email notification)
// =====================================================
function saveMessage(params) {
  const required = ['access_code', 'enc_message', 'msg_iv', 'latitude', 'longitude'];
  for (const field of required) {
    if (!params[field]) {
      return { success: false, error: 'Missing required field: ' + field };
    }
  }

  const id          = generateId();
  const timestamp   = now();
  const access_code = params.access_code;
  const latitude    = params.latitude;
  const longitude   = params.longitude;
  const maps_link   = params.maps_link || ('https://www.google.com/maps?q=' + latitude + ',' + longitude);
  const file_url    = params.file_url   || '';
  const enc_file_key = params.enc_file_key || '';
  const file_iv     = params.file_iv    || '';

  const sheet = getSheet(CONFIG.SHEET_NAME_MSGS);
  sheet.appendRow([
    id,
    access_code,
    'location_allowed',
    latitude,
    longitude,
    maps_link,
    params.enc_message,
    params.msg_iv,
    enc_file_key,
    file_url,
    file_iv,
    timestamp
  ]);

  // ── EMAIL NOTIFICATION ──
  try {
    sendEmailNotification(access_code, maps_link, file_url, timestamp);
  } catch (emailErr) {
    // Don't fail the whole request if email fails
    Logger.log('Email error: ' + emailErr.message);
  }

  return {
    success: true,
    message: 'Message saved successfully',
    id: id,
    timestamp: timestamp
  };
}

// ── Email Notification ─────────────────────────────
function sendEmailNotification(access_code, maps_link, file_url, timestamp) {
  const subject = '🔔 New Secure Message Received — Friendship Portal';

  let fileSection = '';
  if (file_url) {
    fileSection = `
    <tr>
      <td style="padding:8px 12px; color:#94a3b8; font-size:13px;">File Link</td>
      <td style="padding:8px 12px;">
        <a href="${file_url}" style="color:#06b6d4; text-decoration:none;">${file_url}</a>
      </td>
    </tr>`;
  }

  const htmlBody = `
  <!DOCTYPE html>
  <html>
  <body style="margin:0;padding:0;background:#050510;font-family:'Segoe UI',Arial,sans-serif;">
    <div style="max-width:560px;margin:24px auto;background:linear-gradient(135deg,#0f0f28,#1a1a40);
                border:1px solid rgba(139,92,246,0.3);border-radius:16px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#8b5cf6,#3b82f6,#06b6d4);padding:24px 28px;">
        <h1 style="margin:0;font-size:20px;color:#fff;font-weight:700;">
          🔐 New Encrypted Message
        </h1>
        <p style="margin:4px 0 0;font-size:13px;color:rgba(255,255,255,0.7);">
          Secure Anonymous Friendship Portal
        </p>
      </div>
      <div style="padding:24px 28px;">
        <table style="width:100%;border-collapse:collapse;background:rgba(255,255,255,0.03);
                      border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);">
          <tr>
            <td style="padding:8px 12px;color:#94a3b8;font-size:13px;">Access Code</td>
            <td style="padding:8px 12px;font-weight:600;color:#a78bfa;letter-spacing:0.1em;font-family:monospace;">
              ${access_code}
            </td>
          </tr>
          <tr style="background:rgba(255,255,255,0.02);">
            <td style="padding:8px 12px;color:#94a3b8;font-size:13px;">Location</td>
            <td style="padding:8px 12px;">
              <a href="${maps_link}" style="color:#06b6d4;text-decoration:none;">📍 View on Google Maps</a>
            </td>
          </tr>
          ${fileSection}
          <tr style="background:rgba(255,255,255,0.02);">
            <td style="padding:8px 12px;color:#94a3b8;font-size:13px;">Timestamp</td>
            <td style="padding:8px 12px;color:#e2e8f0;font-size:13px;">${timestamp}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;color:#94a3b8;font-size:13px;">Sheet</td>
            <td style="padding:8px 12px;">
              <a href="${CONFIG.SHEET_LINK}" style="color:#8b5cf6;text-decoration:none;">Open Google Sheet</a>
            </td>
          </tr>
        </table>
        <p style="margin-top:20px;font-size:12px;color:rgba(226,232,240,0.3);text-align:center;">
          ⚠️ Message content is end-to-end encrypted. Admin decryption requires private key.
        </p>
      </div>
    </div>
  </body>
  </html>`;

  MailApp.sendEmail({
    to: CONFIG.NOTIFY_EMAIL,
    subject: subject,
    htmlBody: htmlBody,
    name: 'Friendship Portal Bot'
  });
}

// =====================================================
// 3. SAVE REPLY (NO email notification)
// =====================================================
function saveReply(params) {
  const required = ['access_code', 'enc_reply', 'msg_iv'];
  for (const field of required) {
    if (!params[field]) {
      return { success: false, error: 'Missing required field: ' + field };
    }
  }

  const id        = generateId();
  const timestamp = now();

  const sheet = getSheet(CONFIG.SHEET_NAME_REPLY);
  sheet.appendRow([
    id,
    params.access_code,
    params.enc_reply,
    params.msg_iv,
    params.enc_file_key || '',
    params.file_url     || '',
    params.file_iv      || '',
    timestamp
  ]);

  return {
    success: true,
    message: 'Reply saved successfully',
    id: id,
    timestamp: timestamp
  };
}

// =====================================================
// 4. UPLOAD FILE (Encrypted Blob → Google Drive)
// =====================================================
function uploadFile(params) {
  if (!params.file_data || !params.file_name) {
    return { success: false, error: 'Missing file_data or file_name' };
  }

  try {
    // Decode base64 file data
    const decoded = Utilities.base64Decode(params.file_data);
    const blob    = Utilities.newBlob(decoded, 'application/octet-stream', params.file_name);

    // Upload to Drive folder
    const folder  = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID);
    const file    = folder.createFile(blob);

    // Make viewable (anyone with link)
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const fileUrl = file.getDownloadUrl(); // Direct download URL

    return {
      success: true,
      file_url: fileUrl,
      file_id: file.getId(),
      file_name: file.getName()
    };
  } catch (err) {
    return { success: false, error: 'File upload failed: ' + err.message };
  }
}

// =====================================================
// 5. GET REPLY
// =====================================================
function getReply(params) {
  const access_code = (params.access_code || '').trim();
  if (!access_code) {
    return { success: false, error: 'No access_code provided' };
  }

  const sheet  = getSheet(CONFIG.SHEET_NAME_REPLY);
  const data   = sheet.getDataRange().getValues();
  const header = data[0]; // ['id','access_code','enc_reply','msg_iv','enc_file_key','file_url','file_iv','timestamp']

  // Return the latest reply for this access_code
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][1].toString().trim() === access_code) {
      const row = {};
      header.forEach((col, idx) => { row[col] = data[i][idx]; });
      return { success: true, reply: row };
    }
  }

  return { success: false, error: 'No reply found for this access code' };
}

// =====================================================
// UTILITY: Add a test access code (run manually to test)
// =====================================================
function addTestCode() {
  const sheet     = getSheet(CONFIG.SHEET_NAME_CODES);
  const testCode  = 'FRIEND2024'; // Change this as needed
  const timestamp = new Date().toISOString();
  sheet.appendRow([timestamp, testCode]);
  Logger.log('Added test code: ' + testCode + ' at ' + timestamp);
}

// =====================================================
// UTILITY: Setup all sheets (run once after deploy)
// =====================================================
function setupSheets() {
  ['access_codes', 'messages', 'replies'].forEach(name => {
    getSheet(name);
    Logger.log('Sheet ready: ' + name);
  });
  Logger.log('All sheets set up successfully!');
}

// =====================================================
// UTILITY: Force-reset headers on all sheets
// Run this if setupSheets() didn't create columns
// (happens when sheets already existed but were empty)
// =====================================================
function resetAndSetupSheets() {
  const ss = SpreadsheetApp.openById(CONFIG.SHEET_ID);
  const sheetNames = ['access_codes', 'messages', 'replies'];

  sheetNames.forEach(name => {
    let sheet = ss.getSheetByName(name);

    // Create sheet if it doesn't exist at all
    if (!sheet) {
      sheet = ss.insertSheet(name);
      Logger.log('Created new sheet: ' + name);
    } else {
      // Clear existing content (preserves the sheet tab itself)
      sheet.clearContents();
      Logger.log('Cleared existing sheet: ' + name);
    }

    // Force-apply headers
    initSheetHeaders(sheet, name);
    Logger.log('Headers set on: ' + name);
  });

  Logger.log('✅ All sheets reset and set up successfully!');
}
