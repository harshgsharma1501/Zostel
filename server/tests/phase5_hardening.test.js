process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, initDb } = require('../server');
const { queryOne } = require('../db/helpers');

let server;
let baseUrl;

async function request(urlPath, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

async function login(email) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'demo1234' },
  });
  assert.equal(res.status, 200);
  return res.data.token;
}

describe('Phase 5: Security Hardening, Input Validation & Audit Logging', () => {
  before(async () => {
    await initDb();
    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('sets security headers and reports DB readiness on /api/health', async () => {
    const res = await request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
    assert.equal(res.data.db, 'connected');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  });

  it('validates input on fees and notifications endpoints', async () => {
    const accountsToken = await login('accounts@hostel.edu');
    const badFee = await request('/api/fees', {
      method: 'POST',
      token: accountsToken,
      body: { student_id: 1, fee_type_id: 1, amount: -50 },
    });
    assert.equal(badFee.status, 400);

    const wardenToken = await login('warden@hostel.edu');
    const badNotif = await request('/api/notifications', {
      method: 'POST',
      token: wardenToken,
      body: { title: '' },
    });
    assert.equal(badNotif.status, 400);
  });

  it('records audit_log entries for sensitive mutations', async () => {
    const accountsToken = await login('accounts@hostel.edu');
    const feeRes = await request('/api/fees', {
      method: 'POST',
      token: accountsToken,
      body: { student_id: 1, fee_type_id: 1, amount: 5000, method: 'UPI' },
    });
    assert.equal(feeRes.status, 201);

    const auditFee = queryOne("SELECT * FROM audit_log WHERE action = 'RECORD_PAYMENT' AND entity_id = ?", [feeRes.data.id]);
    assert.ok(auditFee);
    assert.equal(auditFee.entity, 'fee_payments');

    const sysadminToken = await login('sysadmin@hostel.edu');
    const toggleRes = await request('/api/config/users/1/toggle', { method: 'PUT', token: sysadminToken });
    assert.equal(toggleRes.status, 200);
    await request('/api/config/users/1/toggle', { method: 'PUT', token: sysadminToken });

    const auditToggle = queryOne("SELECT * FROM audit_log WHERE action = 'TOGGLE_USER_ACTIVE' AND entity_id = 1");
    assert.ok(auditToggle);
  });

  it('serves sanitized public campus stats and announcements without PII on GET /api/public/campus', async () => {
    const res = await request('/api/public/campus');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data.hostels));
    assert.equal(res.data.hostels.length, 5);
    assert.ok(Array.isArray(res.data.announcements));
    const serialized = JSON.stringify(res.data);
    assert.equal(serialized.includes('student@hostel.edu'), false);
    assert.equal(serialized.includes('9876543210'), false);
  });
});
