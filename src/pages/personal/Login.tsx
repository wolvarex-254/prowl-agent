import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { personalApi } from '../../personalApi';

export default function PersonalLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await personalApi.login(email, password);
      navigate('/app', { replace: true });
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
          <h1 className="page-title mb-0">PROWL Personal</h1>
        </div>
        <p className="page-sub mb-6">Sign in to your alerts.</p>
        <form onSubmit={submit}>
          <label className="label" htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            placeholder="you@example.com"
          />
          <label className="label mt-4" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            placeholder="Your password"
          />
          {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
          <button className="btn-primary w-full justify-center mt-4" disabled={busy || !email || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="text-sm text-gray-500 mt-4 text-center">
          No account yet? <Link to="/app/signup" className="text-wolf-600 dark:text-wolf-400 font-medium">Create one — 30 free alerts</Link>
        </p>
      </div>
    </div>
  );
}
