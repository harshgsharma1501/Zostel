const express = require('express');
const { queryAll, queryOne, run } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { ForbiddenError, NotFoundError } = require('../utils/errors');

const router = express.Router();
router.use(authenticate, csrfProtect);

const CATEGORIES = ['Mess', 'Discipline', 'Noise', 'Safety', 'Facilities', 'Other'];
const STATUSES = ['Open', 'In Review', 'Resolved', 'Dismissed'];

router.get('/', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  let q = `SELECT c.*, s.reg_no, u.name as student_name, u2.name as handled_by_name
           FROM complaints c
           JOIN students s ON c.student_id = s.id
           JOIN users u ON s.user_id = u.id
           LEFT JOIN users u2 ON c.handled_by = u2.id`;
  const conds = [];
  const p = [];

  if (req.query.status) {
    conds.push('c.status = ?');
    p.push(req.query.status);
  }
  if (req.user.role === 'student') {
    const st = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    conds.push('c.student_id = ?');
    p.push(st?.id || -1);
  }
  if (conds.length) q += ' WHERE ' + conds.join(' AND ');
  q += ' ORDER BY c.created_at DESC LIMIT ? OFFSET ?';
  p.push(limit, offset);

  res.json(queryAll(q, p));
});

router.post(
  '/',
  validateBody({
    category: { required: true, type: 'string', enum: CATEGORIES },
    subject: { required: true, type: 'string' },
    description: { required: true, type: 'string' },
  }),
  (req, res, next) => {
    try {
      if (req.user.role !== 'student') {
        throw new ForbiddenError('Only students can submit complaints');
      }
      const student = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
      if (!student) {
        throw new NotFoundError('Student profile not found');
      }
      const { category, subject, description } = req.body;
      const r = run(
        'INSERT INTO complaints (student_id, category, subject, description) VALUES (?, ?, ?, ?)',
        [student.id, category, subject.trim(), description.trim()]
      );
      res.status(201).json({ id: r.lastInsertRowid, message: 'Complaint submitted' });
    } catch (e) {
      next(e);
    }
  }
);

router.put(
  '/:id',
  validateBody({
    category: { type: 'string', enum: CATEGORIES },
    subject: { type: 'string' },
    description: { type: 'string' },
    status: { type: 'string', enum: STATUSES },
    resolution_note: { type: 'string' },
  }),
  (req, res, next) => {
    try {
      const existing = queryOne('SELECT * FROM complaints WHERE id = ?', [+req.params.id]);
      if (!existing) throw new NotFoundError('Complaint not found');

      if (req.user.role === 'student') {
        const student = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
        if (!student || existing.student_id !== student.id) {
          throw new ForbiddenError('You can only modify your own complaints');
        }
        if (existing.status !== 'Open') {
          throw new ForbiddenError('Only Open complaints can be updated or cancelled by a student');
        }
        const { category, subject, description, status } = req.body;
        if (status && status !== 'Dismissed') {
          throw new ForbiddenError('Students can only cancel (Dismissed) an open complaint');
        }
        run(
          `UPDATE complaints
           SET category = COALESCE(?, category),
               subject = COALESCE(?, subject),
               description = COALESCE(?, description),
               status = COALESCE(?, status),
               updated_at = datetime('now')
           WHERE id = ?`,
          [
            category || null,
            subject ? subject.trim() : null,
            description ? description.trim() : null,
            status || null,
            existing.id,
          ]
        );
        return res.json({ message: status === 'Dismissed' ? 'Complaint cancelled' : 'Complaint updated' });
      }

      if (!['admin', 'warden', 'sysadmin'].includes(req.user.role)) {
        throw new ForbiddenError('Insufficient permissions');
      }

      const { status, resolution_note } = req.body;
      const extra = status === 'Resolved' ? ", resolved_at = datetime('now')" : '';
      run(
        `UPDATE complaints SET status = COALESCE(?, status), resolution_note = COALESCE(?, resolution_note), handled_by = ?, updated_at = datetime('now')${extra} WHERE id = ?`,
        [status, resolution_note, req.user.id, +req.params.id]
      );
      res.json({ message: 'Complaint updated' });
    } catch (e) {
      next(e);
    }
  }
);

module.exports = router;
