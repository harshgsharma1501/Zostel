import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import VerifyOtp from './pages/VerifyOtp';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import AcceptInvite from './pages/AcceptInvite';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import Rooms from './pages/Rooms';
import Fees from './pages/Fees';
import Maintenance from './pages/Maintenance';
import Complaints from './pages/Complaints';
import Occupancy from './pages/Occupancy';
import Disciplinary from './pages/Disciplinary';
import Reports from './pages/Reports';
import Notifications from './pages/Notifications';
import AdminConfig from './pages/AdminConfig';
import RoommatePreferences from './pages/RoommatePreferences';
import MyMatches from './pages/MyMatches';
import SmartAllocation from './pages/SmartAllocation';

const titles = {
  '/': 'Dashboard', '/students': 'Students', '/rooms': 'Room Allocation',
  '/fees': 'Fee Payment', '/maintenance': 'Maintenance', '/complaints': 'Complaints',
  '/occupancy': 'Occupancy', '/disciplinary': 'Disciplinary', '/reports': 'Reports',
  '/notifications': 'Notifications', '/admin': 'Admin Config',
  '/roommate/preferences': 'Roommate Preferences', '/roommate/matches': 'My Matches', '/roommate/allocate': 'Smart Allocation'
};

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading" style={{ minHeight: '100vh' }}><div className="spinner"></div></div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function HomeGate() {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading" style={{ minHeight: '100vh' }}><div className="spinner"></div></div>;
  if (!user) return <Landing />;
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
      <Sidebar isOpen={isSidebarOpen} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="main-content">
        <Header title={title} toggleSidebar={handleToggleSidebar} />
        <div className="page-content">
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
      </BrowserRouter>
    </AuthProvider>
  );
}
