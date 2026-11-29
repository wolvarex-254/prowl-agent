// PROWL personal routes — /api/personal/* (Phase 1, plan §3, §4.2, §10.5).
//
// Auth (signup/login), connections (Google OAuth, GitHub App install),
// and default-rule creation. No alerting, no sending, no polling yet —
// those are later phases. WhatsApp sending stays a ProwlPay-side endpoint
// (later phase); this service never holds a WhatsApp token.
//
// OAuth state: the Google/GitHub callbacks are browser redirects, so they
// carry no Authorization header. The `state` parameter is a random token
// stored in memory (10-minute expiry) that maps the callback to the user
// who started the flow — it is also the CSRF protection for both flows.
//
// WhatsApp number: collected on signup and stored. Verification is stubbed
// to "verify by SMS code" for now (plan §3.4): the number is saved with
// whatsapp_verified_at NULL and the API reports verification as pending.
// The inbound-webhook verification flow is a ProwlPay-side addition and is
// out of scope for this phase.
const crypto = require('crypto');
const express = require('express');
const { query, getPool } = require('../db');
const {
  normalizeEmail, validEmail, normalizePhone, validPhone,
  hashPassword, verifyPassword, createSession, destroySession,
  getUserById, getUserByEmail, publicUser, personalAuth,
} = require('./auth');
const { encryptionConfigured, encrypt } = require('./crypto');
const { createDefaultRules } = require('./rules');
const {
  googleConfigured, getAuthUrl, exchangeCode, getGmailProfile,
} = require('./google');
const { githubConfigured, githubInstallUrl } = require('./github');

const router = express.Router();

const FREE_SIGNUP_CREDITS = 30;

// ------------------------------------------------------------------ OAuth state
// state -> { userId, provider, createdAt }. Consumed once, 10 min expiry.
const oauthStates = new Map();
function newOAuthState(userId, provider) {
  const state = crypto.randomBytes(24).toString('hex');
  oauthStates.set(state, { userId, provider, createdAt: Date.now() });
  return state;
}
function consumeOAuthState(state, provider) {
  const entry = state ? oauthStates.get(state) : undefined;
  if (!entry || entry.provider !== provider || Date.now() - entry.createdAt > 10 * 60 * 1000) {
    if (state) oauthStates.delete(state);
    return null;
  }
  oauthStates.delete(state);
  return entry.userId;
}

// ------------------------------------------------------------------ helpers
function dbUnavailable(res, err) {
  return res.status(503).json({ success: false, message: `Personal accounts are unavailable: ${err.message}` });
}

function maskPhone(phone) {
  const p = String(phone || '');
  if (p.length <= 5) return p;
  return `${p.slice(0, 4)}****${p.slice(-2)}`;
}

async function creditsFor(userId) {
  const { rows } = await query(
    'SELECT balance, monthly_cap FROM user_credits WHERE user_id = $1',
    [userId],
  );
  return rows[0] ? { balance: rows[0].balance, monthlyCap: rows[0].monthly_cap } : { balance: 0, monthlyCap: 500 };
}

// ------------------------------------------------------------------ auth
router.post('/auth/signup', async (req, res) => {
  const { email, password, name, whatsappPhone } = req.body || {};
  if (!validEmail(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });
  }
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Your name is required' });
  }
  if (!validPhone(whatsappPhone)) {
    return res.status(400).json({ success: false, message: 'A valid Kenyan WhatsApp number is required (07XXXXXXXX or +2547XXXXXXXX)' });
  }
  const pool = getPool();
  if (!pool) {
    return res.status(503).json({ success: false, message: 'Personal accounts are unavailable: DATABASE_URL is not configured' });
  }
  const userId = crypto.randomUUID();
  const phone = normalizePhone(whatsappPhone);
  let passwordHash;
  try {
    passwordHash = await hashPassword(password);
  } catch (err) {
    return res.status(500).json({ success: false, message: `Could not create account: ${err.message}` });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO prowl_users (id, email, password_hash, name, whatsapp_phone)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [userId, normalizeEmail(email), passwordHash, name.trim(), phone],
    );
    if (!rows.length) throw new Error('User insert returned no row');
    await client.query(
      'INSERT INTO user_credits (user_id, balance) VALUES ($1, $2)',
      [userId, FREE_SIGNUP_CREDITS],
    );
    await client.query(
      `INSERT INTO credit_transactions (id, user_id, amount, type, reference)
       VALUES ($1, $2, $3, 'free_grant', 'signup')`,
      [crypto.randomUUID(), userId, FREE_SIGNUP_CREDITS],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ success: false, message: 'An account with this email already exists' });
    }
    return dbUnavailable(res, err);
  } finally {
    client.release();
  }
  const token = createSession(userId);
  const user = await getUserById(userId);
  return res.status(201).json({
    success: true,
    token,
    data: {
      user: publicUser(user),
      credits: { balance: FREE_SIGNUP_CREDITS, monthlyCap: 500 },
      whatsapp: { phone, verified: false, method: 'sms-code', status: 'pending' },
    },
  });
});

