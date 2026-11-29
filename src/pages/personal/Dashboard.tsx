// PROWL personal home (Phase 1): greeting, credits, connections, and the
// next step. Only real data — no alert counts yet, alerting is a later
// phase. Rules, history, and billing pages land in later phases.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Link2, Wallet } from 'lucide-react';
import { personalApi } from '../../personalApi';
import type { PersonalMe, PersonalConnection } from '../../personalApi';

export default function PersonalDashboard() {
  const [me, setMe] = useState<PersonalMe | null>(null);
  const [connections, setConnections] = useState<PersonalConnection[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    personalApi.me().then((res) => setMe(res.data)).catch((err) => setError(err.message));
    personalApi.connections().then((res) => setConnections(res.data.connections)).catch(() => {});
  }, []);

  if (error) {
    return (
      <div className="card">
        <p className="text-sm text-red-600">{error}</p>
      </div>
    );
  }
  if (!me) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-8 w-64" />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
      </div>
    );
  }

  const connected = connections.filter((c) => c.status === 'active').length;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{greeting}, {me.user.name}</h1>
          <p className="page-sub">
            {connected === 0
              ? 'Connect Gmail or GitHub to start getting alerts on WhatsApp.'
              : `${connected} source${connected === 1 ? '' : 's'} connected. Alerts are coming in a later phase — for now, your rules are ready.`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="card">
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <Wallet size={16} /> Credits
          </div>
          <p className="text-2xl font-semibold mt-2">{me.credits.balance}</p>
          <p className="text-xs text-gray-400 mt-1">1 credit = 1 alert · KES 1 each</p>
        </div>
        <div className="card">
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <Link2 size={16} /> Connected
          </div>
          <p className="text-2xl font-semibold mt-2">{connected} / 2</p>
          <p className="text-xs text-gray-400 mt-1">Gmail · GitHub</p>
        </div>
        <div className="card col-span-2 lg:col-span-1">
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <Bell size={16} /> WhatsApp
          </div>
          <p className="text-2xl font-semibold mt-2 truncate">{me.whatsapp.phone}</p>
          <p className="text-xs text-gray-400 mt-1">
            {me.whatsapp.verified ? 'Number verified' : 'Verification by SMS code — coming soon'}
          </p>
        </div>
      </div>

      <div className="card mt-4">
        <h2 className="text-base font-medium mb-1">Next step</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {connected === 0
            ? 'Connect your first source. PROWL only reads — Gmail and Calendar are read-only, and GitHub gets read-only access to pull requests, issues, and checks.'
            : 'Your default rules are already set: important mail and review requests alert instantly, everything else rolls into your 7am digest.'}
        </p>
        <Link to="/app/connections" className="btn-primary mt-4 inline-flex">
          {connected === 0 ? 'Connect Gmail or GitHub' : 'Manage connections'}
        </Link>
      </div>
    </div>
  );
}
