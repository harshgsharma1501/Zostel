import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import BrandLogo from '../components/BrandLogo';

export default function VerifyOtp() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(60);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/verify-otp', { email, otp });
      setSuccess(data.message);
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setSuccess('');
    try {
      const { data } = await api.post('/auth/resend-otp', { email });
      setSuccess(data.message);
      setCooldown(60);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not resend OTP');
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={54} style={{ margin: '0 auto 14px' }} />
          <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>VJTI FAM · Verify Email</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Enter the 6-digit OTP sent to your VJTI email</p>
        </div>
        {error && <div className="login-error">{error}</div>}
        {success && <div style={{ padding: '10px 12px', borderRadius: 6, background: 'rgba(34,197,94,0.12)', color: '#16a34a', fontSize: 13, marginBottom: 12 }}>{success}</div>}
        <form onSubmit={handleVerify}>
          <div className="form-group">
            <label className="form-label">VJTI Email</label>
            <input type="email" className="form-input" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">6-Digit OTP</label>
            <input className="form-input" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="123456" maxLength={6} required />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
        </form>
        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleResend} disabled={cooldown > 0 || !email}>
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
          </button>
          <Link to="/login">Back to Login</Link>
        </div>
      </div>
    </div>
  );
}
