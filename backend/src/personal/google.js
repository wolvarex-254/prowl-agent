// Google OAuth 2.0 authorization-code flow (plan §3.1).
//
// Scopes: gmail.readonly + calendar.readonly ONLY — read-only is the whole
// trust story, PROWL cannot send, delete, or modify anything in v1.
// Plain REST calls (no googleapis dependency): the token endpoint and the
// Gmail profile endpoint. The Gmail profile call returns the account's
// emailAddress, so no `openid` scope is needed.
//
// Briton has NOT created the GCP OAuth client yet. When
// GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI are absent,
// googleConfigured() is false and every entry point fails cleanly with a
// "Google is not configured yet" message — no hardcoded placeholders.
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_GMAIL_PROFILE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/profile';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
];

function googleConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID
    && process.env.GOOGLE_CLIENT_SECRET
    && process.env.GOOGLE_REDIRECT_URI,
  );
}

function configError() {
  return new Error(
    'Google is not configured yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI). '
    + 'Create the OAuth client in Google Cloud Console first, then add the values to the server env.',
  );
}

function getAuthUrl(state) {
  if (!googleConfigured()) throw configError();
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function exchangeCode(code) {
  if (!googleConfigured()) throw configError();
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: process.env.GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Google token exchange failed: ${data.error_description || data.error || res.status}`);
  }
  if (!data.access_token) throw new Error('Google token exchange failed: no access_token returned');
  return data; // { access_token, refresh_token?, expires_in, scope, token_type }
}

async function getGmailProfile(accessToken) {
  const res = await fetch(GOOGLE_GMAIL_PROFILE_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Failed to read Gmail profile: ${(data.error && data.error.message) || res.status}`);
  }
  return data; // { emailAddress, messagesTotal, threadsTotal, historyId }
}

module.exports = {
  GOOGLE_SCOPES,
  googleConfigured,
  getAuthUrl,
  exchangeCode,
  getGmailProfile,
};
