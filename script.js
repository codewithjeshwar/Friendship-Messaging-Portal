// =====================================================
// SECURE ANONYMOUS FRIENDSHIP MESSAGING PORTAL
// script.js — Frontend Logic
// =====================================================

'use strict';

// ── CONFIGURATION ──────────────────────────────────
// TODO: Replace with your deployed Google Apps Script URL
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxNQrN6DqtUTjsg1e7-KUSeIgqTRK1TTcRF2ssP5MeyEbXIDgu2vQgCZwMjAs0l2l5_/exec';

// TODO: Replace with your generated RSA-OAEP 2048-bit public key (PEM format)
// See README.md for key generation instructions
const RSA_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA6MA6Np/72LvBz2c7+Y44
rz9stfQSJVeGP48aKuAYD0aO2w/WiyKbPUTlV8QoDCoN8kbhLYPKcTm0taPDSnn2
LGbxuFDUrnF07pPYt+UtcD2FSHsxMEFbNEUpUFxm0QzYvlQlkgfXPmbK7J4NYBWq
WAADcv/jHIBmz6MLFp8Yk+CQOd9d504X5z7C2HQtWX4OjeR+dSHpfjDqYkQLVUtB
FK0HQucf9U84t8OK+d2ST4Kg/vV5WxyJfUzoUekdMWCu8nI+4iLAUhG5i+hT/u7f
WLBIWyA93H4njzjRk4poxazI+GjlxML29medhput7lW/Mmx2KN49ffgQMcnK0+Nu
MwIDAQAB
-----END PUBLIC KEY-----
`;

// ── APP STATE ──────────────────────────────────────
const AppState = {
  accessCode: null,
  latitude: null,
  longitude: null,
  mapsLink: null,
  locationGranted: false,
  rsaPublicKey: null,       // CryptoKey object (loaded once)
  selectedFile: null,       // File object
  uploadedFileUrl: null,    // URL after upload
  encFileKey: null,         // base64 encrypted AES key
  fileIv: null,             // base64 IV for file
};

// ── DOM REFERENCES ──────────────────────────────────
const $ = id => document.getElementById(id);

// ── INIT ────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initParticles();
  initGate();
  initDropZone();
  initMessageForm();
  initReplyPanel();
  prefetchRSAKey(); // Import RSA key early (async)
});

// =====================================================
// PARTICLE BACKGROUND
// =====================================================
function initParticles() {
  const canvas = $('particle-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let particles = [];
  let W, H;
  const COLORS = ['139,92,246', '6,182,212', '236,72,153', '59,130,246'];

  function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function createParticle() {
    return {
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.8 + 0.4,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      alpha: Math.random() * 0.5 + 0.15,
    };
  }

  function init() {
    resize();
    const count = Math.min(120, Math.floor((W * H) / 12000));
    particles = Array.from({ length: count }, createParticle);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.color},${p.alpha})`;
      ctx.fill();
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < -5 || p.x > W + 5) p.vx *= -1;
      if (p.y < -5 || p.y > H + 5) p.vy *= -1;
    });

    // Draw connections between nearby particles
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 100) {
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.strokeStyle = `rgba(139,92,246,${0.12 * (1 - dist / 100)})`;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
    }
    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', () => { resize(); });
  init();
  draw();
}

// =====================================================
// RSA KEY PREFETCH
// =====================================================
async function prefetchRSAKey() {
  try {
    AppState.rsaPublicKey = await importRSAPublicKey(RSA_PUBLIC_KEY_PEM);
  } catch (err) {
    console.warn('RSA key import failed — will retry on send:', err.message);
  }
}

