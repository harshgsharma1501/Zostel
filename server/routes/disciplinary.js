const express = require('express');
const { queryAll, queryOne, run } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { ROLE_GROUPS } = require('../utils/rbac');
const { logAudit } = require('../utils/audit');
const router = express.Router();
router.use(authenticate, csrfProtect);

router.get('/', authorize([...ROLE_GROUPS.HOSTEL_STAFF, 'student']), (req, res) => {
  let q = `SELECT dr.*, s.reg_no, u.name as student_name, u2.name as reported_by_name
    FROM disciplinary_records dr JOIN students s ON dr.student_id = s.id
    JOIN users u ON s.user_id = u.id LEFT JOIN users u2 ON dr.reported_by = u2.id`;
  const p = [];
  if (req.user.role === 'student') {
    const st = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    q += ' WHERE dr.student_id = ?';
    p.push(st?.id || -1);
  }
  q += ' ORDER BY dr.incident_date DESC';
  res.json(queryAll(q, p));
});

router.post(
  '/',
  authorize('admin', 'warden', 'sysadmin'),
  validateBody({
    student_id: { required: true, type: 'number', min: 1 },
    incident_date: { required: true, type: 'string' },
    category: { required: true, type: 'string', maxLength: 100 },
    description: { required: true, type: 'string', maxLength: 1500 },
    severity: { required: true, type: 'string', enum: ['Low', 'Medium', 'High', 'Critical', 'Minor', 'Moderate', 'Major'] },
    fine_amount: { type: 'number', min: 0 },
  }),
  (req, res) => {
    const { student_id, incident_date, category, description, severity, action_taken, fine_amount } = req.body;
    const student = queryOne('SELECT id FROM students WHERE id = ?', [student_id]);
    if (!student) return res.status(400).json({ error: 'Invalid student_id' });
    try {
      const r = run(`INSERT INTO disciplinary_records (student_id,incident_date,category,description,severity,action_taken,fine_amount,reported_by) VALUES (?,?,?,?,?,?,?,?)`,
        [student_id, incident_date, category.trim(), description.trim(), severity, action_taken || null, fine_amount || 0, req.user.id]);
      logAudit({ userId: req.user.id, action: 'CREATE_DISCIPLINARY', entity: 'disciplinary_records', entityId: r.lastInsertRowid, details: { student_id, severity }, ipAddress: req.ip });
      res.status(201).json({ id: r.lastInsertRowid });
    } catch {
      res.status(400).json({ error: 'Could not create disciplinary record' });
    }
  }
);

router.put(
  '/:id',
  authorize('admin', 'warden', 'sysadmin'),
  validateBody({
    status: { type: 'string', enum: ['Open', 'Under Review', 'Resolved', 'Closed'] },
    action_taken: { type: 'string', maxLength: 1000 },
    fine_amount: { type: 'number', min: 0 },
  }),
  (req, res) => {
    const existing = queryOne('SELECT id FROM disciplinary_records WHERE id = ?', [+req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Disciplinary record not found' });
    const { status, action_taken, fine_amount } = req.body;
    run('UPDATE disciplinary_records SET status=COALESCE(?,status),action_taken=COALESCE(?,action_taken),fine_amount=COALESCE(?,fine_amount) WHERE id=?',
      [status || null, action_taken || null, fine_amount !== undefined ? fine_amount : null, existing.id]);
    logAudit({ userId: req.user.id, action: 'UPDATE_DISCIPLINARY', entity: 'disciplinary_records', entityId: existing.id, details: { status }, ipAddress: req.ip });
    res.json({ message: 'Updated' });
  }
);

module.exports = router;
