// Default alert rules (plan §4.2) — created automatically when a user
// connects a source. Deliberately conservative: silence by default, noise
// only where the user asked for it.
//
// Rule model (plan §4.1): one source + one event per rule, conditions are
// ALL-must-match (AND), first matching rule (lowest priority) decides.
// "Subject contains X or Y" cannot be one AND rule, so each keyword gets
// its own rule. The empty-conditions catch-all (priority 100) is the
// source default. createDefaultRules() is idempotent: if the user already
// has any rule for the source (e.g. they reconnected after editing), it
// leaves their rules alone.
const crypto = require('crypto');
const { query } = require('../db');

const DEFAULT_RULES = {
  gmail: [
    // VIP senders — starts empty, the user adds addresses in the editor.
    { event: 'email_received', conditions: [{ field: 'from', op: 'in', value: [] }], action: 'instant', priority: 10 },
    { event: 'email_received', conditions: [{ field: 'subject', op: 'contains', value: 'invoice' }], action: 'instant', priority: 20 },
    { event: 'email_received', conditions: [{ field: 'subject', op: 'contains', value: 'payment' }], action: 'instant', priority: 20 },
    { event: 'email_received', conditions: [{ field: 'subject', op: 'contains', value: 'receipt' }], action: 'instant', priority: 20 },
    { event: 'email_received', conditions: [{ field: 'subject', op: 'contains', value: 'urgent' }], action: 'instant', priority: 20 },
    // Everything else -> daily digest.
    { event: 'email_received', conditions: [], action: 'digest', priority: 100 },
  ],
  github: [
    { event: 'pr_review_requested', conditions: [{ field: 'is_reviewer', op: 'equals', value: true }], action: 'instant', priority: 10 },
    { event: 'issue_assigned', conditions: [{ field: 'is_assignee', op: 'equals', value: true }], action: 'instant', priority: 20 },
    { event: 'ci_failed', conditions: [{ field: 'is_author', op: 'equals', value: true }], action: 'instant', priority: 30 },
    // Everything else -> daily digest (one catch-all per GitHub event).
    { event: 'pr_opened', conditions: [], action: 'digest', priority: 100 },
    { event: 'pr_review_requested', conditions: [], action: 'digest', priority: 100 },
    { event: 'pr_approved', conditions: [], action: 'digest', priority: 100 },
    { event: 'pr_merged', conditions: [], action: 'digest', priority: 100 },
    { event: 'ci_failed', conditions: [], action: 'digest', priority: 100 },
    { event: 'issue_assigned', conditions: [], action: 'digest', priority: 100 },
  ],
  calendar: [
    // Meeting in 15 minutes. Ingestion (Phase 2) only creates meeting_soon
    // events for meetings the user accepted or organised, so no conditions
    // are needed on the rule itself.
    { event: 'meeting_soon', conditions: [], action: 'instant', priority: 10 },
    // Fallback: once the instant rule is narrowed (accepted-only), anything
    // it no longer matches is muted instead of alerting.
    { event: 'meeting_soon', conditions: [], action: 'mute', priority: 100 },
  ],
};

async function createDefaultRules(userId, source) {
  const defs = DEFAULT_RULES[source];
  if (!defs) throw new Error(`Unknown rule source: ${source}`);
  const existing = await query(
    'SELECT COUNT(*)::int AS c FROM alert_rules WHERE user_id = $1 AND source = $2',
    [userId, source],
  );
  if (existing.rows[0].c > 0) return { created: 0, skipped: true };
  let created = 0;
  for (const def of defs) {
    await query(
      `INSERT INTO alert_rules (id, user_id, source, event, conditions, action, priority, enabled)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, TRUE)`,
      [crypto.randomUUID(), userId, source, def.event, JSON.stringify(def.conditions), def.action, def.priority],
    );
    created += 1;
  }
  return { created, skipped: false };
}

module.exports = { DEFAULT_RULES, createDefaultRules };
