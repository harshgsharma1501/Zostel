const express = require('express');
const { queryAll, queryOne, run } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { ROLE_GROUPS } = require('../utils/rbac');
const router = express.Router();
router.use(authenticate, csrfProtect);

router.get('/', (req, res) => {
  const notifs = queryAll('SELECT * FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY created_at DESC LIMIT 50', [req.user.id]);
  const unread = queryOne('SELECT COUNT(*) as val FROM notifications WHERE (user_id = ? OR user_id IS NULL) AND is_read = 0', [req.user.id]).val;
  res.json({ notifications: notifs, unread_count: unread });
});

router.put('/:id/read', (req, res) => {
  const notif = queryOne('SELECT id, user_id FROM notifications WHERE id = ?', [+req.params.id]);
  if (!notif) return res.status(404).json({ error: 'Notification not found' });
  if (notif.user_id !== null && notif.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  run('UPDATE notifications SET is_read = 1 WHERE id = ?', [+req.params.id]);
  res.json({ message: 'Read' });
});

router.put('/read-all', (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ? OR user_id IS NULL', [req.user.id]);
  res.json({ message: 'All read' });
});

router.post(
  '/',
  authorize(ROLE_GROUPS.STAFF),
  validateBody({
    title: { required: true, type: 'string', maxLength: 200 },
    message: { required: true, type: 'string', maxLength: 2000 },
    type: { type: 'string', enum: ['Announcement', 'Alert', 'Fee Due', 'Maintenance', 'Info'] },
  }),
  (req, res) => {
    const { user_id, title, message, type } = req.body;
    const r = run('INSERT INTO notifications (user_id,title,message,type) VALUES (?,?,?,?)', [user_id||null, title, message, type||'Announcement']);
    res.status(201).json({ id: r.lastInsertRowid });
  }
);

module.exports = router;
