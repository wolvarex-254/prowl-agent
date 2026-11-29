// Prowl Agent v1 — AI support-ticket agent for ProwlPay.
// Separate service (agent.prowlpay.co.ke). ProwlPay is the single source of
// truth for tickets: this service reads tickets and writes replies /
// escalation back through the ProwlPay agent API only. It never writes to
// the ProwlPay database and never touches money/Daraja code.
//
// Auto-reply is OFF by default (AGENT_AUTO_REPLY_ENABLED=false). Staff can
// flip it in Settings (POST /api/config/auto-reply), which persists the
// choice in escalation_config and overrides the env default. The agent
// must NOT auto-send unless the effective value is true AND the ticket
// triages LOW_RISK. Staff can always review a draft and send it manually
// from the Inbox UI, which calls the same guarded endpoint.
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const prowlpay = require('./prowlpay');
const { triage } = require('./triage');
const ai = require('./ai');
const { initDb, logDecision, hasDb, getDecisionStats, getConfig, setConfig } = require('./db');
const personalRoutes = require('./personal/routes');
const personalWebhook = require('./personal/webhook');

const PORT = parseInt(process.env.PORT || '5006', 10);
const ESCALATION_AMOUNT_KES = parseInt(process.env.AGENT_ESCALATION_AMOUNT_KES || '50000', 10);
const AUTO_REPLY_DEFAULT = String(process.env.AGENT_AUTO_REPLY_ENABLED || 'false').toLowerCase() === 'true';
// Effective auto-reply state. A value stored in escalation_config by the
// Settings toggle ('auto_reply_enabled') overrides the env default and
// survives restarts; the env var is only the default when nothing is
// stored. Resolved from the DB on every check so health / config /
// overview / the auto-reply guard can never disagree.
let autoReplyEnabled = AUTO_REPLY_DEFAULT;
async function effectiveAutoReplyEnabled() {
  try {
    const stored = await getConfig('auto_reply_enabled');
    if (stored != null) {
      autoReplyEnabled = stored === 'true';
      return autoReplyEnabled;
    }
  } catch (err) {
    console.error('[Agent] failed to read auto-reply config, using in-memory value:', err.message);
  }
  return autoReplyEnabled;
}
async function autoReplySource() {
  try {
    return (await getConfig('auto_reply_enabled')) != null ? 'settings-toggle' : 'env-default';
  } catch {
    return 'env-default';
  }
}
const ADMIN_PASSWORD = (process.env.AGENT_ADMIN_PASSWORD || '').trim();

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());

// PROWL personal GitHub webhook — mounted BEFORE express.json() on purpose:
// the webhook router uses express.raw() so the HMAC is computed over the
// exact bytes GitHub sent. If the JSON parser ran first, every signature
// would fail. (Phase 1: verify + dedup + acknowledge only.)
app.use('/webhooks', personalWebhook);

app.use(express.json({ limit: '1mb' }));

// PROWL personal routes (/api/personal/*) — separate auth (email+password,
// prowl_users) from the staff console's single-password auth. Staff routes
// below are untouched.

// ---------------------------------------------------------------- staff auth
// v1-only: a single staff password from env (AGENT_ADMIN_PASSWORD). NOT
// production-grade SSO — see README. Sessions are random tokens held in
// memory with a 12h expiry.
const sessions = new Map(); // token -> expiresAt

function staffAuth(req, res, next) {
  if (!ADMIN_PASSWORD) {
    return res.status(503).json({ success: false, message: 'Staff login is not configured (AGENT_ADMIN_PASSWORD)' });
  }
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const expiresAt = token ? sessions.get(token) : undefined;
  if (!token || !expiresAt || expiresAt < Date.now()) {
    if (token) sessions.delete(token);
    return res.status(401).json({ success: false, message: 'Staff login required' });
  }
  return next();
}

app.post('/api/auth/login', (req, res) => {
  if (!ADMIN_PASSWORD) {
    return res.status(503).json({ success: false, message: 'Staff login is not configured' });
  }
  const { password } = req.body || {};
  // Constant-time comparison against the env password.
  const a = Buffer.from(String(password || ''));
  const b = Buffer.from(ADMIN_PASSWORD);
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!match) return res.status(401).json({ success: false, message: 'Invalid password' });
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + 12 * 60 * 60 * 1000);
  res.json({ success: true, token });
});

app.post('/api/auth/logout', staffAuth, (req, res) => {
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  sessions.delete(token);
  res.json({ success: true });
});

app.use('/api/personal', personalRoutes);

// ---------------------------------------------------------------- health/config
app.get('/health', async (req, res) => {
  res.json({
    ok: true,
    service: 'prowl-agent',
    version: '1.0.0',
    prowlpayApi: prowlpay.baseUrl,
    tokenConfigured: prowlpay.tokenConfigured(),
    db: hasDb(),
    autoReplyEnabled: await effectiveAutoReplyEnabled(),
    escalationAmountKes: ESCALATION_AMOUNT_KES,
    aiConfigured: ai.configured(),
    aiModel: ai.model,
  });
});

