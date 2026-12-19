const express = require('express');
const { queryAll, queryOne, run, transaction } = require('../db/helpers');
const { authenticate, authorize, csrfProtect } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { logAudit } = require('../utils/audit');
const { createRateLimiter } = require('../utils/rateLimiter');
const { BadRequestError, ForbiddenError, NotFoundError, ConflictError } = require('../utils/errors');
const {
  GOALS,
  DEFAULT_WEIGHTS,
  DEFAULT_GOAL_MATRIX,
  DEFAULT_CONFIG,
  normalizeWeights,
  parseTimeMinutes,
  computePairScore,
  computeRoomScore,
  explainPair,
  explainRoom,
  optimizeHostelAssignment,
  computeMatchFingerprint,
} = require('../services/matching');

const router = express.Router();
router.use(authenticate, csrfProtect);

const myMatchesLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many match preview requests. Please try again shortly.',
});

const ANSWER_DIMENSIONS = [
  'bedtime',
  'wakeTime',
  'cleanliness',
  'primaryGoal',
  'studyLocation',
  'silenceNeeded',
  'noiseTolerance',
  'extroversion',
  'guestFrequency',
  'interests',
  'acPreference',
  'sharingBelongings',
];

function getMatchingConfigRow() {
  const row = queryOne('SELECT * FROM matching_config WHERE id = 1');
  if (!row) {
    return {
      weights: { ...DEFAULT_WEIGHTS },
      thresholds: {
        yearPolicy: DEFAULT_CONFIG.yearPolicy,
        conflictPenalty: DEFAULT_CONFIG.conflictPenalty,
        conflictSimThreshold: DEFAULT_CONFIG.conflictSimThreshold,
        minCompleteness: DEFAULT_CONFIG.minCompleteness,
        poorMatchThreshold: DEFAULT_CONFIG.poorMatchThreshold,
        rollbackWindowHours: 24,
      },
      goalMatrix: DEFAULT_GOAL_MATRIX,
      questionnaire_open_at: null,
      questionnaire_close_at: null,
    };
  }
  return {
    weights: JSON.parse(row.weights_json),
    thresholds: JSON.parse(row.thresholds_json),
    goalMatrix: JSON.parse(row.goal_matrix_json),
    questionnaire_open_at: row.questionnaire_open_at,
    questionnaire_close_at: row.questionnaire_close_at,
  };
}

function getEngineConfig(cfgRow) {
  return {
    weights: cfgRow.weights,
    goalMatrix: cfgRow.goalMatrix,
    ...cfgRow.thresholds,
  };
}

function validateAnswersAndComputeCompleteness(answers = {}, importance = {}) {
  const cleanAnswers = {};
  if (answers.bedtime !== undefined && answers.bedtime !== null && answers.bedtime !== '') {
    if (parseTimeMinutes(answers.bedtime) === null) throw new BadRequestError('bedtime must be in HH:MM format');
    cleanAnswers.bedtime = answers.bedtime.trim();
  }
  if (answers.wakeTime !== undefined && answers.wakeTime !== null && answers.wakeTime !== '') {
    if (parseTimeMinutes(answers.wakeTime) === null) throw new BadRequestError('wakeTime must be in HH:MM format');
    cleanAnswers.wakeTime = answers.wakeTime.trim();
  }
  for (const ordField of ['cleanliness', 'silenceNeeded', 'noiseTolerance', 'extroversion', 'guestFrequency', 'acPreference', 'phoneCallHabits', 'sharingBelongings']) {
    if (answers[ordField] !== undefined && answers[ordField] !== null && answers[ordField] !== '') {
      const n = Number(answers[ordField]);
      if (!Number.isFinite(n) || n < 1 || n > 5) throw new BadRequestError(`${ordField} must be between 1 and 5`);
      cleanAnswers[ordField] = Math.round(n);
    }
  }
  if (answers.primaryGoal !== undefined && answers.primaryGoal !== null && answers.primaryGoal !== '') {
    if (!GOALS.includes(answers.primaryGoal)) throw new BadRequestError(`primaryGoal must be one of: ${GOALS.join(', ')}`);
    cleanAnswers.primaryGoal = answers.primaryGoal;
  }
  if (answers.studyLocation !== undefined && answers.studyLocation !== null && answers.studyLocation !== '') {
    if (!['room', 'library', 'both'].includes(answers.studyLocation)) throw new BadRequestError('Invalid studyLocation');
    cleanAnswers.studyLocation = answers.studyLocation;
  }
  if (answers.studyAudio !== undefined && answers.studyAudio !== null && answers.studyAudio !== '') {
    if (!['silence', 'headphones', 'speakers'].includes(answers.studyAudio)) throw new BadRequestError('Invalid studyAudio');
    cleanAnswers.studyAudio = answers.studyAudio;
  }
  for (const boolField of [
    'lateNightStudy', 'lightSleeper', 'earlyGym', 'gaming',
    'doesSmoking', 'forbidsSmoking', 'doesAlcohol', 'forbidsAlcohol',
    'doesNonVeg', 'forbidsNonVeg', 'hasPets', 'forbidsPets',
    'needsLightsOn', 'forbidsLightsOn', 'accessibilityNeeds',
  ]) {
    if (answers[boolField] !== undefined) {
      cleanAnswers[boolField] = Boolean(answers[boolField]);
    }
  }
  if (typeof answers.accessibilityNote === 'string' && answers.accessibilityNote.trim()) {
    cleanAnswers.accessibilityNote = answers.accessibilityNote.trim().slice(0, 200);
  }
  if (Array.isArray(answers.interests)) {
    cleanAnswers.interests = answers.interests.map(x => String(x).trim()).filter(Boolean).slice(0, 15);
  }
  if (Array.isArray(answers.languages)) {
    cleanAnswers.languages = answers.languages.map(x => String(x).trim()).filter(Boolean).slice(0, 10);
  }

  const cleanImp = {};
  for (const dim of Object.keys(DEFAULT_WEIGHTS)) {
    const v = Number(importance[dim]);
    cleanImp[dim] = Number.isFinite(v) && v >= 1 && v <= 3 ? Math.round(v) : 2;
  }

  let answeredCount = 0;
  for (const f of ANSWER_DIMENSIONS) {
    const v = cleanAnswers[f];
    if (v !== undefined && v !== null && (!Array.isArray(v) || v.length > 0)) answeredCount++;
  }
  const completeness = Math.round((answeredCount / ANSWER_DIMENSIONS.length) * 100) / 100;
  return { cleanAnswers, cleanImp, completeness };
}

