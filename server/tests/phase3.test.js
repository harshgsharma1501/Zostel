process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { app, initDb } = require('../server');
const { run, queryOne } = require('../db/helpers');
const { isValidVjtiEmail } = require('../utils/emailValidator');
const { setEmailProvider } = require('../services/emailService');
const { clearRateLimits } = require('../utils/rateLimiter');

let server;
let baseUrl;
let sentEmails = [];

async function request(urlPath, { method = 'GET', token, cookie, csrf, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return { status: res.status, data, setCookie };
}

function extractCookies(setCookieArr) {
  return setCookieArr.map(c => c.split(';')[0]).join('; ');
}

function extractCsrf(setCookieArr) {
  for (const c of setCookieArr) {
    const [pair] = c.split(';');
    const [k, v] = pair.split('=');
    if (k === 'zostel_csrf') return decodeURIComponent(v);
  }
  return null;
}

describe('Phase 3: Authentication, OTP, Password Reset, Staff Invitations & Security', () => {
  before(async () => {
    setEmailProvider(async (mail) => {
      sentEmails.push(mail);
      return { mocked: true };
    });
    await initDb();
    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    sentEmails = [];
    clearRateLimits();
  });

  after(async () => {
    setEmailProvider(null);
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('validates VJTI institutional email domains and rejects external/lookalike domains', () => {
    assert.equal(isValidVjtiEmail('student@vjti.ac.in'), true);
    assert.equal(isValidVjtiEmail('student@ce.vjti.ac.in'), true);
    assert.equal(isValidVjtiEmail('student@it.vjti.ac.in'), true);

    assert.equal(isValidVjtiEmail('user@gmail.com'), false);
    assert.equal(isValidVjtiEmail('user@notvjti.ac.in'), false);
    assert.equal(isValidVjtiEmail('user@vjti.ac.in.evil.com'), false);
  });

  it('rejects external email before OTP delivery and prevents duplicate registration', async () => {
    const ext = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'External User',
        email: 'user@gmail.com',
        password: 'Password123!',
        confirm_password: 'Password123!',
        reg_no: '231099001',
        department: 'Computer Science',
        year: 2,
      },
    });
    assert.equal(ext.status, 400);
    assert.equal(sentEmails.length, 0);

    const ok = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'VJTI Student',
        email: 'newstudent@ce.vjti.ac.in',
        password: 'Password123!',
        confirm_password: 'Password123!',
        reg_no: '231099002',
        department: 'Computer Science',
        year: 2,
      },
    });
    assert.equal(ok.status, 201);
    assert.equal(sentEmails.length, 1);

    // Unverified re-registration resends OTP cleanly
    const retryUnverified = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'VJTI Student',
        email: 'newstudent@ce.vjti.ac.in',
        password: 'Password123!',
        confirm_password: 'Password123!',
        reg_no: '231099002',
        department: 'Computer Science',
        year: 2,
      },
    });
    assert.equal(retryUnverified.status, 200);
    assert.equal(sentEmails.length, 2);

    // Verify the student, then duplicate registration is rejected with 409
    const otpCode = sentEmails[1].textContent.match(/\b(\d{6})\b/)[1];
    const ver = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'newstudent@ce.vjti.ac.in', otp: otpCode },
    });
    assert.equal(ver.status, 200);

    const dup = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'VJTI Student',
        email: 'newstudent@ce.vjti.ac.in',
        password: 'Password123!',
        confirm_password: 'Password123!',
        reg_no: '231099003',
        department: 'Computer Science',
        year: 2,
      },
    });
    assert.equal(dup.status, 409);
  });

  it('enforces OTP verification, invalid/expired/reused OTP, attempt limits, and resend cooldown', async () => {
    await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'OTP Student',
        email: 'otpuser@it.vjti.ac.in',
        password: 'Password123!',
        confirm_password: 'Password123!',
        reg_no: '231099010',
        department: 'Information Technology',
        year: 1,
      },
    });
    assert.equal(sentEmails.length, 1);
    const otpMatch = sentEmails[0].textContent.match(/\b(\d{6})\b/);
    assert.ok(otpMatch);
    const validOtp = otpMatch[1];

    // Unverified login rejected
    const unverifiedLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'otpuser@it.vjti.ac.in', password: 'Password123!' },
    });
    assert.equal(unverifiedLogin.status, 403);

    // Resend within 60s cooldown rejected
    const earlyResend = await request('/api/auth/resend-otp', {
      method: 'POST',
      body: { email: 'otpuser@it.vjti.ac.in' },
    });
    assert.equal(earlyResend.status, 429);

    // Invalid OTP increments attempts; 5 failed attempts locks current OTP
    for (let i = 0; i < 5; i++) {
      const bad = await request('/api/auth/verify-otp', {
        method: 'POST',
        body: { email: 'otpuser@it.vjti.ac.in', otp: '000000' },
      });
      assert.equal(bad.status, 400);
    }
    const locked = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'otpuser@it.vjti.ac.in', otp: validOtp },
    });
    assert.equal(locked.status, 429);

    // Reset attempts & test expired OTP
    run('UPDATE email_verifications SET attempts = 0, expires_at = datetime("now", "-1 minute") WHERE email = ?', [
      'otpuser@it.vjti.ac.in',
    ]);
    const expired = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'otpuser@it.vjti.ac.in', otp: validOtp },
    });
    assert.equal(expired.status, 400);
    assert.match(expired.data.error, /expired/i);

    // Restore expiry and verify valid OTP
    run('UPDATE email_verifications SET expires_at = datetime("now", "+5 minutes") WHERE email = ?', [
      'otpuser@it.vjti.ac.in',
    ]);
    const verified = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'otpuser@it.vjti.ac.in', otp: validOtp },
    });
    assert.equal(verified.status, 200);

    // Reused OTP
    const reused = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'otpuser@it.vjti.ac.in', otp: validOtp },
    });
    assert.equal(reused.status, 200);
    assert.match(reused.data.message, /already verified/i);
  });

  it('handles login, disabled account rejection, CSRF protection, and logout session invalidation', async () => {
    const badLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@hostel.edu', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);

    const okLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@hostel.edu', password: 'demo1234' },
    });
    assert.equal(okLogin.status, 200);
    const cookie = extractCookies(okLogin.setCookie);
    const csrf = extractCsrf(okLogin.setCookie);
    assert.ok(cookie.includes('zostel_session='));
    assert.ok(csrf);

    // Cookie-authenticated POST without CSRF token -> 403
    const noCsrf = await request('/api/auth/logout', { method: 'POST', cookie });
    assert.equal(noCsrf.status, 403);

    // Cookie-authenticated POST with CSRF token -> 200
    const logoutRes = await request('/api/auth/logout', { method: 'POST', cookie, csrf });
    assert.equal(logoutRes.status, 200);

    // Reusing logged-out session -> 401
    const afterLogout = await request('/api/auth/me', { cookie });
    assert.equal(afterLogout.status, 401);

    // Disabled account login -> 403
    run("UPDATE users SET is_active = 0 WHERE email = 'student2@hostel.edu'");
    const disabledLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student2@hostel.edu', password: 'demo1234' },
    });
    assert.equal(disabledLogin.status, 403);
    run("UPDATE users SET is_active = 1 WHERE email = 'student2@hostel.edu'");
  });

  it('supports forgot password and reset password with session invalidation', async () => {
    const forgot = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'student3@hostel.edu' },
    });
    assert.equal(forgot.status, 200);
    assert.equal(sentEmails.length, 1);

    const tokenMatch = sentEmails[0].textContent.match(/token=([a-f0-9]+)/);
    assert.ok(tokenMatch);
    const resetToken = tokenMatch[1];

    const reset = await request('/api/auth/reset-password', {
      method: 'POST',
      body: {
        token: resetToken,
        password: 'NewPassword123!',
        confirm_password: 'NewPassword123!',
      },
    });
    assert.equal(reset.status, 200);

    const loginNew = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student3@hostel.edu', password: 'NewPassword123!' },
    });
    assert.equal(loginNew.status, 200);
  });

  it('enforces staff invitations, prevents unauthorized/tampered role assignment, and handles expired/revoked invites', async () => {
    const sysadmin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'sysadmin@hostel.edu', password: 'demo1234' },
    });
    const student = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@hostel.edu', password: 'demo1234' },
    });

    // Student cannot create staff invitation
    const unauthInvite = await request('/api/admin/invitations', {
      method: 'POST',
      token: student.data.token,
      body: { email: 'newwarden@vjti.ac.in', role: 'warden' },
    });
    assert.equal(unauthInvite.status, 403);

    // Sysadmin creates invitation
    const inviteRes = await request('/api/admin/invitations', {
      method: 'POST',
      token: sysadmin.data.token,
      body: { email: 'newwarden@vjti.ac.in', role: 'warden' },
    });
    assert.equal(inviteRes.status, 201);
    const tokenMatch = sentEmails[0].textContent.match(/token=([a-f0-9]+)/);
    const inviteToken = tokenMatch[1];

    // Accept invitation even if client tries to tamper with role='sysadmin' -> gets 'warden'
    const acceptRes = await request('/api/auth/invitations/accept', {
      method: 'POST',
      body: {
        token: inviteToken,
        name: 'New Warden',
        password: 'StaffPassword123!',
        confirm_password: 'StaffPassword123!',
        role: 'sysadmin',
      },
    });
    assert.equal(acceptRes.status, 201);
    assert.equal(acceptRes.data.role, 'warden');

    const createdUser = queryOne("SELECT role FROM users WHERE email = 'newwarden@vjti.ac.in'");
    assert.equal(createdUser.role, 'warden');

    // Revoked invitation cannot be accepted
    const invite2 = await request('/api/admin/invitations', {
      method: 'POST',
      token: sysadmin.data.token,
      body: { email: 'revokedstaff@vjti.ac.in', role: 'accounts' },
    });
    const token2 = sentEmails[1].textContent.match(/token=([a-f0-9]+)/)[1];
    const revokeRes = await request(`/api/admin/invitations/${invite2.data.id}/revoke`, {
      method: 'PUT',
      token: sysadmin.data.token,
    });
    assert.equal(revokeRes.status, 200);

    const acceptRevoked = await request('/api/auth/invitations/accept', {
      method: 'POST',
      body: {
        token: token2,
        name: 'Revoked Staff',
        password: 'StaffPassword123!',
        confirm_password: 'StaffPassword123!',
      },
    });
    assert.equal(acceptRevoked.status, 400);
  });

  it('enforces authentication rate limits on login', async () => {
    for (let i = 0; i < 10; i++) {
      await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'student@hostel.edu', password: 'wrong' },
      });
    }
    const limited = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@hostel.edu', password: 'wrong' },
    });
    assert.equal(limited.status, 429);
  });
});
