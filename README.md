# Prowl Agent — AI support-ticket agent for ProwlPay

Separate service at **agent.prowlpay.co.ke**. It helps ProwlPay staff manage
support tickets: triage, draft low-risk replies, and escalate the rest to a
human. It is a **separate repo and VPS directory** from ProwlPay
(`/var/www/prowl-agent`, PM2 process `prowl-agent`, port 5006).

## ProwlPay is the source of truth for tickets

The agent owns **no ticket tables and no money tables**. It reads tickets
and writes replies / status / escalation back through ProwlPay's scoped
service-token API (`/api/v1/agent/*`, header `X-Agent-Token`), and never
writes to the ProwlPay database directly. Merchant dashboard, admin inbox
and agent stay in sync because everything goes through that API.

The agent owns only its own audit tables (created at startup when
`DATABASE_URL` is set):

- `ai_decisions` (id, ticket_id, ticket_number, decision, reason, confidence, channel, created_at)
- `escalation_config` (key, value)

Without `DATABASE_URL` the agent still runs and audits to
`backend/data/audit.jsonl` (with a startup warning).

## Dashboard

The console follows ProwlPay's dashboard structure
(`src/components/DashboardLayout.tsx`, modelled on ProwlPay's
`DashboardLayout`): a fixed left sidebar (Overview, Tickets, Settings)
with active-item highlighting, a slim top header, and a scrollable main
area (`p-4 sm:p-6 max-w-7xl mx-auto`).

- `/` **Overview** — stat cards (total / open / escalated / AI-handled),
  agent status (threshold, auto-reply, channel, audit DB), and recent
  tickets. All numbers come from `GET /api/overview`, which counts real
  tickets via ProwlPay (`meta.total` per status) and real AI decisions
  from the agent's own `ai_decisions` audit table. No mock data.
- `/tickets` **Inbox** — status/category filters, refresh, ticket table
  (ticket, subject, merchant, category, amount, AI status, status,
  opened). Deep-linkable, e.g. `/tickets?status=OPEN`.
- `/tickets/:id` **Ticket detail** — triage, approve & send draft,
  escalate.
- `/settings` **Settings** — escalation threshold, auto-reply, channel
  (read-only; driven by VPS `.env`).

## How triage / escalation works

`backend/src/triage.js` — pure function, no I/O:

- **ESCALATE** when any of these hold:
  - amount >= `AGENT_ESCALATION_AMOUNT_KES` (default **KES 50,000**)
  - category/message indicates a refund, manual settlement, or fraud
  - the merchant asked for a human ("human", "agent", "person", …)
  - the ticket was already escalated before (repeat)
  - low confidence: a payment/payout ticket with an amount/reference where
    the ProwlPay transaction lookup found nothing to confirm against
- **LOW_RISK** otherwise, with a drafted reply from a per-category template
  (`PAYMENT_ISSUE` / `ACCOUNT` / `API` / `PAYOUT` / `BILLING` / `OTHER`).
  When a transaction reference is present the draft includes the looked-up
  transaction status (via `GET /api/v1/agent/lookup/transaction`).

**Channel:** per-ticket `channel` if set; else WhatsApp if the merchant has a
phone number, else email if there is an email, else in-app. ProwlPay
enforces WhatsApp opt-in + verified-number checks server-side on its reply
endpoint and falls back to in-app — the agent never sends WhatsApp itself.

## Auto-reply is OFF by default

`AGENT_AUTO_REPLY_ENABLED=false`. When off, the agent never sends a reply
on its own: staff review the draft in the Inbox UI and press **Send reply**
(manual send still requires a LOW_RISK triage). When the flag is true, the
agent sends low-risk replies itself and escalates everything else (ProwlPay
then WhatsApps support staff using its approved template).

## Setup

```bash
cp .env.example .env   # fill in AGENT_API_TOKEN + AGENT_ADMIN_PASSWORD
npm install
npm run build          # typecheck + vite build (frontend -> dist/)
npm start              # serves API + frontend on PORT (default 5006)
```

Dev: `npm run dev` (Vite on 5173, proxies `/api` to `127.0.0.1:5006`) and
`npm run backend:dev` in a second terminal.

## Env vars

| Var | Purpose |
| --- | --- |
| `PORT` | Agent port (default 5006) |
| `PROWLPLAY_API_URL` | ProwlPay base URL (`http://127.0.0.1:3000` on the VPS, else `https://prowlpay.co.ke`) |
| `AGENT_API_TOKEN` | Service token — copy from `/var/www/prowlpay/.env`, never generate a new one |
| `AGENT_ESCALATION_AMOUNT_KES` | Escalation threshold, default 50000 |
| `AGENT_AUTO_REPLY_ENABLED` | `false` by default — see above |
| `DATABASE_URL` | Optional Postgres for audit tables; JSONL fallback otherwise |
| `AGENT_ADMIN_PASSWORD` | Staff console password (v1-only single password) |

## Staff login (v1-only)

The console login is a single staff password from env
(`AGENT_ADMIN_PASSWORD`), checked in constant time, with random in-memory
session tokens (12h). This is **NOT production-grade SSO** — it is enough
for v1 staff use behind the console; replace with proper auth before
widening access.

