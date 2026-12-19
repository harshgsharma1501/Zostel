process.env.DB_PATH = ':memory:';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { app, initDb } = require('../server');
const { run, queryOne } = require('../db/helpers');
const { SECRET } = require('../middleware/auth');

let server;
let baseUrl;

async function request(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function login(email, password = 'demo1234') {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.data;
}

describe('Maintenance Requests API', () => {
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

  it('includes active room_id in /auth/login and /auth/me for allocated students', async () => {
    const auth = await login('student@hostel.edu');
    assert.equal(auth.user.student.id, 1);
    assert.equal(auth.user.student.room_id, 241);

    const me = await request('/api/auth/me', { token: auth.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.student.room_id, 241);
  });

  it('submits a valid maintenance request deriving student_id and room_id from JWT and active allocation', async () => {
    const auth = await login('student@hostel.edu');
    const res = await request('/api/maintenance', {
      method: 'POST',
      token: auth.token,
      body: {
        category: 'Cleaning',
        description: 'Clean the corridor',
      },
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.room_id, 241);
    assert.ok(res.data.id > 0);

    const created = queryOne('SELECT * FROM maintenance_requests WHERE id = ?', [res.data.id]);
    assert.equal(created.student_id, 1);
    assert.equal(created.room_id, 241);
    assert.equal(created.category, 'Cleaning');
    assert.equal(created.description, 'Clean the corridor');
  });

  it('allows a valid request when matching room_id is provided', async () => {
    const auth = await login('student@hostel.edu');
    const res = await request('/api/maintenance', {
      method: 'POST',
      token: auth.token,
      body: {
        room_id: 241,
        category: 'Electrical',
        description: 'Tube light flickering',
        priority: 'High',
      },
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.room_id, 241);
  });

  it('rejects attempts to submit a request for another student\'s room', async () => {
    const auth = await login('student@hostel.edu');
    // Student 2 is allocated to room 301; student 1 is allocated to room 241
    const res = await request('/api/maintenance', {
      method: 'POST',
      token: auth.token,
      body: {
        room_id: 301,
        category: 'Plumbing',
        description: 'Tap leaking',
      },
    });

    assert.equal(res.status, 403);
    assert.match(res.data.error, /allocated room/i);
  });

  it('rejects attempts to spoof another student_id', async () => {
    const auth = await login('student@hostel.edu');
    const res = await request('/api/maintenance', {
      method: 'POST',
      token: auth.token,
      body: {
        student_id: 2,
        category: 'Cleaning',
        description: 'Spoofed request',
      },
    });

    assert.equal(res.status, 403);
    assert.match(res.data.error, /another student/i);
  });

  it('returns a clear validation error when student has no active room allocation', async () => {
    const userRes = run(
      "INSERT INTO users (name, email, password, role) VALUES ('Unallocated Student', 'unalloc@hostel.edu', 'hash', 'student')"
    );
    run(
      "INSERT INTO students (user_id, reg_no, department, year) VALUES (?, '231079999', 'Computer Science', 2)",
      [userRes.lastInsertRowid]
    );
    const token = jwt.sign(
      { id: userRes.lastInsertRowid, email: 'unalloc@hostel.edu', role: 'student', name: 'Unallocated Student' },
      SECRET,
      { expiresIn: '1h' }
    );

    const res = await request('/api/maintenance', {
      method: 'POST',
      token,
      body: {
        category: 'Cleaning',
        description: 'Need cleaning',
      },
    });

    assert.equal(res.status, 400);
    assert.match(res.data.error, /no active room allocation/i);
  });

  it('rejects invalid users (unauthenticated, invalid token, non-student role, missing student profile)', async () => {
    const unauth = await request('/api/maintenance', {
      method: 'POST',
      body: { category: 'Cleaning', description: 'Test' },
    });
    assert.equal(unauth.status, 401);

    const badToken = await request('/api/maintenance', {
      method: 'POST',
      token: 'invalid.jwt.token',
      body: { category: 'Cleaning', description: 'Test' },
    });
    assert.equal(badToken.status, 401);

    const warden = await login('warden@hostel.edu');
    const nonStudent = await request('/api/maintenance', {
      method: 'POST',
      token: warden.token,
      body: { category: 'Cleaning', description: 'Test' },
    });
    assert.equal(nonStudent.status, 403);

    const orphanStudentToken = jwt.sign(
      { id: 999999, email: 'ghost@hostel.edu', role: 'student', name: 'Ghost' },
      SECRET,
      { expiresIn: '1h' }
    );
    const missingProfile = await request('/api/maintenance', {
      method: 'POST',
      token: orphanStudentToken,
      body: { category: 'Cleaning', description: 'Test' },
    });
    assert.ok([401, 404].includes(missingProfile.status));
  });

  it('continues to support listing and updating existing maintenance requests', async () => {
    const studentAuth = await login('student@hostel.edu');
    const listRes = await request('/api/maintenance', { token: studentAuth.token });
    assert.equal(listRes.status, 200);
    assert.ok(Array.isArray(listRes.data));
    assert.ok(listRes.data.length >= 1);
    assert.ok(listRes.data.every(r => r.student_id === 1));

    const wardenAuth = await login('warden@hostel.edu');
    const updateRes = await request('/api/maintenance/1', {
      method: 'PUT',
      token: wardenAuth.token,
      body: { status: 'Resolved', resolution_note: 'Fixed fan capacitor' },
    });
    assert.equal(updateRes.status, 200);
  });
});
