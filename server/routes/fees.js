const express = require('express');
const { queryAll, queryOne, run } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { ROLE_GROUPS } = require('../utils/rbac');
const { logAudit } = require('../utils/audit');
const router = express.Router();
router.use(authenticate, csrfProtect);

router.get('/types', (req, res) => res.json(queryAll('SELECT * FROM fee_types WHERE is_active = 1')));

router.get('/summary', authorize(ROLE_GROUPS.FINANCE_STAFF), (req, res) => {
  res.json({
    total_collected: queryOne(`SELECT COALESCE(SUM(amount),0) as val FROM fee_payments WHERE status='Paid'`).val,
    total_pending: queryOne(`SELECT COALESCE(SUM(amount),0) as val FROM fee_payments WHERE status IN ('Pending','Overdue')`).val,
    total_overdue: queryOne(`SELECT COUNT(*) as val FROM fee_payments WHERE status='Overdue'`).val,
    by_method: queryAll(`SELECT method, COUNT(*) as count, SUM(amount) as total FROM fee_payments WHERE status='Paid' AND method IS NOT NULL GROUP BY method`)
  });
});

router.get('/', (req, res) => {
  let q = `SELECT fp.*, ft.name as fee_name, ft.frequency, s.reg_no, u.name as student_name
    FROM fee_payments fp JOIN fee_types ft ON fp.fee_type_id = ft.id
    JOIN students s ON fp.student_id = s.id JOIN users u ON s.user_id = u.id`;
  const conds = [], p = [];
  if (req.query.status) { conds.push('fp.status = ?'); p.push(req.query.status); }
  if (req.user.role === 'student') {
    const st = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    if (req.query.student_id && +req.query.student_id !== st?.id) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    conds.push('fp.student_id = ?');
    p.push(st?.id || -1);
  } else if (req.query.student_id) {
    conds.push('fp.student_id = ?');
    p.push(+req.query.student_id);
  }
  if (conds.length) q += ' WHERE ' + conds.join(' AND ');
  q += ' ORDER BY fp.created_at DESC';
  res.json(queryAll(q, p));
});

router.post(
  '/',
  authorize('admin', 'accounts', 'sysadmin'),
  validateBody({
    student_id: { required: true, type: 'number', min: 1 },
    fee_type_id: { required: true, type: 'number', min: 1 },
    amount: { required: true, type: 'number', min: 1 },
    status: { type: 'string', enum: ['Pending', 'Paid', 'Overdue', 'Waived'] },
    method: { type: 'string', enum: ['UPI', 'Card', 'NetBanking', 'Cash', 'Challan', 'NEFT'] },
  }),
  (req, res) => {
    const { student_id, fee_type_id, amount, due_date, paid_date, method, status, txn_ref, remarks } = req.body;
    const student = queryOne('SELECT id FROM students WHERE id = ?', [student_id]);
    const feeType = queryOne('SELECT id FROM fee_types WHERE id = ?', [fee_type_id]);
    if (!student || !feeType) {
      return res.status(400).json({ error: 'Invalid student or fee type' });
    }
    try {
      const receipt = 'RCP-' + Date.now();
      const r = run(`INSERT INTO fee_payments (student_id,fee_type_id,amount,due_date,paid_date,method,status,txn_ref,receipt_no,remarks) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [student_id, fee_type_id, amount, due_date, paid_date, method, status || 'Paid', txn_ref, receipt, remarks]);
      logAudit({ userId: req.user.id, action: 'RECORD_PAYMENT', entity: 'fee_payments', entityId: r.lastInsertRowid, details: { student_id, amount, receipt }, ipAddress: req.ip });
      res.status(201).json({ id: r.lastInsertRowid, receipt_no: receipt });
    } catch {
      res.status(400).json({ error: 'Could not record payment' });
    }
  }
);

router.put(
  '/:id',
  authorize('admin', 'accounts', 'sysadmin'),
  validateBody({
    status: { type: 'string', enum: ['Pending', 'Paid', 'Overdue', 'Waived'] },
    method: { type: 'string', enum: ['UPI', 'Card', 'NetBanking', 'Cash', 'Challan', 'NEFT'] },
  }),
  (req, res) => {
    const existing = queryOne('SELECT id FROM fee_payments WHERE id = ?', [+req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Fee payment not found' });
    const { status, paid_date, method, txn_ref } = req.body;
    run('UPDATE fee_payments SET status=COALESCE(?,status),paid_date=COALESCE(?,paid_date),method=COALESCE(?,method),txn_ref=COALESCE(?,txn_ref) WHERE id=?',
      [status || null, paid_date || null, method || null, txn_ref || null, existing.id]);
    logAudit({ userId: req.user.id, action: 'UPDATE_PAYMENT', entity: 'fee_payments', entityId: existing.id, details: { status }, ipAddress: req.ip });
    res.json({ message: 'Updated' });
  }
);

module.exports = router;
