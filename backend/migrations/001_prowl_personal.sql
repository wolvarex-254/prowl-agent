-- PROWL Personal alerts agent — Phase 1 migration (plan §7).
--
-- Creates the personal-agent tables in the agent's own prowl_agent DB.
-- ProwlPay remains the single source of truth for payments and for
-- WhatsApp delivery rows; these tables are PROWL-owned only.
--
-- NOT auto-run. Review, then run once against the prowl_agent DB:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/001_prowl_personal.sql
--
-- Idempotent: safe to re-run (CREATE TABLE IF NOT EXISTS / ON CONFLICT).
-- No extensions required (no citext, no pgcrypto): ids are UUIDs generated
-- by the app (crypto.randomUUID), emails are stored lower-cased TEXT.
-- Do NOT run against the ProwlPay database.

BEGIN;

CREATE TABLE IF NOT EXISTS prowl_users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  whatsapp_phone TEXT NOT NULL,
  whatsapp_verified_at TIMESTAMPTZ,
  timezone TEXT NOT NULL DEFAULT 'Africa/Nairobi',
  status TEXT NOT NULL DEFAULT 'active',
  quiet_hours_start TIME NOT NULL DEFAULT '22:00',
  quiet_hours_end TIME NOT NULL DEFAULT '07:00',
  digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  digest_time TIME NOT NULL DEFAULT '07:00',
  max_alerts_per_day INT NOT NULL DEFAULT 20,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS user_connections (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES prowl_users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_user_id TEXT,
  provider_email TEXT,
  provider_login TEXT,
  access_token_encrypted TEXT,
  refresh_token_encrypted TEXT,
  token_expires_at TIMESTAMPTZ,
  scopes TEXT[],
  github_installation_id BIGINT,
  gmail_history_id TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  last_sync_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS alert_rules (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES prowl_users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  event TEXT NOT NULL,
  conditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  action TEXT NOT NULL,
  priority INT NOT NULL DEFAULT 10,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_events (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES prowl_users(id) ON DELETE CASCADE,
  connection_id UUID REFERENCES user_connections(id) ON DELETE SET NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  external_id TEXT NOT NULL UNIQUE,
  title TEXT,
  summary TEXT,
  url TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_decisions (
  id UUID PRIMARY KEY,
  alert_event_id UUID NOT NULL REFERENCES alert_events(id) ON DELETE CASCADE,
  rule_id UUID REFERENCES alert_rules(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS digests (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES prowl_users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  template_name TEXT NOT NULL DEFAULT 'prowl_digest_daily',
  status TEXT NOT NULL DEFAULT 'QUEUED',
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS alert_deliveries (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES prowl_users(id) ON DELETE CASCADE,
  alert_event_id UUID REFERENCES alert_events(id) ON DELETE SET NULL,
  digest_id UUID REFERENCES digests(id) ON DELETE SET NULL,
  template_name TEXT NOT NULL,
  recipient_masked TEXT,
  prowlpay_delivery_id TEXT,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  error_code TEXT,
  credits_charged INT NOT NULL DEFAULT 1,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_credits (
  user_id UUID PRIMARY KEY REFERENCES prowl_users(id) ON DELETE CASCADE,
  balance INT NOT NULL DEFAULT 30,
  monthly_cap INT NOT NULL DEFAULT 500,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES prowl_users(id) ON DELETE CASCADE,
  amount INT NOT NULL,
  type TEXT NOT NULL,
  reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Webhook dedup (plan §3.2): one row per GitHub delivery id. Not in plan
-- §7, added because dedup on X-GitHub-Delivery needs durable storage —
-- an in-memory set would lose deliveries across restarts and double-alert.
CREATE TABLE IF NOT EXISTS github_webhook_deliveries (
  delivery_id TEXT PRIMARY KEY,
  event TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_connections_user ON user_connections(user_id);
CREATE INDEX IF NOT EXISTS idx_alert_rules_user_source ON alert_rules(user_id, source);
CREATE INDEX IF NOT EXISTS idx_alert_events_user_created ON alert_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_decisions_event ON alert_decisions(alert_event_id);
CREATE INDEX IF NOT EXISTS idx_alert_deliveries_user_status ON alert_deliveries(user_id, status);
CREATE INDEX IF NOT EXISTS idx_credit_transactions_user_created ON credit_transactions(user_id, created_at DESC);

COMMIT;
