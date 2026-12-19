import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../utils/api';

export default function SmartAllocation() {
  const [hostels, setHostels] = useState([]);
  const [students, setStudents] = useState([]);
  const [hostelId, setHostelId] = useState('');
  const [runs, setRuns] = useState([]);
  const [activeRun, setActiveRun] = useState(null);
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideIds, setOverrideIds] = useState('');
  const [pinStudentId, setPinStudentId] = useState('');
  const [pinRoomId, setPinRoomId] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionError, setActionError] = useState('');

  const loadBase = async () => {
    try {
      const [hRes, sRes, rRes] = await Promise.all([
        api.get('/rooms/hostels'),
        api.get('/students'),
        api.get('/roommate/runs'),
      ]);
      setHostels(hRes.data);
      if (!hostelId && hRes.data.length) setHostelId(String(hRes.data[0].id));
      setStudents(sRes.data);
      setRuns(rRes.data);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to load allocation data');
    }
  };

  useEffect(() => { loadBase(); }, []);

  const studentNameById = new Map(students.map(s => [s.id, `${s.name} (${s.reg_no})`]));

  const handlePreview = async () => {
    if (!hostelId) return;
    setLoading(true);
    try {
      const { data } = await api.post('/roommate/runs', { hostel_id: Number(hostelId), seed: 42 });
      toast.success(`Preview #${data.run_id} generated`);
      const detail = await api.get(`/roommate/runs/${data.run_id}`);
      setActiveRun(detail.data);
      loadBase();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Preview failed');
    } finally {
      setLoading(false);
    }
  };

  const openRun = async (id) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/roommate/runs/${id}`);
      setActiveRun(data);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to load run');
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!activeRun || !window.confirm(`Commit Match Run #${activeRun.id} and create room allocations?`)) return;
    setLoading(true);
    setActionError('');
    try {
      const { data } = await api.post(`/roommate/runs/${activeRun.id}/commit`);
      toast.success(`${data.message} (${data.notifications_sent} notifications sent)`);
      openRun(activeRun.id);
      loadBase();
    } catch (e) {
      const msg = e.response?.data?.error || 'Commit failed';
      setActionError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleRollback = async () => {
    if (!activeRun || !window.confirm(`Rollback Match Run #${activeRun.id}? This will vacate newly created allocations.`)) return;
    setLoading(true);
    try {
      const { data } = await api.post(`/roommate/runs/${activeRun.id}/rollback`);
      toast.success(data.message);
      openRun(activeRun.id);
      loadBase();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Rollback failed');
    } finally {
      setLoading(false);
    }
  };

  const handleOverrideSave = async () => {
    if (!overrideTarget || !activeRun) return;
    const ids = overrideIds.split(',').map(x => Number(x.trim())).filter(Boolean);
    try {
      await api.put(`/roommate/runs/${activeRun.id}/override`, { room_id: overrideTarget.room_id, student_ids: ids });
      toast.success('Manual override saved');
      setOverrideTarget(null);
      openRun(activeRun.id);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Override failed');
    }
  };

  const handlePin = async () => {
    if (!pinStudentId || !pinRoomId) return;
    try {
      await api.put('/roommate/pins', { student_id: Number(pinStudentId), room_id: Number(pinRoomId) });
      toast.success('Student pinned to room for next preview');
      setPinStudentId('');
      setPinRoomId('');
    } catch (e) {
      toast.error(e.response?.data?.error || 'Pin failed');
    }
  };

  const scoreBadge = (score) => {
    if (score === null || score === undefined) return 'muted';
    if (score >= 75) return 'success';
    if (score >= 55) return 'warning';
    return 'danger';
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <div className="page-title">Smart Roommate Allocation</div>
          <div className="page-subtitle">Preview, review flags/explanations, override, and commit room matches</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select className="filter-input" value={hostelId} onChange={e => setHostelId(e.target.value)}>
            {hostels.map(h => <option key={h.id} value={h.id}>{h.name} ({h.type})</option>)}
          </select>
          <button className="btn btn-primary" onClick={handlePreview} disabled={loading || !hostelId}>
            {loading ? 'Running...' : 'Generate Preview'}
          </button>
        </div>
      </div>

      {runs.length > 0 && (
        <div className="filters" style={{ marginBottom: 16 }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Recent Runs:</span>
          {runs.slice(0, 6).map(r => (
            <button key={r.id} className={`btn btn-sm ${activeRun?.id === r.id ? 'btn-primary' : 'btn-outline'}`} onClick={() => openRun(r.id)}>
              #{r.id} ({r.hostel_name}) • {r.status}
            </button>
          ))}
        </div>
      )}

      {activeRun && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card"><div><div className="kpi-value">{activeRun.stats?.average_room_score ?? '—'}%</div><div className="kpi-label">Avg Room Score</div></div></div>
            <div className="kpi-card"><div><div className="kpi-value">{activeRun.stats?.assigned_students ?? 0}</div><div className="kpi-label">Assigned Students</div></div></div>
            <div className="kpi-card"><div><div className="kpi-value">{activeRun.stats?.poor_match_count ?? 0}</div><div className="kpi-label">Poor Matches</div></div></div>
            <div className="kpi-card"><div><div className="kpi-value">{activeRun.stats?.unmatched_count ?? 0}</div><div className="kpi-label">Unmatched</div></div></div>
            <div className="kpi-card"><div><div className="kpi-value">{activeRun.stats?.manual_review_count ?? 0}</div><div className="kpi-label">Manual Review</div></div></div>
          </div>

          {actionError && <div className="login-error" style={{ marginBottom: 16 }}>{actionError}</div>}

          <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
            {activeRun.status === 'preview' && (
              <button className="btn btn-primary" onClick={handleCommit} disabled={loading}>Commit Allocations</button>
            )}
            {activeRun.status === 'committed' && (
              <button className="btn btn-outline" style={{ color: '#ef4444' }} onClick={handleRollback} disabled={loading}>Rollback Run</button>
            )}
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-header"><span className="card-title">Proposed Room Assignments ({activeRun.results?.length || 0})</span></div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Room</th><th>Students</th><th>Score</th><th>Reasons & Conflicts</th><th>Warden Flags</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {(activeRun.results || []).map(r => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.room_number} ({r.room_type})</td>
                      <td>
                        {(r.student_ids || []).map(id => (
                          <div key={id} style={{ fontSize: 12 }}>{studentNameById.get(id) || `Student #${id}`}</div>
                        ))}
                      </td>
                      <td><span className={`badge badge-${scoreBadge(r.room_score)}`}>{r.room_score ?? '—'}%</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {(r.explanation?.reasons || []).map((x, i) => <span key={i} className="badge badge-success" style={{ fontSize: 10 }}>{x}</span>)}
                          {(r.explanation?.conflicts || []).map((x, i) => <span key={i} className="badge badge-warning" style={{ fontSize: 10 }}>{x}</span>)}
                        </div>
                      </td>
                      <td>
                        {(r.warden_flags || []).length === 0 ? '—' : r.warden_flags.map((f, i) => (
                          <span key={i} className="badge badge-danger" style={{ fontSize: 10, marginRight: 4 }}>{f.type}: {f.detail}</span>
                        ))}
                      </td>
                      <td>
                        {activeRun.status === 'preview' && (
                          <button className="btn btn-outline btn-sm" onClick={() => { setOverrideTarget(r); setOverrideIds((r.student_ids || []).join(', ')); }}>
                            Override
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 20 }}>
            <div className="card">
              <div className="card-header"><span className="card-title">Unmatched Pool ({activeRun.stats?.unmatched?.length || 0})</span></div>
              {(activeRun.stats?.unmatched || []).length === 0 ? <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No unmatched students.</p> : (
                activeRun.stats.unmatched.map(u => (
                  <div key={u.student_id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                    <strong>{studentNameById.get(u.student_id) || `Student #${u.student_id}`}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Suggestions: {(u.suggestions || []).map(s => `Room ${s.room_number} (${s.projected_score !== null && s.projected_score !== undefined ? `${s.projected_score}%` : 'Empty'})`).join(', ') || 'No beds available'}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="card">
              <div className="card-header"><span className="card-title">Manual Review Pool ({activeRun.stats?.manualReview?.length || 0})</span></div>
              {(activeRun.stats?.manualReview || []).length === 0 ? <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>None.</p> : (
                activeRun.stats.manualReview.map(m => (
                  <div key={m.student_id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                    <strong>{studentNameById.get(m.student_id) || `Student #${m.student_id}`}</strong>: {(m.reasons || []).join('; ')}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      <div className="card">
        <div className="card-header"><span className="card-title">Pin Student to Room (Optional before Preview)</span></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <select className="form-select" style={{ maxWidth: 260 }} value={pinStudentId} onChange={e => setPinStudentId(e.target.value)}>
            <option value="">Select student</option>
            {students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.reg_no})</option>)}
          </select>
          <input className="form-input" style={{ maxWidth: 160 }} type="number" placeholder="Room ID" value={pinRoomId} onChange={e => setPinRoomId(e.target.value)} />
          <button className="btn btn-outline btn-sm" onClick={handlePin}>Pin Student</button>
        </div>
      </div>

      {overrideTarget && (
        <div className="modal-overlay" onClick={() => setOverrideTarget(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title">Override Room {overrideTarget.room_number}</h2><button className="modal-close" onClick={() => setOverrideTarget(null)}>×</button></div>
            <div className="form-group">
              <label className="form-label">Student IDs (comma-separated, max {overrideTarget.capacity})</label>
              <input className="form-input" value={overrideIds} onChange={e => setOverrideIds(e.target.value)} />
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setOverrideTarget(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleOverrideSave}>Save Override</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
