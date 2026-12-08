const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { queryAll, queryOne, run, transaction } = require('../db/helpers');
const {
  authenticate,
  csrfProtect,
  hashToken,
  SECRET,
  SESSION_COOKIE,
  CSRF_COOKIE,
} = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { isValidVjtiEmail } = require('../utils/emailValidator');
const { sendEmail } = require('../services/emailService');
const { createRateLimiter } = require('../utils/rateLimiter');

const router = express.Router();

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many login attempts. Please try again later.',
});

const otpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many OTP requests. Please try again later.',
});

const resetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many password reset requests. Please try again later.',
});

function getStudentWithAllocation(userId) {
  return queryOne(
    `SELECT s.*, ra.room_id, r.room_number, h.name as hostel_name
     FROM students s
     LEFT JOIN room_allocations ra ON s.id = ra.student_id AND ra.status = 'Active'
     LEFT JOIN rooms r ON ra.room_id = r.id
     LEFT JOIN hostels h ON r.hostel_id = h.id
     WHERE s.user_id = ?
     ORDER BY ra.id DESC
     LIMIT 1`,
    [userId]
  );
}

function setSessionCookies(res, token, csrfToken) {
  const cookieOpts = {
    httpOnly: true,
    sameSite: config.isProd ? 'none' : 'lax',
    secure: config.isProd,
    maxAge: 24 * 60 * 60 * 1000,
    path: '/',
  };
  res.cookie(SESSION_COOKIE, token, cookieOpts);
  res.cookie(CSRF_COOKIE, csrfToken, {
    ...cookieOpts,
    httpOnly: false,
  });
}

function clearSessionCookies(res) {
  const opts = {
    path: '/',
    sameSite: config.isProd ? 'none' : 'lax',
    secure: config.isProd,
  };
  res.clearCookie(SESSION_COOKIE, opts);
  res.clearCookie(CSRF_COOKIE, opts);
}

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

// ─── Student Registration ───────────────────────────────────
router.post(
  '/register',
  otpLimiter,
  validateBody({
    name: { required: true, type: 'string' },
    email: { required: true, type: 'string' },
    password: { required: true, type: 'string' },
    confirm_password: { required: true, type: 'string' },
    reg_no: { required: true, type: 'string' },
    department: { required: true, type: 'string' },
    year: { required: true, type: 'number', min: 1, max: 5 },
  }),
  async (req, res, next) => {
    try {
      const { name, email, password, confirm_password, reg_no, department, year, phone, gender } = req.body;
      const normalizedEmail = email.trim().toLowerCase();

      if (!isValidVjtiEmail(normalizedEmail)) {
        return res.status(400).json({ error: 'Registration requires a valid VJTI institutional email (@vjti.ac.in)' });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long' });
      }
      if (password !== confirm_password) {
        return res.status(400).json({ error: 'Passwords do not match' });
      }

      const existingUser = queryOne('SELECT id, email_verified FROM users WHERE email = ?', [normalizedEmail]);
      if (existingUser && existingUser.email_verified) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }
      const existingReg = queryOne('SELECT id, user_id FROM students WHERE reg_no = ?', [reg_no.trim()]);
      if (existingReg && (!existingUser || existingReg.user_id !== existingUser.id)) {
        return res.status(409).json({ error: 'An account with this registration number already exists' });
      }

      const hash = bcrypt.hashSync(password, 12);
      const otp = generateOtp();
      const otpHash = hashToken(otp);

      let targetUserId = existingUser?.id || null;
      const isNewUser = !existingUser;

      transaction(() => {
        if (isNewUser) {
          const u = run(
            'INSERT INTO users (name, email, password, role, is_active, email_verified) VALUES (?, ?, ?, ?, 1, 0)',
            [name.trim(), normalizedEmail, hash, 'student']
          );
          targetUserId = u.lastInsertRowid;
          run(
            `INSERT INTO students (user_id, reg_no, department, year, phone, gender, admission_date)
             VALUES (?, ?, ?, ?, ?, ?, date('now'))`,
            [targetUserId, reg_no.trim(), department.trim(), year, phone || null, gender || null]
          );
        } else {
          run('UPDATE users SET name = ?, password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
            name.trim(),
            hash,
            targetUserId,
          ]);
          run(
            'UPDATE students SET reg_no = ?, department = ?, year = ?, phone = ?, gender = ? WHERE user_id = ?',
            [reg_no.trim(), department.trim(), year, phone || null, gender || null, targetUserId]
          );
          run("UPDATE email_verifications SET verified_at = datetime('now') WHERE user_id = ? AND verified_at IS NULL", [
            targetUserId,
          ]);
        }
        run(
          `INSERT INTO email_verifications (user_id, email, otp_hash, expires_at)
           VALUES (?, ?, ?, datetime('now', '+5 minutes'))`,
          [targetUserId, normalizedEmail, otpHash]
        );
      });

      try {
        await sendEmail({
          to: normalizedEmail,
          subject: 'Zostel Hostel MIS — Verify your VJTI Email',
          textContent: `Your verification OTP is ${otp}. It expires in 5 minutes.`,
          htmlContent: `<p>Your Zostel verification OTP is <strong>${otp}</strong>. It expires in 5 minutes.</p>`,
        });
      } catch (emailErr) {
        if (isNewUser) {
          transaction(() => {
            run('DELETE FROM email_verifications WHERE user_id = ?', [targetUserId]);
            run('DELETE FROM students WHERE user_id = ?', [targetUserId]);
            run('DELETE FROM users WHERE id = ?', [targetUserId]);
          });
        }
        throw emailErr;
      }

      res.status(isNewUser ? 201 : 200).json({
        message: 'Registration successful. Please verify your email with the 6-digit OTP sent to your VJTI email.',
        email: normalizedEmail,
      });
    } catch (e) {
      next(e);
    }
  }
);

