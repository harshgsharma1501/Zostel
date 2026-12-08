process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const initSqlJs = require('sql.js');
const { app, initDb } = require('../server');
const { run, queryOne } = require('../db/helpers');
const { backupDatabase, migrateUp, migrateDown, validateIntegrity } = require('../db/migrate');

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

async function login(email, password = 'demo1234') {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(res.status, 200);
  return res.data;
}

describe('Phase 2: Database Foundation, Transactions, Validation & Migrations', () => {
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

  it('enforces database foreign key and unique active allocation constraints', () => {
    assert.throws(() => {
      run('INSERT INTO students (user_id, reg_no, department, year) VALUES (999999, ?, ?, ?)', [
        'BADREG1',
        'CS',
        2,
      ]);
    }, /FOREIGN KEY constraint failed/);

    // Student 1 already has an Active allocation in room 241
    assert.throws(() => {
      run("INSERT INTO room_allocations (student_id, room_id, academic_year, status) VALUES (1, 242, '2025-26', 'Active')");
    }, /UNIQUE constraint failed/);
  });

  it('enforces room capacity rules and transactional allocation in POST /api/rooms/allocate', async () => {
    const warden = await login('warden@hostel.edu');

    // Nonexistent room -> 404
    const missingRoom = await request('/api/rooms/allocate', {
      method: 'POST',
      token: warden.token,
      body: { student_id: 1, room_id: 999999 },
    });
    assert.equal(missingRoom.status, 404);

    // Invalid body -> 400 validation error
    const invalidBody = await request('/api/rooms/allocate', {
      method: 'POST',
      token: warden.token,
      body: { student_id: 'abc' },
    });
    assert.equal(invalidBody.status, 400);
    assert.equal(invalidBody.data.code, 'BAD_REQUEST');

    // Create a Single room (capacity 1), allocate student 1, then verify student 2 is rejected
    const r = run(
      "INSERT INTO rooms (hostel_id, room_number, floor, type, capacity, status) VALUES (1, 'TEST-101', 1, 'Single', 1, 'Available')"
    );
    const alloc1 = await request('/api/rooms/allocate', {
      method: 'POST',
      token: warden.token,
      body: { student_id: 1, room_id: r.lastInsertRowid },
    });
    assert.equal(alloc1.status, 201);
    assert.equal(alloc1.data.room_status, 'Occupied');

    const alloc2 = await request('/api/rooms/allocate', {
      method: 'POST',
      token: warden.token,
      body: { student_id: 2, room_id: r.lastInsertRowid },
    });
    assert.equal(alloc2.status, 400);
    assert.match(alloc2.data.error, /full capacity/i);
  });

  it('supports complaints CRUD workflow with validation and role checks', async () => {
    const student = await login('student@hostel.edu');
    const warden = await login('warden@hostel.edu');

    // Invalid category -> 400
    const bad = await request('/api/complaints', {
      method: 'POST',
      token: student.token,
      body: { category: 'InvalidCat', subject: 'Test', description: 'Test' },
    });
    assert.equal(bad.status, 400);

    // Valid complaint
    const created = await request('/api/complaints', {
      method: 'POST',
      token: student.token,
      body: { category: 'Mess', subject: 'Food quality', description: 'Dinner was cold' },
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.id > 0);

    // Student can list their own complaints
    const list = await request('/api/complaints', { token: student.token });
    assert.equal(list.status, 200);
    assert.ok(list.data.some(c => c.id === created.data.id));

    // Warden can update complaint status
    const updated = await request(`/api/complaints/${created.data.id}`, {
      method: 'PUT',
      token: warden.token,
      body: { status: 'Resolved', resolution_note: 'Addressed with mess contractor' },
    });
    assert.equal(updated.status, 200);

    const row = queryOne('SELECT status, handled_by FROM complaints WHERE id = ?', [created.data.id]);
    assert.equal(row.status, 'Resolved');
    assert.ok(row.handled_by > 0);
  });

  it('returns 404 JSON for unknown API routes', async () => {
    const res = await request('/api/nonexistent-endpoint');
    assert.equal(res.status, 404);
    assert.equal(res.data.code, 'NOT_FOUND');
  });

  it('supports safe backup, migration up, integrity check, and rollback', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zostel-mig-'));
    const tmpDb = path.join(tmpDir, 'test.db');
    fs.writeFileSync(tmpDb, 'dummy');
    const backupPath = backupDatabase(tmpDb);
    assert.ok(backupPath && fs.existsSync(backupPath));

    const SQL = await initSqlJs();
    const db = new SQL.Database();
    db.run(`
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL);
      CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id));
      CREATE TABLE rooms (id INTEGER PRIMARY KEY AUTOINCREMENT, capacity INTEGER NOT NULL DEFAULT 2);
      CREATE TABLE room_allocations (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL REFERENCES students(id), room_id INTEGER NOT NULL REFERENCES rooms(id), status TEXT NOT NULL DEFAULT 'Active');
    `);

    const up = migrateUp(db);
    assert.equal(up.status, 'migrated');
    assert.equal(validateIntegrity(db), true);

    // Idempotent second run
    const up2 = migrateUp(db);
    assert.equal(up2.status, 'already_applied');

    // Rollback
    const down = migrateDown(db);
    assert.equal(down.status, 'rolled_back');

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
