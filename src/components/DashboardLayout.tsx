// Dashboard shell modelled on ProwlPay's DashboardLayout
// (src/components/layout/DashboardLayout.tsx): fixed left sidebar with
// grouped navigation + active-item highlight, slim top header with a
// mobile hamburger, scrollable main area. Same wolf palette, Inter font,
// card / button / badge utilities from src/index.css.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Inbox, LayoutDashboard, LogOut, Menu, Moon, Settings, Sun, X } from 'lucide-react';
import { api } from '../api';

function NavItem({ to, icon: Icon, label, end, onClick }: {
  to: string; icon: typeof Inbox; label: string; end?: boolean; onClick?: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      className={({ isActive }) =>
        `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
          isActive
            ? 'bg-wolf-50 dark:bg-wolf-900/30 text-wolf-600 dark:text-wolf-400 font-medium'
            : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-200'
        }`
      }
    >
      <Icon size={16} />
      <span className="flex-1">{label}</span>
    </NavLink>
  );
}

function DarkModeToggle() {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('prowl-agent-theme') === 'dark'; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('prowl-agent-theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
  }, [dark]);
  return (
    <button
      type="button"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setDark((v) => !v)}
      className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

export default function DashboardLayout() {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [autoReply, setAutoReply] = useState<boolean | null>(null);
  const closeSidebar = () => setSidebarOpen(false);

  // Header status pill comes from the real server config, like the
  // Settings page — never hard-coded.
  useEffect(() => {
    api.config().then((res) => setAutoReply(!!res.data?.autoReplyEnabled)).catch(() => setAutoReply(null));
  }, []);

  async function logout() {
    await api.logout();
    navigate('/login');
  }

  const sidebar = (
    <>
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        <NavItem to="/" icon={LayoutDashboard} label="Overview" end onClick={closeSidebar} />
        <p className="text-xs text-gray-400 dark:text-gray-600 uppercase tracking-wide px-3 pt-4 pb-1 font-medium">Support</p>
        <NavItem to="/tickets" icon={Inbox} label="Tickets" onClick={closeSidebar} />
        <p className="text-xs text-gray-400 dark:text-gray-600 uppercase tracking-wide px-3 pt-4 pb-1 font-medium">Account</p>
        <NavItem to="/settings" icon={Settings} label="Settings" onClick={closeSidebar} />
      </nav>
      <div className="p-3 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2.5 px-2 py-2 rounded-lg">
          <div className="w-8 h-8 rounded-full bg-wolf-50 dark:bg-wolf-900/40 flex items-center justify-center text-xs font-bold text-wolf-600 dark:text-wolf-400 flex-shrink-0">
            SA
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-gray-900 dark:text-white truncate">Staff console</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">ProwlPay support agent</p>
          </div>
          <button onClick={logout} title="Log out" className="text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors p-1">
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950 overflow-hidden">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={closeSidebar} />
      )}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 lg:w-56 bg-white dark:bg-gray-900 border-r border-gray-100 dark:border-gray-800 flex flex-col flex-shrink-0 transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2" onClick={closeSidebar}>
            <span className="w-8 h-8 rounded-lg bg-wolf-500 text-white flex items-center justify-center font-bold">P</span>
            <span className="font-medium text-gray-900 dark:text-white">
              Prowl <span className="text-wolf-500">Agent</span>
            </span>
            <span className="badge-green">v1</span>
          </Link>
          <div className="flex items-center gap-2">
            <DarkModeToggle />
            <button aria-label="Close navigation" onClick={closeSidebar} className="lg:hidden p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>
        {sidebar}
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <header className="flex items-center gap-2 px-2 sm:gap-3 sm:px-4 h-14 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <button aria-label="Open navigation" onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-lg text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
            <Menu size={20} />
          </button>
          <div className="hidden md:flex flex-1 min-w-0 items-center pl-2">
            <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500">
              <span className="w-1.5 h-1.5 rounded-full bg-wolf-500 flex-shrink-0" />
              <span className="truncate">AI support console for ProwlPay tickets</span>
            </div>
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {autoReply === null ? null : autoReply ? (
              <span className="badge-amber">Auto-reply ON</span>
            ) : (
              <span className="badge-green">Auto-reply OFF</span>
            )}
            <button className="btn-ghost" onClick={logout}>Log out</button>
          </div>
        </header>
        <main className="flex-1 overflow-auto bg-gray-50 dark:bg-gray-950">
          <div className="p-4 sm:p-6 max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