function loadPoolStudents({ hostelType, includeAllStudents = false }) {
  let genderFilter = '';
  const params = [];
  if (hostelType === 'Boys') {
    genderFilter = "AND (s.gender = 'Male' OR s.gender IS NULL OR s.gender = 'Other')";
  } else if (hostelType === 'Girls') {
    genderFilter = "AND (s.gender = 'Female' OR s.gender IS NULL OR s.gender = 'Other')";
  }

  const rows = queryAll(
    `SELECT s.id, s.user_id, s.reg_no, s.department, s.year, s.gender, s.created_at,
            u.name, sp.answers_json, sp.importance_json, sp.completeness, sp.consent_given
     FROM students s
     JOIN users u ON s.user_id = u.id
     LEFT JOIN student_preferences sp ON s.id = sp.student_id
     WHERE u.is_active = 1 ${genderFilter}
     ORDER BY s.id`,
    params
  );

  return rows
    .filter(r => includeAllStudents || (r.consent_given === 1 && r.answers_json))
    .map(r => ({
      id: r.id,
      user_id: r.user_id,
      name: r.name,
      reg_no: r.reg_no,
      department: r.department,
      year: r.year,
      gender: r.gender,
      created_at: r.created_at,
      answers: r.answers_json ? JSON.parse(r.answers_json) : {},
      importance: r.importance_json ? JSON.parse(r.importance_json) : {},
      completeness: r.answers_json ? (r.completeness ?? 0) : 0,
      consent_given: r.consent_given === 1,
    }));
}

// ─── Student Preferences, Requests, Blocks & My Matches ───────
router.get('/preferences', authorize('student'), (req, res, next) => {
  try {
    const student = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    if (!student) throw new NotFoundError('Student profile not found');

    const pref = queryOne('SELECT * FROM student_preferences WHERE student_id = ?', [student.id]);
    const cfg = getMatchingConfigRow();
    const requests = queryAll(
      `SELECT rr.id, rr.target_id, rr.status, rr.created_at, u.name as target_name, s.reg_no as target_reg_no
       FROM roommate_requests rr
       JOIN students s ON rr.target_id = s.id
       JOIN users u ON s.user_id = u.id
       WHERE rr.requester_id = ? AND rr.status != 'Cancelled'`,
      [student.id]
    );
    const blocks = queryAll(
      `SELECT rb.id, rb.blocked_id, rb.created_at, u.name as blocked_name, s.reg_no as blocked_reg_no
       FROM roommate_blocks rb
       JOIN students s ON rb.blocked_id = s.id
       JOIN users u ON s.user_id = u.id
       WHERE rb.blocker_id = ?`,
      [student.id]
    );

    res.json({
      answers: pref ? JSON.parse(pref.answers_json) : {},
      importance: pref ? JSON.parse(pref.importance_json) : {},
      completeness: pref ? pref.completeness : 0,
      consent_given: pref ? pref.consent_given === 1 : false,
      consent_at: pref?.consent_at || null,
      updated_at: pref?.updated_at || null,
      questionnaire_open_at: cfg.questionnaire_open_at,
      questionnaire_close_at: cfg.questionnaire_close_at,
      requests,
      blocks,
    });
  } catch (e) {
    next(e);
  }
});

