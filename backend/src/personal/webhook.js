// GitHub webhook endpoint (plan §3.2). Mounted BEFORE express.json() in
// backend/src/index.js — this router uses express.raw() so the HMAC is
// computed over the exact bytes GitHub sent. If the JSON parser runs first,
// the bytes change and every signature fails (the JuneX lesson).
//
// Phase 1: verify the signature, dedup on X-GitHub-Delivery, acknowledge.
// Turning deliveries into alert_events is Phase 2 (ingestion), so accepted
// deliveries are logged and stored for dedup only — nothing is alerted yet.
const express = require('express');
const { query } = require('../db');
const { verifyWebhookSignature } = require('./github');

const router = express.Router();
router.use(express.raw({ type: 'application/json', limit: '1mb' }));

router.post('/github', async (req, res) => {
  const secret = process.env.GITHUB_WEBHOOK_SECRET || '';
  const signature = req.get('X-Hub-Signature-256') || '';
  const deliveryId = req.get('X-GitHub-Delivery') || '';
  const event = req.get('X-GitHub-Event') || '';
  if (!secret) {
    return res.status(503).json({ success: false, message: 'GitHub webhook is not configured (GITHUB_WEBHOOK_SECRET)' });
  }
  if (!deliveryId) {
    return res.status(400).json({ success: false, message: 'Missing X-GitHub-Delivery header' });
  }
  if (!verifyWebhookSignature(secret, req.body, signature)) {
    return res.status(401).json({ success: false, message: 'Invalid webhook signature' });
  }
  // Dedup: one row per delivery id. A GitHub retry of the same delivery
  // gets a 200 with duplicate: true and is never processed twice.
  try {
    const { rows } = await query(
      `INSERT INTO github_webhook_deliveries (delivery_id, event)
       VALUES ($1, $2) ON CONFLICT (delivery_id) DO NOTHING RETURNING delivery_id`,
      [deliveryId, event],
    );
    if (!rows.length) return res.json({ success: true, duplicate: true });
  } catch (err) {
    // No DB (DATABASE_URL unset) — cannot dedup durably. Acknowledge anyway
    // so GitHub does not retry-storm, and log loudly.
    console.error('[PROWL webhook] dedup write failed, acknowledging without dedup:', err.message);
  }
  console.log(`[PROWL webhook] github event ${event} delivery ${deliveryId} accepted (event processing is Phase 2)`);
  return res.json({ success: true, event });
});

module.exports = router;
