const express = require('express');
const { queryAll, queryOne, run } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { allocateRoom } = require('../services/roomService');
const { isStaffOrAdmin } = require('../utils/rbac');
const { logAudit } = require('../utils/audit');
const router = express.Router();
router.use(authenticate, csrfProtect);

router.get('/hostels', (req, res) => {
  res.json(queryAll('SELECT h.*, u.name as warden_name FROM hostels h LEFT JOIN users u ON h.warden_id = u.id'));
});

router.get('/', (req, res) => {
  let q = `SELECT r.*, h.name as hostel_name,
    (SELECT COUNT(*) FROM room_allocations ra WHERE ra.room_id = r.id AND ra.status = 'Active') as current_occupants
    FROM rooms r JOIN hostels h ON r.hostel_id = h.id`;
  const p = [];
  if (req.query.hostel_id) { q += ' WHERE r.hostel_id = ?'; p.push(+req.query.hostel_id); }
  q += ' ORDER BY h.name, r.floor, r.room_number';
  res.json(queryAll(q, p));
});

router.get('/:id', (req, res) => {
  const room = queryOne('SELECT r.*, h.name as hostel_name FROM rooms r JOIN hostels h ON r.hostel_id = h.id WHERE r.id = ?', [+req.params.id]);
  if (!room) return res.status(404).json({ error: 'Not found' });
  const occupants = isStaffOrAdmin(req.user.role)
    ? queryAll(
        `SELECT s.id, s.reg_no, s.department, s.year, u.name
         FROM room_allocations ra
         JOIN students s ON ra.student_id = s.id
         JOIN users u ON s.user_id = u.id
         WHERE ra.room_id = ? AND ra.status = 'Active'`,
        [+req.params.id]
      )
    : [];
  res.json({ ...room, occupants });
});

router.post(
  '/allocate',
  authorize('admin', 'warden', 'sysadmin'),
  validateBody({
    student_id: { required: true, type: 'number', min: 1 },
    room_id: { required: true, type: 'number', min: 1 },
  }),
  (req, res, next) => {
    try {
      const result = allocateRoom(req.body);
      logAudit({ userId: req.user.id, action: 'ALLOCATE_ROOM', entity: 'room_allocations', entityId: result.allocation_id, details: req.body, ipAddress: req.ip });
      res.status(201).json({ message: 'Allocated', ...result });
    } catch (e) {
      next(e);
    }
  }
);

router.put(
  '/:id',
  authorize('admin', 'warden', 'sysadmin'),
  validateBody({
    status: { required: true, type: 'string', enum: ['Available', 'Occupied', 'Partial', 'Maintenance'] },
  }),
  (req, res) => {
    const room = queryOne('SELECT id FROM rooms WHERE id = ?', [+req.params.id]);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    run('UPDATE rooms SET status = ? WHERE id = ?', [req.body.status, room.id]);
    logAudit({ userId: req.user.id, action: 'UPDATE_ROOM_STATUS', entity: 'rooms', entityId: room.id, details: { status: req.body.status }, ipAddress: req.ip });
    res.json({ message: 'Updated' });
  }
);

module.exports = router;
