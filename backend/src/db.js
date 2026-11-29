// Agent-owned audit storage. The agent owns ONLY its own tables:
//   ai_decisions       — every triage/auto-reply/escalation decision
//   escalation_config  — key/value config (e.g. threshold overrides)
// It NEVER copies tickets and NEVER stores money data. ProwlPay remains
// the single source of truth for tickets.
//
// If DATABASE_URL is set, Postgres (pg) is used and the tables are created
// at startup, like ProwlPay's db.js pattern. Otherwise the agent runs
// without a DB and audits to a local JSONL file
// (backend/data/audit.jsonl) — see README. A warning is logged either way.

const fs = require('fs');
const path = require('path');

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
let pool = null;

if (DATABASE_URL) {
  // eslint-disable-next-line global-require
  const { Pool } = require('pg');
  pool = new Pool({ connectionString: DATABASE_URL });
  pool.on('error', (err) => console.error('[Agent DB] pool error:', err.message));
}

const JSONL_PATH = path.join(__dirname, '..', 'data', 'audit.jsonl');

async function initDb() {
  if (!pool) {
    console.warn('[Agent DB] DATABASE_URL not set — audit log falls back to backend/data/audit.jsonl');
    return false;
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_decisions (
      id SERIAL PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      ticket_number TEXT,
      decision TEXT NOT NULL,
      reason TEXT,
      confidence NUMERIC,
      channel TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS escalation_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  console.log('[Agent DB] audit tables ready (ai_decisions, escalation_config)');
  return true;
}

async function logDecision({ ticketId, ticketNumber, decision, reason, confidence, channel }) {
  const row = {
    ticket_id: ticketId,
    ticket_number: ticketNumber || null,
    decision,
    reason: reason || null,
    confidence: confidence == null ? null : confidence,
    channel: channel || null,
    created_at: new Date().toISOString(),
  };
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO ai_decisions (ticket_id, ticket_number, decision, reason, confidence, channel)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [row.ticket_id, row.ticket_number, row.decision, row.reason, row.confidence, row.channel],
      );
      return;
    } catch (err) {
      console.error('[Agent DB] failed to insert ai_decision, falling back to JSONL:', err.message);
    }
  }
  try {
    fs.mkdirSync(path.dirname(JSONL_PATH), { recursive: true });
    fs.appendFileSync(JSONL_PATH, `${JSON.stringify(row)}\n`);
  } catch (err) {
    console.error('[Agent DB] failed to write JSONL audit:', err.message);
  }
}

async function getDecisionStats() {
  const zero = { triaged: 0, handled: 0, escalated: 0 };
  const tally = (decision, counts) => {
    if (typeof decision !== 'string') return;
    if (decision.startsWith('TRIAGE:')) counts.triaged += 1;
    else if (decision === 'AUTO_REPLY') counts.handled += 1;
    else if (decision === 'AUTO_ESCALATE' || decision === 'MANUAL_ESCALATE') counts.escalated += 1;
  };
  if (pool) {
    try {
      const { rows } = await pool.query(
        'SELECT decision, COUNT(*)::int AS c FROM ai_decisions GROUP BY decision',
      );
      const counts = { ...zero };
      for (const r of rows) for (let i = 0; i < r.c; i += 1) tally(r.decision, counts);
      return counts;
    } catch (err) {
      console.error('[Agent DB] failed to read ai_decision stats, falling back to JSONL:', err.message);
    }
  }
  try {
    if (!fs.existsSync(JSONL_PATH)) return zero;
    const counts = { ...zero };
    for (const line of fs.readFileSync(JSONL_PATH, 'utf8').split('\n').filter(Boolean)) {
      try { tally(JSON.parse(line).decision, counts); } catch { /* skip bad line */ }
    }
    return counts;
  } catch (err) {
    console.error('[Agent DB] failed to read JSONL audit stats:', err.message);
    return zero;
  }
}


const CONFIG_PATH = path.join(__dirname, '..', 'data', 'config.json');

// Agent-owned key/value config in escalation_config (Postgres), with a
// JSON file fallback when no DB is configured. Used for the auto-reply
// toggle ('auto_reply_enabled' -> 'true'/'false') so a staff toggle in
// Settings survives restarts. Returns the stored string or null.
function readConfigFile() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return {};
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) || {};
  } catch (err) {
    console.error('[Agent DB] failed to read config file:', err.message);
    return {};
  }
}

async function getConfig(key) {
  if (pool) {
    try {
      const { rows } = await pool.query('SELECT value FROM escalation_config WHERE key = $1', [key]);
      return rows.length ? rows[0].value : null;
    } catch (err) {
      console.error('[Agent DB] failed to read config, falling back to file:', err.message);
    }
  }
  const cfg = readConfigFile();
  return cfg[key] == null ? null : String(cfg[key]);
}

async function setConfig(key, value) {
  const stored = String(value);
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO escalation_config (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [key, stored],
      );
      return;
    } catch (err) {
      console.error('[Agent DB] failed to write config, falling back to file:', err.message);
    }
  }
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    const cfg = readConfigFile();
    cfg[key] = stored;
    fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(cfg, null, 2)}\n`);
  } catch (err) {
    console.error('[Agent DB] failed to write config file:', err.message);
    throw err;
  }
}

module.exports = { initDb, logDecision, hasDb: () => !!pool, getDecisionStats, getConfig, setConfig, query, getPool };

// Shared query helper for the PROWL personal modules. Throws a clear
// error when DATABASE_URL is not configured instead of crashing on a
// null pool — personal routes turn that into a 503.
async function query(text, params) {
  if (!pool) throw new Error('DATABASE_URL is not configured');
  return pool.query(text, params);
}

function getPool() {
  return pool;
}
