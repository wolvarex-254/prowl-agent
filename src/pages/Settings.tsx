import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Settings() {
  const [config, setConfig] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .config()
      .then((res) => setConfig(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load settings'));
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-sub">Agent behaviour is driven by server env vars — change them in the VPS .env and restart prowl-agent.</p>
        </div>
      </div>

      {error && <div className="card mb-4 text-sm text-red-600">{error}</div>}
      {!config && !error && <div className="card text-sm text-gray-500">Loading settings…</div>}

      {config && (
        <div className="card max-w-xl">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">Escalation threshold</dt>
              <dd className="font-medium">KES {Number(config.escalationAmountKes).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">Auto-reply</dt>
              <dd>
                {config.autoReplyEnabled ? (
                  <span className="badge-amber">ENABLED — agent sends low-risk replies on its own</span>
                ) : (
                  <span className="badge-green">OFF — drafts need staff approval</span>
                )}
              </dd>
            </div>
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
            Escalation threshold env: AGENT_ESCALATION_AMOUNT_KES (default 50000). Auto-reply env:
            AGENT_AUTO_REPLY_ENABLED (default false — keep it off until the drafts have been reviewed in production).
          </p>
        </div>
      )}
    </div>
  );
}
