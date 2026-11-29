// PROWL personal connections (Phase 1): Google (Gmail + Calendar) and
// GitHub App. Connect fetches the provider URL with the login token and
// then navigates the browser to it (a plain link cannot carry the token,
// so it would land on "Personal login required"). The callback lands
// back here with ?google= / ?github= and a status.
// Disconnect revokes tokens server-side and disables the source's rules
// (they are kept, so they re-enable on reconnect).
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GitPullRequest, Mail } from 'lucide-react';
import { personalApi } from '../../personalApi';
import type { PersonalConnection } from '../../personalApi';

const PROVIDERS = [
  {
    id: 'google',
    name: 'Google',
    desc: 'Gmail + Google Calendar. Read-only — PROWL can read your mail and meetings, never send or change anything.',
    icon: Mail,
  },
  {
    id: 'github',
    name: 'GitHub',
    desc: 'Pull requests, issues, and CI checks. Read-only, via a GitHub App you install on the repos you choose.',
    icon: GitPullRequest,
  },
] as const;

export default function PersonalConnections() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [connections, setConnections] = useState<PersonalConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [connecting, setConnecting] = useState<string | null>(null);

  const googleParam = searchParams.get('google');
  const githubParam = searchParams.get('github');
  const messageParam = searchParams.get('message');

  useEffect(() => {
    if (googleParam === 'connected') setNotice('Google connected. Your default Gmail and Calendar rules are on.');
    else if (googleParam === 'error') setNotice(messageParam || 'Google connection failed.');
    else if (githubParam === 'connected') setNotice('GitHub connected. Your default GitHub rules are on.');
    else if (githubParam === 'error') setNotice(messageParam || 'GitHub connection failed.');
    personalApi.connections()
      .then((res) => setConnections(res.data.connections))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
    // Clear the callback params so a refresh does not re-show the notice.
    if (googleParam || githubParam) {
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect(provider: string) {
    setError('');
    setNotice('');
    setConnecting(provider);
    try {
      const authUrl = await personalApi.startConnect(provider);
      window.location.href = authUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start connect');
      setConnecting(null);
    }
  }

  async function disconnect(provider: string) {
    setError('');
    setNotice('');
    try {
      await personalApi.disconnect(provider);
      const res = await personalApi.connections();
      setConnections(res.data.connections);
      setNotice(`${provider === 'google' ? 'Google' : 'GitHub'} disconnected. Your rules for it are kept but turned off.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disconnect failed');
    }
  }

  function connectionFor(provider: string) {
    return connections.find((c) => c.provider === provider);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Connections</h1>
          <p className="page-sub">Connect the accounts PROWL watches for you. Read-only, always.</p>
        </div>
      </div>

      {(googleParam === 'error' || githubParam === 'error') && notice ? (
        <div className="card mb-4 border-red-200 dark:border-red-900">
          <p className="text-sm text-red-600">{notice}</p>
        </div>
      ) : notice ? (
        <div className="card mb-4">
          <p className="text-sm text-wolf-600 dark:text-wolf-400">{notice}</p>
        </div>
      ) : null}
      {error && <p className="text-sm text-red-600 mb-4">{error}</p>}

      {loading ? (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="skeleton h-44" />
          <div className="skeleton h-44" />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {PROVIDERS.map(({ id, name, desc, icon: Icon }) => {
            const conn = connectionFor(id);
            const active = conn?.status === 'active';
            return (
              <div key={id} className="card">
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-lg bg-wolf-50 dark:bg-wolf-900/40 flex items-center justify-center text-wolf-600 dark:text-wolf-400 flex-shrink-0">
                    <Icon size={20} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-medium">{name}</h2>
                      {active ? <span className="badge-green">Connected</span>
                        : conn ? <span className="badge-red">{conn.status}</span>
                        : <span className="badge-gray">Not connected</span>}
                    </div>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{desc}</p>
                    {active && conn?.providerEmail && (
                      <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 truncate">{conn.providerEmail}</p>
                    )}
                    {active && conn?.providerLogin && (
                      <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 truncate">{conn.providerLogin}</p>
                    )}
                    {active && conn?.lastSyncAt && (
                      <p className="text-xs text-gray-400 mt-1">Last sync {new Date(conn.lastSyncAt).toLocaleString()}</p>
                    )}
                  </div>
                </div>
                <div className="mt-4">
                  {active ? (
                    <button className="btn-outline w-full justify-center" onClick={() => disconnect(id)}>
                      Disconnect {name}
                    </button>
                  ) : (
                    <button className="btn-primary w-full justify-center" disabled={connecting === id} onClick={() => connect(id)}>
                      {connecting === id ? 'Connecting\u2026' : `Connect ${name}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="card mt-4">
        <h2 className="text-base font-medium mb-1">What happens when you connect</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          PROWL creates conservative default rules for that source straight away: important mail and review
          requests alert instantly, everything else rolls into your 7am digest, quiet hours 10pm–7am.
          Disconnecting removes the stored tokens immediately and turns the rules off — it never deletes them.
        </p>
      </div>
    </div>
  );
}
