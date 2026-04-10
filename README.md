# 🔐 SecureLink — Anonymous Friendship Messaging Portal

> End-to-end encrypted · Location-verified · Static hosting · Google Apps Script backend

---

## 📁 Project Files

| File | Purpose |
|---|---|
| `index.html` | Full single-page UI |
| `styles.css` | Dark neon glassmorphism design system |
| `script.js` | Frontend crypto + API logic |
| `google-apps-script.gs` | Backend (Google Sheets + Drive + Email) |

---

## 🚀 Quick Setup Checklist

- [ ] 1. Generate RSA key pair
- [ ] 2. Create Google Sheet with 3 tabs
- [ ] 3. Create Google Drive folder
- [ ] 4. Deploy Google Apps Script
- [ ] 5. Update `script.js` with Apps Script URL + Public Key
- [ ] 6. Deploy site to Netlify / GitHub Pages

---

## Step 1 — Generate RSA Key Pair

You need a **2048-bit RSA-OAEP** key pair. The **public key** goes into `script.js`. The **private key** stays on your device ONLY — never upload it anywhere.

### Option A: Using Node.js (Recommended)

```bash
node -e "
const { generateKeyPairSync } = require('crypto');
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding:  { type: 'spki',  format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
require('fs').writeFileSync('public_key.pem',  publicKey);
require('fs').writeFileSync('private_key.pem', privateKey);
console.log('Keys generated!');
console.log('--- PUBLIC KEY ---');
console.log(publicKey);
"
```

### Option B: Using OpenSSL

```bash
# Generate private key
openssl genrsa -out private_key.pem 2048

# Extract public key
openssl rsa -in private_key.pem -outform PEM -pubout -out public_key.pem

# View public key (paste this into script.js)
cat public_key.pem
```

### Option C: Using Python

```python
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import serialization

private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

with open("private_key.pem", "wb") as f:
    f.write(private_key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption()
    ))

with open("public_key.pem", "wb") as f:
    f.write(private_key.public_key().public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo
    ))
print("Done!")
```

> **⚠️ CRITICAL**: Store `private_key.pem` in a safe, offline location. If lost, you cannot decrypt any messages.

---

## Step 2 — Create Google Sheet

