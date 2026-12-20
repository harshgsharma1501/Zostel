const crypto = require('crypto');
const express = require('express');
const config = require('../config');
const { queryAll, queryOne, run } = require('../db/helpers');
const { authenticate, authorize, csrfProtect, hashToken } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { sendEmail } = require('../services/emailService');
const { logAudit } = require('../utils/audit');

const router = express.Router();
router.use(authenticate, csrfProtect, authorize('sysadmin'));

const STAFF_ROLES = ['admin', 'warden', 'accounts'];

router.get('/', (req, res) => {
  const rows = queryAll(
    `SELECT si.id, si.email, si.role, si.expires_at, si.accepted_at, si.created_at, u.name as invited_by_name
     FROM staff_invitations si
     JOIN users u ON si.invited_by = u.id
     ORDER BY si.created_at DESC`
  );
  res.json(rows);
});

router.post(
  '/',
  validateBody({
    email: { required: true, type: 'string' },
    role: { required: true, type: 'string', enum: STAFF_ROLES },
    expires_in_hours: { type: 'number', min: 1, max: 168 },
  }),
  async (req, res, next) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      const { role, expires_in_hours = 48 } = req.body;

      const existingUser = queryOne('SELECT id FROM users WHERE email = ?', [email]);
      if (existingUser) {
        return res.status(409).json({ error: 'A user with this email already exists' });
      }

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);
      const hours = Math.floor(expires_in_hours);

      const r = run(
        `INSERT INTO staff_invitations (email, role, token_hash, invited_by, expires_at)
         VALUES (?, ?, ?, ?, datetime('now', '+' || ? || ' hours'))`,
        [email, role, tokenHash, req.user.id, hours]
      );

      const inviteLink = `${config.appBaseUrl}/accept-invite?token=${rawToken}`;
      await sendEmail({
        to: email,
        subject: `VJTI FAM — Staff Invitation (${role})`,
        textContent: `You have been invited to join VJTI FAM (Facilities & Accommodation Management) as ${role}. Complete registration here: ${inviteLink}`,
        htmlContent: `<p>You have been invited to join <strong>VJTI FAM</strong> (Facilities &amp; Accommodation Management) as <strong>${role}</strong>. <a href="${inviteLink}">Accept Invitation</a></p>`,
      });

      logAudit({ userId: req.user.id, action: 'CREATE_INVITATION', entity: 'staff_invitations', entityId: r.lastInsertRowid, details: { email, role }, ipAddress: req.ip });

      res.status(201).json({
        id: r.lastInsertRowid,
        email,
        role,
        message: 'Staff invitation sent',
      });
    } catch (e) {
      next(e);
    }
  }
);

router.put('/:id/revoke', (req, res) => {
  const invite = queryOne('SELECT id, accepted_at FROM staff_invitations WHERE id = ?', [+req.params.id]);
  if (!invite) {
    return res.status(404).json({ error: 'Invitation not found' });
  }
  if (invite.accepted_at) {
    return res.status(400).json({ error: 'Cannot revoke an already accepted invitation' });
  }
  run("UPDATE staff_invitations SET expires_at = datetime('now', '-1 second') WHERE id = ?", [invite.id]);
  logAudit({ userId: req.user.id, action: 'REVOKE_INVITATION', entity: 'staff_invitations', entityId: invite.id, ipAddress: req.ip });
  res.json({ message: 'Invitation revoked' });
});

module.exports = router;
