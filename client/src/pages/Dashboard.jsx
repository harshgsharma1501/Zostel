import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import {
  HiUsers,
  HiKey,
  HiCurrencyRupee,
  HiCog,
  HiViewGrid,
  HiShieldExclamation,
  HiBell,
  HiChatAlt2,
  HiPencil,
  HiSparkles,
  HiArrowRight,
  HiCheckCircle,
} from 'react-icons/hi';
import { Chart as ChartJS, ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const chartOpts = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'bottom',
      labels: { color: '#94a3b8', padding: 14, usePointStyle: true, pointStyle: 'circle', font: { size: 11.5 } },
    },
  },
};

function RingGauge({ percent, label, color = '#d4af37' }) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = 32;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="ring-gauge" aria-label={`${label}: ${clamped}%`}>
      <svg viewBox="0 0 78 78">
        <circle cx="39" cy="39" r={r} fill="none" stroke="rgba(244,245,240,0.12)" strokeWidth="6" />
        <circle
          cx="39"
          cy="39"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.7s ease' }}
        />
      </svg>
      <div className="ring-gauge-label">{clamped}%</div>
    </div>
  );
}

function getFirstName(name = '') {
  const cleaned = String(name).replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s+/i, '').trim();
  return cleaned.split(/\s+/)[0] || name;
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function StudentDashboard() {
  const [data, setData] = useState(null);
  const [topMatch, setTopMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editModal, setEditModal] = useState(false);
  const [roomChangeModal, setRoomChangeModal] = useState(false);
  const [profileForm, setProfileForm] = useState({});
  const [roomReason, setRoomReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [dashRes, matchRes] = await Promise.allSettled([
        api.get('/students/me/dashboard'),
        api.get('/roommate/my-matches'),
      ]);
      if (dashRes.status === 'fulfilled') setData(dashRes.value.data);
      else toast.error(dashRes.reason?.response?.data?.error || 'Failed to load student dashboard');

      if (matchRes.status === 'fulfilled' && matchRes.value.data?.matches?.length > 0) {
        setTopMatch(matchRes.value.data.matches[0]);
      } else {
        setTopMatch(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadDashboard(); }, []);

  const handleProfileSave = async () => {
    setSaving(true);
    try {
      await api.put('/students/me', profileForm);
      toast.success('Profile updated');
      setEditModal(false);
      loadDashboard();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleRoomChangeRequest = async () => {
    if (!roomReason.trim()) {
      toast.error('Please enter a reason for your room change request');
      return;
    }
    setSaving(true);
    try {
      await api.post('/complaints', {
        category: 'Facilities',
        subject: 'Room Change Request',
        description: `Current Room: ${data?.profile?.room_number || 'Unassigned'} (${data?.profile?.hostel_name || 'N/A'}). Reason: ${roomReason.trim()}`,
      });
      toast.success('Room change request submitted to hostel administration');
      setRoomChangeModal(false);
      setRoomReason('');
      loadDashboard();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Could not submit room change request');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="loading"><div className="spinner"></div></div>;
  if (!data) return <div className="empty-state"><p>Unable to load student dashboard.</p></div>;

  const { profile, summary, announcements } = data;
  const profileFields = [profile.phone, profile.guardian_name, profile.guardian_phone, profile.address];
  const profileComplete = Math.round(((profileFields.filter(Boolean).length + 1) / 5) * 100);

  return (
    <div className="fade-in">
      {/* Resident Hero Banner */}
      <div className="bento-hero">
        <div style={{ flex: 1, minWidth: 260 }}>
          <div className="bento-hero-eyebrow">
            <HiCheckCircle /> {profile.email_verified ? 'Verified VJTI Resident' : 'Resident Portal'} · {profile.reg_no}
          </div>
          <h1 className="bento-hero-title">{getGreeting()}, {getFirstName(profile.name)}</h1>
          <p className="bento-hero-sub">
            {profile.department} · Year {profile.year} — Manage your room pass, roommate matches, maintenance requests, and fee ledger in one place.
          </p>
          <div className="bento-dock">
            <Link to="/roommate/matches" className="btn btn-primary btn-sm"><HiSparkles /> My Matches</Link>
            <Link to="/maintenance" className="btn btn-outline btn-sm" style={{ color: '#f4f5f0', borderColor: 'rgba(244,245,240,0.22)' }}><HiCog /> Maintenance</Link>
            <Link to="/complaints" className="btn btn-outline btn-sm" style={{ color: '#f4f5f0', borderColor: 'rgba(244,245,240,0.22)' }}><HiChatAlt2 /> Complaints</Link>
            <Link to="/fees" className="btn btn-outline btn-sm" style={{ color: '#f4f5f0', borderColor: 'rgba(244,245,240,0.22)' }}><HiCurrencyRupee /> Fee Ledger</Link>
          </div>
        </div>

        {/* Digital Room Pass */}
        <div className="bento-hero-pass">
          <RingGauge percent={profileComplete} label="Profile readiness" />
          <div>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, color: '#d4af37', fontWeight: 700 }}>
              Digital Room Pass
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#f4f5f0', lineHeight: 1.2, marginTop: 2 }}>
              {profile.room_number ? `Room ${profile.room_number}` : 'Unassigned'}
            </div>
            <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2 }}>
              {profile.hostel_name ? `${profile.hostel_name} · Floor ${profile.floor}` : 'Complete quiz for smart allocation'}
            </div>
          </div>
        </div>
      </div>

      {/* Bento KPI Strip */}
      <div className="kpi-grid">
        <Link to="/fees" className="kpi-card" style={{ color: 'inherit' }}>
          <div className="kpi-icon blue"><HiCurrencyRupee /></div>
          <div>
            <div className="kpi-value">₹{(summary.outstanding_fees_amount || 0).toLocaleString()}</div>
            <div className="kpi-label">Outstanding Fees ({summary.pending_fee_count})</div>
          </div>
        </Link>
        <Link to="/maintenance" className="kpi-card" style={{ color: 'inherit' }}>
          <div className="kpi-icon yellow"><HiCog /></div>
          <div>
            <div className="kpi-value">{summary.active_maintenance}</div>
            <div className="kpi-label">Active Maintenance</div>
          </div>
        </Link>
        <Link to="/complaints" className="kpi-card" style={{ color: 'inherit' }}>
          <div className="kpi-icon orange"><HiChatAlt2 /></div>
          <div>
            <div className="kpi-value">{summary.pending_complaints}</div>
            <div className="kpi-label">Pending Complaints</div>
          </div>
        </Link>
        <Link to="/notifications" className="kpi-card" style={{ color: 'inherit' }}>
          <div className="kpi-icon green"><HiBell /></div>
          <div>
            <div className="kpi-value">{summary.unread_notifications}</div>
            <div className="kpi-label">Unread Notices</div>
          </div>
        </Link>
      </div>

      {/* Bento Row: Smart Roommate Match + Profile + Room */}
      <div className="bento-grid-3">
        {/* Smart Roommate Preview */}
        <div className="bento-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="card-header" style={{ marginBottom: 14 }}>
              <span className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <HiSparkles style={{ color: 'var(--accent)' }} /> Smart Roommate
              </span>
              <Link to="/roommate/preferences" className="btn btn-outline btn-sm">Quiz</Link>
            </div>
            {topMatch ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <RingGauge percent={Math.round(topMatch.score || 0)} label="Top match" />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{topMatch.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                    {topMatch.department} · Year {topMatch.year}
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {(topMatch.reasons || []).slice(0, 2).map((r, i) => (
                      <span key={i} className="badge badge-purple" style={{ fontSize: 10 }}>{r}</span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Take the 3-minute Roommate Compatibility Quiz to see top compatible residents and lock mutual preferences.
              </p>
            )}
          </div>
          <Link to="/roommate/matches" className="btn btn-primary btn-sm" style={{ marginTop: 16, width: '100%' }}>
            {topMatch ? 'Explore All Matches' : 'Start Compatibility Quiz'} <HiArrowRight />
          </Link>
        </div>

        {/* Digital Resident ID */}
        <div className="bento-card">
          <div className="card-header" style={{ marginBottom: 14 }}>
            <span className="card-title">Resident Profile</span>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setProfileForm({
                  phone: profile.phone || '',
                  guardian_name: profile.guardian_name || '',
                  guardian_phone: profile.guardian_phone || '',
                  address: profile.address || '',
                });
                setEditModal(true);
              }}
            >
              <HiPencil /> Edit
            </button>
          </div>
          <div className="bento-attr-grid">
            <div className="bento-attr-tile">
              <div className="bento-attr-lbl">Phone</div>
              <div className="bento-attr-val">{profile.phone || 'Not added'}</div>
            </div>
            <div className="bento-attr-tile">
              <div className="bento-attr-lbl">Status</div>
              <div className="bento-attr-val">{profile.is_active ? 'Active' : 'Inactive'}</div>
            </div>
            <div className="bento-attr-tile">
              <div className="bento-attr-lbl">Guardian</div>
              <div className="bento-attr-val">{profile.guardian_name || 'Not added'}</div>
            </div>
            <div className="bento-attr-tile">
              <div className="bento-attr-lbl">Guardian Ph.</div>
              <div className="bento-attr-val">{profile.guardian_phone || 'Not added'}</div>
            </div>
          </div>
        </div>

        {/* Room Allocation Card */}
        <div className="bento-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="card-header" style={{ marginBottom: 14 }}>
              <span className="card-title">Room Allocation</span>
              {profile.room_id && (
                <button className="btn btn-outline btn-sm" onClick={() => setRoomChangeModal(true)}>Swap Request</button>
              )}
            </div>
            {profile.room_id ? (
              <div className="bento-attr-grid">
                <div className="bento-attr-tile">
                  <div className="bento-attr-lbl">Hostel</div>
                  <div className="bento-attr-val">{profile.hostel_name}</div>
                </div>
                <div className="bento-attr-tile">
                  <div className="bento-attr-lbl">Room / Floor</div>
                  <div className="bento-attr-val">{profile.room_number} (F{profile.floor})</div>
                </div>
                <div className="bento-attr-tile">
                  <div className="bento-attr-lbl">Type</div>
                  <div className="bento-attr-val">{profile.room_type} ({profile.room_capacity} beds)</div>
                </div>
                <div className="bento-attr-tile">
                  <div className="bento-attr-lbl">Session</div>
                  <div className="bento-attr-val">{profile.academic_year || '2026–27'}</div>
                </div>
              </div>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                No room currently allocated. Contact the hostel warden or complete your roommate preferences for the next allotment run.
              </p>
            )}
          </div>
          {profile.room_amenities && (
            <div style={{ marginTop: 12, fontSize: 11.5, color: 'var(--text-muted)' }}>
              Amenities: {profile.room_amenities}
            </div>
          )}
        </div>
      </div>

      {/* Announcements Feed */}
      <div className="bento-card">
        <div className="card-header">
          <span className="card-title">Latest Hostel Announcements</span>
          <Link to="/notifications" className="btn btn-outline btn-sm">View All</Link>
        </div>
        {announcements.length === 0 ? (
          <div className="empty-state" style={{ padding: 20 }}><p>No announcements yet.</p></div>
        ) : (
          <div className="bento-grid-2" style={{ marginBottom: 0 }}>
            {announcements.map(a => (
              <div
                key={a.id}
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  borderLeft: `3px solid ${!a.is_read ? 'var(--accent)' : 'var(--border)'}`,
                  background: !a.is_read ? 'var(--accent-light)' : 'var(--bg-primary)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 14 }}>{a.title}</strong>
                  <span className={`badge badge-${a.type === 'Alert' ? 'danger' : a.type === 'Fee Due' ? 'warning' : 'info'}`}>{a.type}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{a.message}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>{a.created_at}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {editModal && (
        <div className="modal-overlay" onClick={() => setEditModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title">Edit Personal Details</h2><button className="modal-close" onClick={() => setEditModal(false)}>×</button></div>
            <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={profileForm.phone || ''} onChange={e => setProfileForm({ ...profileForm, phone: e.target.value })} /></div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Guardian Name</label><input className="form-input" value={profileForm.guardian_name || ''} onChange={e => setProfileForm({ ...profileForm, guardian_name: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Guardian Phone</label><input className="form-input" value={profileForm.guardian_phone || ''} onChange={e => setProfileForm({ ...profileForm, guardian_phone: e.target.value })} /></div>
            </div>
            <div className="form-group"><label className="form-label">Address</label><input className="form-input" value={profileForm.address || ''} onChange={e => setProfileForm({ ...profileForm, address: e.target.value })} /></div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setEditModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleProfileSave} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </div>
        </div>
      )}

      {roomChangeModal && (
        <div className="modal-overlay" onClick={() => setRoomChangeModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title">Request Room Change</h2><button className="modal-close" onClick={() => setRoomChangeModal(false)}>×</button></div>
            <div className="form-group">
              <label className="form-label">Reason / Preferred Room</label>
              <textarea className="form-input" rows={4} value={roomReason} onChange={e => setRoomReason(e.target.value)} placeholder="Explain your reason for requesting a room change..." />
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setRoomChangeModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleRoomChangeRequest} disabled={saving}>{saving ? 'Submitting...' : 'Submit Request'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);

  useEffect(() => {
    if (user?.role === 'student') return;
    api.get('/reports').then(r => setStats(r.data)).catch(console.error);
  }, [user?.role]);

  if (user?.role === 'student') {
    return <StudentDashboard />;
  }

  if (!stats) return <div className="loading"><div className="spinner"></div></div>;

  const isWardenOrAdmin = ['admin', 'warden', 'sysadmin'].includes(user?.role);

  const kpis = [
    { label: 'Total Students', value: stats.total_students, icon: HiUsers, color: 'purple', to: isWardenOrAdmin ? '/students' : '/reports' },
    { label: 'Occupancy Rate', value: stats.occupancy_percent + '%', icon: HiViewGrid, color: 'green', to: isWardenOrAdmin ? '/occupancy' : '/reports' },
    { label: 'Fee Collected', value: '₹' + (stats.fee_collected / 1000).toFixed(0) + 'K', icon: HiCurrencyRupee, color: 'blue', to: '/fees' },
    { label: 'Pending Fees', value: '₹' + (stats.fee_pending / 1000).toFixed(0) + 'K', icon: HiCurrencyRupee, color: 'orange', to: '/fees' },
    { label: 'Open Maintenance', value: stats.pending_maintenance, icon: HiCog, color: 'yellow', to: '/maintenance' },
    { label: 'Disciplinary Cases', value: stats.disciplinary_open, icon: HiShieldExclamation, color: 'orange', to: isWardenOrAdmin ? '/disciplinary' : '/reports' },
  ];

  const palette = ['#d4af37', '#38bdf8', '#10b981', '#f59e0b', '#e2b94b'];

  const feeChartData = {
    labels: stats.fee_by_status?.map(f => f.status) || [],
    datasets: [{ data: stats.fee_by_status?.map(f => f.total) || [], backgroundColor: palette, borderWidth: 0, cutout: '70%' }],
  };

  const maintChartData = {
    labels: stats.maintenance_by_category?.map(m => m.category) || [],
    datasets: [{ label: 'Requests', data: stats.maintenance_by_category?.map(m => m.count) || [], backgroundColor: '#d4af37', borderRadius: 8, barThickness: 26 }],
  };

  const deptChartData = {
    labels: stats.students_by_dept?.map(d => d.department) || [],
    datasets: [{ data: stats.students_by_dept?.map(d => d.count) || [], backgroundColor: palette, borderWidth: 0, cutout: '70%' }],
  };

  return (
    <div className="fade-in">
      {/* Operations Command Hero */}
      <div className="bento-hero">
        <div style={{ flex: 1, minWidth: 260 }}>
          <div className="bento-hero-eyebrow">
            <HiSparkles /> Operations Command · {user?.role?.toUpperCase()}
          </div>
          <h1 className="bento-hero-title">{getGreeting()}, {getFirstName(user?.name)}</h1>
          <p className="bento-hero-sub">
            Live hostel telemetry across student residency, room capacity, fee collection, and maintenance queues. Press <strong>Ctrl+K</strong> anytime to quick-jump.
          </p>
          <div className="bento-dock">
            {isWardenOrAdmin && <Link to="/roommate/allocate" className="btn btn-primary btn-sm"><HiSparkles /> Smart Allocation</Link>}
            {isWardenOrAdmin && <Link to="/rooms" className="btn btn-outline btn-sm" style={{ color: '#f4f5f0', borderColor: 'rgba(244,245,240,0.22)' }}><HiKey /> Room Grid</Link>}
            {isWardenOrAdmin && <Link to="/students" className="btn btn-outline btn-sm" style={{ color: '#f4f5f0', borderColor: 'rgba(244,245,240,0.22)' }}><HiUsers /> Students</Link>}
            <Link to="/reports" className="btn btn-outline btn-sm" style={{ color: '#f4f5f0', borderColor: 'rgba(244,245,240,0.22)' }}>Analytics & Reports</Link>
          </div>
        </div>

        <div className="bento-hero-pass">
          <RingGauge percent={stats.occupancy_percent} label="Hostel Occupancy" />
          <div>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, color: '#d4af37', fontWeight: 700 }}>
              Live Occupancy
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#f4f5f0', lineHeight: 1.2, marginTop: 2 }}>
              {stats.total_students} Residents
            </div>
            <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2 }}>
              {stats.pending_maintenance} open maintenance tickets
            </div>
          </div>
        </div>
      </div>

      <div className="kpi-grid">
        {kpis.map((k, i) => (
          <Link to={k.to} className="kpi-card" key={i} style={{ color: 'inherit' }}>
            <div className={`kpi-icon ${k.color}`}><k.icon /></div>
            <div><div className="kpi-value">{k.value}</div><div className="kpi-label">{k.label}</div></div>
          </Link>
        ))}
      </div>

      <div className="bento-grid-3">
        <div className="bento-card">
          <div className="card-header"><span className="card-title">Fee Collection Status</span></div>
          <div className="chart-container"><Doughnut data={feeChartData} options={chartOpts} /></div>
        </div>
        <div className="bento-card">
          <div className="card-header"><span className="card-title">Maintenance by Category</span></div>
          <div className="chart-container">
            <Bar
              data={maintChartData}
              options={{
                ...chartOpts,
                scales: {
                  x: { ticks: { color: '#94a3b8' }, grid: { display: false } },
                  y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.14)' } },
                },
              }}
            />
          </div>
        </div>
        <div className="bento-card">
          <div className="card-header"><span className="card-title">Students by Department</span></div>
          <div className="chart-container"><Doughnut data={deptChartData} options={chartOpts} /></div>
        </div>
      </div>

      <div className="bento-grid-2">
        <div className="bento-card">
          <div className="card-header">
            <span className="card-title">Recent Payments</span>
            <Link to="/fees" className="btn btn-outline btn-sm">Manage <HiArrowRight /></Link>
          </div>
          <div className="table-wrap">
            <table><thead><tr><th>Student</th><th>Fee</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                {stats.recent_payments?.map(p => (
                  <tr key={p.id}>
                    <td style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{p.student_name}</td>
                    <td>{p.fee_name}</td>
                    <td>₹{p.amount?.toLocaleString()}</td>
                    <td><span className={`badge badge-${p.status === 'Paid' ? 'success' : p.status === 'Overdue' ? 'danger' : 'warning'}`}>{p.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="bento-card">
          <div className="card-header">
            <span className="card-title">Recent Maintenance</span>
            <Link to="/maintenance" className="btn btn-outline btn-sm">Manage <HiArrowRight /></Link>
          </div>
          <div className="table-wrap">
            <table><thead><tr><th>Student</th><th>Category</th><th>Priority</th><th>Status</th></tr></thead>
              <tbody>
                {stats.recent_maintenance?.map(m => (
                  <tr key={m.id}>
                    <td style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{m.student_name}</td>
                    <td>{m.category}</td>
                    <td><span className={`badge badge-${m.priority === 'Urgent' ? 'danger' : m.priority === 'High' ? 'warning' : 'info'}`}>{m.priority}</span></td>
                    <td><span className={`badge badge-${m.status === 'Resolved' || m.status === 'Closed' ? 'success' : m.status === 'In Progress' ? 'info' : 'warning'}`}>{m.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
