import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { personalApi } from '../../personalApi';

export default function PersonalSignup() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await personalApi.signup({ email, password, name, whatsappPhone });
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed');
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
        <p className="page-sub mb-6">Your accounts, on WhatsApp. Only when it matters.</p>
        <form onSubmit={submit}>
          <label className="label" htmlFor="name">Your name</label>
          <input
            id="name"
            type="text"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            placeholder="e.g. Briton"
          />
          <label className="label mt-4" htmlFor="email">Email</label>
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
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
          <label className="label mt-4" htmlFor="whatsapp">WhatsApp number</label>
          <input
            id="whatsapp"
            type="tel"
            className="input"
            value={whatsappPhone}
            onChange={(e) => setWhatsappPhone(e.target.value)}
            autoComplete="tel"
            placeholder="07XXXXXXXX"
          />
          <p className="text-xs text-gray-400 mt-1.5">
            Alerts go to this number. Verification by SMS code is coming soon — your number is saved now and alerts stay paused until it is verified.
          </p>
          {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
          <button className="btn-primary w-full justify-center mt-4" disabled={busy || !name || !email || !password || !whatsappPhone}>
            {busy ? 'Creating your account…' : 'Create account — 30 free alerts'}
          </button>
        </form>
        <p className="text-sm text-gray-500 mt-4 text-center">
          Already have an account? <Link to="/app/login" className="text-wolf-600 dark:text-wolf-400 font-medium">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
