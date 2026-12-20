import { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';

// Public pages (Landing stays in its own lazy chunk so auth routes stay lean)
const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const VerifyOtp = lazy(() => import('./pages/VerifyOtp'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const AcceptInvite = lazy(() => import('./pages/AcceptInvite'));

// Authenticated layout shell (keeps Sidebar/Header out of public bundle)
const Sidebar = lazy(() => import('./components/Sidebar'));
const Header = lazy(() => import('./components/Header'));

// Authenticated app pages (split by role/route so Chart.js and admin tools never load on Landing)
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Students = lazy(() => import('./pages/Students'));
const Rooms = lazy(() => import('./pages/Rooms'));
const Fees = lazy(() => import('./pages/Fees'));
const Maintenance = lazy(() => import('./pages/Maintenance'));
const Complaints = lazy(() => import('./pages/Complaints'));
const Occupancy = lazy(() => import('./pages/Occupancy'));
const Disciplinary = lazy(() => import('./pages/Disciplinary'));
const Reports = lazy(() => import('./pages/Reports'));
const Notifications = lazy(() => import('./pages/Notifications'));
const AdminConfig = lazy(() => import('./pages/AdminConfig'));
const RoommatePreferences = lazy(() => import('./pages/RoommatePreferences'));
const MyMatches = lazy(() => import('./pages/MyMatches'));
const SmartAllocation = lazy(() => import('./pages/SmartAllocation'));

const titles = {
  '/': 'Dashboard', '/students': 'Students', '/rooms': 'Room Allocation',
  '/fees': 'Fee Payment', '/maintenance': 'Maintenance', '/complaints': 'Complaints',
  '/occupancy': 'Occupancy', '/disciplinary': 'Disciplinary', '/reports': 'Reports',
  '/notifications': 'Notifications', '/admin': 'Admin Config',
  '/roommate/preferences': 'Roommate Preferences', '/roommate/matches': 'My Matches', '/roommate/allocate': 'Smart Allocation'
};

function RouteFallback() {
  return (
    <div className="loading" style={{ minHeight: '60vh' }}>
      <div className="spinner"></div>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading" style={{ minHeight: '100vh' }}><div className="spinner"></div></div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function HomeGate() {
  const { user, loading } = useAuth();
  // Never block the public homepage on /auth/me — render Landing immediately.
  if (loading || !user) return <Landing />;
  return <AppLayout />;
}

function RoleRoute({ roles, children }) {
  const { user } = useAuth();
  if (!user || (roles && !roles.includes(user.role))) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function AppLayout() {
  const location = useLocation();
  const title = titles[location.pathname] || 'VJTI FAM — Facilities & Accommodation Management';
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleToggleSidebar = () => {
    if (window.innerWidth <= 768) {
      setMobileOpen(o => !o);
    } else {
      setIsSidebarOpen(o => !o);
    }
  };

  return (
    <div className={`app-layout ${isSidebarOpen ? '' : 'sidebar-collapsed'}`}>
      <Suspense fallback={null}>
        <Sidebar isOpen={isSidebarOpen} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      </Suspense>
      <div className="main-content">
        <Suspense fallback={null}>
          <Header title={title} toggleSidebar={handleToggleSidebar} />
        </Suspense>
        <div className="page-content">
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/students" element={<RoleRoute roles={['admin', 'warden', 'sysadmin']}><Students /></RoleRoute>} />
              <Route path="/rooms" element={<RoleRoute roles={['admin', 'warden', 'sysadmin']}><Rooms /></RoleRoute>} />
              <Route path="/fees" element={<RoleRoute roles={['admin', 'accounts', 'sysadmin', 'student']}><Fees /></RoleRoute>} />
              <Route path="/maintenance" element={<Maintenance />} />
              <Route path="/complaints" element={<RoleRoute roles={['admin', 'warden', 'sysadmin', 'student']}><Complaints /></RoleRoute>} />
              <Route path="/occupancy" element={<RoleRoute roles={['admin', 'warden', 'sysadmin']}><Occupancy /></RoleRoute>} />
              <Route path="/disciplinary" element={<RoleRoute roles={['admin', 'warden', 'sysadmin']}><Disciplinary /></RoleRoute>} />
              <Route path="/reports" element={<RoleRoute roles={['admin', 'warden', 'sysadmin', 'accounts']}><Reports /></RoleRoute>} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/admin" element={<RoleRoute roles={['admin', 'sysadmin']}><AdminConfig /></RoleRoute>} />
              <Route path="/roommate/preferences" element={<RoleRoute roles={['student']}><RoommatePreferences /></RoleRoute>} />
              <Route path="/roommate/matches" element={<RoleRoute roles={['student']}><MyMatches /></RoleRoute>} />
              <Route path="/roommate/allocate" element={<RoleRoute roles={['admin', 'warden', 'sysadmin']}><SmartAllocation /></RoleRoute>} />
            </Routes>
          </Suspense>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Toaster position="top-right" />
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/home" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify-otp" element={<VerifyOtp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/accept-invite" element={<AcceptInvite />} />
            <Route path="/" element={<HomeGate />} />
            <Route path="/*" element={<ProtectedRoute><AppLayout /></ProtectedRoute>} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