router.put('/preferences', authorize('student'), (req, res, next) => {
  try {
    const student = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    if (!student) throw new NotFoundError('Student profile not found');

    const cfg = getMatchingConfigRow();
    const now = Date.now();
    if (cfg.questionnaire_open_at && now < Date.parse(cfg.questionnaire_open_at)) {
      throw new ForbiddenError('Roommate questionnaire is not open yet');
    }
    if (cfg.questionnaire_close_at && now > Date.parse(cfg.questionnaire_close_at)) {
      throw new ForbiddenError('Roommate questionnaire submission deadline has passed');
    }

    const { answers = {}, importance = {}, consent_given = false } = req.body || {};
    const { cleanAnswers, cleanImp, completeness } = validateAnswersAndComputeCompleteness(answers, importance);

    const consentInt = consent_given ? 1 : 0;
    run(
      `INSERT INTO student_preferences (student_id, answers_json, importance_json, completeness, consent_given, consent_at, updated_at)
       VALUES (?, ?, ?, ?, ?, CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP ELSE NULL END, CURRENT_TIMESTAMP)
       ON CONFLICT(student_id) DO UPDATE SET
         answers_json = excluded.answers_json,
         importance_json = excluded.importance_json,
         completeness = excluded.completeness,
         consent_given = excluded.consent_given,
         consent_at = CASE WHEN excluded.consent_given = 1 THEN COALESCE(student_preferences.consent_at, CURRENT_TIMESTAMP) ELSE NULL END,
         updated_at = CURRENT_TIMESTAMP`,
      [student.id, JSON.stringify(cleanAnswers), JSON.stringify(cleanImp), completeness, consentInt, consentInt]
    );

    res.json({ message: 'Preferences saved', completeness, consent_given: Boolean(consentInt) });
  } catch (e) {
    next(e);
  }
});

router.delete('/preferences', authorize('student'), (req, res, next) => {
  try {
    const student = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    if (!student) throw new NotFoundError('Student profile not found');

    transaction(() => {
      run('DELETE FROM student_preferences WHERE student_id = ?', [student.id]);
      run("UPDATE roommate_requests SET status = 'Cancelled' WHERE requester_id = ? OR target_id = ?", [student.id, student.id]);
      // Remove student from any pending preview runs
      const previewResults = queryAll(
        `SELECT mr.id, mr.student_ids_json
         FROM match_results mr
         JOIN match_runs r ON mr.run_id = r.id
         WHERE r.status = 'preview'`
      );
      for (const row of previewResults) {
        const ids = JSON.parse(row.student_ids_json);
        if (ids.includes(student.id)) {
          const filtered = ids.filter(id => id !== student.id);
          run('UPDATE match_results SET student_ids_json = ? WHERE id = ?', [JSON.stringify(filtered), row.id]);
        }
      }
    });

    logAudit({
      userId: req.user.id,
      action: 'WITHDRAW_PREFERENCES',
      entity: 'student_preferences',
      entityId: student.id,
      ipAddress: req.ip,
    });

    res.json({ message: 'Your roommate preferences and consent have been deleted.' });
  } catch (e) {
    next(e);
  }
});

router.post(
  '/requests',
  authorize('student'),
  validateBody({ target_reg_no: { type: 'string' }, target_id: { type: 'number', min: 1 } }),
  (req, res, next) => {
    try {
      const me = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
      if (!me) throw new NotFoundError('Student profile not found');

      let target = null;
      if (req.body.target_id) {
        target = queryOne('SELECT s.id FROM students s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND u.is_active = 1', [req.body.target_id]);
      } else if (req.body.target_reg_no) {
        target = queryOne('SELECT s.id FROM students s JOIN users u ON s.user_id = u.id WHERE s.reg_no = ? AND u.is_active = 1', [req.body.target_reg_no.trim()]);
      }
      if (!target) throw new NotFoundError('Target student not found');
      if (target.id === me.id) throw new BadRequestError('Cannot send a roommate request to yourself');

      run(
        `INSERT INTO roommate_requests (requester_id, target_id, status)
         VALUES (?, ?, 'Pending')
         ON CONFLICT(requester_id, target_id) DO UPDATE SET status = 'Pending'`,
        [me.id, target.id]
      );
      res.status(201).json({ message: 'Roommate request saved', target_id: target.id });
    } catch (e) {
      next(e);
    }
  }
);