// =====================================================
// ACCESS GATE
// =====================================================
function initGate() {
  const form = $('gate-form');
  const codeInput = $('code-input');
  const submitBtn = $('gate-submit-btn');
  const errorMsg = $('gate-error');

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    console.log(code)
    if (!code) {
      showInputError(codeInput, errorMsg, 'Please enter your access code');
      return;
    }

    clearInputError(codeInput, errorMsg);
    setButtonLoading(submitBtn, true);

    try {
      const res = await apiFetch({ action: 'validateCode', code });
      console.log(res)
      if (res.success) {
        AppState.accessCode = code;
        codeInput.classList.add('success');
        showToast('success', 'Code Validated', 'Access code accepted. Verifying location…');

        // Brief visual feedback before transition
        await sleep(800);
        hideGate();
        showLocationModal();
      } else {
        showInputError(codeInput, errorMsg, res.error || 'Invalid or expired access code');
      }
    } catch (err) {
      showInputError(codeInput, errorMsg, 'Connection error. Check your network and try again.');
      console.error('validateCode error:', err);
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  // Live uppercase transform
  codeInput.addEventListener('input', () => {
    const pos = codeInput.selectionStart;
    codeInput.value = codeInput.value.toUpperCase();
    codeInput.setSelectionRange(pos, pos);
    if (codeInput.classList.contains('error')) {
      codeInput.classList.remove('error');
      errorMsg.classList.remove('show');
    }
  });
}

function hideGate() {
  const gate = $('access-gate');
  gate.classList.add('fade-out');
  setTimeout(() => gate.classList.add('hidden'), 800);
}

// =====================================================
// LOCATION MODAL
// =====================================================
function showLocationModal() {
  const overlay = $('location-modal-overlay');
  overlay.classList.add('visible');
}

function hideLocationModal() {
  const overlay = $('location-modal-overlay');
  overlay.classList.remove('visible');
}

// Called when user clicks "Allow Location"
window.requestLocation = function () {
  const actions = $('location-actions');
  const loading = $('location-loading');
  const denyBtn = $('location-deny-btn');

  actions.style.display = 'none';
  denyBtn.style.display = 'none';
  loading.classList.add('show');

  if (!navigator.geolocation) {
    showDeniedScreen('Geolocation is not supported by your browser.');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    position => {
      AppState.latitude = position.coords.latitude.toFixed(6);
      AppState.longitude = position.coords.longitude.toFixed(6);
      AppState.mapsLink = `https://www.google.com/maps?q=${AppState.latitude},${AppState.longitude}`;
      AppState.locationGranted = true;

      loading.classList.remove('show');
      hideLocationModal();
      showToast('success', 'Location Captured', `Lat: ${AppState.latitude}, Lng: ${AppState.longitude}`);
      showApp();
    },
    error => {
      loading.classList.remove('show');
      let msg = 'Location access denied.';
      if (error.code === 1) msg = 'Location permission was denied.';
      if (error.code === 2) msg = 'Location information is unavailable.';
      if (error.code === 3) msg = 'Location request timed out.';
      showDeniedScreen(msg);
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
};

// Called when user clicks "Deny Access"
window.denyLocation = function () {
  hideLocationModal();
  showDeniedScreen('You denied location access. Location is mandatory for security.');
};

function showDeniedScreen(reason) {
  $('denied-reason-text').textContent = reason;
  $('denied-screen').classList.add('visible');
}

// =====================================================
// MAIN APP
// =====================================================
function showApp() {
  const app = $('app');
  app.classList.add('visible');

  // Populate location strip
  const locStripLat = $('loc-strip-lat');
  const locStripLink = $('loc-strip-link');
  if (locStripLat) locStripLat.textContent = `${AppState.latitude}, ${AppState.longitude}`;
  if (locStripLink) {
    locStripLink.href = AppState.mapsLink;
    locStripLink.textContent = '📍 View on Maps';
  }
}

// =====================================================
// DROP ZONE (File Upload)
// =====================================================
function initDropZone() {
  const zone = $('drop-zone');
  const fileInput = $('file-input');
  const fileInfo = $('file-info-strip');
  const fileName = $('file-name');
  const fileSize = $('file-size');
  const removeBtn = $('file-remove-btn');

  if (!zone) return;

  // Drag events
  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('dragover');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelected(file);
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files[0]) handleFileSelected(fileInput.files[0]);
  });

  removeBtn?.addEventListener('click', e => {
    e.stopPropagation();
    clearFile();
  });

  function handleFileSelected(file) {
    const MAX_SIZE = 50 * 1024 * 1024; // 50 MB
    if (file.size > MAX_SIZE) {
      showToast('error', 'File Too Large', 'Maximum file size is 50 MB');
      return;
    }
    AppState.selectedFile = file;
    zone.classList.add('has-file');
    fileInfo.classList.add('show');
    fileName.textContent = file.name;
    fileSize.textContent = formatFileSize(file.size);
    // Reset previous upload state
    AppState.uploadedFileUrl = null;
    AppState.encFileKey = null;
    AppState.fileIv = null;
    showToast('info', 'File Selected', `${file.name} ready for encrypted upload`);
  }

  function clearFile() {
    AppState.selectedFile = null;
    AppState.uploadedFileUrl = null;
    AppState.encFileKey = null;
    AppState.fileIv = null;
    zone.classList.remove('has-file');
    fileInfo.classList.remove('show');
    fileInput.value = '';
    hideProgress();
    hideEncStatus();
  }
}

