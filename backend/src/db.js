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

module.exports = { initDb, logDecision, hasDb: () => !!pool };
