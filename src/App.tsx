import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import Login from './pages/Login';
import Inbox from './pages/Inbox';
import TicketDetail from './pages/TicketDetail';
import Settings from './pages/Settings';
import { api, isLoggedIn } from './api';

function Shell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen">
      <header className="bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-wolf-500 text-white flex items-center justify-center font-bold">P</span>
            <span className="font-semibold text-gray-900 dark:text-white">Prowl Agent</span>
            <span className="badge-green">v1</span>
          </Link>
          <nav className="flex gap-4 text-sm">
            <Link to="/" className="text-wolf-600 dark:text-wolf-300 font-medium">Inbox</Link>
            <Link to="/settings" className="text-gray-500 hover:text-gray-900 dark:text-gray-400">Settings</Link>
          </nav>
          <button
            className="btn-ghost ml-auto"
            onClick={async () => { await api.logout(); navigate('/login'); }}
          >
            Log out
          </button>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  return isLoggedIn() ? <Shell>{children}</Shell> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<RequireAuth><Inbox /></RequireAuth>} />
      <Route path="/tickets/:id" element={<RequireAuth><TicketDetail /></RequireAuth>} />
      <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
