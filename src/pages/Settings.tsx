import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Settings() {
  const [config, setConfig] = useState<any>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .config()
      .then((res) => setConfig(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load settings'));
  }, []);

  async function toggleAutoReply() {
    if (!config || saving) return;
    const next = !config.autoReplyEnabled;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api.setAutoReply(next);
      setConfig({ ...config, autoReplyEnabled: !!res.data?.autoReplyEnabled });
      setNotice(
        next
          ? 'Auto-reply is ON — the agent will now send low-risk replies on its own.'
          : 'Auto-reply is OFF — replies need staff approval again.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save auto-reply setting');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-sub">Control how the agent behaves — the auto-reply toggle takes effect immediately, no restart needed.</p>
        </div>
      </div>

      {error && <div className="card mb-4 text-sm text-red-600">{error}</div>}
      {notice && <div className="card mb-4 text-sm text-wolf-600 dark:text-wolf-400">{notice}</div>}
      {!config && !error && <div className="card text-sm text-gray-500">Loading settings…</div>}

      {config && (
        <div className="card max-w-xl">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">Escalation threshold</dt>
              <dd className="font-medium">KES {Number(config.escalationAmountKes).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between gap-4 items-start">
              <dt className="text-gray-500 pt-1">Auto-reply</dt>
              <dd className="flex flex-col items-end gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!config.autoReplyEnabled}
                  aria-label="Auto-reply"
                  disabled={saving}
                  onClick={toggleAutoReply}
                  className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                    config.autoReplyEnabled ? 'bg-wolf-500' : 'bg-gray-300 dark:bg-gray-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      config.autoReplyEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {saving ? 'Saving…' : config.autoReplyEnabled ? 'ON' : 'OFF'}
                </span>
              </dd>
            </div>
            {config.autoReplyEnabled && (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                Auto-reply is ON: the agent will send low-risk replies on its own. Escalated tickets still go to staff, and staff can still review drafts before sending.
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">Channel default</dt>
              <dd className="text-right">{config.channelDefault}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">ProwlPay API</dt>
              <dd className="font-mono text-xs">{config.prowlpayApi}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">Audit database</dt>
              <dd>{config.db ? 'Postgres (ai_decisions, escalation_config)' : 'JSONL fallback (backend/data/audit.jsonl)'}</dd>
            </div>
          </dl>
          <p className="text-xs text-gray-400 mt-4">
            Escalation threshold env: AGENT_ESCALATION_AMOUNT_KES (default 50000). Auto-reply is controlled by this toggle
            (saved in the agent database, survives restarts); AGENT_AUTO_REPLY_ENABLED is only the default when the toggle
            has never been set.
          </p>
        </div>
      )}
    </div>
  );
}
