import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { HiUsers, HiKey, HiCurrencyRupee, HiCog, HiViewGrid, HiShieldExclamation } from 'react-icons/hi';
import { Chart as ChartJS, ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const chartOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: '#9aa0b0', padding: 16, usePointStyle: true } } } };

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);

  useEffect(() => {
    if (user?.role === 'student') return;
    api.get('/reports').then(r => setStats(r.data)).catch(console.error);
  }, [user?.role]);

  if (user?.role === 'student') {
    const s = user.student;
    return (
      <div className="fade-in">
        <div className="page-header">
          <div>
            <div className="page-title">Welcome, {user.name}</div>
            <div className="page-subtitle">Student Portal — Reg No: {s?.reg_no || 'N/A'}</div>
          </div>
        </div>
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Allocated Room</div>
            <div className="kpi-value">{s?.room_number || 'Unassigned'}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s?.hostel_name || 'Contact hostel office'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Department</div>
            <div className="kpi-value" style={{ fontSize: 18 }}>{s?.department || '—'}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Year {s?.year || '—'}</div>
          </div>
        </div>
        <div className="card" style={{ marginTop: 16, display: 'flex', gap: 12 }}>
          <Link to="/maintenance" className="btn btn-primary">Maintenance Requests</Link>
          <Link to="/notifications" className="btn btn-outline">Notifications</Link>
        </div>
      </div>
    );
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
