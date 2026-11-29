// PROWL personal user auth — email + password (bcrypt), token sessions
// (plan §10.5).
//
// Separate from the staff console's single-password auth
// (AGENT_ADMIN_PASSWORD): different table (prowl_users), different token,
// different routes, different localStorage key. Staff code is untouched.
// Sessions are random tokens held in memory with a 7-day expiry, the same
// pattern as the staff sessions in backend/src/index.js.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { query } = require('../db');

const sessions = new Map(); // token -> { userId, expiresAt }
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

// Kenyan numbers: +2547XXXXXXXX or 07XXXXXXXX, 10-15 digits after
// stripping spaces and dashes. Stored as given; the leading 0 form is
// normalised to +254 at signup.
function normalizePhone(phone) {
  const digits = String(phone || '').replace(/[\s\-()]/g, '');
  if (/^07\d{8}$/.test(digits)) return '+254' + digits.slice(1);
  if (/^2547\d{8}$/.test(digits)) return '+' + digits;
  if (/^\+2547\d{8}$/.test(digits)) return digits;
  return digits;
}

function validPhone(phone) {
  return /^\+2547\d{8}$/.test(normalizePhone(phone));
}

async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function verifyPassword(password, hash) {
  if (!hash) return false;
  try {
    return await bcrypt.compare(String(password || ''), hash);
  } catch {
    return false;
  }
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function destroySession(token) {
  if (token) sessions.delete(token);
}

function sessionUserId(token) {
  if (!token) return null;
  const s = sessions.get(token);
  if (!s || s.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return s.userId;
}

const PUBLIC_COLUMNS = [
  'id', 'email', 'name', 'whatsapp_phone', 'whatsapp_verified_at',
  'timezone', 'status', 'quiet_hours_start', 'quiet_hours_end',
  'digest_enabled', 'digest_time', 'max_alerts_per_day',
  'created_at', 'last_login_at',
].join(', ');

async function getUserById(id) {
  const { rows } = await query(`SELECT ${PUBLIC_COLUMNS} FROM prowl_users WHERE id = $1`, [id]);
  return rows[0] || null;
}

async function getUserByEmail(email) {
  const { rows } = await query(
    'SELECT id, email, password_hash, name, whatsapp_phone, whatsapp_verified_at, timezone, status FROM prowl_users WHERE email = $1',
    [normalizeEmail(email)],
  );
  return rows[0] || null;
}

// Public shape returned to the frontend — never includes password_hash.
function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    whatsappPhone: row.whatsapp_phone,
    whatsappVerifiedAt: row.whatsapp_verified_at,
    timezone: row.timezone,
    status: row.status,
    quietHoursStart: row.quiet_hours_start,
    quietHoursEnd: row.quiet_hours_end,
    digestEnabled: row.digest_enabled,
    digestTime: row.digest_time,
    maxAlertsPerDay: row.max_alerts_per_day,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

// Express middleware: Bearer token from the personal session map.
// Sets req.prowlUser (public shape). 401 when missing/expired.
async function personalAuth(req, res, next) {
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const userId = sessionUserId(token);
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Personal login required' });
  }
  try {
    const user = await getUserById(userId);
    if (!user || user.status !== 'active') {
      destroySession(token);
      return res.status(401).json({ success: false, message: 'Personal login required' });
    }
    req.prowlUser = publicUser(user);
    req.prowlToken = token;
    return next();
  } catch (err) {
    return res.status(503).json({ success: false, message: `Personal accounts are unavailable: ${err.message}` });
  }
}

module.exports = {
  normalizeEmail,
  validEmail,
  normalizePhone,
  validPhone,
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  getUserById,
  getUserByEmail,
  publicUser,
  personalAuth,
};
