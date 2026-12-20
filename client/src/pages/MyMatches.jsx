import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../utils/api';

export default function MyMatches() {
  const [matches, setMatches] = useState([]);
  const [requests, setRequests] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [regInput, setRegInput] = useState('');
  const [blockRegInput, setBlockRegInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [needsConsent, setNeedsConsent] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const prefRes = await api.get('/roommate/preferences');
      setRequests(prefRes.data.requests || []);
      setBlocks(prefRes.data.blocks || []);

      if (!prefRes.data.consent_given) {
        setNeedsConsent(true);
        setMatches([]);
      } else {
        setNeedsConsent(false);
        const matchRes = await api.get('/roommate/my-matches');
        setMatches(matchRes.data.matches || []);
      }
    } catch (e) {
      if (e.response?.status === 403) {
        setNeedsConsent(true);
      } else {
        toast.error(e.response?.data?.error || 'Failed to load matches');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const sendRequest = async (payload) => {
    try {
      await api.post('/roommate/requests', payload);
      toast.success('Roommate request sent (mutual requests are locked if compatible)');
      setRegInput('');
      load();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to send request');
    }
  };

  const cancelRequest = async (targetId) => {
    try {
      await api.delete(`/roommate/requests/${targetId}`);
      toast.success('Request cancelled');
      load();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to cancel request');
    }
  };

  const addBlock = async (payload) => {
    try {
      await api.post('/roommate/blocks', payload);
      toast.success('Private block added (visible only to warden)');
      setBlockRegInput('');
      load();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to add block');
    }
  };

  const removeBlock = async (blockedId) => {
    try {
      await api.delete(`/roommate/blocks/${blockedId}`);
      toast.success('Block removed');
      load();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to remove block');
    }
  };

  if (loading) return <div className="loading"><div className="spinner"></div></div>;

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <div className="page-title">My Roommate Matches</div>
          <div className="page-subtitle">Top compatible residents based on your consented preferences</div>
        </div>
        <Link to="/roommate/preferences" className="btn btn-outline btn-sm">Edit Preferences</Link>
      </div>

      {needsConsent ? (
        <div className="card">
          <div className="empty-state">
            <p>Complete your Roommate Preferences questionnaire and provide consent to view compatibility suggestions.</p>
            <Link to="/roommate/preferences" className="btn btn-primary" style={{ marginTop: 12 }}>Go to Questionnaire</Link>
          </div>
        </div>
      ) : matches.length === 0 ? (
        <div className="card">
          <div className="empty-state"><p>No compatible matches found in your hostel pool yet.</p></div>
        </div>
      ) : (
        <div className="grid-2" style={{ marginBottom: 24 }}>
          {matches.map(m => (
            <div className="card" key={m.student_id}>
              <div className="card-header">
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{m.first_name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.department} • Year {m.year}</div>
                </div>
                <span className={`badge badge-${m.score >= 75 ? 'success' : m.score >= 55 ? 'warning' : 'danger'}`} style={{ fontSize: 14 }}>
                  {m.score}% Match
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {(m.reasons || []).map((r, i) => (
                  <span key={i} className="badge badge-success" style={{ fontSize: 11 }}>{r}</span>
                ))}
                {(m.conflicts || []).map((c, i) => (
                  <span key={i} className="badge badge-warning" style={{ fontSize: 11 }}>{c}</span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary btn-sm" onClick={() => sendRequest({ target_id: m.student_id })}>Request Roommate</button>
                <button className="btn btn-outline btn-sm" style={{ color: '#ef4444' }} onClick={() => addBlock({ blocked_id: m.student_id })}>Do Not Pair</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <div className="card-header"><span className="card-title">Roommate Requests</span></div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input className="form-input" placeholder="Enter Reg No (e.g. 231070065)" value={regInput} onChange={e => setRegInput(e.target.value)} />
            <button className="btn btn-primary btn-sm" onClick={() => regInput.trim() && sendRequest({ target_reg_no: regInput.trim() })}>Request</button>
          </div>
          {requests.length === 0 ? <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No active requests.</p> : requests.map(r => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
              <span>{r.target_name} ({r.target_reg_no}) — <span className="badge badge-info">{r.status}</span></span>
              <button className="btn btn-outline btn-sm" onClick={() => cancelRequest(r.target_id)}>Cancel</button>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-header"><span className="card-title">Private Block List (Warden-Only)</span></div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input className="form-input" placeholder="Enter Reg No to avoid pairing" value={blockRegInput} onChange={e => setBlockRegInput(e.target.value)} />
            <button className="btn btn-outline btn-sm" style={{ color: '#ef4444' }} onClick={() => blockRegInput.trim() && addBlock({ blocked_reg_no: blockRegInput.trim() })}>Block</button>
          </div>
          {blocks.length === 0 ? <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No blocked students.</p> : blocks.map(b => (
            <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
              <span>{b.blocked_name} ({b.blocked_reg_no})</span>
              <button className="btn btn-outline btn-sm" onClick={() => removeBlock(b.blocked_id)}>Remove</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