1. Go to [Google Sheets](https://sheets.google.com) → Create New Spreadsheet
2. Name it: `SecureLink Messages`
3. Create **3 tabs** with these exact names:

### Tab 1: `access_codes`
| A | B |
|---|---|
| timestamp | code |

### Tab 2: `messages`
| A | B | C | D | E | F | G | H | I | J | K | L |
|---|---|---|---|---|---|---|---|---|---|---|---|
| id | access_code | location_status | latitude | longitude | maps_link | enc_message | msg_iv | enc_file_key | file_url | file_iv | timestamp |

### Tab 3: `replies`
| A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|
| id | access_code | enc_reply | msg_iv | enc_file_key | file_url | file_iv | timestamp |

4. Copy the **Sheet ID** from the URL:
   ```
   https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID_IS_HERE/edit
   ```

> **Tip**: Run `setupSheets()` in Apps Script to auto-create all columns with headers.

---

## Step 3 — Create Google Drive Folder

1. Open [Google Drive](https://drive.google.com)
2. Create a new folder: `SecureLink Uploads`
3. Copy the **Folder ID** from the URL:
   ```
   https://drive.google.com/drive/folders/YOUR_FOLDER_ID_IS_HERE
   ```

---

## Step 4 — Deploy Google Apps Script

1. Open [script.google.com](https://script.google.com)
2. Click **New Project**
3. Delete the default `myFunction` code
4. Paste the entire contents of `google-apps-script.gs`
5. Update the `CONFIG` object at the top:

```javascript
const CONFIG = {
  SHEET_ID:        'your-google-sheet-id',
  DRIVE_FOLDER_ID: 'your-drive-folder-id',
  NOTIFY_EMAIL:    'your-email@gmail.com',
  SHEET_NAME_CODES: 'access_codes',
  SHEET_NAME_MSGS:  'messages',
  SHEET_NAME_REPLY: 'replies',
  SHEET_LINK:       'https://docs.google.com/spreadsheets/d/your-sheet-id/edit',
};
```

6. Click **Run** → select `setupSheets` → authorize permissions
7. Click **Deploy** → **New Deployment**
8. Settings:
   - Type: **Web App**
   - Execute as: **Me**
   - Who has access: **Anyone**
9. Click **Deploy** → Copy the **Web App URL**

---

## Step 5 — Update `script.js`

Open `script.js` and replace the two placeholder values at the top:

```javascript
// Replace this:
const APPS_SCRIPT_URL = 'YOUR_APPS_SCRIPT_URL_HERE';

// With your deployed URL:
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec';


// Replace this entire block with your generated public key:
const RSA_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
...your actual public key from Step 1...
-----END PUBLIC KEY-----`;
```

---

## Step 6 — Add Access Codes

Add valid codes to the `access_codes` sheet:

**Option A: Manual** — Add a row to the `access_codes` sheet:
```
2024-01-15T10:00:00.000Z    FRIEND2024
```

**Option B: Apps Script** — In the Apps Script editor, run this function:
```javascript
function addTestCode() {
  const sheet = getSheet('access_codes');
  sheet.appendRow([new Date().toISOString(), 'MYSECRETCODE']);
}
```

> Codes are **valid for 1 hour** from the timestamp. Create a new one each hour, or set up a time-based trigger to auto-generate codes.

### Auto-rotate codes with a trigger:

Add this function to Apps Script and set a **1-hour trigger**:

```javascript
function generateHourlyCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  const sheet = getSheet('access_codes');
  sheet.appendRow([new Date().toISOString(), code]);

  // Email the new code to yourself
  MailApp.sendEmail({
    to: CONFIG.NOTIFY_EMAIL,
    subject: '🔑 New Access Code: ' + code,
    body: `Your new 1-hour access code is: ${code}\n\nValid until: ${new Date(Date.now() + 3600000).toISOString()}`
  });
}
```

**Set up trigger:**
1. In Apps Script → click **Triggers** (clock icon)
2. Add Trigger → `generateHourlyCode` → Time-driven → Hour timer → Every hour

---

## Step 7 — Deploy Website

### Option A: Netlify (Recommended)

1. Create a free account at [netlify.com](https://netlify.com)
2. Drag and drop your project folder (containing `index.html`, `styles.css`, `script.js`) to Netlify
3. Done! Netlify gives you a live URL instantly.

### Option B: GitHub Pages

```bash
# Initialize git repo
git init
git add index.html styles.css script.js
git commit -m "Initial deploy"

# Push to GitHub
git remote add origin https://github.com/YOUR_USERNAME/securelink.git
git push -u origin main
```

Then in GitHub → Settings → Pages → Source: `main` branch → `/root`

Your site will be live at `https://YOUR_USERNAME.github.io/securelink/`

---

## 🔓 Admin Offline Decryption

When you receive a message notification, use this Node.js script to decrypt:

### `decrypt.js` (run offline, never on server)

```javascript
const crypto = require('crypto');
const fs = require('fs');

// Load private key
const privateKey = fs.readFileSync('private_key.pem', 'utf8');

// Paste values from Google Sheet or reply viewer:
const ENC_AES_KEY_B64  = 'paste_enc_aes_key_here';
const ENC_MESSAGE_B64  = 'paste_enc_message_here';
const MSG_IV_B64       = 'paste_msg_iv_here';

// Step 1: Decrypt AES key using RSA private key
const encAesKeyBuffer = Buffer.from(ENC_AES_KEY_B64, 'base64');
const aesKey = crypto.privateDecrypt(
  { key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
  encAesKeyBuffer
);

// Step 2: Decrypt message using AES-256-GCM
const encMsgBuffer = Buffer.from(ENC_MESSAGE_B64, 'base64');
const iv           = Buffer.from(MSG_IV_B64, 'base64');
const authTag      = encMsgBuffer.slice(-16);
const ciphertext   = encMsgBuffer.slice(0, -16);

const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
decipher.setAuthTag(authTag);

const decryptedMsg = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
console.log('Decrypted message:', decryptedMsg.toString('utf8'));
```

Run: `node decrypt.js`

---

## 🛡️ Security Architecture

```
User Device                    Google Apps Script         Google Services
─────────────────              ─────────────────          ───────────────
Generate AES-256 key ────────►                
Encrypt message (AES-GCM)      validateCode()            Google Sheets
Encrypt file (AES-GCM)         saveMessage()      ──────► (encrypted data)
Encrypt AES key (RSA-OAEP) ──► uploadFile()      ──────► Google Drive
                                getReply()                (encrypted blobs)
                                saveReply()
                           │
                           │ MailApp notification
                           ▼
                        Admin Email
                           │
                    (Encrypted data only)
                           │
                    Admin Device (offline)
                           │
                    decrypt.js + private_key.pem
                           │
                    Plaintext message ✓
```

---

## ❓ FAQ

**Q: Can the Apps Script admin read my messages?**
A: No. Only encrypted ciphertext is stored. The private key is never uploaded.

**Q: What if I deny location?**
A: The app blocks you completely. Location is mandatory by design.

**Q: How long are access codes valid?**
A: 1 hour from the timestamp in the `access_codes` sheet.

**Q: Can I bypass location with DevTools?**
A: The check is done via the native browser Geolocation API. Mock APIs could technically bypass it, but the location data stored is whatever the browser reports.

**Q: Is file upload size limited?**
A: The frontend limit is 50 MB. Google Apps Script has a ~50 MB payload limit too.

---

## 📞 Support

This is a private portal. For admin support, contact the portal administrator directly.
