import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { HiPlus, HiSearch, HiPencil, HiTrash } from 'react-icons/hi';

const departments = ['Computer Science', 'Information Technology', 'Electronics', 'Mechanical', 'Civil', 'Electrical', 'Production', 'Textile'];

export default function Students() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.get('/students');
      setStudents(r.data);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = students.filter(s =>
    (s.name || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.reg_no || '').toLowerCase().includes(search.toLowerCase())
  );

  const handleSave = async () => {
    setFormError('');
    if (!form.name?.trim() || !form.department || !form.year || (modal === 'add' && (!form.email?.trim() || !form.reg_no?.trim()))) {
      setFormError('Please fill in all required fields (Name, Reg No, Email, Department, Year).');
      return;
    }
    setSaving(true);
    try {
      if (modal === 'edit') {
        await api.put(`/students/${form.id}`, { ...form, year: Number(form.year) });
        toast.success('Student updated successfully');
      } else {
        await api.post('/students', { ...form, year: Number(form.year) });
        toast.success('Student added successfully');
      }
      setModal(null);
      load();
    } catch (e) {
      const msg = e.response?.data?.error || 'Failed to save student';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const { data } = await api.delete(`/students/${deleteTarget.id}`);
      toast.success(data.message || 'Student deleted');
      setDeleteTarget(null);
      load();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to delete student');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div><div className="page-title">Students</div><div className="page-subtitle">{students.length} active registered students</div></div>
        <button className="btn btn-primary" onClick={() => { setForm({ year: 1 }); setFormError(''); setModal('add'); }}><HiPlus /> Add Student</button>
      </div>
      <div className="filters">
        <div style={{ position: 'relative', flex: 1, maxWidth: 320 }}>
          <HiSearch style={{ position: 'absolute', left: 12, top: 10, color: 'var(--text-muted)' }} />
          <input className="filter-input" style={{ width: '100%', paddingLeft: 36 }} placeholder="Search by name or reg no..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
      </div>
      <div className="card">
        {loading ? (
          <div className="loading"><div className="spinner"></div></div>
        ) : filtered.length === 0 ? (
          <div className="empty-state"><p>No matching students found.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Reg No</th><th>Name</th><th>Dept</th><th>Year</th><th>Room</th><th>Hostel</th><th>Phone</th><th>Actions</th></tr></thead>
              <tbody>
                {filtered.map(s => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600, color: 'var(--accent)' }}>{s.reg_no}</td>
                    <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{s.name}</td>
                    <td>{s.department}</td>
                    <td>{s.year}</td>
                    <td>{s.room_number || <span className="badge badge-muted">Unassigned</span>}</td>
                    <td>{s.hostel_name || '—'}</td>
                    <td>{s.phone || '—'}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-outline btn-sm" title="Edit student" onClick={() => { setForm(s); setFormError(''); setModal('edit'); }}><HiPencil /></button>
                      <button className="btn btn-outline btn-sm" title="Delete student" style={{ color: '#ef4444', borderColor: 'rgba(239,68,68,0.35)' }} onClick={() => setDeleteTarget(s)}><HiTrash /></button>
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
              <h2 className="modal-title">{modal === 'edit' ? 'Edit' : 'Add'} Student</h2>
              <button className="modal-close" onClick={() => setModal(null)}>×</button>
            </div>
            {formError && <div className="login-error" style={{ marginBottom: 12 }}>{formError}</div>}
            <div className="form-row">
              <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Reg No *</label><input className="form-input" value={form.reg_no || ''} onChange={e => setForm({ ...form, reg_no: e.target.value })} disabled={modal === 'edit'} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Email *</label><input className="form-input" value={form.email || ''} onChange={e => setForm({ ...form, email: e.target.value })} disabled={modal === 'edit'} /></div>
              <div className="form-group"><label className="form-label">Department *</label>
                <select className="form-select" value={form.department || ''} onChange={e => setForm({ ...form, department: e.target.value })}>
                  <option value="">Select</option>
                  {departments.map(d => <option key={d} value={d}>{d}</option>)}
                </select></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Year *</label><input className="form-input" type="number" min="1" max="5" value={form.year || ''} onChange={e => setForm({ ...form, year: +e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone || ''} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Guardian Name</label><input className="form-input" value={form.guardian_name || ''} onChange={e => setForm({ ...form, guardian_name: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Guardian Phone</label><input className="form-input" value={form.guardian_phone || ''} onChange={e => setForm({ ...form, guardian_phone: e.target.value })} /></div>
            </div>
            <div className="form-group"><label className="form-label">Address</label><input className="form-input" value={form.address || ''} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="modal-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Confirm Student Removal</h2>
              <button className="modal-close" onClick={() => setDeleteTarget(null)}>×</button>
            </div>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Are you sure you want to remove <strong>{deleteTarget.name}</strong> ({deleteTarget.reg_no})?
              Their account will be deactivated and any active room allocation will be vacated, while financial and historical records are safely preserved.
            </p>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-primary" style={{ background: '#ef4444', borderColor: '#ef4444' }} onClick={handleDelete} disabled={saving}>
                {saving ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
