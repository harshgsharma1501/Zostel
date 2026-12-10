process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, initDb } = require('../server');
const { run } = require('../db/helpers');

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
  return { status: res.status, data };
}

async function login(email) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'demo1234' },
  });
  assert.equal(res.status, 200, `Failed to login ${email}`);
  return res.data.token;
}

describe('Phase 4: Role-Based Access Control (RBAC)', () => {
  let studentToken;
  let wardenToken;
  let accountsToken;
  let adminToken;
  let sysadminToken;

  before(async () => {
    await initDb();
    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    studentToken = await login('student@hostel.edu');
    wardenToken = await login('warden@hostel.edu');
    accountsToken = await login('accounts@hostel.edu');
    adminToken = await login('admin@hostel.edu');
    sysadminToken = await login('sysadmin@hostel.edu');
  });

  after(async () => {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('rejects unauthenticated requests with 401 across protected endpoints', async () => {
    const endpoints = ['/api/students', '/api/fees', '/api/reports', '/api/occupancy', '/api/config', '/api/disciplinary'];
    for (const ep of endpoints) {
      const res = await request(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}`);
    }
  });

  it('restricts student role from admin/staff endpoints and other students\' data', async () => {
    const forbiddenEndpoints = [
      { method: 'GET', path: '/api/students' },
      { method: 'GET', path: '/api/students/2' },
      { method: 'POST', path: '/api/students', body: { name: 'X' } },
      { method: 'GET', path: '/api/fees/summary' },
      { method: 'GET', path: '/api/fees?student_id=2' },
      { method: 'POST', path: '/api/fees', body: { student_id: 1, fee_type_id: 1, amount: 100 } },
      { method: 'POST', path: '/api/notifications', body: { title: 'Spam', message: 'Hi' } },
      { method: 'GET', path: '/api/config' },
      { method: 'GET', path: '/api/config/users' },
      { method: 'GET', path: '/api/reports' },
      { method: 'GET', path: '/api/occupancy' },
      { method: 'POST', path: '/api/rooms/allocate', body: { student_id: 1, room_id: 1 } },
      { method: 'POST', path: '/api/disciplinary', body: { student_id: 1 } },
      { method: 'GET', path: '/api/admin/invitations' },
    ];

    for (const ep of forbiddenEndpoints) {
      const res = await request(ep.path, { method: ep.method, token: studentToken, body: ep.body });
      assert.equal(res.status, 403, `Expected 403 for student on ${ep.method} ${ep.path}, got ${res.status}`);
    }

    // Student CAN view own profile, own fees, own disciplinary records
    const ownProfile = await request('/api/students/1', { token: studentToken });
    assert.equal(ownProfile.status, 200);
    assert.equal(ownProfile.data.id, 1);

    const ownFees = await request('/api/fees', { token: studentToken });
    assert.equal(ownFees.status, 200);
    assert.ok(ownFees.data.every(f => f.student_id === 1));

    const ownDisc = await request('/api/disciplinary', { token: studentToken });
    assert.equal(ownDisc.status, 200);
    assert.ok(ownDisc.data.every(d => d.student_id === 1));

    // Student cannot mark another user's notification as read
    const n = run("INSERT INTO notifications (user_id, title, message, type) VALUES (2, 'Private', 'Test', 'Alert')");
    const readOther = await request(`/api/notifications/${n.lastInsertRowid}/read`, { method: 'PUT', token: studentToken });
    assert.equal(readOther.status, 403);
  });

  it('enforces warden permissions (hostel staff allowed, admin/accounts restricted)', async () => {
    assert.equal((await request('/api/students', { token: wardenToken })).status, 200);
    assert.equal((await request('/api/occupancy', { token: wardenToken })).status, 200);
    assert.equal((await request('/api/disciplinary', { token: wardenToken })).status, 200);
    assert.equal((await request('/api/reports', { token: wardenToken })).status, 200);

    assert.equal((await request('/api/config', { token: wardenToken })).status, 403);
    assert.equal((await request('/api/fees/summary', { token: wardenToken })).status, 403);
    assert.equal((await request('/api/admin/invitations', { token: wardenToken })).status, 403);
  });

  it('enforces accounts staff permissions (finance allowed, hostel/admin restricted)', async () => {
    assert.equal((await request('/api/fees/summary', { token: accountsToken })).status, 200);
    assert.equal((await request('/api/fees', { token: accountsToken })).status, 200);
    assert.equal((await request('/api/reports', { token: accountsToken })).status, 200);
    assert.equal((await request('/api/students', { token: accountsToken })).status, 200);

    assert.equal((await request('/api/disciplinary', { token: accountsToken })).status, 403);
    assert.equal((await request('/api/occupancy', { token: accountsToken })).status, 403);
    assert.equal((await request('/api/config', { token: accountsToken })).status, 403);
    assert.equal((await request('/api/admin/invitations', { token: accountsToken })).status, 403);
  });

  it('enforces admin vs sysadmin permissions', async () => {
    assert.equal((await request('/api/config', { token: adminToken })).status, 200);
    assert.equal((await request('/api/config/users', { token: adminToken })).status, 200);
    assert.equal((await request('/api/fees/summary', { token: adminToken })).status, 200);

    // Sysadmin-only endpoints
    assert.equal((await request('/api/config/users/1/toggle', { method: 'PUT', token: adminToken })).status, 403);
    assert.equal((await request('/api/admin/invitations', { token: adminToken })).status, 403);

    assert.equal((await request('/api/admin/invitations', { token: sysadminToken })).status, 200);
    assert.equal((await request('/api/config/users/1/toggle', { method: 'PUT', token: sysadminToken })).status, 200);
    // Toggle back to keep user 1 active
    assert.equal((await request('/api/config/users/1/toggle', { method: 'PUT', token: sysadminToken })).status, 200);
  });
});
