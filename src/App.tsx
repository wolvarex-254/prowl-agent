import { Navigate, Route, Routes } from 'react-router-dom';
import Login from './pages/Login';
import Overview from './pages/Overview';
import Inbox from './pages/Inbox';
import TicketDetail from './pages/TicketDetail';
import Settings from './pages/Settings';
import DashboardLayout from './components/DashboardLayout';
import { isLoggedIn } from './api';
import PersonalSignup from './pages/personal/Signup';
import PersonalLogin from './pages/personal/Login';
import PersonalDashboard from './pages/personal/Dashboard';
import PersonalConnections from './pages/personal/Connections';
import PersonalLayout from './components/PersonalLayout';
import { isPersonalLoggedIn } from './personalApi';

// ProwlPay-style nested routes: every authenticated page renders inside
// the DashboardLayout sidebar shell; / is the Overview (like ProwlPay's
// DashboardHome), /tickets is the inbox, /settings is agent settings.
function RequireAuth() {
  return isLoggedIn() ? <DashboardLayout /> : <Navigate to="/login" replace />;
}

// PROWL personal surface (/app/*) — separate auth (email + password,
// prowl_users, token in `prowl-user-token`) from the staff console.
// Staff routes above are untouched; the public landing at / and moving
// staff to /staff/* (plan §10.6 decision (a)) is a later routing change.
function RequirePersonalAuth() {
  return isPersonalLoggedIn() ? <PersonalLayout /> : <Navigate to="/app/login" replace />;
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
      <Route path="/app/signup" element={<PersonalSignup />} />
      <Route path="/app/login" element={<PersonalLogin />} />
      <Route element={<RequirePersonalAuth />}>
        <Route path="/app" element={<PersonalDashboard />} />
        <Route path="/app/connections" element={<PersonalConnections />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