router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!validEmail(email) || typeof password !== 'string' || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required' });
  }
  let user;
  try {
    user = await getUserByEmail(email);
  } catch (err) {
    return dbUnavailable(res, err);
  }
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return res.status(401).json({ success: false, message: 'Invalid email or password' });
  }
  if (user.status !== 'active') {
    return res.status(403).json({ success: false, message: 'This account is suspended' });
  }
  try {
    await query('UPDATE prowl_users SET last_login_at = NOW() WHERE id = $1', [user.id]);
  } catch (err) {
    return dbUnavailable(res, err);
  }
  const token = createSession(user.id);
  const full = await getUserById(user.id);
  let credits;
  try {
    credits = await creditsFor(user.id);
  } catch (err) {
    return dbUnavailable(res, err);
  }
  return res.json({
    success: true,
    token,
    data: {
      user: publicUser(full),
      credits,
      whatsapp: {
        phone: full.whatsapp_phone,
        verified: !!full.whatsapp_verified_at,
        method: 'sms-code',
        status: full.whatsapp_verified_at ? 'verified' : 'pending',
      },
    },
  });
});

router.post('/auth/logout', personalAuth, (req, res) => {
  destroySession(req.prowlToken);
  return res.json({ success: true });
});

router.get('/auth/me', personalAuth, async (req, res) => {
  try {
    const credits = await creditsFor(req.prowlUser.id);
    return res.json({
      success: true,
      data: {
        user: req.prowlUser,
        credits,
        whatsapp: {
          phone: req.prowlUser.whatsappPhone,
          verified: !!req.prowlUser.whatsappVerifiedAt,
          method: 'sms-code',
          status: req.prowlUser.whatsappVerifiedAt ? 'verified' : 'pending',
        },
      },
    });
  } catch (err) {
    return dbUnavailable(res, err);
  }
});

// ------------------------------------------------------------------ connections
function publicConnection(row) {
  return {
    provider: row.provider,
    status: row.status,
    providerEmail: row.provider_email,
    providerLogin: row.provider_login,
    lastSyncAt: row.last_sync_at,
    createdAt: row.created_at,
  };
}

