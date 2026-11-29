// Personal PROWL layout (/app/*) — modelled on the staff DashboardLayout
// but a separate shell: top bar + desktop sidebar, bottom tab bar on
// mobile (plan §8.2/§8.3). Same tokens/classes from src/index.css, same
// wolf palette, same dark-mode key (`prowl-agent-theme`), light default.
// Only Home + Connections exist in Phase 1; tabs are added as pages land.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Home, Link2, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { personalApi } from '../personalApi';

function NavItem({ to, icon: Icon, label, end, onClick }: {
  to: string; icon: typeof Home; label: string; end?: boolean; onClick?: () => void;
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

function TabItem({ to, icon: Icon, label, end }: {
  to: string; icon: typeof Home; label: string; end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-0.5 flex-1 py-2 text-[11px] transition-colors ${
          isActive
            ? 'text-wolf-600 dark:text-wolf-400 font-medium'
            : 'text-gray-400 dark:text-gray-500'
        }`
      }
    >
      <Icon size={20} />
      <span>{label}</span>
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

export default function PersonalLayout() {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [credits, setCredits] = useState<number | null>(null);
  const closeSidebar = () => setSidebarOpen(false);

  useEffect(() => {
    personalApi.me().then((res) => setCredits(res.data?.credits?.balance ?? null)).catch(() => setCredits(null));
  }, []);

  async function logout() {
    await personalApi.logout();
    navigate('/app/login');
  }

  const sidebar = (
    <>
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        <NavItem to="/app" icon={Home} label="Home" end onClick={closeSidebar} />
        <p className="text-xs text-gray-400 dark:text-gray-600 uppercase tracking-wide px-3 pt-4 pb-1 font-medium">Alerts</p>
        <NavItem to="/app/connections" icon={Link2} label="Connections" onClick={closeSidebar} />
      </nav>
      <div className="p-3 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2.5 px-2 py-2 rounded-lg">
          <div className="w-8 h-8 rounded-full bg-wolf-50 dark:bg-wolf-900/40 flex items-center justify-center text-xs font-bold text-wolf-600 dark:text-wolf-400 flex-shrink-0">
            P
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-gray-900 dark:text-white truncate">PROWL Personal</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Your accounts, on WhatsApp</p>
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
          <Link to="/app" className="flex items-center gap-2" onClick={closeSidebar}>
            <span className="w-8 h-8 rounded-lg bg-wolf-500 text-white flex items-center justify-center font-bold">P</span>
            <span className="font-medium text-gray-900 dark:text-white">
              PROWL <span className="text-wolf-500">Personal</span>
            </span>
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
              <span className="truncate">Your inbox, on WhatsApp. Only when it matters.</span>
            </div>
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {credits !== null && (
              <span className={credits <= 10 ? 'badge-amber' : 'badge-green'}>
                {credits} credits
              </span>
            )}
            <button className="btn-ghost" onClick={logout}>Log out</button>
          </div>
        </header>
        <main className="flex-1 overflow-auto bg-gray-50 dark:bg-gray-950">
          <div className="p-4 sm:p-6 max-w-7xl mx-auto pb-24 lg:pb-6">
            <Outlet />
          </div>
        </main>
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800 flex">
          <TabItem to="/app" icon={Home} label="Home" end />
          <TabItem to="/app/connections" icon={Link2} label="Connections" />
        </nav>
      </div>
    </div>
  );
}