router.delete('/requests/:targetId', authorize('student'), (req, res, next) => {
  try {
    const me = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    if (!me) throw new NotFoundError('Student profile not found');
    run("UPDATE roommate_requests SET status = 'Cancelled' WHERE requester_id = ? AND target_id = ?", [me.id, +req.params.targetId]);
    res.json({ message: 'Request cancelled' });
  } catch (e) {
    next(e);
  }
});

router.post(
  '/blocks',
  authorize('student'),
  validateBody({ blocked_reg_no: { type: 'string' }, blocked_id: { type: 'number', min: 1 } }),
  (req, res, next) => {
    try {
      const me = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
      if (!me) throw new NotFoundError('Student profile not found');

      let target = null;
      if (req.body.blocked_id) {
        target = queryOne('SELECT id FROM students WHERE id = ?', [req.body.blocked_id]);
      } else if (req.body.blocked_reg_no) {
        target = queryOne('SELECT id FROM students WHERE reg_no = ?', [req.body.blocked_reg_no.trim()]);
      }
      if (!target) throw new NotFoundError('Student not found');
      if (target.id === me.id) throw new BadRequestError('Cannot block yourself');

      run('INSERT OR IGNORE INTO roommate_blocks (blocker_id, blocked_id) VALUES (?, ?)', [me.id, target.id]);
      res.status(201).json({ message: 'Block added', blocked_id: target.id });
    } catch (e) {
      next(e);
    }
  }
);

router.delete('/blocks/:blockedId', authorize('student'), (req, res, next) => {
  try {
    const me = queryOne('SELECT id FROM students WHERE user_id = ?', [req.user.id]);
    if (!me) throw new NotFoundError('Student profile not found');
    run('DELETE FROM roommate_blocks WHERE blocker_id = ? AND blocked_id = ?', [me.id, +req.params.blockedId]);
    res.json({ message: 'Block removed' });
  } catch (e) {
    next(e);
  }
});

router.get('/my-matches', authorize('student'), myMatchesLimiter, (req, res, next) => {
  try {
    const meRow = queryOne(
      `SELECT s.id, s.department, s.year, s.gender, s.created_at, u.name,
              sp.answers_json, sp.importance_json, sp.completeness, sp.consent_given
       FROM students s
       JOIN users u ON s.user_id = u.id
       LEFT JOIN student_preferences sp ON s.id = sp.student_id
       WHERE s.user_id = ?`,
      [req.user.id]
    );
    if (!meRow) throw new NotFoundError('Student profile not found');
    if (!meRow.consent_given || !meRow.answers_json) {
      throw new ForbiddenError('Please complete the questionnaire and give consent to view matches');
    }

    const me = {
      id: meRow.id,
      name: meRow.name,
      department: meRow.department,
      year: meRow.year,
      gender: meRow.gender,
      created_at: meRow.created_at,
      answers: JSON.parse(meRow.answers_json),
      importance: JSON.parse(meRow.importance_json),
      completeness: meRow.completeness ?? 1,
    };

    const cfg = getEngineConfig(getMatchingConfigRow());
    const blocks = queryAll('SELECT blocker_id, blocked_id FROM roommate_blocks');
    const candidates = loadPoolStudents({ hostelType: me.gender === 'Female' ? 'Girls' : 'Boys', includeAllStudents: false })
      .filter(c => c.id !== me.id && c.gender === me.gender);

    const matches = [];
    for (const c of candidates) {
      const scoreRes = computePairScore(me, c, { blocks, config: cfg });
      if (!scoreRes.eligible) continue;
      const exp = explainPair(me, c, scoreRes);
      // Privacy: first name, branch/year, %, reasons/conflicts only (never raw answers or warden flags)
      matches.push({
        student_id: c.id,
        first_name: (c.name || '').split(' ')[0],
        department: c.department,
        year: c.year,
        score: exp.score,
        reasons: exp.reasons,
        conflicts: exp.conflicts,
      });
    }

    matches.sort((a, b) => b.score - a.score);
    res.json({ matches: matches.slice(0, 5) });
  } catch (e) {
    next(e);
  }
});

