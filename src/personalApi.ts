// Personal PROWL API client (/api/personal/*).
//
// Separate token (localStorage `prowl-user-token`) from the staff console
// token (`prowl-agent-token`), separate auth, separate routes. The staff
// api.ts is untouched.
const TOKEN_KEY = 'prowl-user-token';

function token() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function isPersonalLoggedIn() {
  return !!token();
}

async function call(path: string, opts: { method?: string; body?: string } = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    window.location.href = '/app/login';
    throw new Error('Login required');
  }
  if (!res.ok) throw new Error((data && data.message) || `Request failed (${res.status})`);
  return data;
}

export interface PersonalUser {
  id: string;
  email: string;
  name: string;
  whatsappPhone: string;
  whatsappVerifiedAt: string | null;
  timezone: string;
  status: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  digestEnabled: boolean;
  digestTime: string;
  maxAlertsPerDay: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PersonalMe {
  user: PersonalUser;
  credits: { balance: number; monthlyCap: number };
  whatsapp: { phone: string; verified: boolean; method: string; status: string };
}

export interface PersonalConnection {
  provider: string;
  status: string;
  providerEmail: string | null;
  providerLogin: string | null;
  lastSyncAt: string | null;
  createdAt: string;
}

export const personalApi = {
  signup: async (body: { email: string; password: string; name: string; whatsappPhone: string }) => {
    const data = await call('/api/personal/auth/signup', { method: 'POST', body: JSON.stringify(body) });
    if (data.token) localStorage.setItem(TOKEN_KEY, data.token);
    return data;
  },
  login: async (email: string, password: string) => {
    const data = await call('/api/personal/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    if (data.token) localStorage.setItem(TOKEN_KEY, data.token);
    return data;
  },
  logout: async () => {
    try { await call('/api/personal/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    localStorage.removeItem(TOKEN_KEY);
  },
  me: (): Promise<{ success: boolean; data: PersonalMe }> => call('/api/personal/auth/me'),
  connections: (): Promise<{ success: boolean; data: { connections: PersonalConnection[] } }> =>
    call('/api/personal/connections'),
  disconnect: (provider: string) =>
    call(`/api/personal/connections/${encodeURIComponent(provider)}/disconnect`, { method: 'POST' }),
  startConnect: async (provider: string): Promise<string> => {
    const data = await call(`/api/personal/connections/${encodeURIComponent(provider)}/start`);
    const authUrl = data && data.data && data.data.authUrl;
    if (typeof authUrl !== 'string' || !authUrl) throw new Error('Could not start connect');
    return authUrl;
  },
};