// =====================================================
// MESSAGE FORM
// =====================================================
function initMessageForm() {
  const form = $('message-form');
  const textarea = $('message-textarea');
  const charCounter = $('char-counter');
  const sendBtn = $('send-btn');

  const MAX_CHARS = 5000;

  textarea?.addEventListener('input', () => {
    const len = textarea.value.length;
    charCounter.textContent = `${len} / ${MAX_CHARS}`;
    charCounter.className = 'char-counter' + (len > MAX_CHARS * 0.9 ? (len >= MAX_CHARS ? ' limit' : ' near') : '');
    if (len > MAX_CHARS) textarea.value = textarea.value.slice(0, MAX_CHARS);
  });

  form?.addEventListener('submit', async e => {
    e.preventDefault();
    await handleSendMessage();
  });
}

async function handleSendMessage() {
  const textarea = $('message-textarea');
  const sendBtn = $('send-btn');
  const message = textarea.value.trim();

  // Validation
  if (!AppState.locationGranted) {
    showToast('error', 'Location Required', 'Location access is mandatory to send messages.');
    return;
  }
  if (!message) {
    showToast('error', 'Empty Message', 'Please type a message before sending.');
    textarea.classList.add('error'); // reuse shake via CSS
    setTimeout(() => textarea.classList.remove('error'), 800);
    return;
  }

  setButtonLoading(sendBtn, true);
  showEncStatus('encrypting', '🔐 Encrypting your message with AES-256-GCM…');

  try {
    // 1. Load RSA key if not already loaded
    if (!AppState.rsaPublicKey) {
      AppState.rsaPublicKey = await importRSAPublicKey(RSA_PUBLIC_KEY_PEM);
    }

    // 2. Generate AES key for this message
    const aesKey = await generateAESKey();

    // 3. Encrypt the message
    const msgEncrypted = await encryptWithAES(
      new TextEncoder().encode(message),
      aesKey
    );

    // 4. Encrypt the AES key with RSA
    const encAesKey = await encryptAESKeyWithRSA(aesKey, AppState.rsaPublicKey);

    // 5. Handle file upload if file was selected
    let fileUrl = '';
    let encFileKey = '';
    let fileIv = '';

    if (AppState.selectedFile) {
      showEncStatus('encrypting', '📁 Encrypting and uploading file…');
      const uploadResult = await encryptAndUploadFile(AppState.selectedFile, AppState.rsaPublicKey);
      fileUrl = uploadResult.fileUrl;
      encFileKey = uploadResult.encFileKey;
      fileIv = uploadResult.fileIv;
      AppState.uploadedFileUrl = fileUrl;
      AppState.encFileKey = encFileKey;
      AppState.fileIv = fileIv;
    }

    showEncStatus('done', '✅ Encryption complete. Sending securely…');

    // 6. Send to Apps Script
    const payload = {
      action: 'saveMessage',
      access_code: AppState.accessCode,
      enc_message: bufferToBase64(msgEncrypted.ciphertext),
      msg_iv: bufferToBase64(msgEncrypted.iv),
      enc_aes_key: bufferToBase64(encAesKey),
      latitude: AppState.latitude,
      longitude: AppState.longitude,
      maps_link: AppState.mapsLink,
      file_url: fileUrl,
      enc_file_key: encFileKey,
      file_iv: fileIv,
    };
    console.log("AppState" + AppState)
    console.log("payload" + payload)
    const res = await apiFetch(payload);

    if (res.success) {
      textarea.value = '';
      $('char-counter').textContent = `0 / 5000`;
      clearFile_external();
      hideEncStatus();
      showSuccessOverlay();
      showToast('success', 'Message Sent!', 'Your encrypted message has been delivered.');
    } else {
      throw new Error(res.error || 'Failed to save message');
    }
  } catch (err) {
    console.error('Send message error:', err);
    hideEncStatus();
    showToast('error', 'Send Failed', err.message || 'An error occurred. Please try again.');
  } finally {
    setButtonLoading(sendBtn, false);
  }
}

function clearFile_external() {
  // trigger drop zone clear through state
  AppState.selectedFile = null;
  AppState.uploadedFileUrl = null;
  AppState.encFileKey = null;
  AppState.fileIv = null;
  const zone = $('drop-zone');
  const info = $('file-info-strip');
  const input = $('file-input');
  if (zone) zone.classList.remove('has-file');
  if (info) info.classList.remove('show');
  if (input) input.value = '';
  hideProgress();
}