## Theme

Tailwind wolf palette + component classes (`.card`, `.btn-primary`, …)
copied exactly from ProwlPay (`tailwind.config.js`, `src/index.css`):
wolf 500 `#3B6D11`, 600 `#27500A`, 700 `#173404`, 50 `#EAF3DE`,
Inter font, JetBrains Mono.

## Deploy (VPS)

```bash
# in /var/www/prowl-agent
npm install && npm run build
pm2 start backend/src/index.js --name prowl-agent   # cwd: /var/www/prowl-agent
pm2 save
# nginx: /etc/nginx/sites-available/agent.prowlpay.co.ke proxies to 127.0.0.1:5006
# certbot --nginx -d agent.prowlpay.co.ke
```

## What the agent never does

- Never commits or logs `AGENT_API_TOKEN` or any secret.
- Never edits `/var/www/prowlpay` code or money/Daraja code.
- Never sends a reply or WhatsApp to a real merchant unless auto-reply is
  explicitly enabled (or a staff member approves a draft in the UI).

## AI drafts (NVIDIA NIM)
- POST /api/tickets/:id/draft (staff auth) runs rule-based triage first,
  then asks NVIDIA NIM to draft a reply. Draft only - it never sends.
  If triage says ESCALATE, no AI draft is made. If NVIDIA fails, the
  template draft from triage is returned instead.
- Config: NVIDIA_API_KEY, NVIDIA_MODEL
  (default nvidia/nemotron-3.5-lightning-30b-a3b),
  NVIDIA_API_BASE_URL (default https://integrate.api.nvidia.com/v1).
  Code: backend/src/ai.js (OpenAI-compatible /chat/completions).
- Model verified 2026-11-26 with a real inference call: the old
  meta/llama-3.1-8b-instruct default is end of life (HTTP 410, EOL
  2026-08-26); google/gemma-3-12b-it returns 404 for this account;
  mistralai/mistral-large-4-1t-a52b took about 24s. Nemotron Lightning
  answered in about 2.8s with a correct draft.

## PROWL Personal — personal alerts agent (Phase 1, foundation)

A second agent under the PROWL brand, for anyone (not just ProwlPay
merchants): connect Gmail, GitHub, and Calendar, set rules for what is
worth interrupting you about, and get alerts on WhatsApp. ProwlPay stays
payments; PROWL is the agent brand. The staff console above is untouched
— different auth, different routes, different users.

Phase 1 builds the foundation only: DB tables, personal user auth,
Google OAuth connect, GitHub App install + webhook endpoint, and default
rules. No alerting, no polling, no WhatsApp sending yet (later phases).

### Run the migration (once, after review)

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/001_prowl_personal.sql
```

Idempotent (safe to re-run). Creates `prowl_users` (+ preference
columns), `user_connections`, `alert_rules`, `alert_events`,
`alert_decisions`, `alert_deliveries`, `digests`, `user_credits`,
`credit_transactions`, and `github_webhook_deliveries` (dedup for the
GitHub webhook; not in plan §7, added because dedup needs durable
storage). No extensions required. Never run against the ProwlPay DB.

### Personal surface

- `/app/signup`, `/app/login` — email + password (bcrypt, 12 rounds),
  WhatsApp number collected at signup. 30 free credits on signup.
- `/app` — home: credits, connections, WhatsApp number.
- `/app/connections` — connect Google (Gmail + Calendar, read-only
  scopes) and the GitHub App; disconnect revokes tokens and disables the
  source's rules (kept, so they re-enable on reconnect).
- Sessions are random tokens in memory (7-day expiry), token in
  localStorage `prowl-user-token` — separate from the staff token.

### Connect flows

- Google: `GET /api/personal/connections/google/start` (login required)
  → Google consent → `GET /api/personal/connections/google/callback`.
  Needs `GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI`
  and `PROWL_ENCRYPTION_KEY` (AES-256-GCM for stored tokens). Without
  them the flow answers 503 "not configured yet" — nothing is faked.
- GitHub: `GET /api/personal/connections/github/start` → App install
  page → `GET /api/personal/connections/github/callback` with
  `installation_id`. Needs `GITHUB_APP_SLUG / GITHUB_WEBHOOK_SECRET`.
- Webhook: `POST /webhooks/github` verifies `X-Hub-Signature-256`
  (HMAC-SHA256, raw body — mounted before `express.json()` on purpose),
  dedups on `X-GitHub-Delivery`, acknowledges. Event processing is
  Phase 2.
- Connecting a source creates its conservative default rules (plan
  §4.2): important mail / review requests / CI failures alert instantly,
  everything else rolls into the 7am digest. Reconnecting never
  duplicates rules the user already has.

### Still stubbed / blocked (not Phase 1)

- WhatsApp number verification: stubbed to "verify by SMS code" — the
  number is stored, `whatsapp_verified_at` stays NULL. The inbound
  webhook flow is a ProwlPay-side addition.
- GCP OAuth client and GitHub App do not exist yet — create them, then
  set the env vars in `.env` (see `.env.example`).
- Alerting, polling, digest sending, and the ProwlPay agent-API WhatsApp
  send endpoint are later phases.
