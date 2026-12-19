import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BrandLogo from './BrandLogo';
import { HiHome, HiUsers, HiKey, HiCurrencyRupee, HiChartBar, HiViewGrid, HiShieldExclamation, HiBell, HiCog, HiChatAlt2, HiSparkles } from 'react-icons/hi';

const allLinks = [
  { section: 'Main', items: [
    { to: '/', icon: HiHome, label: 'Dashboard', roles: null },
  ]},
  { section: 'Management', items: [
    { to: '/students', icon: HiUsers, label: 'Students', roles: ['admin','warden','sysadmin'] },
    { to: '/rooms', icon: HiKey, label: 'Room Allocation', roles: ['admin','warden','sysadmin'] },
    { to: '/roommate/allocate', icon: HiSparkles, label: 'Smart Allocation', roles: ['admin','warden','sysadmin'] },
    { to: '/roommate/preferences', icon: HiSparkles, label: 'Roommate Quiz', roles: ['student'] },
    { to: '/roommate/matches', icon: HiUsers, label: 'My Matches', roles: ['student'] },
    { to: '/fees', icon: HiCurrencyRupee, label: 'Fee Payment', roles: ['admin','accounts','sysadmin','student'] },
    { to: '/maintenance', icon: HiCog, label: 'Maintenance', roles: null },
    { to: '/complaints', icon: HiChatAlt2, label: 'Complaints', roles: ['admin','warden','sysadmin','student'] },
  ]},
  { section: 'Monitoring', items: [
    { to: '/occupancy', icon: HiViewGrid, label: 'Occupancy', roles: ['admin','warden','sysadmin'] },
    { to: '/disciplinary', icon: HiShieldExclamation, label: 'Disciplinary', roles: ['admin','warden','sysadmin'] },
    { to: '/reports', icon: HiChartBar, label: 'Reports', roles: ['admin','warden','sysadmin','accounts'] },
  ]},
  { section: 'System', items: [
    { to: '/notifications', icon: HiBell, label: 'Notifications', roles: null },
    { to: '/admin', icon: HiCog, label: 'Admin Config', roles: ['admin','sysadmin'] },
  ]},
];

export default function Sidebar({ isOpen, mobileOpen = false, onCloseMobile }) {
  const { user } = useAuth();
  return (
    <>
      <div className={`sidebar-backdrop ${mobileOpen ? 'mobile-open' : ''}`} onClick={onCloseMobile} />
      <aside className={`sidebar ${isOpen ? '' : 'collapsed'} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <BrandLogo size={38} />
          {isOpen && (
            <div>
              <h2>VJTI FAM</h2>
              <span>Facilities &amp; Accommodation</span>
            </div>
          )}
        </div>
        <nav className="sidebar-nav">
          {allLinks.map(section => {
            const visible = section.items.filter(l => !l.roles || l.roles.includes(user?.role));
            if (!visible.length) return null;
            return (
              <div className="nav-section" key={section.section}>
                {isOpen && <div className="nav-section-title">{section.section}</div>}
                {visible.map(link => (
                  <NavLink
                    key={link.to}
                    to={link.to}
                    end={link.to === '/'}
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                    title={!isOpen ? link.label : ''}
                    onClick={onCloseMobile}
                  >
                    <link.icon />
                    {isOpen && <span>{link.label}</span>}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
