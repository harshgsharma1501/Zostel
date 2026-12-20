const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-security-audit-secret-key';

const { app, initDb } = require('../server');
const { queryOne } = require('../db/helpers');

let server;
let baseUrl;

async function req(urlPath, { method = 'GET', body, token, cookie, csrf } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, headers: res.headers, data };
}

function extractCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const pairs = raw.map(c => c.split(';')[0]);
  return pairs.join('; ');
}

describe('Security Audit & Remediation Regression Tests', () => {
  let studentLogin;
  let adminLogin;
  let sysadminLogin;

  before(async () => {
    await initDb();
    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    studentLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@hostel.edu', password: 'demo1234' },
    });
    adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@hostel.edu', password: 'demo1234' },
    });
    sysadminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'sysadmin@hostel.edu', password: 'demo1234' },
    });

    assert.equal(studentLogin.status, 200);
    assert.equal(adminLogin.status, 200);
    assert.equal(sysadminLogin.status, 200);
  });

  after(async () => {
    if (server) await new Promise(r => server.close(r));
  });

  it('blocks SQL injection payloads on /api/auth/login', async () => {
    const payloads = ["' OR '1'='1", "' OR 1=1 --", "admin'--", "'; DROP TABLE users; --"];
    for (const p of payloads) {
      const res = await req('/api/auth/login', {
        method: 'POST',
        body: { email: p, password: p },
      });
      assert.equal(res.status, 401);
      assert.equal(res.data.error, 'Invalid credentials');
    }
  });

  it('rejects unsigned alg:none and malformed JWTs with 401', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ id: 1, role: 'sysadmin' })).toString('base64url');
    const unsignedToken = `${header}.${payload}.`;

    const r1 = await req('/api/students', { token: unsignedToken });
    assert.equal(r1.status, 401);

    const forged = jwt.sign({ id: 1, role: 'sysadmin' }, 'wrong-secret');
    const r2 = await req('/api/students', { token: forged });
    assert.equal(r2.status, 401);
  });

  it('enforces CSRF protection on cookie-authenticated mutations across routes', async () => {
    const cookie = extractCookies(studentLogin);
    assert.ok(cookie.includes('zostel_session='));

    // Missing X-CSRF-Token on /api/students/me must be blocked with 403 CSRF_INVALID
    const blocked = await req('/api/students/me', {
      method: 'PUT',
      cookie,
      body: { phone: '9999999999' },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.code, 'CSRF_INVALID');

    // Valid X-CSRF-Token succeeds
    const allowed = await req('/api/students/me', {
      method: 'PUT',
      cookie,
      csrf: studentLogin.data.csrfToken,
      body: { phone: '9876543210' },
    });
    assert.equal(allowed.status, 200);
  });

  it('prevents PII exposure in GET /api/rooms/:id for student accounts', async () => {
    const room = queryOne('SELECT id FROM rooms LIMIT 1');
    const studentRes = await req(`/api/rooms/${room.id}`, {
      token: studentLogin.data.token,
    });
    assert.equal(studentRes.status, 200);
    assert.deepEqual(studentRes.data.occupants, []);

    const adminRes = await req(`/api/rooms/${room.id}`, {
      token: adminLogin.data.token,
    });
    assert.equal(adminRes.status, 200);
    for (const occ of adminRes.data.occupants) {
      assert.equal(occ.phone, undefined);
      assert.equal(occ.address, undefined);
      assert.equal(occ.guardian_phone, undefined);
    }
  });

  it('validates business logic bounds and prevents self-deactivation & raw SQL error leaks', async () => {
    const negFee = await req('/api/fees', {
      method: 'POST',
      token: adminLogin.data.token,
      body: { student_id: 1, fee_type_id: 1, amount: -500 },
    });
    assert.equal(negFee.status, 400);

    const negFine = await req('/api/disciplinary', {
      method: 'POST',
      token: adminLogin.data.token,
      body: {
        student_id: 1,
        incident_date: '2026-12-01',
        category: 'Noise',
        description: 'Late night noise',
        severity: 'Low',
        fine_amount: -100,
      },
    });
    assert.equal(negFine.status, 400);

    const badRoomStatus = await req('/api/rooms/1', {
      method: 'PUT',
      token: adminLogin.data.token,
      body: { status: 'InvalidStatus' },
    });
    assert.equal(badRoomStatus.status, 400);

    const selfToggle = await req(`/api/config/users/${sysadminLogin.data.user.id}/toggle`, {
      method: 'PUT',
      token: sysadminLogin.data.token,
    });
    assert.equal(selfToggle.status, 400);
  });

  it('enforces string maxLength bounds and sets security/CSP headers', async () => {
    const oversized = await req('/api/complaints', {
      method: 'POST',
      token: studentLogin.data.token,
      body: {
        category: 'Facilities',
        subject: 'x'.repeat(2500),
        description: 'Valid description',
      },
    });
    assert.equal(oversized.status, 400);

    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'DENY');
    assert.ok(health.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
  });
});