// ─── Warden & Admin: Runs, Preview, Override, Commit, Rollback, Pins ───
function buildHostelSnapshot(hostelId, cfg) {
  const hostel = queryOne('SELECT * FROM hostels WHERE id = ?', [hostelId]);
  if (!hostel) throw new NotFoundError('Hostel not found');

  const rooms = queryAll(
    `SELECT r.*,
      (SELECT COUNT(*) FROM room_allocations ra WHERE ra.room_id = r.id AND ra.status = 'Active') as current_occupants
     FROM rooms r WHERE r.hostel_id = ? ORDER BY r.floor, r.room_number`,
    [hostelId]
  );

  const allStudents = loadPoolStudents({ hostelType: hostel.type, includeAllStudents: true });
  const activeAllocs = queryAll(
    `SELECT ra.student_id, ra.room_id
     FROM room_allocations ra
     JOIN rooms r ON ra.room_id = r.id
     WHERE r.hostel_id = ? AND ra.status = 'Active'`,
    [hostelId]
  );
  const allActiveAllocatedIds = new Set(
    queryAll("SELECT student_id FROM room_allocations WHERE status = 'Active'").map(r => r.student_id)
  );

  const studentById = new Map(allStudents.map(s => [s.id, s]));
  const preOccupiedByRoom = new Map();
  for (const al of activeAllocs) {
    const stu = studentById.get(al.student_id);
    if (!stu) continue;
    if (!preOccupiedByRoom.has(al.room_id)) preOccupiedByRoom.set(al.room_id, []);
    preOccupiedByRoom.get(al.room_id).push(stu);
  }

  // Only include unallocated students (with consent) or students already in this hostel's pre-occupied rooms
  const poolStudents = allStudents.filter(s => {
    const inThisHostel = activeAllocs.some(a => a.student_id === s.id);
    if (inThisHostel) return true;
    if (allActiveAllocatedIds.has(s.id)) return false;
    return s.consent_given;
  });

  const requests = queryAll("SELECT requester_id, target_id, status FROM roommate_requests WHERE status != 'Cancelled'");
  const blocks = queryAll('SELECT blocker_id, blocked_id FROM roommate_blocks');
  const pins = queryAll('SELECT student_id, room_id FROM roommate_pins');
  const discRows = queryAll(
    `SELECT student_id, severity FROM disciplinary_records
     WHERE status IN ('Open', 'Under Review', 'Action Taken')`
  );
  const disciplinaryByStudent = new Map();
  for (const d of discRows) disciplinaryByStudent.set(d.student_id, d.severity);

  const fingerprint = computeMatchFingerprint({
    students: poolStudents,
    rooms,
    requests,
    blocks,
    config: cfg,
  });

  return { hostel, rooms, poolStudents, preOccupiedByRoom, requests, blocks, pins, disciplinaryByStudent, fingerprint };
}