app.get('/api/config', staffAuth, async (req, res) => {
  res.json({
    success: true,
    data: {
      escalationAmountKes: ESCALATION_AMOUNT_KES,
      autoReplyEnabled: await effectiveAutoReplyEnabled(),
      autoReplySource: await autoReplySource(),
      channelDefault: 'per-ticket, else WhatsApp if merchant has a phone, else email, else in-app',
      prowlpayApi: prowlpay.baseUrl,
      db: hasDb(),
      aiConfigured: ai.configured(),
      aiModel: ai.model,
    },
  });
});

// Staff-only auto-reply toggle (Settings page). Persists in
// escalation_config so it survives restarts; env AGENT_AUTO_REPLY_ENABLED
// remains the default only while no toggle value is stored.
app.post('/api/config/auto-reply', staffAuth, async (req, res) => {
  const { enabled } = req.body || {};
  if (typeof enabled !== 'boolean') {
    return res.status(400).json({ success: false, message: 'enabled must be a boolean' });
  }
  try {
    await setConfig('auto_reply_enabled', String(enabled));
  } catch (err) {
    return res.status(500).json({ success: false, message: `Failed to save auto-reply setting: ${err.message}` });
  }
  autoReplyEnabled = enabled;
  console.log(`[Agent] auto-reply toggled ${enabled ? 'ON' : 'OFF'} by staff`);
  res.json({ success: true, data: { autoReplyEnabled: enabled, autoReplySource: 'settings-toggle' } });
});