router.get('/connections', personalAuth, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT provider, status, provider_email, provider_login, last_sync_at, created_at
       FROM user_connections WHERE user_id = $1 ORDER BY provider`,
      [req.prowlUser.id],
    );
    return res.json({ success: true, data: { connections: rows.map(publicConnection) } });
  } catch (err) {
    return dbUnavailable(res, err);
  }
});

router.post('/connections/:provider/disconnect', personalAuth, async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (provider !== 'google' && provider !== 'github') {
    return res.status(400).json({ success: false, message: 'Unknown provider (google or github)' });
  }
  try {
    const { rows } = await query(
      `UPDATE user_connections
       SET status = 'revoked', access_token_encrypted = NULL, refresh_token_encrypted = NULL,
           token_expires_at = NULL, updated_at = NOW()
       WHERE user_id = $1 AND provider = $2 RETURNING id`,
      [req.prowlUser.id, provider],
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: `No ${provider} connection found` });
    }
    // Rules for the source are disabled but kept, so they re-enable on
    // reconnect instead of being lost.
    await query(
      "UPDATE alert_rules SET enabled = FALSE, updated_at = NOW() WHERE user_id = $1 AND source = $2",
      [req.prowlUser.id, provider === 'google' ? 'gmail' : 'github'],
    );
    if (provider === 'google') {
      await query(
        "UPDATE alert_rules SET enabled = FALSE, updated_at = NOW() WHERE user_id = $1 AND source = 'calendar'",
        [req.prowlUser.id],
      );
    }
    return res.json({ success: true, data: { provider, status: 'revoked' } });
  } catch (err) {
    return dbUnavailable(res, err);
  }
});

// ------------------------------------------------------------------ Google connect
router.get('/connections/google/start', personalAuth, (req, res) => {
  if (!googleConfigured()) {
    return res.status(503).json({
      success: false,
      message: 'Google is not configured yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI). Create the OAuth client in Google Cloud Console first.',
    });
  }
  if (!encryptionConfigured()) {
    return res.status(503).json({
      success: false,
      message: 'Token encryption is not configured (PROWL_ENCRYPTION_KEY). Google tokens cannot be stored safely yet.',
    });
  }
  const state = newOAuthState(req.prowlUser.id, 'google');
  return res.json({ success: true, data: { authUrl: getAuthUrl(state) } });
});

router.get('/connections/google/callback', async (req, res) => {
  const { code, state, error } = req.query || {};
  const fail = (message) => res.redirect(`/app/connections?google=error&message=${encodeURIComponent(message)}`);
  if (error) return fail(`Google refused the connection: ${String(error)}`);
  const userId = consumeOAuthState(String(state || ''), 'google');
  if (!userId) return fail('This Google connection link expired or was already used. Start again from Connections.');
  if (!code) return fail('Google did not return an authorization code.');
  let tokens;
  try {
    tokens = await exchangeCode(String(code));
  } catch (err) {
    return fail(err.message);
  }
  let profile;
  try {
    profile = await getGmailProfile(tokens.access_token);
  } catch (err) {
    return fail(err.message);
  }
  // A refresh token is required — without it PROWL cannot keep the
  // connection alive. prompt=consent normally returns one; if Google did
  // not (user previously granted), keep any stored one, else fail clearly.
  let refreshEncrypted = null;
  try {
    const existing = await query(
      'SELECT refresh_token_encrypted FROM user_connections WHERE user_id = $1 AND provider = $2',
      [userId, 'google'],
    );
    refreshEncrypted = existing.rows[0] ? existing.rows[0].refresh_token_encrypted : null;
  } catch (err) {
    return fail(`Could not save the Google connection: ${err.message}`);
  }
  if (tokens.refresh_token) {
    try {
      refreshEncrypted = encrypt(tokens.refresh_token);
    } catch (err) {
      return fail(err.message);
    }
  }
  if (!refreshEncrypted) {
    return fail('Google did not return a refresh token. Remove PROWL from your Google account access (myaccount.google.com/permissions) and connect again.');
  }
  let accessEncrypted;
  try {
    accessEncrypted = encrypt(tokens.access_token);
  } catch (err) {
    return fail(err.message);
  }
  const expiresAt = tokens.expires_in
    ? new Date(Date.now() + Number(tokens.expires_in) * 1000).toISOString()
    : null;
  try {
    await query(
      `INSERT INTO user_connections
         (id, user_id, provider, provider_user_id, provider_email, access_token_encrypted,
          refresh_token_encrypted, token_expires_at, scopes, gmail_history_id, status)
       VALUES ($1, $2, 'google', $3, $4, $5, $6, $7, $8, $9, 'active')
       ON CONFLICT (user_id, provider) DO UPDATE SET
         provider_user_id = EXCLUDED.provider_user_id,
         provider_email = EXCLUDED.provider_email,
         access_token_encrypted = EXCLUDED.access_token_encrypted,
         refresh_token_encrypted = EXCLUDED.refresh_token_encrypted,
         token_expires_at = EXCLUDED.token_expires_at,
         scopes = EXCLUDED.scopes,
         gmail_history_id = EXCLUDED.gmail_history_id,
         status = 'active', updated_at = NOW()`,
      [
        crypto.randomUUID(), userId, String(profile.emailAddress || ''),
        String(profile.emailAddress || ''), accessEncrypted, refreshEncrypted,
        expiresAt, ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/calendar.readonly'],
        profile.historyId ? String(profile.historyId) : null,
      ],
    );
    await createDefaultRules(userId, 'gmail');
    await createDefaultRules(userId, 'calendar');
  } catch (err) {
    return fail(`Could not save the Google connection: ${err.message}`);
  }
  return res.redirect('/app/connections?google=connected');
});

// ------------------------------------------------------------------ GitHub connect
router.get('/connections/github/start', personalAuth, (req, res) => {
  if (!githubConfigured()) {
    return res.status(503).json({
      success: false,
      message: 'GitHub App is not configured yet (GITHUB_APP_SLUG / GITHUB_WEBHOOK_SECRET). Create the GitHub App first.',
    });
  }
  const state = newOAuthState(req.prowlUser.id, 'github');
  return res.json({ success: true, data: { authUrl: githubInstallUrl(state) } });
});

router.get('/connections/github/callback', async (req, res) => {
  const { installation_id, setup_action, state } = req.query || {};
  const fail = (message) => res.redirect(`/app/connections?github=error&message=${encodeURIComponent(message)}`);
  const userId = consumeOAuthState(String(state || ''), 'github');
  if (!userId) return fail('This GitHub install link expired or was already used. Start again from Connections.');
  const installationId = Number(installation_id);
  if (!installation_id || !Number.isInteger(installationId) || installationId <= 0) {
    return fail('GitHub did not return an installation id.');
  }
  if (setup_action && setup_action !== 'install' && setup_action !== 'update') {
    return fail(`Unexpected GitHub setup action: ${String(setup_action)}`);
  }
  try {
    await query(
      `INSERT INTO user_connections
         (id, user_id, provider, provider_user_id, github_installation_id, status)
       VALUES ($1, $2, 'github', $3, $4, 'active')
       ON CONFLICT (user_id, provider) DO UPDATE SET
         provider_user_id = EXCLUDED.provider_user_id,
         github_installation_id = EXCLUDED.github_installation_id,
         status = 'active', updated_at = NOW()`,
      [crypto.randomUUID(), userId, String(installationId), installationId],
    );
    await createDefaultRules(userId, 'github');
  } catch (err) {
    return fail(`Could not save the GitHub connection: ${err.message}`);
  }
  return res.redirect('/app/connections?github=connected');
});

module.exports = router;
