// Overview — the agent's home page, mirroring ProwlPay's DashboardHome
// layout: page header, stat cards in a 2/4-col grid, then a two-column
// grid with an agent-status card and a recent-tickets table. Every number
// comes from GET /api/overview (real ProwlPay ticket counts + the agent's
// own ai_decisions audit counts). No mock data.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Bot, Inbox, Ticket } from 'lucide-react';
import { api, OverviewData, Ticket as TicketType } from '../api';

function statusBadge(status: string) {
  if (status === 'OPEN') return <span className="badge-red">OPEN</span>;
  if (status === 'IN_PROGRESS') return <span className="badge-amber">IN PROGRESS</span>;
  if (status === 'RESOLVED') return <span className="badge-green">RESOLVED</span>;
  return <span className="badge-gray">{status}</span>;
}

function StatCard({ icon: Icon, label, value, sub, to }: {
  icon: typeof Inbox; label: string; value: string | number; sub: string; to: string;
}) {
  return (
    <Link to={to} className="card p-3 sm:p-4 hover:border-wolf-200 dark:hover:border-wolf-900/60 transition-colors">
      <div className="flex items-center gap-2 mb-3">
        <span className="w-8 h-8 rounded-lg bg-wolf-50 dark:bg-wolf-900/30 flex items-center justify-center flex-shrink-0">
          <Icon size={15} className="text-wolf-600 dark:text-wolf-400" />
        </span>
        <p className="text-xs text-gray-400 dark:text-gray-500 font-medium">{label}</p>
      </div>
      <p className="text-2xl font-semibold text-gray-900 dark:text-white">{value}</p>
      <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{sub}</p>
    </Link>
  );
}

function StatSkeleton() {
  return (
    <div className="card p-3 sm:p-4">
      <div className="skeleton mb-3 h-3 w-2/3" />
      <div className="skeleton mb-2 h-7 w-1/2" />
      <div className="skeleton h-3 w-3/4" />
    </div>
  );
}

export default function Overview() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  function load() {
    setLoading(true);
    setError('');
    api.overview()
      .then((res) => setData(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load overview'))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  const t = data?.tickets;
  const recent: TicketType[] = data?.recent || [];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-lg font-medium text-gray-900 dark:text-white">Overview</h1>
          <p className="text-sm text-gray-400 dark:text-gray-500">Support tickets at a glance — ProwlPay is the source of truth.</p>
        </div>
        <Link to="/tickets" className="btn-primary text-xs py-1.5 px-3 self-start sm:self-auto">
          <Inbox size={13} /> Go to inbox
        </Link>
      </div>

      {error && (
        <div className="card mb-4 text-sm text-red-600 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button className="btn-ghost flex-shrink-0" onClick={load}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          {[0, 1, 2, 3].map((i) => <StatSkeleton key={i} />)}
        </div>
      ) : t ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          <StatCard icon={Ticket} label="Total tickets" value={t.total} sub={`${t.resolved} resolved · ${t.closed} closed`} to="/tickets" />
          <StatCard icon={Inbox} label="Open" value={t.open} sub={`${t.inProgress} in progress`} to="/tickets?status=OPEN" />
          <StatCard icon={AlertTriangle} label="Escalated" value={t.escalated} sub={t.escalatedExact ? 'Tickets awaiting a human' : 'Escalations logged by the agent'} to="/tickets" />
          <StatCard icon={Bot} label="AI-handled" value={data?.ai.handled ?? 0} sub={`${data?.ai.triaged ?? 0} tickets triaged`} to="/tickets" />
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className="card p-3 sm:p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-medium text-gray-900 dark:text-white">Agent status</h2>
            <Link to="/settings" className="btn-ghost text-xs">Settings →</Link>
          </div>
          {loading ? (
            <div className="space-y-3 py-2">
              {['a', 'b', 'c'].map((k) => <div key={k} className="skeleton h-8 w-full" />)}
            </div>
          ) : data ? (
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-gray-500">Escalation threshold</dt>
                <dd className="font-medium">KES {Number(data.config.escalationAmountKes).toLocaleString()}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-gray-500">Auto-reply</dt>
                <dd>
                  {data.config.autoReplyEnabled ? (
                    <span className="badge-amber">ENABLED</span>
                  ) : (
                    <span className="badge-green">OFF — drafts need approval</span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-gray-500">Channel default</dt>
                <dd className="text-right text-gray-700 dark:text-gray-300">{data.config.channelDefault}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-gray-500">Audit log</dt>
                <dd>{data.config.db ? 'Postgres (ai_decisions)' : 'JSONL fallback'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-gray-500">ProwlPay API</dt>
                <dd className="font-mono text-xs break-all text-right">{data.config.prowlpayApi}</dd>
              </div>
            </dl>
          ) : !error ? (
            <p className="text-sm text-gray-500">No status available.</p>
          ) : null}
        </div>

        <div className="card p-3 sm:p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-medium text-gray-900 dark:text-white">Recent tickets</h2>
            <Link to="/tickets" className="btn-ghost text-xs inline-flex items-center gap-1">
              View all <ArrowRight size={12} />
            </Link>
          </div>
          {loading ? (
            <div className="space-y-3 py-2">
              {['a', 'b', 'c', 'd'].map((k) => <div key={k} className="skeleton h-8 w-full" />)}
            </div>
          ) : recent.length === 0 ? (
            <div className="text-center py-10">
              <Inbox size={28} className="mx-auto text-gray-300 dark:text-gray-700 mb-2" />
              <p className="text-sm text-gray-400 dark:text-gray-500">No tickets yet</p>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-3 sm:mx-0">
              <table className="w-full text-xs min-w-[420px]">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-gray-800">
                    <th className="text-left py-2.5 px-3 sm:px-0 text-gray-400 dark:text-gray-500 font-medium">Ticket</th>
                    <th className="text-left py-2.5 text-gray-400 dark:text-gray-500 font-medium">Subject</th>
                    <th className="text-left py-2.5 text-gray-400 dark:text-gray-500 font-medium">Merchant</th>
                    <th className="text-left py-2.5 text-gray-400 dark:text-gray-500 font-medium">Status</th>
                    <th className="text-left py-2.5 pr-3 sm:pr-0 text-gray-400 dark:text-gray-500 font-medium">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((ticket) => (
                    <tr key={ticket.id} className="border-t border-gray-50 dark:border-gray-800/50 hover:bg-gray-50/50 dark:hover:bg-gray-800/20">
                      <td className="py-2.5 px-3 sm:px-0 font-mono">
                        <Link to={`/tickets/${ticket.id}`} className="text-wolf-600 dark:text-wolf-300">{ticket.ticketNumber}</Link>
                      </td>
                      <td className="py-2.5 text-gray-600 dark:text-gray-300 truncate max-w-[160px]">
                        <Link to={`/tickets/${ticket.id}`} className="hover:underline">{ticket.subject}</Link>
                      </td>
                      <td className="py-2.5 text-gray-500 truncate max-w-[110px]">{ticket.merchantBusinessName || ticket.merchantName || '—'}</td>
                      <td className="py-2.5">{statusBadge(ticket.status)}</td>
                      <td className="py-2.5 pr-3 sm:pr-0 text-gray-400 dark:text-gray-500 whitespace-nowrap">
                        {new Date(ticket.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
