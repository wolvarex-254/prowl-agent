import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

export default function Login() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.login(password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="card w-full max-w-sm">
        <div className="flex items-center gap-2 mb-1">
          <span className="w-8 h-8 rounded-lg bg-wolf-500 text-white flex items-center justify-center font-bold">P</span>
          <h1 className="page-title mb-0">Prowl Agent</h1>
        </div>
        <p className="page-sub mb-6">Staff console for ProwlPay support tickets.</p>
        <form onSubmit={submit}>
          <label className="label" htmlFor="password">Staff password</label>
          <input
            id="password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            placeholder="Enter the staff password"
          />
          {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
          <button className="btn-primary w-full justify-center mt-4" disabled={busy || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="text-xs text-gray-400 mt-4">
          v1 login is a single staff password from the server env (AGENT_ADMIN_PASSWORD).
          Not production-grade SSO — see README.
        </p>
      </div>
    </div>
  );
}
