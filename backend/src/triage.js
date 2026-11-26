// Triage: decide whether a ticket is low-risk (agent may draft/reply) or
// must be escalated to a human. Pure function over the ticket + an optional
// transaction lookup — no I/O, no writes.
//
// Escalate when ANY of these hold:
//  - amount >= escalation threshold (default KES 50,000, env
//    AGENT_ESCALATION_AMOUNT_KES)
//  - category/message indicates a refund, manual settlement, or fraud
//  - the merchant asked for a human ("human", "agent", "person", ...)
//  - the ticket was already escalated before (repeat / still open after
//    escalation)
//  - low confidence: a payment/payout ticket with an amount or reference
//    where the transaction lookup found nothing to confirm against
// Otherwise low-risk, with a drafted reply from a per-category template.

const HUMAN_REQUEST = /\b(human|real person|agent|someone|person|call me|phone me|speak to)\b/i;
const REFUND = /\b(refund|reimburse|money back|reverse|reversal|chargeback)\b/i;
const MANUAL_SETTLEMENT = /\b(manual settlement|settle manually|settle to|pay.?out to bank|bank transfer|send to my bank)\b/i;
const FRAUD = /\b(fraud|scam|stolen|hacked|unauthori[sz]ed|compromised|phish)\b/i;

const TEMPLATES = {
  PAYMENT_ISSUE: (t, tx) =>
    `Hi ${t.merchantName || 'there'}, thanks for raising ticket ${t.ticketNumber}. ` +
    `We have checked your payment${tx ? ` (reference ${tx.reference}, KES ${tx.amount}, status: ${tx.status})` : ''} ` +
    `and will update you here once our review is complete. If this payment was time-sensitive, please share the M-PESA confirmation code and the customer's phone number so we can trace it faster.`,
  ACCOUNT: (t) =>
    `Hi ${t.merchantName || 'there'}, thanks for raising ticket ${t.ticketNumber}. ` +
    `We are looking into your account issue. Please confirm the email address on the account and, if you recently changed any details, what changed — that will help us resolve this quickly.`,
  API: (t) =>
    `Hi ${t.merchantName || 'there'}, thanks for raising ticket ${t.ticketNumber}. ` +
    `We are checking the API issue you reported. Please share the endpoint you called, the request ID or error message you received, and the time it happened so we can trace it in our logs.`,
  PAYOUT: (t, tx) =>
    `Hi ${t.merchantName || 'there'}, thanks for raising ticket ${t.ticketNumber}. ` +
    `We are checking your payout${tx ? ` (KES ${tx.amount}, status: ${tx.status})` : ''}. ` +
    `Payouts are processed in batches; if the payout shows as processed on your dashboard and the funds have still not arrived after 24 hours, please share the receiving till/paybill number and we will follow up with the provider.`,
  BILLING: (t) =>
    `Hi ${t.merchantName || 'there'}, thanks for raising ticket ${t.ticketNumber}. ` +
    `We are reviewing your billing question. Please share the invoice or transaction reference and the amount involved so we can check it against your account.`,
  OTHER: (t) =>
    `Hi ${t.merchantName || 'there'}, thanks for raising ticket ${t.ticketNumber}. ` +
    `We have received your message and a support agent is reviewing it. We will reply here with an update shortly.`,
};

function pickChannel(ticket) {
  // Per-ticket channel wins. Otherwise WhatsApp when the merchant has a
  // phone number, else email when there is an email, else in-app.
  // NOTE: ProwlPay enforces WhatsApp opt-in + verified-number checks
  // server-side on its reply endpoint and falls back to in-app if the
  // merchant is not eligible — the agent never sends WhatsApp itself.
  if (ticket.channel) return ticket.channel;
  const merchant = ticket.merchant || {};
  if (merchant.phone) return 'whatsapp';
  if (ticket.merchantEmail || ticket.contactEmail || merchant.email) return 'email';
  return 'in-app';
}

function triage(ticket, lookup, escalationAmountKes) {
  const reasons = [];
  const message = `${ticket.subject || ''} ${ticket.message || ''}`;
  const amount = ticket.amount == null ? null : Number(ticket.amount);

  if (amount != null && Number.isFinite(amount) && amount >= escalationAmountKes) {
    reasons.push(`amount KES ${amount} is at or above the escalation threshold KES ${escalationAmountKes}`);
  }
  if (REFUND.test(message)) reasons.push('message indicates a refund request');
  if (MANUAL_SETTLEMENT.test(message)) reasons.push('message indicates a manual settlement request');
  if (FRAUD.test(message)) reasons.push('message indicates possible fraud');
  if (HUMAN_REQUEST.test(message)) reasons.push('merchant asked for a human');
  if (ticket.aiStatus === 'ESCALATED' || ticket.escalatedAt) {
    reasons.push('ticket was already escalated before');
  }

  // Low confidence: payment/payout ticket with something to verify, but the
  // lookup found nothing to confirm it against.
  const needsLookup = ['PAYMENT_ISSUE', 'PAYOUT'].includes(ticket.category);
  if (needsLookup && lookup && (amount != null || ticket.transactionReference)) {
    const found = (lookup.transactions && lookup.transactions.length > 0) ||
      (lookup.payouts && lookup.payouts.length > 0);
    if (!found) reasons.push('low confidence: no matching transaction or payout found for the reference/amount');
  }

  const channel = pickChannel(ticket);
  const tx = lookup && lookup.transactions && lookup.transactions[0]
    ? lookup.transactions[0]
    : lookup && lookup.payouts && lookup.payouts[0]
      ? lookup.payouts[0]
      : null;

  if (reasons.length > 0) {
    return {
      decision: 'ESCALATE',
      reason: reasons.join('; '),
      confidence: 0.9,
      channel,
      draftReply: null,
      escalationReason: reasons.join('; '),
    };
  }

  const template = TEMPLATES[ticket.category] || TEMPLATES.OTHER;
  return {
    decision: 'LOW_RISK',
    reason: 'no escalation signal: amount below threshold, no refund/settlement/fraud/human request',
    confidence: 0.8,
    channel,
    draftReply: template(ticket, tx),
    escalationReason: null,
  };
}

module.exports = { triage, pickChannel, TEMPLATES };
