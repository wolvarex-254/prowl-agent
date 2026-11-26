import { Navigate, Route, Routes } from 'react-router-dom';
import Login from './pages/Login';
import Overview from './pages/Overview';
import Inbox from './pages/Inbox';
import TicketDetail from './pages/TicketDetail';
import Settings from './pages/Settings';
import DashboardLayout from './components/DashboardLayout';
import { isLoggedIn } from './api';

// ProwlPay-style nested routes: every authenticated page renders inside
// the DashboardLayout sidebar shell; / is the Overview (like ProwlPay's
// DashboardHome), /tickets is the inbox, /settings is agent settings.
function RequireAuth() {
  return isLoggedIn() ? <DashboardLayout /> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<Overview />} />
        <Route path="/tickets" element={<Inbox />} />
        <Route path="/tickets/:id" element={<TicketDetail />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
