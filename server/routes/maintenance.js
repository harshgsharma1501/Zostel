const express = require('express');
const { queryAll, queryOne, run } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const router = express.Router();
router.use(authenticate, csrfProtect);

router.get('/', (req, res) => {
  let q = `SELECT mr.*, s.reg_no, u.name as student_name, r.room_number, h.name as hostel_name
    FROM maintenance_requests mr JOIN students s ON mr.student_id = s.id JOIN users u ON s.user_id = u.id
    JOIN rooms r ON mr.room_id = r.id JOIN hostels h ON r.hostel_id = h.id`;
  const p = [];
  if (req.query.status) { q += ' WHERE mr.status = ?'; p.push(req.query.status); }
  if (req.user.role === 'student') {
    const st = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    q += (p.length ? ' AND' : ' WHERE') + ' mr.student_id = ?';
    p.push(st?.id);
  }
  q += ' ORDER BY mr.submitted_at DESC';
  res.json(queryAll(q, p));
});

router.post('/', (req, res) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ error: 'Only students can submit maintenance requests' });
  }

  const student = queryOne(
    `SELECT s.id
     FROM students s
     JOIN users u ON s.user_id = u.id
     WHERE s.user_id = ? AND u.is_active = 1`,
    [req.user.id]
  );
  if (!student) {
    return res.status(404).json({ error: 'Student profile not found or inactive' });
  }

  const allocation = queryOne(
    `SELECT ra.room_id
     FROM room_allocations ra
     JOIN rooms r ON ra.room_id = r.id
     WHERE ra.student_id = ? AND ra.status = 'Active'
     ORDER BY ra.id DESC
     LIMIT 1`,
    [student.id]
  );
  if (!allocation) {
    return res.status(400).json({ error: 'No active room allocation found for your account. Please contact the hostel office.' });
  }

  const { student_id, room_id, category, description, priority } = req.body;

  if (student_id !== undefined && student_id !== null && student_id !== '' && Number(student_id) !== student.id) {
    return res.status(403).json({ error: 'Cannot submit maintenance requests for another student' });
  }

  if (room_id !== undefined && room_id !== null && room_id !== '' && Number(room_id) !== allocation.room_id) {
    return res.status(403).json({ error: 'You can only submit maintenance requests for your currently allocated room' });
  }

  if (!category || !description || !String(description).trim()) {
    return res.status(400).json({ error: 'Category and description are required' });
  }

  try {
    const allowedPriorities = ['Low', 'Medium', 'High', 'Urgent'];
    const safePriority = allowedPriorities.includes(priority) ? priority : 'Medium';
    const r = run(
      'INSERT INTO maintenance_requests (student_id,room_id,category,description,priority) VALUES (?,?,?,?,?)',
      [student.id, allocation.room_id, String(category).trim(), String(description).trim(), safePriority]
    );
    res.status(201).json({ id: r.lastInsertRowid, room_id: allocation.room_id, message: 'Submitted' });
  } catch {
    res.status(400).json({ error: 'Could not submit maintenance request' });
  }
});

router.put(
  '/:id',
  authorize('admin', 'warden', 'sysadmin'),
  validateBody({
    status: { type: 'string', enum: ['Submitted', 'In Progress', 'Resolved', 'Closed'] },
    assigned_to: { type: 'string', maxLength: 120 },
    resolution_note: { type: 'string', maxLength: 1000 },
  }),
  (req, res) => {
    const existing = queryOne('SELECT id FROM maintenance_requests WHERE id = ?', [+req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Maintenance request not found' });
    const { status, assigned_to, resolution_note } = req.body;
    let extra = '';
    if (status === 'Resolved') extra = ", resolved_at = datetime('now')";
    if (status === 'Closed') extra = ", closed_at = datetime('now')";
    run(`UPDATE maintenance_requests SET status=COALESCE(?,status),assigned_to=COALESCE(?,assigned_to),resolution_note=COALESCE(?,resolution_note)${extra} WHERE id=?`,
      [status || null, assigned_to || null, resolution_note || null, existing.id]);
    res.json({ message: 'Updated' });
  }
);

module.exports = router;