// ---------------------------------------------------------------- overview
// GET /api/overview — dashboard stats, all from real sources, no mock data:
// ticket counts from ProwlPay (meta.total per status filter), recent
// tickets newest-first from ProwlPay, AI counts from the agent's own
// ai_decisions audit table (Postgres, JSONL fallback), config from env.
app.get('/api/overview', staffAuth, async (req, res) => {
  try {
    const [all, open, inProgress, resolved, closed, recent] = await Promise.all([
      prowlpay.listTickets({ limit: '1' }),
      prowlpay.listTickets({ status: 'OPEN', limit: '1' }),
      prowlpay.listTickets({ status: 'IN_PROGRESS', limit: '1' }),
      prowlpay.listTickets({ status: 'RESOLVED', limit: '1' }),
      prowlpay.listTickets({ status: 'CLOSED', limit: '1' }),
      prowlpay.listTickets({ limit: '6' }),
    ]);
    const total = all.meta?.total ?? (recent.data || []).length;
    const ai = await getDecisionStats();
    // Escalated tickets: exact when the whole ticket set fits in one page
    // (ProwlPay agent API caps limit at 100); otherwise fall back to the
    // agent's own escalation decision count.
    let escalated = ai.escalated;
    let escalatedExact = false;
    if (total <= 100) {
      const wide = total > 6 ? await prowlpay.listTickets({ limit: '100' }) : recent;
      escalated = (wide.data || []).filter((t) => t.aiStatus === 'ESCALATED').length;
      escalatedExact = true;
    }
    res.json({
      success: true,
      data: {
        tickets: {
          total,
          open: open.meta?.total ?? 0,
          inProgress: inProgress.meta?.total ?? 0,
          resolved: resolved.meta?.total ?? 0,
          closed: closed.meta?.total ?? 0,
          escalated,
          escalatedExact,
        },
        ai,
        config: {
          escalationAmountKes: ESCALATION_AMOUNT_KES,
          autoReplyEnabled: await effectiveAutoReplyEnabled(),
          channelDefault: 'per-ticket, else WhatsApp if merchant has a phone, else email, else in-app',
          prowlpayApi: prowlpay.baseUrl,
          db: hasDb(),
        },
        recent: recent.data || [],
      },
    });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// ---------------------------------------------------------------- tickets (proxy)
app.get('/api/tickets', staffAuth, async (req, res) => {
  try {
    const data = await prowlpay.listTickets(req.query);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

app.get('/api/tickets/:id', staffAuth, async (req, res) => {
  try {
    const data = await prowlpay.getTicket(req.params.id);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// ---------------------------------------------------------------- triage
async function runTriage(ticketId) {
  const { data: ticket } = await prowlpay.getTicket(ticketId);
  let lookup = null;
  if (ticket.transactionReference || ticket.amount != null) {
    try {
      const res = await prowlpay.lookupTransaction({
        ticket_id: ticket.id,
        reference: ticket.transactionReference || undefined,
        amount: ticket.amount != null ? ticket.amount : undefined,
      });
      lookup = res.data || null;
    } catch (err) {
      console.error('[Agent] transaction lookup failed (triage continues without it):', err.message);
    }
  }
  const result = triage(ticket, lookup, ESCALATION_AMOUNT_KES);
  return { ticket, lookup, result };
}

app.post('/api/tickets/:id/triage', staffAuth, async (req, res) => {
  try {
    const { ticket, lookup, result } = await runTriage(req.params.id);
    await logDecision({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      decision: `TRIAGE:${result.decision}`,
      reason: result.reason,
      confidence: result.confidence,
      channel: result.channel,
    });
    res.json({ success: true, data: { ticketNumber: ticket.ticketNumber, ...result, lookup } });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// ---------------------------------------------------------------- AI draft (NVIDIA)
// Staff-only, read-only: drafts an AI reply for a ticket using NVIDIA NIM.
// Never sends anything to a merchant; sending still goes through the
// guarded auto-reply endpoint below. If triage says ESCALATE, no AI draft
// is generated and the template draft is not used either - staff handle
// escalated tickets. If NVIDIA fails, falls back to the rule-based template
// draft from triage so the UI still has a draft.
app.post('/api/tickets/:id/draft', staffAuth, async (req, res) => {
  try {
    const { ticket, lookup, result } = await runTriage(req.params.id);
    let aiDraft = null;
    let aiError = null;
    if (result.decision === 'LOW_RISK') {
      try {
        const out = await ai.draftReply(ticket, lookup);
        aiDraft = out.draft;
        await logDecision({
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          decision: 'AI_DRAFT',
          reason: 'NVIDIA draft via ' + out.model,
          confidence: result.confidence,
          channel: result.channel,
        });
      } catch (err) {
        aiError = err.message;
      }
    }
    res.json({
      success: true,
      data: {
        ticketNumber: ticket.ticketNumber,
        triage: result,
        draftReply: aiDraft || result.draftReply,
        aiUsed: !!aiDraft,
        aiModel: ai.model,
        aiError,
      },
    });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// ---------------------------------------------------------------- auto-reply
// Guarded: refuses unless the effective auto-reply value is true. Even then it only
// sends when triage says LOW_RISK; anything else is escalated instead.
// `manual: true` in the body means a staff member approved the draft in the
// UI — it still requires LOW_RISK triage, and is logged as a manual send.
app.post('/api/tickets/:id/auto-reply', staffAuth, async (req, res) => {
  try {
    if (!(await effectiveAutoReplyEnabled()) && !req.body?.manual) {
      return res.status(403).json({
        success: false,
        message: 'Auto-reply is OFF. Turn it on in Settings (auto-reply toggle) to let the agent send low-risk replies on its own; staff can still send an approved draft manually.',
      });
    }
    const { ticket, result } = await runTriage(req.params.id);
    await logDecision({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      decision: result.decision === 'LOW_RISK' ? 'AUTO_REPLY' : 'AUTO_ESCALATE',
      reason: result.reason,
      confidence: result.confidence,
      channel: result.channel,
    });

    if (result.decision === 'ESCALATE') {
      const escalated = await prowlpay.escalateTicket(ticket.id, {
        reason: `Auto-escalated by Prowl Agent: ${result.escalationReason}`,
        escalatedTo: null,
      });
      return res.json({ success: true, data: { action: 'escalated', triage: result, prowlpay: escalated.data } });
    }

    const message = (req.body?.message || result.draftReply || '').trim();
    if (!message) return res.status(400).json({ success: false, message: 'No reply draft available' });
    const replied = await prowlpay.replyToTicket(ticket.id, {
      message,
      channel: req.body?.channel || result.channel,
      status: 'IN_PROGRESS',
    });
    return res.json({ success: true, data: { action: 'replied', triage: result, prowlpay: replied.data } });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// ---------------------------------------------------------------- escalate (manual)
app.post('/api/tickets/:id/escalate', staffAuth, async (req, res) => {
  try {
    const { reason, escalatedTo } = req.body || {};
    if (!reason?.trim()) return res.status(400).json({ success: false, message: 'Escalation reason is required' });
    const data = await prowlpay.escalateTicket(req.params.id, { reason: reason.trim(), escalatedTo });
    await logDecision({
      ticketId: req.params.id,
      ticketNumber: data.data?.ticket?.ticketNumber || null,
      decision: 'MANUAL_ESCALATE',
      reason: reason.trim(),
      confidence: null,
      channel: null,
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

// ---------------------------------------------------------------- frontend
const distDir = path.join(__dirname, '..', '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path === '/health') return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => res.json({ ok: true, service: 'prowl-agent', ui: 'frontend not built — run npm run build' }));
}

initDb().catch((err) => console.error('[Agent DB] init failed, continuing with JSONL fallback:', err.message));

app.listen(PORT, '127.0.0.1', async () => {
  const enabled = await effectiveAutoReplyEnabled();
  console.log(`[Agent] prowl-agent listening on 127.0.0.1:${PORT} (auto-reply ${enabled ? 'ENABLED' : 'OFF'}, escalation threshold KES ${ESCALATION_AMOUNT_KES})`);
});
