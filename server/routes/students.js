const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { queryAll, queryOne, run, transaction } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { ROLE_GROUPS, isStaffOrAdmin } = require('../utils/rbac');
const { logAudit } = require('../utils/audit');
const { BadRequestError, ForbiddenError, NotFoundError, ConflictError } = require('../utils/errors');

const router = express.Router();
router.use(authenticate, csrfProtect);

// ─── Student Self-Dashboard & Profile ────────────────────────
router.get('/me/dashboard', (req, res, next) => {
  try {
    if (req.user.role !== 'student') {
      throw new ForbiddenError('Student dashboard is only available for student accounts');
    }
    const profile = queryOne(
      `SELECT s.*, u.name, u.email, u.is_active, u.email_verified,
              ra.id as allocation_id, ra.room_id, ra.academic_year, ra.alloc_date,
              r.room_number, r.floor, r.type as room_type, r.capacity as room_capacity, r.amenities as room_amenities,
              h.name as hostel_name, h.type as hostel_type
       FROM students s
       JOIN users u ON s.user_id = u.id
       LEFT JOIN room_allocations ra ON s.id = ra.student_id AND ra.status = 'Active'
       LEFT JOIN rooms r ON ra.room_id = r.id
       LEFT JOIN hostels h ON r.hostel_id = h.id
       WHERE s.user_id = ?`,
      [req.user.id]
    );
    if (!profile) {
      throw new NotFoundError('Student profile not found');
    }

    const pendingComplaints = queryOne(
      `SELECT COUNT(*) as cnt FROM complaints WHERE student_id = ? AND status IN ('Open', 'In Review')`,
      [profile.id]
    ).cnt;
    const activeMaintenance = queryOne(
      `SELECT COUNT(*) as cnt FROM maintenance_requests WHERE student_id = ? AND status IN ('Submitted', 'In Progress')`,
      [profile.id]
    ).cnt;
    const feeStats = queryOne(
      `SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as cnt
       FROM fee_payments WHERE student_id = ? AND status IN ('Pending', 'Overdue')`,
      [profile.id]
    );
    const unreadNotifs = queryOne(
      `SELECT COUNT(*) as cnt FROM notifications WHERE (user_id = ? OR user_id IS NULL) AND is_read = 0`,
      [req.user.id]
    ).cnt;
    const announcements = queryAll(
      `SELECT id, title, message, type, is_read, created_at
       FROM notifications
       WHERE user_id = ? OR user_id IS NULL
       ORDER BY created_at DESC LIMIT 5`,
      [req.user.id]
    );

    res.json({
      profile,
      summary: {
        pending_complaints: pendingComplaints,
        active_maintenance: activeMaintenance,
        outstanding_fees_amount: feeStats.total,
        pending_fee_count: feeStats.cnt,
        unread_notifications: unreadNotifs,
      },
      announcements,
    });
  } catch (e) {
    next(e);
  }
});

router.put(
  '/me',
  validateBody({
    phone: { type: 'string' },
    guardian_name: { type: 'string' },
    guardian_phone: { type: 'string' },
    address: { type: 'string' },
  }),
  (req, res, next) => {
    try {
      if (req.user.role !== 'student') {
        throw new ForbiddenError('Only students can update their student profile here');
      }
      const student = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
      if (!student) {
        throw new NotFoundError('Student profile not found');
      }
      const { phone, guardian_name, guardian_phone, address } = req.body;
      run(
        `UPDATE students
         SET phone = COALESCE(?, phone),
             guardian_name = COALESCE(?, guardian_name),
             guardian_phone = COALESCE(?, guardian_phone),
             address = COALESCE(?, address)
         WHERE id = ?`,
        [
          phone !== undefined ? phone.trim() : null,
          guardian_name !== undefined ? guardian_name.trim() : null,
          guardian_phone !== undefined ? guardian_phone.trim() : null,
          address !== undefined ? address.trim() : null,
          student.id,
        ]
      );
      logAudit({
        userId: req.user.id,
        action: 'UPDATE_OWN_PROFILE',
        entity: 'students',
        entityId: student.id,
        ipAddress: req.ip,
      });
      res.json({ message: 'Profile updated successfully' });
    } catch (e) {
      next(e);
    }
  }
);

// ─── Staff/Admin Student Management ──────────────────────────
router.get('/', authorize(ROLE_GROUPS.STAFF), (req, res) => {
  const includeInactive = req.query.include_inactive === '1';
  const whereClause = includeInactive ? '' : 'WHERE u.is_active = 1';
  res.json(
    queryAll(
      `SELECT s.*, u.name, u.email, u.is_active, u.email_verified, r.room_number, h.name as hostel_name
       FROM students s
       JOIN users u ON s.user_id = u.id
       LEFT JOIN room_allocations ra ON s.id = ra.student_id AND ra.status = 'Active'
       LEFT JOIN rooms r ON ra.room_id = r.id
       LEFT JOIN hostels h ON r.hostel_id = h.id
       ${whereClause}
       ORDER BY s.reg_no`
    )
  );
});

