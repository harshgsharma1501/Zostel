import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { HiUsers, HiKey, HiCurrencyRupee, HiCog, HiViewGrid, HiShieldExclamation, HiBell, HiChatAlt2, HiPencil } from 'react-icons/hi';
import { Chart as ChartJS, ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const chartOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: '#9aa0b0', padding: 16, usePointStyle: true } } } };

function StudentDashboard({ user }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editModal, setEditModal] = useState(false);
  const [roomChangeModal, setRoomChangeModal] = useState(false);
  const [profileForm, setProfileForm] = useState({});
  const [roomReason, setRoomReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await api.get('/students/me/dashboard');
      setData(res.data);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to load student dashboard');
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

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <div className="page-title">Welcome, {profile.name}</div>
          <div className="page-subtitle">
            Reg No: {profile.reg_no} • {profile.department} (Year {profile.year})
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/maintenance" className="btn btn-primary btn-sm">Maintenance</Link>
          <Link to="/complaints" className="btn btn-outline btn-sm">Complaints</Link>
          <Link to="/fees" className="btn btn-outline btn-sm">My Fees</Link>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon purple"><HiKey /></div>
          <div>
            <div className="kpi-value">{profile.room_number || 'Unassigned'}</div>
            <div className="kpi-label">{profile.hostel_name || 'Allocated Room'}</div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon orange"><HiChatAlt2 /></div>
          <div>
            <div className="kpi-value">{summary.pending_complaints}</div>
            <div className="kpi-label">Pending Complaints</div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon yellow"><HiCog /></div>
          <div>
            <div className="kpi-value">{summary.active_maintenance}</div>
            <div className="kpi-label">Active Maintenance</div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon blue"><HiCurrencyRupee /></div>
          <div>
            <div className="kpi-value">₹{(summary.outstanding_fees_amount || 0).toLocaleString()}</div>
            <div className="kpi-label">Outstanding Fees ({summary.pending_fee_count})</div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon green"><HiBell /></div>
          <div>
            <div className="kpi-value">{summary.unread_notifications}</div>
            <div className="kpi-label">Unread Notices</div>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <span className="card-title">Student Profile</span>
            <button className="btn btn-outline btn-sm" onClick={() => {
              setProfileForm({
                phone: profile.phone || '',
                guardian_name: profile.guardian_name || '',
                guardian_phone: profile.guardian_phone || '',
                address: profile.address || '',
              });
              setEditModal(true);
            }}><HiPencil /> Edit</button>
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.9, color: 'var(--text-secondary)' }}>
            <div><strong>Email:</strong> {profile.email} <span className={`badge badge-${profile.email_verified ? 'success' : 'warning'}`} style={{ marginLeft: 6 }}>{profile.email_verified ? 'Verified' : 'Unverified'}</span></div>
            <div><strong>Account Status:</strong> {profile.is_active ? 'Active' : 'Inactive'}</div>
            <div><strong>Phone:</strong> {profile.phone || '—'}</div>
            <div><strong>Guardian:</strong> {profile.guardian_name || '—'} ({profile.guardian_phone || '—'})</div>
            <div><strong>Address:</strong> {profile.address || '—'}</div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title">Room Information</span>
            {profile.room_id && (
              <button className="btn btn-outline btn-sm" onClick={() => setRoomChangeModal(true)}>Request Room Change</button>
            )}
          </div>
          {profile.room_id ? (
            <div style={{ fontSize: 13, lineHeight: 1.9, color: 'var(--text-secondary)' }}>
              <div><strong>Hostel:</strong> {profile.hostel_name} ({profile.hostel_type})</div>
              <div><strong>Room Number:</strong> {profile.room_number} (Floor {profile.floor})</div>
              <div><strong>Room Type / Capacity:</strong> {profile.room_type} ({profile.room_capacity} beds)</div>
              <div><strong>Academic Year:</strong> {profile.academic_year || '—'} • Allocated: {profile.alloc_date || '—'}</div>
              {profile.room_amenities && <div><strong>Amenities:</strong> {profile.room_amenities}</div>}
            </div>
          ) : (
            <div className="empty-state" style={{ padding: 20 }}>
              <p>No room currently allocated. Please contact the hostel warden or admin office.</p>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <span className="card-title">Latest Hostel Announcements</span>
          <Link to="/notifications" className="btn btn-outline btn-sm">View All</Link>
        </div>
        {announcements.length === 0 ? (
          <div className="empty-state" style={{ padding: 20 }}><p>No announcements yet.</p></div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {announcements.map(a => (
              <div key={a.id} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border)', background: !a.is_read ? 'var(--accent-light)' : 'transparent' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <strong style={{ fontSize: 14 }}>{a.title}</strong>
                  <span className={`badge badge-${a.type === 'Alert' ? 'danger' : a.type === 'Fee Due' ? 'warning' : 'info'}`}>{a.type}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{a.message}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{a.created_at}</div>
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
    return <StudentDashboard user={user} />;
  }

  if (!stats) return <div className="loading"><div className="spinner"></div></div>;

  const kpis = [
    { label: 'Total Students', value: stats.total_students, icon: HiUsers, color: 'purple' },
    { label: 'Occupancy Rate', value: stats.occupancy_percent + '%', icon: HiViewGrid, color: 'green' },
    { label: 'Fee Collected', value: '₹' + (stats.fee_collected / 1000).toFixed(0) + 'K', icon: HiCurrencyRupee, color: 'blue' },
    { label: 'Pending Fees', value: '₹' + (stats.fee_pending / 1000).toFixed(0) + 'K', icon: HiCurrencyRupee, color: 'orange' },
    { label: 'Open Maintenance', value: stats.pending_maintenance, icon: HiCog, color: 'yellow' },
    { label: 'Disciplinary Cases', value: stats.disciplinary_open, icon: HiShieldExclamation, color: 'orange' },
  ];

  const feeChartData = {
    labels: stats.fee_by_status?.map(f => f.status) || [],
    datasets: [{ data: stats.fee_by_status?.map(f => f.total) || [], backgroundColor: ['#00b894', '#fdcb6e', '#e17055', '#74b9ff'], borderWidth: 0 }]
  };

  const maintChartData = {
    labels: stats.maintenance_by_category?.map(m => m.category) || [],
    datasets: [{ label: 'Requests', data: stats.maintenance_by_category?.map(m => m.count) || [], backgroundColor: '#6c5ce7', borderRadius: 6, barThickness: 28 }]
  };

  const deptChartData = {
    labels: stats.students_by_dept?.map(d => d.department) || [],
    datasets: [{ data: stats.students_by_dept?.map(d => d.count) || [], backgroundColor: ['#6c5ce7', '#00b894', '#fdcb6e', '#e17055', '#74b9ff'], borderWidth: 0 }]
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div><div className="page-title">Dashboard</div><div className="page-subtitle">Overview of hostel operations</div></div>
      </div>

      <div className="kpi-grid">
        {kpis.map((k, i) => (
          <div className="kpi-card" key={i}>
            <div className={`kpi-icon ${k.color}`}><k.icon /></div>
            <div><div className="kpi-value">{k.value}</div><div className="kpi-label">{k.label}</div></div>
          </div>
        ))}
      </div>

      <div className="grid-3" style={{ marginBottom: 24 }}>
        <div className="card">
          <div className="card-header"><span className="card-title">Fee Collection Status</span></div>
          <div className="chart-container"><Doughnut data={feeChartData} options={chartOpts} /></div>
        </div>
        <div className="card">
          <div className="card-header"><span className="card-title">Maintenance by Category</span></div>
          <div className="chart-container"><Bar data={maintChartData} options={{ ...chartOpts, scales: { x: { ticks: { color: '#9aa0b0' }, grid: { display: false } }, y: { ticks: { color: '#9aa0b0' }, grid: { color: '#2a2d3e' } } } }} /></div>
        </div>
        <div className="card">
          <div className="card-header"><span className="card-title">Students by Department</span></div>
          <div className="chart-container"><Doughnut data={deptChartData} options={chartOpts} /></div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header"><span className="card-title">Recent Payments</span></div>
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
        <div className="card">
          <div className="card-header"><span className="card-title">Recent Maintenance</span></div>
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
