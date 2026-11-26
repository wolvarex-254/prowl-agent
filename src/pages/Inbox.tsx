import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { api, Ticket } from '../api';

const STATUSES = ['', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
const CATEGORIES = ['', 'PAYMENT_ISSUE', 'ACCOUNT', 'API', 'PAYOUT', 'BILLING', 'OTHER'];

function statusBadge(status: string) {
  if (status === 'OPEN') return <span className="badge-red">OPEN</span>;
  if (status === 'IN_PROGRESS') return <span className="badge-amber">IN PROGRESS</span>;
  if (status === 'RESOLVED') return <span className="badge-green">RESOLVED</span>;
  return <span className="badge-gray">{status}</span>;
}

export default function Inbox() {
  const [searchParams] = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [total, setTotal] = useState(0);
  // Overview stat cards deep-link here, e.g. /tickets?status=OPEN.
  const [status, setStatus] = useState(() => searchParams.get('status') || '');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    api
      .listTickets({ ...(status ? { status } : {}), ...(category ? { category } : {}), limit: '50' })
      .then((res) => {
        setTickets(res.data || []);
        setTotal(res.meta?.total ?? (res.data || []).length);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load tickets'))
      .finally(() => setLoading(false));
  }, [status, category]);

  useEffect(load, [load]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Support inbox</h1>
          <p className="page-sub">{total} ticket{total === 1 ? '' : 's'} · ProwlPay is the source of truth</p>
        </div>
        <button className="btn-ghost" onClick={load} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="card mb-4 flex flex-wrap gap-3">
        <div>
          <label className="label" htmlFor="status">Status</label>
          <select id="status" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s || 'All statuses'}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="category">Category</label>
          <select id="category" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c || 'All categories'}</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="card mb-4 text-sm text-red-600 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button className="btn-ghost flex-shrink-0" onClick={load}>Retry</button>
        </div>
      )}
      {loading && (
        <div className="card !p-0 overflow-hidden">
          <div className="p-4 space-y-3">
            {['a', 'b', 'c', 'd', 'e'].map((k) => <div key={k} className="skeleton h-8 w-full" />)}
          </div>
        </div>
      )}
      {!loading && tickets.length === 0 && !error && (
        <div className="card text-sm text-gray-500">No tickets match these filters.</div>
      )}

      {!loading && tickets.length > 0 && (
        <div className="card !p-0 overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead>
              <tr>
                <th className="table-th">Ticket</th>
                <th className="table-th">Subject</th>
                <th className="table-th">Merchant</th>
                <th className="table-th">Category</th>
                <th className="table-th">Amount</th>
                <th className="table-th">AI</th>
                <th className="table-th">Status</th>
                <th className="table-th">Opened</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id} className="table-row hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="table-td font-mono text-xs">
                    <Link to={`/tickets/${t.id}`} className="text-wolf-600 dark:text-wolf-300">{t.ticketNumber}</Link>
                  </td>
                  <td className="table-td">
                    <Link to={`/tickets/${t.id}`} className="hover:underline">{t.subject}</Link>
                  </td>
                  <td className="table-td text-gray-500">{t.merchantBusinessName || t.merchantName || '—'}</td>
                  <td className="table-td"><span className="badge-gray">{t.category}</span></td>
                  <td className="table-td">{t.amount != null ? `KES ${Number(t.amount).toLocaleString()}` : '—'}</td>
                  <td className="table-td">{t.aiStatus ? <span className="badge-blue">{t.aiStatus}</span> : '—'}</td>
                  <td className="table-td">{statusBadge(t.status)}</td>
                  <td className="table-td text-gray-500 whitespace-nowrap">{new Date(t.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
}
