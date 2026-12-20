import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import BrandLogo from '../components/BrandLogo';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      setMessage(data.message);
    } catch (err) {
      setError(err.response?.data?.error || 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={54} style={{ margin: '0 auto 14px' }} />
          <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>VJTI FAM · Forgot Password</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Enter your registered institutional email</p>
        </div>
        {error && <div className="login-error">{error}</div>}
        {message && <div style={{ padding: '10px 12px', borderRadius: 6, background: 'rgba(34,197,94,0.12)', color: '#16a34a', fontSize: 13, marginBottom: 12 }}>{message}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Institutional Email</label>
            <input type="email" className="form-input" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
            {loading ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>
        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13 }}>
          <Link to="/login">Back to Login</Link>
        </div>
      </div>
    </div>
  );
}