router.post(
  '/runs',
  authorize('warden', 'admin', 'sysadmin'),
  validateBody({ hostel_id: { required: true, type: 'number', min: 1 }, seed: { type: 'number' } }),
  (req, res, next) => {
    try {
      const { hostel_id, seed = 42 } = req.body;
      const cfg = getEngineConfig(getMatchingConfigRow());
      const snap = buildHostelSnapshot(hostel_id, cfg);

      const result = optimizeHostelAssignment({
        hostel: snap.hostel,
        rooms: snap.rooms,
        students: snap.poolStudents,
        preOccupiedByRoom: snap.preOccupiedByRoom,
        requests: snap.requests,
        blocks: snap.blocks,
        pins: snap.pins,
        disciplinaryByStudent: snap.disciplinaryByStudent,
        config: cfg,
        seed,
      });

      const runId = transaction(() => {
        const mr = run(
          `INSERT INTO match_runs (hostel_id, params_json, stats_json, fingerprint, created_by, status)
           VALUES (?, ?, ?, ?, ?, 'preview')`,
          [hostel_id, JSON.stringify({ hostel_id, seed }), JSON.stringify({ ...result.stats, unmatched: result.unmatched, manualReview: result.manualReview, warnings: result.warnings }), snap.fingerprint, req.user.id]
        );
        for (const a of result.assignments) {
          run(
            `INSERT INTO match_results (run_id, room_id, student_ids_json, room_score, explanation_json, warden_flags_json, is_pinned)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [mr.lastInsertRowid, a.room_id, JSON.stringify(a.student_ids), a.room_score, JSON.stringify(a.explanation), JSON.stringify(a.warden_flags), a.is_pinned ? 1 : 0]
          );
        }
        return mr.lastInsertRowid;
      });

      res.status(201).json({
        run_id: runId,
        status: 'preview',
        fingerprint: snap.fingerprint,
        ...result,
      });
    } catch (e) {
      next(e);
    }
  }
);

router.get('/runs', authorize('warden', 'admin', 'sysadmin'), (req, res) => {
  const rows = queryAll(
    `SELECT mr.*, h.name as hostel_name, u.name as created_by_name
     FROM match_runs mr
     LEFT JOIN hostels h ON mr.hostel_id = h.id
     JOIN users u ON mr.created_by = u.id
     ORDER BY mr.created_at DESC LIMIT 30`
  );
  res.json(rows.map(r => ({
    ...r,
    params: JSON.parse(r.params_json),
    stats: JSON.parse(r.stats_json),
  })));
});

router.get('/runs/:id', authorize('warden', 'admin', 'sysadmin'), (req, res, next) => {
  try {
    const runRow = queryOne('SELECT * FROM match_runs WHERE id = ?', [+req.params.id]);
    if (!runRow) throw new NotFoundError('Match run not found');

    const results = queryAll(
      `SELECT mres.*, r.room_number, r.capacity, r.type as room_type
       FROM match_results mres
       LEFT JOIN rooms r ON mres.room_id = r.id
       WHERE mres.run_id = ?`,
      [runRow.id]
    ).map(r => ({
      ...r,
      student_ids: JSON.parse(r.student_ids_json),
      explanation: JSON.parse(r.explanation_json),
      warden_flags: r.warden_flags_json ? JSON.parse(r.warden_flags_json) : [],
    }));

    res.json({
      ...runRow,
      params: JSON.parse(runRow.params_json),
      stats: JSON.parse(runRow.stats_json),
      results,
    });
  } catch (e) {
    next(e);
  }
});

router.put(
  '/runs/:id/override',
  authorize('warden', 'admin', 'sysadmin'),
  validateBody({ room_id: { required: true, type: 'number', min: 1 } }),
  (req, res, next) => {
    try {
      const runRow = queryOne('SELECT * FROM match_runs WHERE id = ?', [+req.params.id]);
      if (!runRow) throw new NotFoundError('Match run not found');
      if (runRow.status !== 'preview') throw new BadRequestError('Only preview runs can be overridden');

      const { room_id, student_ids = [] } = req.body;
      if (!Array.isArray(student_ids)) throw new BadRequestError('student_ids must be an array');

      const room = queryOne('SELECT * FROM rooms WHERE id = ?', [room_id]);
      if (!room) throw new NotFoundError('Room not found');
      if (student_ids.length > room.capacity) throw new BadRequestError('Exceeds room capacity');

      const cfg = getEngineConfig(getMatchingConfigRow());
      const allStudents = loadPoolStudents({ includeAllStudents: true });
      const stuMap = new Map(allStudents.map(s => [s.id, s]));
      const members = student_ids.map(id => stuMap.get(id)).filter(Boolean);
      const blocks = queryAll('SELECT blocker_id, blocked_id FROM roommate_blocks');

      const roomScoreRes = computeRoomScore(members, (a, b) => computePairScore(a, b, { blocks, config: cfg }));
      const explanation = explainRoom(members, roomScoreRes);

      const existingRes = queryOne('SELECT id FROM match_results WHERE run_id = ? AND room_id = ?', [runRow.id, room_id]);
      if (existingRes) {
        run(
          'UPDATE match_results SET student_ids_json = ?, room_score = ?, explanation_json = ?, is_manual_override = 1 WHERE id = ?',
          [JSON.stringify(student_ids), roomScoreRes.score, JSON.stringify(explanation), existingRes.id]
        );
      } else {
        run(
          `INSERT INTO match_results (run_id, room_id, student_ids_json, room_score, explanation_json, warden_flags_json, is_manual_override)
           VALUES (?, ?, ?, ?, ?, '[]', 1)`,
          [runRow.id, room_id, JSON.stringify(student_ids), roomScoreRes.score, JSON.stringify(explanation)]
        );
      }

      logAudit({
        userId: req.user.id,
        action: 'OVERRIDE_MATCH_RESULT',
        entity: 'match_runs',
        entityId: runRow.id,
        details: { room_id, student_ids },
        ipAddress: req.ip,
      });

      res.json({ message: 'Override saved', room_score: roomScoreRes.score, explanation });
    } catch (e) {
      next(e);
    }
  }
);

router.post('/runs/:id/commit', authorize('warden', 'admin', 'sysadmin'), (req, res, next) => {
  try {
    const runRow = queryOne('SELECT * FROM match_runs WHERE id = ?', [+req.params.id]);
    if (!runRow) throw new NotFoundError('Match run not found');
    if (runRow.status !== 'preview') throw new BadRequestError('Only preview runs can be committed');

    const cfg = getEngineConfig(getMatchingConfigRow());
    const snap = buildHostelSnapshot(runRow.hostel_id, cfg);
    if (snap.fingerprint !== runRow.fingerprint) {
      throw new ConflictError('Preview is stale because student preferences or room availability changed. Please generate a fresh preview.');
    }

    const results = queryAll('SELECT * FROM match_results WHERE run_id = ?', [runRow.id]);
    const academicYear = queryOne("SELECT value FROM admin_config WHERE key = 'academic_year'")?.value || '2025-26';
    const notificationsToSend = [];

    transaction(() => {
      for (const resRow of results) {
        if (!resRow.room_id) continue;
        const studentIds = JSON.parse(resRow.student_ids_json);
        if (!studentIds.length) continue;

        const room = queryOne('SELECT * FROM rooms WHERE id = ?', [resRow.room_id]);
        if (!room || room.status === 'Maintenance') {
          throw new ConflictError(`Room ${resRow.room_id} is unavailable or under maintenance`);
        }

        const existingAllocs = queryAll(
          "SELECT student_id FROM room_allocations WHERE room_id = ? AND status = 'Active'",
          [room.id]
        ).map(a => a.student_id);

        const newStudentIds = studentIds.filter(id => !existingAllocs.includes(id));
        if (existingAllocs.length + newStudentIds.length > room.capacity) {
          throw new ConflictError(`Room ${room.room_number} does not have enough free beds`);
        }

        const createdAllocIds = [];
        for (const sid of newStudentIds) {
          const alreadyActive = queryOne("SELECT id FROM room_allocations WHERE student_id = ? AND status = 'Active'", [sid]);
          if (alreadyActive) {
            throw new ConflictError(`Student ${sid} already has an active room allocation`);
          }
          const al = run(
            'INSERT INTO room_allocations (student_id, room_id, academic_year) VALUES (?, ?, ?)',
            [sid, room.id, academicYear]
          );
          createdAllocIds.push(al.lastInsertRowid);
        }

        const totalOccupants = existingAllocs.length + newStudentIds.length;
        const nextStatus = totalOccupants >= room.capacity ? 'Occupied' : totalOccupants > 0 ? 'Partial' : 'Available';
        run('UPDATE rooms SET status = ? WHERE id = ?', [nextStatus, room.id]);

        run(
          'UPDATE match_results SET created_allocation_ids_json = ?, prev_room_status = ? WHERE id = ?',
          [JSON.stringify(createdAllocIds), room.status, resRow.id]
        );

        const exp = JSON.parse(resRow.explanation_json);
        const reasonsText = exp.reasons?.length ? ` (${exp.reasons.join(', ')})` : '';
        for (const sid of newStudentIds) {
          const stuUser = queryOne('SELECT u.id, u.name FROM students s JOIN users u ON s.user_id = u.id WHERE s.id = ?', [sid]);
          const roommateNames = studentIds
            .filter(otherId => otherId !== sid)
            .map(otherId => queryOne('SELECT u.name FROM students s JOIN users u ON s.user_id = u.id WHERE s.id = ?', [otherId])?.name)
            .filter(Boolean);
          if (stuUser) {
            notificationsToSend.push({
              userId: stuUser.id,
              title: `Room ${room.room_number} Allocated`,
              message: roommateNames.length
                ? `You have been allocated to Room ${room.room_number} with ${roommateNames.join(', ')}${reasonsText}.`
                : `You have been allocated to Room ${room.room_number}.`,
            });
          }
        }
      }

      run("UPDATE match_runs SET status = 'committed', committed_at = datetime('now') WHERE id = ?", [runRow.id]);
    });

    for (const n of notificationsToSend) {
      run("INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, 'Announcement')", [n.userId, n.title, n.message]);
    }

    logAudit({
      userId: req.user.id,
      action: 'COMMIT_MATCH_RUN',
      entity: 'match_runs',
      entityId: runRow.id,
      details: { hostel_id: runRow.hostel_id, notifications_sent: notificationsToSend.length },
      ipAddress: req.ip,
    });

    res.json({ message: 'Match run committed and room allocations updated', notifications_sent: notificationsToSend.length });
  } catch (e) {
    next(e);
  }
});

router.post('/runs/:id/rollback', authorize('warden', 'admin', 'sysadmin'), (req, res, next) => {
  try {
    const runRow = queryOne('SELECT * FROM match_runs WHERE id = ?', [+req.params.id]);
    if (!runRow) throw new NotFoundError('Match run not found');
    if (runRow.status !== 'committed') throw new BadRequestError('Only committed runs can be rolled back');

    const cfg = getMatchingConfigRow();
    const windowHours = cfg.thresholds?.rollbackWindowHours ?? 24;
    if (runRow.committed_at) {
      const committedMs = Date.parse(runRow.committed_at + 'Z');
      if (Number.isFinite(committedMs) && Date.now() - committedMs > windowHours * 3600 * 1000) {
        throw new ForbiddenError(`Rollback window (${windowHours}h) has expired`);
      }
    }

    const results = queryAll('SELECT * FROM match_results WHERE run_id = ?', [runRow.id]);
    transaction(() => {
      for (const r of results) {
        const allocIds = r.created_allocation_ids_json ? JSON.parse(r.created_allocation_ids_json) : [];
        for (const aid of allocIds) {
          run("UPDATE room_allocations SET status = 'Vacated', vacate_date = date('now') WHERE id = ? AND status = 'Active'", [aid]);
        }
        if (r.room_id && r.prev_room_status) {
          run('UPDATE rooms SET status = ? WHERE id = ?', [r.prev_room_status, r.room_id]);
        }
      }
      run("UPDATE match_runs SET status = 'rolled_back', rolled_back_at = datetime('now') WHERE id = ?", [runRow.id]);
    });

    logAudit({
      userId: req.user.id,
      action: 'ROLLBACK_MATCH_RUN',
      entity: 'match_runs',
      entityId: runRow.id,
      ipAddress: req.ip,
    });

    res.json({ message: 'Match run rolled back and room statuses restored' });
  } catch (e) {
    next(e);
  }
});

router.put(
  '/pins',
  authorize('warden', 'admin', 'sysadmin'),
  validateBody({ student_id: { required: true, type: 'number', min: 1 } }),
  (req, res, next) => {
    try {
      const { student_id, room_id, unpin } = req.body;
      if (unpin) {
        run('DELETE FROM roommate_pins WHERE student_id = ?', [student_id]);
        logAudit({ userId: req.user.id, action: 'UNPIN_ROOMMATE', entity: 'roommate_pins', entityId: student_id, ipAddress: req.ip });
        return res.json({ message: 'Student unpinned' });
      }
      if (!room_id) throw new BadRequestError('room_id is required when pinning');
      run(
        `INSERT INTO roommate_pins (student_id, room_id, pinned_by)
         VALUES (?, ?, ?)
         ON CONFLICT(student_id) DO UPDATE SET room_id = excluded.room_id, pinned_by = excluded.pinned_by, created_at = CURRENT_TIMESTAMP`,
        [student_id, room_id, req.user.id]
      );
      logAudit({ userId: req.user.id, action: 'PIN_ROOMMATE', entity: 'roommate_pins', entityId: student_id, details: { room_id }, ipAddress: req.ip });
      res.json({ message: 'Student pinned to room' });
    } catch (e) {
      next(e);
    }
  }
);

// ─── Admin Config ───────────────────────────────────────────
router.get('/config', authorize('admin', 'sysadmin'), (req, res) => {
  res.json(getMatchingConfigRow());
});

router.put('/config', authorize('admin', 'sysadmin'), (req, res, next) => {
  try {
    const current = getMatchingConfigRow();
    const { weights, thresholds, goalMatrix, questionnaire_open_at, questionnaire_close_at } = req.body || {};

    let nextWeights = current.weights;
    if (weights) {
      const vals = Object.values(weights).map(Number);
      if (vals.some(v => !Number.isFinite(v) || v < 0)) {
        throw new BadRequestError('All weights must be non-negative numbers');
      }
      const sum = vals.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - 1.0) > 0.001) {
        throw new BadRequestError(`Weights must sum to 1.0 (±0.001), got ${sum.toFixed(4)}`);
      }
      nextWeights = normalizeWeights(weights);
    }

    const nextThresholds = thresholds ? { ...current.thresholds, ...thresholds } : current.thresholds;
    const nextGoalMatrix = goalMatrix || current.goalMatrix;
    const openAt = questionnaire_open_at !== undefined ? questionnaire_open_at : current.questionnaire_open_at;
    const closeAt = questionnaire_close_at !== undefined ? questionnaire_close_at : current.questionnaire_close_at;

    run(
      `UPDATE matching_config
       SET weights_json = ?, thresholds_json = ?, goal_matrix_json = ?,
           questionnaire_open_at = ?, questionnaire_close_at = ?,
           updated_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = 1`,
      [JSON.stringify(nextWeights), JSON.stringify(nextThresholds), JSON.stringify(nextGoalMatrix), openAt || null, closeAt || null, req.user.id]
    );

    logAudit({
      userId: req.user.id,
      action: 'UPDATE_MATCHING_CONFIG',
      entity: 'matching_config',
      entityId: 1,
      ipAddress: req.ip,
    });

    res.json({ message: 'Matching configuration updated', weights: nextWeights, thresholds: nextThresholds });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
