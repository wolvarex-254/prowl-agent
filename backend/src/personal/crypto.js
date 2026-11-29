// AES-256-GCM encryption for PROWL personal connection tokens (plan §3).
//
// Key: PROWL_ENCRYPTION_KEY env var — 32 random bytes as base64 (44 chars)
// or hex (64 chars). Dedicated to PROWL tokens; never the same key as
// anything else, never committed. Generate with:
//   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
//
// If the key is absent or malformed, encrypt() throws a clear error and the
// connect flows report "encryption is not configured" instead of storing
// anything unencrypted. Tokens are never logged.
const crypto = require('crypto');

function getKey() {
  const raw = (process.env.PROWL_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  let key = null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, 'hex');
  } else {
    try {
      key = Buffer.from(raw, 'base64');
    } catch {
      return null;
    }
  }
  if (!key || key.length !== 32) return null;
  return key;
}

function encryptionConfigured() {
  return !!getKey();
}

// Layout: base64( iv[12] || authTag[16] || ciphertext ).
function encrypt(plainText) {
  const key = getKey();
  if (!key) {
    throw new Error('PROWL_ENCRYPTION_KEY is not configured (32-byte key, base64 or hex)');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString('base64');
}

function decrypt(payload) {
  const key = getKey();
  if (!key) {
    throw new Error('PROWL_ENCRYPTION_KEY is not configured (32-byte key, base64 or hex)');
  }
  const buf = Buffer.from(String(payload), 'base64');
  if (buf.length < 29) throw new Error('Invalid encrypted token (too short)');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

module.exports = { encryptionConfigured, encrypt, decrypt };
