// Prowl Agent <-> ProwlPay HTTP client.
// ProwlPay is the single source of truth for tickets. The agent only ever
// talks to ProwlPay through the scoped service-token API under
// /api/v1/agent/*, authenticated with X-Agent-Token (AGENT_API_TOKEN).
// It never touches the ProwlPay database directly.
const PROWLPLAY_API_URL = (process.env.PROWLPLAY_API_URL || 'https://prowlpay.co.ke').replace(/\/$/, '');
const TOKEN = (process.env.AGENT_API_TOKEN || '').trim();

function headers() {
  return { 'Content-Type': 'application/json', 'X-Agent-Token': TOKEN };
}

async function request(path, { method = 'GET', body } = {}) {
  if (!TOKEN) {
    const err = new Error('AGENT_API_TOKEN is not configured');
    err.status = 503;
    throw err;
  }
  const res = await fetch(`${PROWLPLAY_API_URL}${path}`, {
    method,
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const err = new Error((data && data.message) || `ProwlPay API error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function buildQuery(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

module.exports = {
  baseUrl: PROWLPLAY_API_URL,
  tokenConfigured: () => !!TOKEN,
  listTickets: (query) => request(`/api/v1/agent/tickets${buildQuery(query)}`),
  getTicket: (id) => request(`/api/v1/agent/tickets/${encodeURIComponent(id)}`),
  replyToTicket: (id, { message, channel, status }) =>
    request(`/api/v1/agent/tickets/${encodeURIComponent(id)}/reply`, {
      method: 'POST',
      body: { message, channel, status },
    }),
  escalateTicket: (id, { reason, escalatedTo }) =>
    request(`/api/v1/agent/tickets/${encodeURIComponent(id)}/escalate`, {
      method: 'PUT',
      body: { reason, escalated_to: escalatedTo || null },
    }),
  lookupTransaction: (params) =>
    request(`/api/v1/agent/lookup/transaction${buildQuery(params)}`),
};