// =====================================================
// FILE ENCRYPT + UPLOAD
// =====================================================
async function encryptAndUploadFile(file, rsaPublicKey) {
  // 1. Read file as ArrayBuffer
  showProgress(0, 'Reading file…');
  const arrayBuffer = await readFileAsArrayBuffer(file);
  showProgress(20, 'Encrypting file…');

  // 2. Generate fresh AES key for file
  const fileAesKey = await generateAESKey();

  // 3. Encrypt file bytes
  const fileEncrypted = await encryptWithAES(new Uint8Array(arrayBuffer), fileAesKey);
  showProgress(45, 'Encrypting file key…');

  // 4. Encrypt AES key with RSA
  const encKey = await encryptAESKeyWithRSA(fileAesKey, rsaPublicKey);
  showProgress(60, 'Uploading encrypted file…');

  // 5. Upload encrypted file to Google Drive via Apps Script
  const encFileb64 = bufferToBase64(fileEncrypted.ciphertext);
  const encKeyb64 = bufferToBase64(encKey);
  const ivb64 = bufferToBase64(fileEncrypted.iv);
  const encFileName = `enc_${Date.now()}_${file.name}`;

  // Simulate upload progress
  const progressInterval = setInterval(() => {
    const curr = parseInt($('progress-fill').style.width) || 60;
    if (curr < 90) showProgress(curr + 5, 'Uploading…');
  }, 300);

  const res = await apiFetch({
    action: 'uploadFile',
    file_data: encFileb64,
    file_name: encFileName,
  });

  clearInterval(progressInterval);

  if (!res.success) throw new Error(res.error || 'File upload failed');

  showProgress(100, 'Upload complete!');
  setTimeout(hideProgress, 1500);

  return {
    fileUrl: res.file_url,
    encFileKey: encKeyb64,
    fileIv: ivb64,
  };
}

// =====================================================
// REPLY PANEL
// =====================================================
function initReplyPanel() {
  const checkBtn = $('check-reply-btn');
  checkBtn?.addEventListener('click', handleCheckReply);
}

async function handleCheckReply() {
  const btn = $('check-reply-btn');
  const panel = $('reply-panel');
  const noReply = $('no-reply-state');

  if (!AppState.accessCode) {
    showToast('error', 'Not Authenticated', 'Please complete the access gate first.');
    return;
  }

  setButtonLoading(btn, true);

  try {
    const res = await apiFetch({
      action: 'getReply',
      access_code: AppState.accessCode,
    });

    if (res.success && res.reply) {
      const r = res.reply;
      populateReplyPanel(r);
      panel.classList.add('show');
      if (noReply) noReply.style.display = 'none';
      showToast('success', 'Reply Found', 'Encrypted reply retrieved successfully.');
    } else {
      if (noReply) noReply.style.display = 'block';
      panel.classList.remove('show');
      showToast('warning', 'No Reply Yet', res.error || 'No reply found for your access code.');
    }
  } catch (err) {
    showToast('error', 'Fetch Failed', err.message || 'Could not fetch reply. Try again.');
  } finally {
    setButtonLoading(btn, false);
  }
}

function populateReplyPanel(r) {
  setReplyField('reply-enc-text', r.enc_reply || '—');
  setReplyField('reply-iv-text', r.msg_iv || '—');
  setReplyField('reply-enc-key-text', r.enc_file_key || '—');
  setReplyField('reply-file-url', r.file_url || '—');
  setReplyField('reply-file-iv', r.file_iv || '—');
  setReplyField('reply-timestamp', r.timestamp || '—');

  // File link special handling
  const fileLinkEl = $('reply-file-link');
  if (fileLinkEl && r.file_url && r.file_url !== '—') {
    fileLinkEl.href = r.file_url;
    fileLinkEl.textContent = '⬇ Download Encrypted File';
    fileLinkEl.style.display = 'inline-flex';
  } else if (fileLinkEl) {
    fileLinkEl.style.display = 'none';
  }
}

function setReplyField(id, value) {
  const el = $(id);
  if (el) el.textContent = value;
}

// Copy-to-clipboard
window.copyToClipboard = function (sourceId, btnEl) {
  const el = $(sourceId);
  if (!el) return;
  const text = el.textContent;
  navigator.clipboard.writeText(text).then(() => {
    btnEl.classList.add('copied');
    showToast('success', 'Copied!', 'Content copied to clipboard.');
    setTimeout(() => btnEl.classList.remove('copied'), 2000);
  }).catch(() => {
    showToast('error', 'Copy Failed', 'Could not copy to clipboard.');
  });
};

// =====================================================
// CRYPTO MODULE — Web Crypto API
// =====================================================

/**
 * Generate a 256-bit AES-GCM key
 */
