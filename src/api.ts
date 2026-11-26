const API_BASE = '';

function token() {
  return localStorage.getItem('prowl-agent-token') || '';
}

export function isLoggedIn() {
  return !!token();
}

async function call(path: string, opts: { method?: string; body?: string; headers?: Record<string, string> } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401) {
    localStorage.removeItem('prowl-agent-token');
    window.location.href = '/login';
    throw new Error('Login required');
  }
  if (!res.ok) throw new Error((data && data.message) || `Request failed (${res.status})`);
  return data;
}

export const api = {
  login: async (password: string) => {
    const data = await call('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) });
    if (data.token) localStorage.setItem('prowl-agent-token', data.token);
    return data;
  },
  logout: async () => {
    try { await call('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    localStorage.removeItem('prowl-agent-token');
  },
  config: () => call('/api/config'),
  setAutoReply: (enabled: boolean) =>
    call('/api/config/auto-reply', { method: 'POST', body: JSON.stringify({ enabled }) }),
  overview: () => call('/api/overview'),
  listTickets: (params: Record<string, string> = {}) => {
    const q = new URLSearchParams(params).toString();
    return call(`/api/tickets${q ? `?${q}` : ''}`);
  },
  getTicket: (id: string) => call(`/api/tickets/${encodeURIComponent(id)}`),
  triage: (id: string) => call(`/api/tickets/${encodeURIComponent(id)}/triage`, { method: 'POST' }),
  autoReply: (id: string, body: { message?: string; channel?: string; manual?: boolean }) =>
    call(`/api/tickets/${encodeURIComponent(id)}/auto-reply`, { method: 'POST', body: JSON.stringify(body) }),
  escalate: (id: string, body: { reason: string; escalatedTo?: string }) =>
    call(`/api/tickets/${encodeURIComponent(id)}/escalate`, { method: 'POST', body: JSON.stringify(body) }),
};

export interface OverviewData {
  tickets: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    closed: number;
    escalated: number;
    escalatedExact: boolean;
  };
  ai: { triaged: number; handled: number; escalated: number };
  config: {
    escalationAmountKes: number;
    autoReplyEnabled: boolean;
    channelDefault: string;
    prowlpayApi: string;
    db: boolean;
  };
  recent: Ticket[];
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  message: string;
  amount: number | null;
  transactionReference: string | null;
  channel: string | null;
  aiStatus: string | null;
  merchantName: string | null;
  merchantEmail: string | null;
  merchantBusinessName: string | null;
  createdAt: string;
  updatedAt: string;
}
