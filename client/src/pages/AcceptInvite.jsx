import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import BrandLogo from '../components/BrandLogo';

export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const [invite, setInvite] = useState(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('Missing invitation token');
      return;
    }
    api.get(`/auth/invitations/${encodeURIComponent(token)}`)
      .then(({ data }) => setInvite(data))
      .catch(err => setError(err.response?.data?.error || 'Invalid or expired invitation'));
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/invitations/accept', {
        token,
        name,
        password,
        confirm_password: confirmPassword,
      });
      setSuccess(data.message);
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not accept invitation');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={54} style={{ margin: '0 auto 14px' }} />
          <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>VJTI FAM · Staff Invitation</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Complete your Facilities &amp; Accommodation staff account</p>
        </div>
        {error && <div className="login-error">{error}</div>}
        {success && <div style={{ padding: '10px 12px', borderRadius: 6, background: 'rgba(34,197,94,0.12)', color: '#16a34a', fontSize: 13, marginBottom: 12 }}>{success}</div>}
        {invite && (
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
              Email: <strong>{invite.email}</strong> | Assigned Role: <strong>{invite.role}</strong>
            </div>
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input className="form-input" value={name} onChange={e => setName(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Password (min 8 chars)</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input type={showPassword ? 'text' : 'password'} className="form-input" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPassword(s => !s)}>{showPassword ? 'Hide' : 'Show'}</button>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Confirm Password</label>
              <input type={showPassword ? 'text' : 'password'} className="form-input" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={8} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
              {loading ? 'Activating...' : 'Complete Registration'}
            </button>
          </form>
        )}
        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13 }}>
          <Link to="/login">Back to Login</Link>
        </div>
      </div>
    </div>
  );
}