async function generateAESKey() {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,       // exportable
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt data (Uint8Array) with AES-GCM
 * Returns { ciphertext: Uint8Array, iv: Uint8Array }
 */
async function encryptWithAES(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  );
  return { ciphertext: new Uint8Array(ciphertext), iv };
}

/**
 * Import RSA public key from PEM string
 * Returns CryptoKey for RSA-OAEP
 */
async function importRSAPublicKey(pem) {
  const pemBody = pem
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s/g, '');

  const binaryDer = Uint8Array.from(atob(pemBody), c => c.charCodeAt(0));

  return crypto.subtle.importKey(
    'spki',
    binaryDer.buffer,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false, // non-exportable
    ['encrypt']
  );
}

/**
 * Encrypt AES key with RSA-OAEP public key
 * Returns ArrayBuffer of encrypted key
 */
async function encryptAESKeyWithRSA(aesKey, rsaPublicKey) {
  const rawAesKey = await crypto.subtle.exportKey('raw', aesKey);
  return crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    rsaPublicKey,
    rawAesKey
  );
}

// =====================================================
// UTILITY FUNCTIONS
// =====================================================

/**
 * Convert ArrayBuffer / Uint8Array to base64 string
 */
function bufferToBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  bytes.forEach(b => binary += String.fromCharCode(b));
  return btoa(binary);
}

/**
 * Read file as ArrayBuffer (promisified)
 */
function readFileAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * API fetch wrapper (POST JSON to Apps Script)
 */
async function apiFetch(payload) {
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' }, // Apps Script CORS hack
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  return response.json();
}

/**
 * Format file size in human-readable form
 */
function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

/**
 * Sleep helper
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// =====================================================
// UI HELPERS
// =====================================================

function setButtonLoading(btn, loading) {
  if (!btn) return;
  if (loading) {
    btn.classList.add('loading');
    btn.disabled = true;
  } else {
    btn.classList.remove('loading');
    btn.disabled = false;
  }
}

function showInputError(input, errorEl, message) {
  input.classList.add('error');
  input.classList.remove('success');
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.classList.add('show');
  }
  // Play error shake via CSS (already defined)
}

function clearInputError(input, errorEl) {
  input.classList.remove('error');
  if (errorEl) errorEl.classList.remove('show');
}

// Progress bar
function showProgress(pct, label) {
  const container = $('progress-container');
  const fill = $('progress-fill');
  const labelEl = $('progress-label');
  const pctEl = $('progress-pct');
  if (!container) return;
  container.classList.add('show');
  if (fill) fill.style.width = pct + '%';
  if (labelEl) labelEl.textContent = label;
  if (pctEl) pctEl.textContent = pct + '%';
}

function hideProgress() {
  const container = $('progress-container');
  if (container) container.classList.remove('show');
}

// Encryption status bar
function showEncStatus(type, message) {
  const bar = $('enc-status-bar');
  if (!bar) return;
  bar.className = `enc-status-bar ${type} show`;
  const textEl = $('enc-status-text');
  if (textEl) textEl.textContent = message;
}

function hideEncStatus() {
  const bar = $('enc-status-bar');
  if (bar) bar.className = 'enc-status-bar';
}

// ── SUCCESS OVERLAY ─────────────────────────────────
function showSuccessOverlay() {
  const overlay = $('success-overlay');
  if (!overlay) return;
  overlay.classList.add('show');
  setTimeout(() => {
    overlay.classList.remove('show');
  }, 3500);
}

window.closeSuccessOverlay = function () {
  $('success-overlay')?.classList.remove('show');
};

// =====================================================
// TOAST NOTIFICATIONS
// =====================================================
const toastIcons = {
  success: `<svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  error: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  warning: `<svg viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  info: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
};

const TOAST_DURATION = 4500;

function showToast(type, title, message) {
  const container = $('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.style.position = 'relative';
  toast.innerHTML = `
    <div class="toast-icon">${toastIcons[type] || toastIcons.info}</div>
    <div class="toast-body">
      <div class="toast-title">${escapeHtml(title)}</div>
      <div class="toast-message">${escapeHtml(message)}</div>
    </div>
    <button class="toast-close" onclick="removeToast(this.parentElement)" aria-label="Close">
      <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  `;

  toast.addEventListener('click', () => removeToast(toast));
  container.appendChild(toast);

  const timer = setTimeout(() => removeToast(toast), TOAST_DURATION);
  toast._timer = timer;
}

window.removeToast = function (toast) {
  if (!toast || toast.classList.contains('removing')) return;
  clearTimeout(toast._timer);
  toast.classList.add('removing');
  setTimeout(() => toast.remove(), 300);
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
