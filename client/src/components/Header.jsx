import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { HiBell, HiSun, HiMoon, HiLogout, HiMenuAlt2, HiSearch, HiArrowRight } from 'react-icons/hi';
import api from '../utils/api';

const CMD_ROUTES = [
  { label: 'Dashboard', path: '/', group: 'Navigate', roles: null },
  { label: 'Students Directory', path: '/students', group: 'Navigate', roles: ['admin', 'warden', 'sysadmin'] },
  { label: 'Room Allocation Grid', path: '/rooms', group: 'Navigate', roles: ['admin', 'warden', 'sysadmin'] },
  { label: 'Smart Roommate Allocation', path: '/roommate/allocate', group: 'Navigate', roles: ['admin', 'warden', 'sysadmin'] },
  { label: 'Roommate Compatibility Quiz', path: '/roommate/preferences', group: 'Navigate', roles: ['student'] },
  { label: 'My Roommate Matches', path: '/roommate/matches', group: 'Navigate', roles: ['student'] },
  { label: 'Fee Ledger & Payments', path: '/fees', group: 'Navigate', roles: ['admin', 'accounts', 'sysadmin', 'student'] },
  { label: 'Maintenance Requests', path: '/maintenance', group: 'Navigate', roles: null },
  { label: 'Complaints', path: '/complaints', group: 'Navigate', roles: ['admin', 'warden', 'sysadmin', 'student'] },
  { label: 'Hostel Occupancy', path: '/occupancy', group: 'Navigate', roles: ['admin', 'warden', 'sysadmin'] },
  { label: 'Disciplinary Records', path: '/disciplinary', group: 'Navigate', roles: ['admin', 'warden', 'sysadmin'] },
  { label: 'Analytics & Reports', path: '/reports', group: 'Navigate', roles: ['admin', 'warden', 'sysadmin', 'accounts'] },
  { label: 'Notifications', path: '/notifications', group: 'Navigate', roles: null },
  { label: 'Admin Configuration', path: '/admin', group: 'Navigate', roles: ['admin', 'sysadmin'] },
];

export default function Header({ title, toggleSidebar }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');
  const [notifs, setNotifs] = useState({ notifications: [], unread_count: 0 });
  const [showNotifs, setShowNotifs] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const ref = useRef();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    api.get('/notifications').then(r => setNotifs(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setShowNotifs(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(o => !o);
        setCmdQuery('');
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const cmdItems = CMD_ROUTES.filter(
    r => (!r.roles || r.roles.includes(user?.role)) &&
      r.label.toLowerCase().includes(cmdQuery.trim().toLowerCase())
  );

  const markRead = async (id) => {
    await api.put(`/notifications/${id}/read`);
    setNotifs(prev => ({
      ...prev,
      unread_count: Math.max(0, prev.unread_count - 1),
      notifications: prev.notifications.map(n => n.id === id ? { ...n, is_read: 1 } : n)
    }));
  };

  const handleLogout = () => { logout(); navigate('/login'); };

  return (
    <header className="header">
      <div className="header-left">
        <button className="header-icon-btn" onClick={toggleSidebar} style={{ border: 'none', background: 'transparent' }}>
          <HiMenuAlt2 size={22} />
        </button>
        <h1>{title}</h1>
      </div>
      <div className="header-right">
        <button type="button" className="cmd-trigger" onClick={() => { setCmdOpen(true); setCmdQuery(''); }} title="Quick Command Palette (Ctrl+K)">
          <HiSearch size={15} />
          <span className="cmd-text">Quick Jump...</span>
          <span className="cmd-kbd">Ctrl K</span>
        </button>
        <button className="header-icon-btn" onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')} title="Toggle theme">
          {theme === 'dark' ? <HiSun size={18} /> : <HiMoon size={18} />}
        </button>
        <div style={{ position: 'relative' }} ref={ref}>
          <button className="header-icon-btn" onClick={() => setShowNotifs(!showNotifs)}>
            <HiBell size={18} />
            {notifs.unread_count > 0 && <span className="notif-badge">{notifs.unread_count}</span>}
          </button>
          {showNotifs && (
            <div className="notif-dropdown">
              <div className="notif-header">
                <span style={{ fontWeight: 700, fontSize: 14 }}>Notifications</span>
                <button className="btn btn-sm btn-outline" onClick={() => { api.put('/notifications/read-all'); setNotifs(p => ({ ...p, unread_count: 0, notifications: p.notifications.map(n => ({ ...n, is_read: 1 })) })); }}>Mark all read</button>
              </div>
              <div className="notif-list">
                {notifs.notifications.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No notifications</div>
                ) : notifs.notifications.slice(0, 10).map(n => (
                  <div key={n.id} className={`notif-item${!n.is_read ? ' unread' : ''}`} onClick={() => markRead(n.id)}>
                    <div className="notif-title">{n.title}</div>
                    <div className="notif-msg">{n.message}</div>
                    <div className="notif-time">{n.type} • {n.created_at}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="user-menu" onClick={handleLogout} title="Click to logout">
          <div className="user-avatar">{user?.name?.[0]}</div>
          <div className="user-info">
            <div className="name">{user?.name}</div>
            <div className="role">{user?.role}</div>
          </div>
          <HiLogout size={16} style={{ color: 'var(--text-muted)' }} />
        </div>
      </div>
      {cmdOpen && (
        <div className="cmd-overlay" onClick={() => setCmdOpen(false)}>
          <div className="cmd-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Command Palette">
            <div className="cmd-input-wrap">
              <HiSearch size={18} style={{ color: 'var(--accent)' }} />
              <input
                autoFocus
                className="cmd-input"
                placeholder="Jump to page or toggle theme..."
                value={cmdQuery}
                onChange={e => setCmdQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && cmdItems[0]) {
                    navigate(cmdItems[0].path);
                    setCmdOpen(false);
                  }
                }}
              />
              <span className="cmd-kbd">ESC</span>
            </div>
            <div className="cmd-list">
              {cmdItems.map(item => (
                <button
                  key={item.path}
                  type="button"
                  className="cmd-item"
                  onClick={() => { navigate(item.path); setCmdOpen(false); }}
                >
                  <span>{item.label}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {item.group} <HiArrowRight size={12} />
                  </span>
                </button>
              ))}
              <button
                type="button"
                className="cmd-item"
                onClick={() => { setTheme(t => t === 'dark' ? 'light' : 'dark'); setCmdOpen(false); }}
              >
                <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Appearance</span>
              </button>
              {cmdItems.length === 0 && (
                <div style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  No matching pages found.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
