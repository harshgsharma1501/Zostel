import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { HiPlus, HiPencil, HiXCircle } from 'react-icons/hi';
import { useAuth } from '../context/AuthContext';

const categories = ['Mess', 'Discipline', 'Noise', 'Safety', 'Facilities', 'Other'];
const statuses = ['Open', 'In Review', 'Resolved', 'Dismissed'];

export default function Complaints() {
  const { user } = useAuth();
  const isStudent = user?.role === 'student';
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [modal, setModal] = useState(null); // 'add' | 'edit' | 'staff-update'
  const [cancelTarget, setCancelTarget] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.get('/complaints' + (filter ? `?status=${encodeURIComponent(filter)}` : ''));
      setComplaints(r.data);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to load complaints');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [filter]);

  const handleSave = async () => {
    if ((modal === 'add' || modal === 'edit') && (!form.category || !form.subject?.trim() || !form.description?.trim())) {
      toast.error('Please fill category, subject, and description');
      return;
    }
    setSaving(true);
    try {
      if (modal === 'add') {
        await api.post('/complaints', {
          category: form.category,
          subject: form.subject.trim(),
          description: form.description.trim(),
        });
        toast.success('Complaint submitted');
      } else if (modal === 'edit') {
        await api.put(`/complaints/${form.id}`, {
          category: form.category,
          subject: form.subject.trim(),
          description: form.description.trim(),
        });
        toast.success('Complaint updated');
      } else if (modal === 'staff-update') {
        await api.put(`/complaints/${form.id}`, {
          status: form.status,
          resolution_note: form.resolution_note || '',
        });
        toast.success('Complaint status updated');
      }
      setModal(null);
      setForm({});
      load();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Operation failed');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelComplaint = async () => {
    if (!cancelTarget) return;
    setSaving(true);
    try {
      await api.put(`/complaints/${cancelTarget.id}`, { status: 'Dismissed' });
      toast.success('Complaint cancelled');
      setCancelTarget(null);
      load();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Could not cancel complaint');
    } finally {
      setSaving(false);
    }
  };

  const statusBadge = (s) => {
    if (s === 'Resolved') return 'success';
    if (s === 'In Review') return 'info';
    if (s === 'Dismissed') return 'muted';
    return 'warning';
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <div className="page-title">Complaints</div>
          <div className="page-subtitle">{complaints.length} complaints</div>
        </div>
        {isStudent && (
          <button className="btn btn-primary" onClick={() => { setForm({ category: 'Facilities' }); setModal('add'); }}>
            <HiPlus /> New Complaint
          </button>
        )}
      </div>

      <div className="filters">
        {['', ...statuses].map(s => (
          <button key={s} className={`btn btn-sm ${filter === s ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter(s)}>
            {s || 'All'}
          </button>
        ))}
      </div>

      <div className="card">
        {loading ? (
          <div className="loading"><div className="spinner"></div></div>
        ) : complaints.length === 0 ? (
          <div className="empty-state"><p>No complaints found.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  {!isStudent && <th>Student</th>}
                  <th>Category</th>
                  <th>Subject</th>
                  <th>Description</th>
                  <th>Status</th>
                  <th>Resolution Note</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {complaints.map(c => (
                  <tr key={c.id}>
                    <td>#{c.id}</td>
                    {!isStudent && <td style={{ fontWeight: 500 }}>{c.student_name} ({c.reg_no})</td>}
                    <td>{c.category}</td>
                    <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{c.subject}</td>
                    <td style={{ maxWidth: 220 }}>{c.description}</td>
                    <td><span className={`badge badge-${statusBadge(c.status)}`}>{c.status}</span></td>
                    <td style={{ maxWidth: 200 }}>{c.resolution_note || '—'}</td>
                    <td style={{ fontSize: 12 }}>{c.created_at?.split(' ')[0]}</td>
                    <td>
                      {isStudent && c.status === 'Open' ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="btn btn-outline btn-sm" title="Edit" onClick={() => { setForm(c); setModal('edit'); }}><HiPencil /></button>
                          <button className="btn btn-outline btn-sm" title="Cancel Complaint" style={{ color: '#ef4444' }} onClick={() => setCancelTarget(c)}><HiXCircle /></button>
                        </div>
                      ) : !isStudent ? (
                        <button className="btn btn-outline btn-sm" onClick={() => { setForm({ id: c.id, status: c.status, resolution_note: c.resolution_note || '' }); setModal('staff-update'); }}>
                          Update
                        </button>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">
                {modal === 'add' ? 'Submit Complaint' : modal === 'edit' ? `Edit Complaint #${form.id}` : `Update Complaint #${form.id}`}
              </h2>
              <button className="modal-close" onClick={() => setModal(null)}>×</button>
            </div>
            {(modal === 'add' || modal === 'edit') ? (
              <>
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select className="form-select" value={form.category || ''} onChange={e => setForm({ ...form, category: e.target.value })}>
                    <option value="">Select</option>
                    {categories.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Subject</label>
                  <input className="form-input" value={form.subject || ''} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="Brief summary" />
                </div>
                <div className="form-group">
                  <label className="form-label">Description</label>
                  <textarea className="form-input" rows={4} value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Describe your complaint..." />
                </div>
              </>
            ) : (
              <>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={form.status || 'Open'} onChange={e => setForm({ ...form, status: e.target.value })}>
                    {statuses.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Resolution Note</label>
                  <textarea className="form-input" rows={3} value={form.resolution_note || ''} onChange={e => setForm({ ...form, resolution_note: e.target.value })} />
                </div>
              </>
            )}
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {cancelTarget && (
        <div className="modal-overlay" onClick={() => setCancelTarget(null)}>
          <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Cancel Complaint</h2>
              <button className="modal-close" onClick={() => setCancelTarget(null)}>×</button>
            </div>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
              Are you sure you want to cancel complaint <strong>#{cancelTarget.id} ({cancelTarget.subject})</strong>?
            </p>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setCancelTarget(null)}>Keep</button>
              <button className="btn btn-primary" style={{ background: '#ef4444', borderColor: '#ef4444' }} onClick={handleCancelComplaint} disabled={saving}>
                {saving ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
