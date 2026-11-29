// GitHub App install flow + webhook verification (plan §3.2).
//
// Why a GitHub App (not an OAuth App): an OAuth App cannot receive
// webhooks — it can only poll. A GitHub App gets real-time webhooks and
// fine-grained read-only permissions (pull requests, issues, checks).
//
// The GitHub App itself does not exist yet. The install link needs
// GITHUB_APP_SLUG (the App's URL name) and webhook verification needs
// GITHUB_WEBHOOK_SECRET; when they are absent the flows fail cleanly with
// a "GitHub App is not configured yet" message. GITHUB_APP_ID and
// GITHUB_APP_PRIVATE_KEY are only needed from Phase 2 (API calls), so they
// are documented in .env.example but not required here.
const crypto = require('crypto');

function githubConfigured() {
  return Boolean(process.env.GITHUB_APP_SLUG && process.env.GITHUB_WEBHOOK_SECRET);
}

function configError() {
  return new Error(
    'GitHub App is not configured yet (GITHUB_APP_SLUG / GITHUB_WEBHOOK_SECRET). '
    + 'Create the GitHub App first, then add the values to the server env.',
  );
}

// Install URL. GitHub redirects back to the App's Setup URL with
// ?installation_id=…&setup_action=install|update&state=… — the state value
// is the one we put on this URL, which ties the callback to the user.
function githubInstallUrl(state) {
  if (!process.env.GITHUB_APP_SLUG) throw configError();
  const base = `https://github.com/apps/${encodeURIComponent(process.env.GITHUB_APP_SLUG)}/installations/new`;
  return state ? `${base}?state=${encodeURIComponent(state)}` : base;
}

// HMAC-SHA256 over the RAW request bytes, compared in constant time.
// The webhook route must use express.raw() — if the JSON parser runs
// first, the bytes change and every signature fails.
function verifyWebhookSignature(secret, rawBody, signature) {
  if (!secret || !signature) return false;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { githubConfigured, githubInstallUrl, verifyWebhookSignature };
