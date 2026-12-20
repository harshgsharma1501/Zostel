import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import BrandLogo from '../components/BrandLogo';

const departments = ['Computer Science', 'Information Technology', 'Electronics', 'Mechanical', 'Civil', 'Electrical', 'Production', 'Textile'];

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '', email: '', reg_no: '', department: 'Computer Science', year: 1, phone: '', gender: 'Male', password: '', confirm_password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm_password) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/register', { ...form, year: Number(form.year) });
      navigate(`/verify-otp?email=${encodeURIComponent(form.email.trim().toLowerCase())}`);
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card" style={{ maxWidth: 480 }}>
        <div style={{ marginBottom: 14, fontSize: 12.5 }}>
          <Link to="/home" style={{ color: 'var(--text-muted)' }}>← Back to Home</Link>
        </div>
        <div className="login-brand">
          <BrandLogo size={54} style={{ margin: '0 auto 14px' }} />
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>VJTI FAM · Registration</h1>
          <p className="subtitle" style={{ marginBottom: 0 }}>Create your student account with your official VJTI email (@vjti.ac.in)</p>
        </div>
        {error && <div className="login-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">VJTI Institutional Email</label>
            <input type="email" className="form-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="student@vjti.ac.in" required />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Registration No.</label>
              <input className="form-input" value={form.reg_no} onChange={e => setForm({ ...form, reg_no: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Year</label>
              <select className="form-select" value={form.year} onChange={e => setForm({ ...form, year: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map(y => <option key={y} value={y}>Year {y}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Department</label>
              <select className="form-select" value={form.department} onChange={e => setForm({ ...form, department: e.target.value })}>
                {departments.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Gender</label>
              <select className="form-select" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Password (min 8 chars)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type={showPassword ? 'text' : 'password'} className="form-input" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required minLength={8} />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPassword(s => !s)}>{showPassword ? 'Hide' : 'Show'}</button>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Confirm Password</label>
            <input type={showPassword ? 'text' : 'password'} className="form-input" value={form.confirm_password} onChange={e => setForm({ ...form, confirm_password: e.target.value })} required minLength={8} />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
            {loading ? 'Creating Account...' : 'Register & Send OTP'}
          </button>
        </form>
        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13 }}>
          Already have an account? <Link to="/login">Sign In</Link>
        </div>
      </div>
    </div>
  );
}
