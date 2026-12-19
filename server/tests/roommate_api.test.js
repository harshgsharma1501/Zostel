process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, initDb } = require('../server');
const { run, queryOne, queryAll } = require('../db/helpers');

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
  assert.equal(res.status, 200);
  return res.data.token;
}

describe('Phase 2 (Roommate): DB Migration, RBAC, Preferences, Preview, Commit & Rollback', () => {
  let wardenToken;
  let adminToken;
  let s1Token;
  let s2Token;
  let s3Token;

  before(async () => {
    await initDb();
    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    wardenToken = await login('warden@hostel.edu');
    adminToken = await login('admin@hostel.edu');
    s1Token = await login('student@hostel.edu');
    s2Token = await login('student2@hostel.edu');

    // Create two unallocated male students (11, 12) for live matching run tests
    const bcrypt = require('bcryptjs');
    const hash = bcrypt.hashSync('demo1234', 10);
    const u11 = run("INSERT INTO users (name, email, password, role, is_active, email_verified) VALUES ('Rohan Kale', 'rohan.k@ce.vjti.ac.in', ?, 'student', 1, 1)", [hash]);
    run("INSERT INTO students (user_id, reg_no, department, year, gender) VALUES (?, '231090011', 'Computer Science', 2, 'Male')", [u11.lastInsertRowid]);
    const u12 = run("INSERT INTO users (name, email, password, role, is_active, email_verified) VALUES ('Siddharth Joshi', 'sid.j@ce.vjti.ac.in', ?, 'student', 1, 1)", [hash]);
    run("INSERT INTO students (user_id, reg_no, department, year, gender) VALUES (?, '231090012', 'Computer Science', 2, 'Male')", [u12.lastInsertRowid]);

    s3Token = await login('rohan.k@ce.vjti.ac.in');
  });

  after(async () => {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('validates preferences, computes completeness, enforces dates, and supports consent withdrawal', async () => {
    // Invalid bedtime -> 400
    const badTime = await request('/api/roommate/preferences', {
      method: 'PUT',
      token: s1Token,
      body: { answers: { bedtime: '99:99' }, consent_given: true },
    });
    assert.equal(badTime.status, 400);

    // Save preferences for student 1 and student 2
    const sampleAnswers = {
      bedtime: '23:30',
      wakeTime: '07:30',
      cleanliness: 4,
      primaryGoal: 'placements',
      studyLocation: 'room',
      silenceNeeded: 4,
      noiseTolerance: 3,
      extroversion: 3,
      guestFrequency: 2,
      interests: ['coding', 'cricket'],
      acPreference: 3,
      sharingBelongings: 3,
      accessibilityNeeds: true,
      accessibilityNote: 'Ground floor preferred',
    };

    const ok1 = await request('/api/roommate/preferences', {
      method: 'PUT',
      token: s1Token,
      body: { answers: sampleAnswers, importance: { sleep: 3 }, consent_given: true },
    });
    assert.equal(ok1.status, 200);
    assert.equal(ok1.data.completeness, 1);

    const ok2 = await request('/api/roommate/preferences', {
      method: 'PUT',
      token: s2Token,
      body: { answers: { ...sampleAnswers, bedtime: '00:00' }, consent_given: true },
    });
    assert.equal(ok2.status, 200);

    // /my-matches returns student-safe data only (no raw answers or accessibilityNote)
    const matches = await request('/api/roommate/my-matches', { token: s1Token });
    assert.equal(matches.status, 200);
    assert.ok(matches.data.matches.length >= 1);
    const m0 = matches.data.matches[0];
    assert.ok(m0.first_name);
    assert.equal('answers' in m0, false);
    assert.equal(JSON.stringify(matches.data).includes('Ground floor'), false);

    // Consent withdrawal deletes preferences and blocks /my-matches
    const del = await request('/api/roommate/preferences', { method: 'DELETE', token: s3Token });
    assert.equal(del.status, 200);
    const denied = await request('/api/roommate/my-matches', { token: s3Token });
    assert.equal(denied.status, 403);
  });

  it('enforces admin config weight validation and questionnaire open/close dates', async () => {
    // Student cannot access admin config
    assert.equal((await request('/api/roommate/config', { token: s1Token })).status, 403);

    // Invalid weights sum -> 400
    const badWeights = await request('/api/roommate/config', {
      method: 'PUT',
      token: adminToken,
      body: { weights: { sleep: 0.9, cleanliness: 0.9 } },
    });
    assert.equal(badWeights.status, 400);

    // Valid weights within ±0.001 tolerance -> 200
    const okWeights = await request('/api/roommate/config', {
      method: 'PUT',
      token: adminToken,
      body: {
        weights: {
          sleep: 0.1804, cleanliness: 0.14, goal: 0.14, study: 0.12,
          noiseLight: 0.10, social: 0.10, interests: 0.08, lifestyle: 0.08, branchYear: 0.06,
        },
        questionnaire_close_at: '2020-01-01T00:00:00Z',
      },
    });
    assert.equal(okWeights.status, 200);

    // Closed questionnaire -> 403
    const closed = await request('/api/roommate/preferences', {
      method: 'PUT',
      token: s3Token,
      body: { answers: { cleanliness: 3 }, consent_given: true },
    });
    assert.equal(closed.status, 403);

    // Re-open questionnaire
    await request('/api/roommate/config', {
      method: 'PUT',
      token: adminToken,
      body: { questionnaire_close_at: null },
    });
  });

  it('supports preview, staleness detection, transactional commit with M9 notifications, and rollback', async () => {
    const s12Token = await login('sid.j@ce.vjti.ac.in');
    const ans = {
      bedtime: '23:00', wakeTime: '07:00', cleanliness: 4, primaryGoal: 'placements',
      studyLocation: 'room', silenceNeeded: 4, noiseTolerance: 3, extroversion: 3,
      guestFrequency: 2, interests: ['coding'], acPreference: 3, sharingBelongings: 3,
    };

    await request('/api/roommate/preferences', { method: 'PUT', token: s3Token, body: { answers: ans, consent_given: true } });
    await request('/api/roommate/preferences', { method: 'PUT', token: s12Token, body: { answers: ans, consent_given: true } });

    // Generate preview for Block C (id 3, Boys)
    const preview = await request('/api/roommate/runs', {
      method: 'POST',
      token: wardenToken,
      body: { hostel_id: 3, seed: 42 },
    });
    assert.equal(preview.status, 201);
    assert.equal(preview.data.status, 'preview');
    assert.ok(preview.data.assignments.length >= 1);

    const runId = preview.data.run_id;

    // Modify s3 preference -> preview becomes stale -> commit returns 409
    await request('/api/roommate/preferences', {
      method: 'PUT',
      token: s3Token,
      body: { answers: { ...ans, cleanliness: 5 }, consent_given: true },
    });
    const staleCommit = await request(`/api/roommate/runs/${runId}/commit`, {
      method: 'POST',
      token: wardenToken,
    });
    assert.equal(staleCommit.status, 409);

    // Fresh preview -> commit succeeds -> writes room_allocations, notifications, audit_log, reports distribution
    const preview2 = await request('/api/roommate/runs', {
      method: 'POST',
      token: wardenToken,
      body: { hostel_id: 3, seed: 42 },
    });
    assert.equal(preview2.status, 201);
    const run2Id = preview2.data.run_id;

    const commit = await request(`/api/roommate/runs/${run2Id}/commit`, {
      method: 'POST',
      token: wardenToken,
    });
    assert.equal(commit.status, 200);
    assert.ok(commit.data.notifications_sent >= 2);

    const auditCommit = queryOne("SELECT * FROM audit_log WHERE action = 'COMMIT_MATCH_RUN' AND entity_id = ?", [run2Id]);
    assert.ok(auditCommit);

    // Reports endpoint includes match_score_distribution
    const reports = await request('/api/reports', { token: wardenToken });
    assert.equal(reports.status, 200);
    assert.ok(Array.isArray(reports.data.match_score_distribution));
    assert.equal(reports.data.match_score_distribution.length, 4);

    // Rollback restores room statuses and vacates allocations
    const rollback = await request(`/api/roommate/runs/${run2Id}/rollback`, {
      method: 'POST',
      token: wardenToken,
    });
    assert.equal(rollback.status, 200);

    const rolledRow = queryOne('SELECT status FROM match_runs WHERE id = ?', [run2Id]);
    assert.equal(rolledRow.status, 'rolled_back');
  });
});
