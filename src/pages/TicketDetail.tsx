import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';

interface Reply {
  id: string;
  message: string;
  isAdmin: boolean;
  authorType: string;
  channel: string | null;
  createdAt: string;
}

interface TriageResult {
  decision: string;
  reason: string;
  confidence: number;
  channel: string;
  draftReply: string | null;
  escalationReason: string | null;
}

export default function TicketDetail() {
  const { id } = useParams<{ id: string }>();
  const [ticket, setTicket] = useState<any>(null);
  const [triage, setTriage] = useState<TriageResult | null>(null);
  const [draft, setDraft] = useState('');
  const [channel, setChannel] = useState('in-app');
  const [escalateReason, setEscalateReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function load() {
    if (!id) return;
    setLoading(true);
    api
      .getTicket(id)
      .then((res) => setTicket(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load ticket'))
      .finally(() => setLoading(false));
  }

  useEffect(load, [id]);

  async function runTriage() {
    if (!id) return;
    setBusy('triage');
    setNotice('');
    setError('');
    try {
      const res = await api.triage(id);
      setTriage(res.data);
      if (res.data.draftReply) setDraft(res.data.draftReply);
      if (res.data.channel) setChannel(res.data.channel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Triage failed');
    } finally {
      setBusy('');
    }
  }

  async function sendDraft() {
    if (!id) return;
    setBusy('send');
    setNotice('');
    setError('');
    try {
      const res = await api.autoReply(id, { message: draft, channel, manual: true });
      setNotice(res.data?.action === 'escalated' ? 'Ticket escalated instead of replied (triage said escalate).' : 'Reply sent.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Send failed');
    } finally {
      setBusy('');
    }
  }

  async function escalate() {
    if (!id) return;
    setBusy('escalate');
    setNotice('');
    setError('');
    try {
      await api.escalate(id, { reason: escalateReason || triage?.escalationReason || 'Escalated by staff from Prowl Agent' });
      setNotice('Ticket escalated. Support staff have been notified on WhatsApp by ProwlPay.');
      setEscalateReason('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Escalation failed');
    } finally {
      setBusy('');
    }
  }

  if (loading) return <div className="card text-sm text-gray-500">Loading ticket…</div>;
  if (error && !ticket) return <div className="card text-sm text-red-600">{error}</div>;
  if (!ticket) return <div className="card text-sm text-gray-500">Ticket not found.</div>;

  const replies: Reply[] = ticket.replies || [];
  const merchant = ticket.merchant || {};

  return (
    <div>
      <Link to="/tickets" className="text-sm text-wolf-600 dark:text-wolf-300">← Back to inbox</Link>
      <div className="page-header mt-3">
        <div>
          <h1 className="page-title">{ticket.ticketNumber} — {ticket.subject}</h1>
          <p className="page-sub">
            {ticket.category} · {ticket.priority} · {ticket.status}
            {ticket.amount != null ? ` · KES ${Number(ticket.amount).toLocaleString()}` : ''}
            {ticket.transactionReference ? ` · ref ${ticket.transactionReference}` : ''}
          </p>
        </div>
      </div>

      {notice && <div className="card mb-4 text-sm text-wolf-700 dark:text-wolf-300">{notice}</div>}
      {error && <div className="card mb-4 text-sm text-red-600">{error}</div>}

      <div className="grid md:grid-cols-3 gap-4">
        <div className="md:col-span-2 space-y-4">
          <div className="card">
            <h2 className="font-medium mb-2">Merchant message</h2>
            <p className="text-sm whitespace-pre-wrap">{ticket.message}</p>
            <p className="text-xs text-gray-400 mt-3">Opened {new Date(ticket.createdAt).toLocaleString()}</p>
          </div>

          <div className="card">
            <h2 className="font-medium mb-3">Replies ({replies.length})</h2>
            {replies.length === 0 && <p className="text-sm text-gray-500">No replies yet.</p>}
            <div className="space-y-3">
              {replies.map((r) => (
                <div key={r.id} className="border border-gray-100 dark:border-gray-800 rounded-lg p-3">
                  <div className="flex gap-2 items-center mb-1">
                    <span className={r.authorType === 'AI' ? 'badge-blue' : 'badge-gray'}>
                      {r.authorType === 'AI' ? 'AI' : 'Staff'}
                    </span>
                    {r.channel && <span className="badge-gray">{r.channel}</span>}
                    <span className="text-xs text-gray-400">{new Date(r.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{r.message}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card">
            <h2 className="font-medium mb-2">Merchant</h2>
            <p className="text-sm">{merchant.business_name || ticket.merchantBusinessName || ticket.merchantName || '—'}</p>
            <p className="text-sm text-gray-500">{merchant.email || ticket.merchantEmail || ticket.contactEmail || ''}</p>
            <p className="text-sm text-gray-500">{merchant.phone || ''}</p>
          </div>

          <div className="card">
            <h2 className="font-medium mb-2">Triage</h2>
            {!triage && (
              <button className="btn-primary" onClick={runTriage} disabled={busy === 'triage'}>
                {busy === 'triage' ? 'Triaging…' : 'Run triage'}
              </button>
            )}
            {triage && (
              <div className="space-y-2 text-sm">
                <p>
                  Decision:{' '}
                  {triage.decision === 'LOW_RISK' ? (
                    <span className="badge-green">LOW RISK</span>
                  ) : (
                    <span className="badge-red">ESCALATE</span>
                  )}
                </p>
                <p className="text-gray-500">{triage.reason}</p>
                <p className="text-gray-500">Confidence: {Math.round(triage.confidence * 100)}% · Channel: {triage.channel}</p>
                <button className="btn-ghost" onClick={runTriage} disabled={busy === 'triage'}>Re-run triage</button>
              </div>
            )}
          </div>

          {triage?.decision === 'LOW_RISK' && (
            <div className="card">
              <h2 className="font-medium mb-2">Approve &amp; send draft</h2>
              <label className="label" htmlFor="channel">Channel</label>
              <select id="channel" className="select mb-3" value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="in-app">In-app</option>
                <option value="email">Email</option>
                <option value="whatsapp">WhatsApp</option>
              </select>
              <label className="label" htmlFor="draft">Draft reply</label>
              <textarea
                id="draft"
                className="input"
                rows={6}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button className="btn-primary mt-3" onClick={sendDraft} disabled={busy === 'send' || !draft.trim()}>
                {busy === 'send' ? 'Sending…' : 'Send reply'}
              </button>
              <p className="text-xs text-gray-400 mt-2">
                Sending goes through ProwlPay, which enforces WhatsApp opt-in / verified-number checks.
              </p>
            </div>
          )}

          <div className="card">
            <h2 className="font-medium mb-2">Escalate to a human</h2>
            <label className="label" htmlFor="esc-reason">Reason</label>
            <input
              id="esc-reason"
              className="input"
              value={escalateReason}
              onChange={(e) => setEscalateReason(e.target.value)}
              placeholder={triage?.escalationReason || 'Why does a human need this?'}
            />
            <button className="btn-danger mt-3" onClick={escalate} disabled={busy === 'escalate'}>
              {busy === 'escalate' ? 'Escalating…' : 'Escalate'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