// ─── Verify Email OTP ───────────────────────────────────────
router.post(
  '/verify-otp',
  otpLimiter,
  validateBody({
    email: { required: true, type: 'string' },
    otp: { required: true, type: 'string' },
  }),
  (req, res) => {
    const normalizedEmail = req.body.email.trim().toLowerCase();
    const otp = req.body.otp.trim();

    const user = queryOne('SELECT id, email_verified FROM users WHERE email = ?', [normalizedEmail]);
    if (!user) {
      return res.status(400).json({ error: 'Invalid verification request' });
    }
    if (user.email_verified) {
      return res.json({ message: 'Email is already verified' });
    }

    const record = queryOne(
      `SELECT * FROM email_verifications
       WHERE user_id = ? AND verified_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [user.id]
    );
    if (!record) {
      return res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
    }
    if (record.attempts >= 5) {
      return res.status(429).json({ error: 'Maximum OTP verification attempts exceeded. Please request a new OTP.' });
    }

    const expired = queryOne(`SELECT 1 as exp FROM email_verifications WHERE id = ? AND expires_at <= datetime('now')`, [record.id]);
    if (expired) {
      return res.status(400).json({ error: 'OTP has expired. Please request a new OTP.' });
    }

    if (hashToken(otp) !== record.otp_hash) {
      run('UPDATE email_verifications SET attempts = attempts + 1 WHERE id = ?', [record.id]);
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    transaction(() => {
      run("UPDATE email_verifications SET verified_at = datetime('now') WHERE id = ?", [record.id]);
      run('UPDATE users SET email_verified = 1 WHERE id = ?', [user.id]);
    });

    res.json({ message: 'Email verified successfully. You can now log in.' });
  }
);

// ─── Resend OTP ─────────────────────────────────────────────
router.post(
  '/resend-otp',
  otpLimiter,
  validateBody({ email: { required: true, type: 'string' } }),
  async (req, res, next) => {
    try {
      const normalizedEmail = req.body.email.trim().toLowerCase();
      if (!isValidVjtiEmail(normalizedEmail)) {
        return res.status(400).json({ error: 'Valid VJTI institutional email required' });
      }

      const user = queryOne('SELECT id, email_verified FROM users WHERE email = ?', [normalizedEmail]);
      if (!user) {
        return res.status(404).json({ error: 'Account not found' });
      }
      if (user.email_verified) {
        return res.status(400).json({ error: 'Email is already verified' });
      }

      const recent = queryOne(
        `SELECT id FROM email_verifications
         WHERE user_id = ? AND created_at > datetime('now', '-60 seconds')
         ORDER BY id DESC LIMIT 1`,
        [user.id]
      );
      if (recent) {
        return res.status(429).json({ error: 'Please wait 60 seconds before requesting another OTP.' });
      }

      const otp = generateOtp();
      const otpHash = hashToken(otp);

      transaction(() => {
        run("UPDATE email_verifications SET verified_at = datetime('now') WHERE user_id = ? AND verified_at IS NULL", [user.id]);
        run(
          `INSERT INTO email_verifications (user_id, email, otp_hash, expires_at)
           VALUES (?, ?, ?, datetime('now', '+5 minutes'))`,
          [user.id, normalizedEmail, otpHash]
        );
      });

      await sendEmail({
        to: normalizedEmail,
        subject: 'Zostel Hostel MIS — New Verification OTP',
        textContent: `Your new verification OTP is ${otp}. It expires in 5 minutes.`,
        htmlContent: `<p>Your new Zostel verification OTP is <strong>${otp}</strong>. It expires in 5 minutes.</p>`,
      });

      res.json({ message: 'A new OTP has been sent to your email.' });
    } catch (e) {
      next(e);
    }
  }
);

// ─── Login ──────────────────────────────────────────────────
router.post('/login', loginLimiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  const user = queryOne('SELECT * FROM users WHERE email = ?', [email.trim().toLowerCase()]);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'Account is disabled. Please contact the administrator.' });
  }
  if (!user.email_verified) {
    return res.status(403).json({ error: 'Please verify your email before logging in.' });
  }

  const csrfToken = crypto.randomBytes(24).toString('hex');
  const sessionIdHolder = { id: null };

  // Create server-side session first so sid is embedded in JWT
  const placeholderHash = crypto.randomBytes(32).toString('hex');
  const sess = run(
    `INSERT INTO sessions (user_id, token_hash, csrf_token, expires_at)
     VALUES (?, ?, ?, datetime('now', '+24 hours'))`,
    [user.id, placeholderHash, csrfToken]
  );
  sessionIdHolder.id = sess.lastInsertRowid;

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name, sid: sessionIdHolder.id },
    SECRET,
    { expiresIn: config.jwt.expiresIn }
  );

  run('UPDATE sessions SET token_hash = ? WHERE id = ?', [hashToken(token), sessionIdHolder.id]);
  setSessionCookies(res, token, csrfToken);

  let student = null;
  if (user.role === 'student') student = getStudentWithAllocation(user.id);

  res.json({
    token,
    csrfToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, avatar_url: user.avatar_url, student },
  });
});

// ─── Logout ─────────────────────────────────────────────────
router.post('/logout', authenticate, csrfProtect, (req, res) => {
  if (req.user?.sid) {
    run("UPDATE sessions SET revoked_at = datetime('now') WHERE id = ?", [req.user.sid]);
  }
  clearSessionCookies(res);
  res.json({ message: 'Logged out successfully' });
});

// ─── Current User ───────────────────────────────────────────
router.get('/me', authenticate, (req, res) => {
  const user = queryOne('SELECT id, name, email, role, avatar_url, is_active, email_verified, created_at FROM users WHERE id = ?', [req.user.id]);
  if (!user) return res.status(404).json({ error: 'User not found' });
  let student = null;
  if (user.role === 'student') student = getStudentWithAllocation(user.id);
  res.json({ ...user, student, csrfToken: req.session?.csrf_token || null });
});

// ─── Forgot Password ────────────────────────────────────────
router.post(
  '/forgot-password',
  resetLimiter,
  validateBody({ email: { required: true, type: 'string' } }),
  async (req, res, next) => {
    try {
      const normalizedEmail = req.body.email.trim().toLowerCase();
      const genericMsg = 'If an account exists with that email, a password reset link has been sent.';
      const user = queryOne('SELECT id, email FROM users WHERE email = ? AND is_active = 1', [normalizedEmail]);

      if (!user) {
        return res.json({ message: genericMsg });
      }

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);

      transaction(() => {
        run("UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL", [user.id]);
        run(
          `INSERT INTO password_resets (user_id, token_hash, expires_at)
           VALUES (?, ?, datetime('now', '+15 minutes'))`,
          [user.id, tokenHash]
        );
      });

      const resetLink = `${config.appBaseUrl}/reset-password?token=${rawToken}`;
      await sendEmail({
        to: user.email,
        subject: 'Zostel Hostel MIS — Password Reset',
        textContent: `Reset your password using this link (valid for 15 minutes): ${resetLink}`,
        htmlContent: `<p>Reset your password using this link (valid for 15 minutes): <a href="${resetLink}">${resetLink}</a></p>`,
      });

      res.json({ message: genericMsg });
    } catch (e) {
      next(e);
    }
  }
);

// ─── Reset Password ─────────────────────────────────────────
router.post(
  '/reset-password',
  resetLimiter,
  validateBody({
    token: { required: true, type: 'string' },
    password: { required: true, type: 'string' },
    confirm_password: { required: true, type: 'string' },
  }),
  async (req, res, next) => {
    try {
      const { token, password, confirm_password } = req.body;
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long' });
      }
      if (password !== confirm_password) {
        return res.status(400).json({ error: 'Passwords do not match' });
      }

      const record = queryOne(
        `SELECT pr.*, u.email FROM password_resets pr
         JOIN users u ON pr.user_id = u.id
         WHERE pr.token_hash = ? AND pr.used_at IS NULL AND pr.expires_at > datetime('now')`,
        [hashToken(token)]
      );
      if (!record) {
        return res.status(400).json({ error: 'Invalid or expired password reset token' });
      }

      const hash = bcrypt.hashSync(password, 12);
      transaction(() => {
        run('UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [hash, record.user_id]);
        run("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?", [record.id]);
        run("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL", [record.user_id]);
      });

      await sendEmail({
        to: record.email,
        subject: 'Zostel Hostel MIS — Password Changed',
        textContent: 'Your Zostel account password has been successfully reset.',
        htmlContent: '<p>Your Zostel account password has been successfully reset.</p>',
      });

      res.json({ message: 'Password has been reset successfully. Please log in with your new password.' });
    } catch (e) {
      next(e);
    }
  }
);

// ─── Staff Invitation Verification & Acceptance ─────────────
router.get('/invitations/:token', (req, res) => {
  const invite = queryOne(
    `SELECT id, email, role, expires_at
     FROM staff_invitations
     WHERE token_hash = ? AND accepted_at IS NULL AND expires_at > datetime('now')`,
    [hashToken(req.params.token)]
  );
  if (!invite) {
    return res.status(404).json({ error: 'Invitation is invalid, expired, or already used' });
  }
  res.json({ email: invite.email, role: invite.role, expires_at: invite.expires_at });
});

router.post(
  '/invitations/accept',
  validateBody({
    token: { required: true, type: 'string' },
    name: { required: true, type: 'string' },
    password: { required: true, type: 'string' },
    confirm_password: { required: true, type: 'string' },
  }),
  (req, res) => {
    const { token, name, password, confirm_password, phone, department } = req.body;
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }
    if (password !== confirm_password) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    const invite = queryOne(
      `SELECT * FROM staff_invitations
       WHERE token_hash = ? AND accepted_at IS NULL AND expires_at > datetime('now')`,
      [hashToken(token)]
    );
    if (!invite) {
      return res.status(400).json({ error: 'Invitation is invalid, expired, or already used' });
    }

    const existing = queryOne('SELECT id FROM users WHERE email = ?', [invite.email]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const hash = bcrypt.hashSync(password, 12);
    // Role is strictly taken from the admin-created invitation, never from req.body
    transaction(() => {
      const u = run(
        'INSERT INTO users (name, email, password, role, is_active, email_verified) VALUES (?, ?, ?, ?, 1, 1)',
        [name.trim(), invite.email, hash, invite.role]
      );
      run(
        'INSERT INTO staff_profiles (user_id, department, phone, joined_at) VALUES (?, ?, ?, date("now"))',
        [u.lastInsertRowid, department || null, phone || null]
      );
      run("UPDATE staff_invitations SET accepted_at = datetime('now') WHERE id = ?", [invite.id]);
    });

    res.status(201).json({ message: 'Staff account created successfully. You can now log in.', role: invite.role });
  }
);

module.exports = router;
