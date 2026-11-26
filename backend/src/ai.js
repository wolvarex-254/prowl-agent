// Prowl Agent — NVIDIA NIM client (OpenAI-compatible chat completions).
// Used ONLY to draft support-reply text for staff review. It never sends
// anything to a merchant: sending still goes through the guarded
// auto-reply endpoint in index.js (AGENT_AUTO_REPLY_ENABLED + LOW_RISK).
//
// Endpoint:  NVIDIA_API_BASE_URL (default https://integrate.api.nvidia.com/v1)
// Auth:      Bearer NVIDIA_API_KEY
// Model:     NVIDIA_MODEL (default nvidia/nemotron-3.5-lightning-30b-a3b)
//
// Model notes (verified live 2026-11-26, key tested with real inference):
// - meta/llama-3.1-8b-instruct (the old ProwlPay default) is END OF LIFE:
//   NVIDIA returns 410 Gone ("reached its end of life on 2026-08-26").
// - google/gemma-3-12b-it is listed by GET /v1/models but returns 404
//   "Function ... Not found for account" for this key — not usable.
// - mistralai/mistral-large-4-1t-a52b works but took ~24s and burns its
//   token budget on reasoning before producing content — poor fit.
// - nvidia/nemotron-3.5-lightning-30b-a3b works: HTTP 200 in ~2.8s, correct
//   draft reply. It is a reasoning model, so max_tokens must stay generous
//   (2048): with max_tokens 700 the reasoning tokens exhausted the budget
//   and content came back null with finish_reason "length" — with the full
//   agent system prompt it used all 700 tokens on reasoning alone, and
//   needed ~1000 reasoning tokens before producing content at 2048.
// - z-ai/glm-5.3-flash never answered within 180s in testing — not used.

const MODEL = (process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b').trim();
const BASE_URL = (process.env.NVIDIA_API_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '');
const API_KEY = (process.env.NVIDIA_API_KEY || '').trim();

function configured() {
  return !!API_KEY;
}

function systemPrompt() {
  return [
    'You are a support agent for ProwlPay, a Kenyan payments platform.',
    'Draft a short, polite reply to a merchant support ticket.',
    'Be concise (one short paragraph, max 3 sentences).',
    'Ask for exactly the missing detail that would let support trace the issue (e.g. the M-PESA confirmation code, phone number, or transaction reference).',
    'Do not promise a refund, a settlement, or a timeline you cannot guarantee.',
    'Do not invent transaction details that are not in the ticket.',
    'Reply with only the draft message, no greeting header or explanation.',
  ].join(' ');
}

function userPrompt(ticket, lookup) {
  const tx = (lookup && lookup.transactions && lookup.transactions[0])
    || (lookup && lookup.payouts && lookup.payouts[0])
    || null;
  const lines = [
    `Ticket ${ticket.ticketNumber || ticket.id} (${ticket.category || 'OTHER'}, ${ticket.status || ''}):`,
    `Subject: ${ticket.subject || '(none)'}`,
    `Message: ${ticket.message || '(none)'}`,
  ];
  if (ticket.amount != null) lines.push(`Amount: KES ${ticket.amount}`);
  if (ticket.transactionReference) lines.push(`Transaction reference: ${ticket.transactionReference}`);
  if (tx) lines.push(`Matched record: ${JSON.stringify({ reference: tx.reference || tx.transactionReference || null, amount: tx.amount ?? null, status: tx.status || null })}`);
  return lines.join('\n');
}

async function draftReply(ticket, lookup) {
  if (!API_KEY) {
    const err = new Error('NVIDIA_API_KEY is not configured');
    err.status = 503;
    throw err;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  let res;
  try {
    res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: systemPrompt() },
          { role: 'user', content: userPrompt(ticket, lookup) },
        ],
        max_tokens: 2048,
        temperature: 0.3,
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const err = new Error((data && (data.detail || data.message)) || `NVIDIA API error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const content = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || '').trim();
  if (!content) {
    const err = new Error('NVIDIA returned an empty reply (reasoning budget exhausted or finish_reason was not "stop")');
    err.status = 502;
    throw err;
  }
  return { draft: content, model: MODEL, usage: (data && data.usage) || null };
}

module.exports = { draftReply, configured, model: MODEL, baseUrl: BASE_URL };
