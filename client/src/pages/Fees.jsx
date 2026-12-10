import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { HiPlus, HiCurrencyRupee, HiPrinter } from 'react-icons/hi';

export default function Fees() {
  const { user } = useAuth();
  const isStaff = ['admin', 'accounts', 'sysadmin'].includes(user?.role);

  const [payments, setPayments] = useState([]);
  const [feeTypes, setFeeTypes] = useState([]);
  const [students, setStudents] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [receiptItem, setReceiptItem] = useState(null);
  const [form, setForm] = useState({});
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const pRes = await api.get('/fees' + (statusFilter ? `?status=${statusFilter}` : ''));
      setPayments(pRes.data);
      if (isStaff) {
        const sRes = await api.get('/fees/summary');
        setSummary(sRes.data);
      } else {
        const allRes = statusFilter ? await api.get('/fees') : pRes;
        const rows = allRes.data || [];
        setSummary({
          total_collected: rows.filter(r => r.status === 'Paid').reduce((sum, r) => sum + (r.amount || 0), 0),
          total_pending: rows.filter(r => r.status === 'Pending' || r.status === 'Overdue').reduce((sum, r) => sum + (r.amount || 0), 0),
          total_overdue: rows.filter(r => r.status === 'Overdue').length,
        });
      }
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to load fee records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.get('/fees/types').then(r => setFeeTypes(r.data)).catch(() => {});
    if (isStaff) {
      api.get('/students').then(r => setStudents(r.data)).catch(() => {});
    }
  }, [isStaff]);

  useEffect(() => { load(); }, [statusFilter, isStaff]);

  const handleSave = async () => {
    try {
      await api.post('/fees', { ...form, status: 'Paid', paid_date: new Date().toISOString().split('T')[0], txn_ref: 'TXN-' + Date.now() });
      toast.success('Payment recorded');
      setShowAdd(false); setForm({}); load();
    } catch (e) { toast.error(e.response?.data?.error || 'Error recording payment'); }
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <div className="page-title">{isStaff ? 'Fee Payment & Tracking' : 'My Hostel Fees'}</div>
          <div className="page-subtitle">{isStaff ? 'Manage hostel fee collections' : 'View fee structure, dues, payment history, and receipts'}</div>
        </div>
        {isStaff && <button className="btn btn-primary" onClick={() => setShowAdd(true)}><HiPlus /> Record Payment</button>}
      </div>

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <div className="kpi-card"><div className="kpi-icon green"><HiCurrencyRupee /></div><div><div className="kpi-value">₹{(summary.total_collected || 0).toLocaleString()}</div><div className="kpi-label">{isStaff ? 'Total Collected' : 'Total Paid'}</div></div></div>
        <div className="kpi-card"><div className="kpi-icon orange"><HiCurrencyRupee /></div><div><div className="kpi-value">₹{(summary.total_pending || 0).toLocaleString()}</div><div className="kpi-label">Pending / Overdue</div></div></div>
        <div className="kpi-card"><div className="kpi-icon blue"><HiCurrencyRupee /></div><div><div className="kpi-value">{summary.total_overdue || 0}</div><div className="kpi-label">Overdue Invoices</div></div></div>
      </div>

      {!isStaff && feeTypes.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-header"><span className="card-title">Hostel Fee Structure</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Fee Type</th><th>Frequency</th><th>Amount</th><th>Description</th></tr></thead>
              <tbody>
                {feeTypes.map(ft => (
                  <tr key={ft.id}>
                    <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{ft.name}</td>
                    <td>{ft.frequency}</td>
                    <td>₹{ft.amount?.toLocaleString()}</td>
                    <td>{ft.description || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="filters">
        {['', 'Paid', 'Pending', 'Overdue'].map(s => (
          <button key={s} className={`btn btn-sm ${statusFilter === s ? 'btn-primary' : 'btn-outline'}`} onClick={() => setStatusFilter(s)}>{s || 'All'}</button>
        ))}
      </div>

      <div className="card">
        {loading ? (
          <div className="loading"><div className="spinner"></div></div>
        ) : payments.length === 0 ? (
          <div className="empty-state"><p>No fee records found.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {isStaff && <th>Student</th>}
                  {isStaff && <th>Reg No</th>}
                  <th>Fee Type</th><th>Amount</th><th>Due Date</th><th>Paid Date</th><th>Method</th><th>Txn / Receipt</th><th>Status</th><th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {payments.map(p => (
                  <tr key={p.id}>
                    {isStaff && <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{p.student_name}</td>}
                    {isStaff && <td>{p.reg_no}</td>}
                    <td>{p.fee_name}</td>
                    <td>₹{p.amount?.toLocaleString()}</td>
                    <td>{p.due_date || '—'}</td>
                    <td>{p.paid_date || '—'}</td>
                    <td>{p.method || '—'}</td>
                    <td style={{ fontSize: 12 }}>{p.receipt_no || p.txn_ref || '—'}</td>
                    <td><span className={`badge badge-${p.status === 'Paid' ? 'success' : p.status === 'Overdue' ? 'danger' : 'warning'}`}>{p.status}</span></td>
                    <td>
                      {p.status === 'Paid' && p.receipt_no ? (
                        <button className="btn btn-outline btn-sm" onClick={() => setReceiptItem(p)}><HiPrinter /> View</button>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {receiptItem && (
        <div className="modal-overlay" onClick={() => setReceiptItem(null)}>
          <div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Fee Payment Receipt</h2>
              <button className="modal-close" onClick={() => setReceiptItem(null)}>×</button>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.8 }}>
              <div><strong>Receipt No:</strong> {receiptItem.receipt_no}</div>
              <div><strong>Transaction Ref:</strong> {receiptItem.txn_ref || '—'}</div>
              <div><strong>Student:</strong> {receiptItem.student_name} ({receiptItem.reg_no})</div>
              <div><strong>Fee Type:</strong> {receiptItem.fee_name}</div>
              <div><strong>Amount Paid:</strong> ₹{receiptItem.amount?.toLocaleString()}</div>
              <div><strong>Payment Method:</strong> {receiptItem.method || '—'}</div>
              <div><strong>Paid Date:</strong> {receiptItem.paid_date || '—'}</div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setReceiptItem(null)}>Close</button>
              <button className="btn btn-primary" onClick={() => window.print()}><HiPrinter /> Print Receipt</button>
            </div>
          </div>
        </div>
      )}

      {showAdd && isStaff && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title">Record Payment</h2><button className="modal-close" onClick={() => setShowAdd(false)}>×</button></div>
            <div className="form-group"><label className="form-label">Student</label>
              <select className="form-select" value={form.student_id || ''} onChange={e => setForm({ ...form, student_id: +e.target.value })}>
                <option value="">Select</option>{students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.reg_no})</option>)}
              </select></div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Fee Type</label>
                <select className="form-select" value={form.fee_type_id || ''} onChange={e => { const ft = feeTypes.find(f => f.id === +e.target.value); setForm({ ...form, fee_type_id: +e.target.value, amount: ft?.amount || '' }); }}>
                  <option value="">Select</option>{feeTypes.map(f => <option key={f.id} value={f.id}>{f.name} (₹{f.amount})</option>)}
                </select></div>
              <div className="form-group"><label className="form-label">Amount</label><input className="form-input" type="number" value={form.amount || ''} onChange={e => setForm({ ...form, amount: +e.target.value })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Method</label>
                <select className="form-select" value={form.method || ''} onChange={e => setForm({ ...form, method: e.target.value })}>
                  <option value="">Select</option><option>UPI</option><option>Online</option><option>Cash</option><option>Cheque</option><option>Bank Transfer</option>
                </select></div>
              <div className="form-group"><label className="form-label">Due Date</label><input className="form-input" type="date" value={form.due_date || ''} onChange={e => setForm({ ...form, due_date: e.target.value })} /></div>
            </div>
            <div className="modal-footer"><button className="btn btn-outline" onClick={() => setShowAdd(false)}>Cancel</button><button className="btn btn-primary" onClick={handleSave}>Record Payment</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