router.get('/:id', (req, res) => {
  const s = queryOne(
    `SELECT s.*, u.name, u.email, u.is_active, u.email_verified, r.room_number, r.id as room_id, h.name as hostel_name
     FROM students s
     JOIN users u ON s.user_id = u.id
     LEFT JOIN room_allocations ra ON s.id = ra.student_id AND ra.status = 'Active'
     LEFT JOIN rooms r ON ra.room_id = r.id
     LEFT JOIN hostels h ON r.hostel_id = h.id
     WHERE s.id = ?`,
    [+req.params.id]
  );
  if (!s) return res.status(404).json({ error: 'Not found' });
  if (!isStaffOrAdmin(req.user.role) && s.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  res.json(s);
});

router.post(
  '/',
  authorize('admin', 'sysadmin', 'warden'),
  validateBody({
    name: { required: true, type: 'string' },
    email: { required: true, type: 'string' },
    reg_no: { required: true, type: 'string' },
    department: { required: true, type: 'string' },
    year: { required: true, type: 'number', min: 1, max: 5 },
  }),
  (req, res, next) => {
    try {
      const { name, email, reg_no, department, year, phone, dob, gender, guardian_name, guardian_phone, address } = req.body;
      const normalizedEmail = email.trim().toLowerCase();
      const normalizedReg = reg_no.trim();

      if (queryOne('SELECT id FROM users WHERE email = ?', [normalizedEmail])) {
        throw new ConflictError('A user with this email already exists');
      }
      if (queryOne('SELECT id FROM students WHERE reg_no = ?', [normalizedReg])) {
        throw new ConflictError('A student with this registration number already exists');
      }

      const tempPassword = crypto.randomBytes(12).toString('hex');
      const hash = bcrypt.hashSync(tempPassword, 10);

      const studentId = transaction(() => {
        const u = run(
          'INSERT INTO users (name, email, password, role, is_active, email_verified) VALUES (?, ?, ?, ?, 1, 1)',
          [name.trim(), normalizedEmail, hash, 'student']
        );
        const s = run(
          `INSERT INTO students (user_id,reg_no,department,year,phone,dob,gender,guardian_name,guardian_phone,address,admission_date)
           VALUES (?,?,?,?,?,?,?,?,?,?,date('now'))`,
          [
            u.lastInsertRowid,
            normalizedReg,
            department.trim(),
            year,
            phone || null,
            dob || null,
            gender || null,
            guardian_name || null,
            guardian_phone || null,
            address || null,
          ]
        );
        return s.lastInsertRowid;
      });

      logAudit({
        userId: req.user.id,
        action: 'CREATE_STUDENT',
        entity: 'students',
        entityId: studentId,
        details: { reg_no: normalizedReg, email: normalizedEmail },
        ipAddress: req.ip,
      });

      res.status(201).json({ id: studentId, message: 'Student created' });
    } catch (e) {
      next(e);
    }
  }
);

router.put(
  '/:id',
  authorize('admin', 'sysadmin', 'warden'),
  validateBody({
    name: { required: true, type: 'string' },
    department: { required: true, type: 'string' },
    year: { required: true, type: 'number', min: 1, max: 5 },
  }),
  (req, res, next) => {
    try {
      const { name, department, year, phone, guardian_name, guardian_phone, address } = req.body;
      const s = queryOne('SELECT * FROM students WHERE id = ?', [+req.params.id]);
      if (!s) throw new NotFoundError('Student not found');

      transaction(() => {
        run('UPDATE users SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [name.trim(), s.user_id]);
        run(
          'UPDATE students SET department=?,year=?,phone=?,guardian_name=?,guardian_phone=?,address=? WHERE id=?',
          [
            department.trim(),
            year,
            phone || null,
            guardian_name || null,
            guardian_phone || null,
            address || null,
            +req.params.id,
          ]
        );
      });

      logAudit({
        userId: req.user.id,
        action: 'UPDATE_STUDENT',
        entity: 'students',
        entityId: +req.params.id,
        ipAddress: req.ip,
      });

      res.json({ message: 'Updated' });
    } catch (e) {
      next(e);
    }
  }
);

router.delete('/:id', authorize('admin', 'sysadmin', 'warden'), (req, res, next) => {
  try {
    const target = queryOne(
      `SELECT s.id, s.user_id, s.reg_no, u.name, u.role, u.is_active
       FROM students s
       JOIN users u ON s.user_id = u.id
       WHERE s.id = ?`,
      [+req.params.id]
    );
    if (!target) {
      throw new NotFoundError('Student not found');
    }
    if (target.user_id === req.user.id) {
      throw new BadRequestError('Cannot delete your own account');
    }
    if (target.role !== 'student') {
      throw new ForbiddenError('Cannot delete protected non-student accounts');
    }
    if (!target.is_active) {
      throw new BadRequestError('Student account is already deactivated');
    }

    transaction(() => {
      // Soft-delete user and revoke active sessions while preserving financial/historical records
      run('UPDATE users SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [target.user_id]);
      run("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL", [target.user_id]);

      const activeAlloc = queryOne(
        "SELECT id, room_id FROM room_allocations WHERE student_id = ? AND status = 'Active'",
        [target.id]
      );
      if (activeAlloc) {
        run("UPDATE room_allocations SET status = 'Vacated', vacate_date = date('now') WHERE id = ?", [activeAlloc.id]);
        const room = queryOne('SELECT id, capacity, status FROM rooms WHERE id = ?', [activeAlloc.room_id]);
        if (room && room.status !== 'Maintenance') {
          const remaining = queryOne(
            "SELECT COUNT(*) as cnt FROM room_allocations WHERE room_id = ? AND status = 'Active'",
            [room.id]
          ).cnt;
          const nextStatus = remaining === 0 ? 'Available' : remaining >= room.capacity ? 'Occupied' : 'Partial';
          run('UPDATE rooms SET status = ? WHERE id = ?', [nextStatus, room.id]);
        }
      }
    });

    logAudit({
      userId: req.user.id,
      action: 'DELETE_STUDENT',
      entity: 'students',
      entityId: target.id,
      details: { reg_no: target.reg_no, name: target.name, soft_deleted: true },
      ipAddress: req.ip,
    });

    res.json({ message: 'Student account deactivated and room allocation vacated (historical records preserved).' });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
