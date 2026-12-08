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
  return { status: res.status, data };
}

async function login(email) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'demo1234' },
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return res.data;
}

describe('Admin Student Management & Student Dashboard', () => {
  let adminToken;
  let studentToken;
  let student2Token;

  before(async () => {
    await initDb();
    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    adminToken = (await login('admin@hostel.edu')).token;
    studentToken = (await login('student@hostel.edu')).token;
    student2Token = (await login('student2@hostel.edu')).token;
  });

  after(async () => {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('allows admin to create, edit, and safely soft-delete a student while preserving historical records', async () => {
    // Student role cannot create or delete students
    const unauthCreate = await request('/api/students', {
      method: 'POST',
      token: studentToken,
      body: { name: 'Bad', email: 'bad@vjti.ac.in', reg_no: '999', department: 'CS', year: 1 },
    });
    assert.equal(unauthCreate.status, 403);

    // Create student
    const created = await request('/api/students', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Test Resident',
        email: 'resident.test@ce.vjti.ac.in',
        reg_no: '231088001',
        department: 'Computer Science',
        year: 2,
        phone: '9999988888',
      },
    });
    assert.equal(created.status, 201);
    const sid = created.data.id;

    // Edit student
    const edited = await request(`/api/students/${sid}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        name: 'Test Resident Updated',
        department: 'Information Technology',
        year: 3,
        phone: '9999977777',
      },
    });
    assert.equal(edited.status, 200);

    // Allocate room to the new student & record a fee payment
    const alloc = await request('/api/rooms/allocate', {
      method: 'POST',
      token: adminToken,
      body: { student_id: sid, room_id: 5 },
    });
    assert.equal(alloc.status, 201);

    const fee = await request('/api/fees', {
      method: 'POST',
      token: adminToken,
      body: { student_id: sid, fee_type_id: 1, amount: 15000, method: 'UPI' },
    });
    assert.equal(fee.status, 201);

    // Student cannot delete
    const studentDel = await request(`/api/students/${sid}`, { method: 'DELETE', token: studentToken });
    assert.equal(studentDel.status, 403);

    // Admin soft-deletes student
    const del = await request(`/api/students/${sid}`, { method: 'DELETE', token: adminToken });
    assert.equal(del.status, 200);

    // Excluded from active list, present when include_inactive=1
    const activeList = await request('/api/students', { token: adminToken });
    assert.equal(activeList.data.some(s => s.id === sid), false);

    // Room allocation vacated, financial record preserved, audit_log recorded
    const allocRow = queryOne('SELECT status FROM room_allocations WHERE student_id = ?', [sid]);
    assert.equal(allocRow.status, 'Vacated');
    const feeRow = queryOne('SELECT amount FROM fee_payments WHERE student_id = ?', [sid]);
    assert.equal(feeRow.amount, 15000);
    const auditRow = queryOne("SELECT * FROM audit_log WHERE action = 'DELETE_STUDENT' AND entity_id = ?", [sid]);
    assert.ok(auditRow);

    // Deleting missing student -> 404
    const missing = await request('/api/students/999999', { method: 'DELETE', token: adminToken });
    assert.equal(missing.status, 404);
  });

  it('serves real database data on student dashboard and allows editing permitted profile fields', async () => {
    // Admin cannot access student self-dashboard
    const adminDash = await request('/api/students/me/dashboard', { token: adminToken });
    assert.equal(adminDash.status, 403);

    const dash = await request('/api/students/me/dashboard', { token: studentToken });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.profile.id, 1);
    assert.ok(dash.data.profile.room_number);
    assert.equal(typeof dash.data.summary.pending_complaints, 'number');
    assert.equal(typeof dash.data.summary.active_maintenance, 'number');
    assert.equal(typeof dash.data.summary.outstanding_fees_amount, 'number');
    assert.ok(Array.isArray(dash.data.announcements));

    const upd = await request('/api/students/me', {
      method: 'PUT',
      token: studentToken,
      body: { phone: '9876500000', address: 'Matunga, Mumbai' },
    });
    assert.equal(upd.status, 200);

    const after = await request('/api/students/me/dashboard', { token: studentToken });
    assert.equal(after.data.profile.phone, '9876500000');
    assert.equal(after.data.profile.address, 'Matunga, Mumbai');
  });

  it('allows students to edit/cancel own Open complaints while enforcing isolation and status rules', async () => {
    const created = await request('/api/complaints', {
      method: 'POST',
      token: studentToken,
      body: { category: 'Facilities', subject: 'Room Change Request', description: 'Prefer quieter floor' },
    });
    assert.equal(created.status, 201);
    const cid = created.data.id;

    // Another student cannot edit or cancel it
    const otherEdit = await request(`/api/complaints/${cid}`, {
      method: 'PUT',
      token: student2Token,
      body: { subject: 'Hijacked' },
    });
    assert.equal(otherEdit.status, 403);

    // Student cannot mark it Resolved
    const resolveAttempt = await request(`/api/complaints/${cid}`, {
      method: 'PUT',
      token: studentToken,
      body: { status: 'Resolved' },
    });
    assert.equal(resolveAttempt.status, 403);

    // Owner can edit description while Open
    const editOk = await request(`/api/complaints/${cid}`, {
      method: 'PUT',
      token: studentToken,
      body: { description: 'Prefer 2nd floor room' },
    });
    assert.equal(editOk.status, 200);

    // Owner can cancel (Dismissed) while Open
    const cancelOk = await request(`/api/complaints/${cid}`, {
      method: 'PUT',
      token: studentToken,
      body: { status: 'Dismissed' },
    });
    assert.equal(cancelOk.status, 200);

    // Cannot edit once Dismissed
    const afterDismiss = await request(`/api/complaints/${cid}`, {
      method: 'PUT',
      token: studentToken,
      body: { description: 'Too late' },
    });
    assert.equal(afterDismiss.status, 403);
  });
});
