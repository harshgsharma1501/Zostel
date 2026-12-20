const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_GOAL_MATRIX,
  GOALS,
  normalizeWeights,
  circularTimeDistanceMinutes,
  circularTimeSimilarity,
  cleanlinessSimilarity,
  goalSimilarity,
  interestsSimilarity,
  branchYearSimilarity,
  languageBonus,
  checkPairEligibility,
  checkRoomEligibility,
  resolveMutualRequests,
  computePairScore,
  computeRoomScore,
  explainPair,
  buildWardenFlags,
  optimizeHostelAssignment,
  bruteForceOptimalCapacity2,
  createSeededRng,
  computeMatchFingerprint,
} = require('../services/matching');

function makeStudent(id, overrides = {}) {
  return {
    id,
    gender: 'Male',
    department: 'Computer Science',
    year: 2,
    completeness: 1.0,
    created_at: `2025-08-01 10:00:0${id % 10}`,
    answers: {
      bedtime: '23:30',
      wakeTime: '07:30',
      cleanliness: 4,
      primaryGoal: 'placements',
      studyLocation: 'room',
      silenceNeeded: 4,
      studyAudio: 'headphones',
      lateNightStudy: false,
      noiseTolerance: 3,
      lightSleeper: false,
      extroversion: 3,
      guestFrequency: 2,
      interests: ['coding', 'cricket', 'music'],
      acPreference: 3,
      earlyGym: false,
      phoneCallHabits: 3,
      gaming: true,
      sharingBelongings: 3,
      languages: ['English', 'Hindi'],
      doesSmoking: false,
      forbidsSmoking: true,
      doesAlcohol: false,
      forbidsAlcohol: true,
      doesNonVeg: false,
      forbidsNonVeg: false,
      hasPets: false,
      forbidsPets: true,
      needsLightsOn: false,
      forbidsLightsOn: false,
      ...(overrides.answers || {}),
    },
    importance: {
      sleep: 2,
      cleanliness: 2,
      goal: 2,
      study: 2,
      noiseLight: 2,
      social: 2,
      interests: 2,
      lifestyle: 2,
      branchYear: 2,
      ...(overrides.importance || {}),
    },
    ...overrides,
    // Keep merged answers/importance
    ...(overrides.answers ? { answers: { ...makeBaseAnswers(), ...overrides.answers } } : {}),
    ...(overrides.importance ? { importance: { ...makeBaseImp(), ...overrides.importance } } : {}),
  };
}

function makeBaseAnswers() {
  return {
    bedtime: '23:30',
    wakeTime: '07:30',
    cleanliness: 4,
    primaryGoal: 'placements',
    studyLocation: 'room',
    silenceNeeded: 4,
    studyAudio: 'headphones',
    lateNightStudy: false,
    noiseTolerance: 3,
    lightSleeper: false,
    extroversion: 3,
    guestFrequency: 2,
    interests: ['coding', 'cricket', 'music'],
    acPreference: 3,
    earlyGym: false,
    phoneCallHabits: 3,
    gaming: true,
    sharingBelongings: 3,
    languages: ['English', 'Hindi'],
    doesSmoking: false,
    forbidsSmoking: true,
    doesAlcohol: false,
    forbidsAlcohol: true,
    doesNonVeg: false,
    forbidsNonVeg: false,
    hasPets: false,
    forbidsPets: true,
    needsLightsOn: false,
    forbidsLightsOn: false,
  };
}

function makeBaseImp() {
  return {
    sleep: 2,
    cleanliness: 2,
    goal: 2,
    study: 2,
    noiseLight: 2,
    social: 2,
    interests: 2,
    lifestyle: 2,
    branchYear: 2,
  };
}

describe('Phase 1: Matching Engine (Pure JS)', () => {
  it('computes circular time distance across midnight accurately', () => {
    assert.equal(circularTimeDistanceMinutes('23:30', '00:30'), 60);
    assert.equal(circularTimeDistanceMinutes('00:15', '23:45'), 30);
    assert.equal(circularTimeDistanceMinutes('22:00', '02:00'), 240);
    assert.ok(Math.abs(circularTimeSimilarity('23:30', '00:30', 360) - (5 / 6)) < 1e-6);
  });

  it('has symmetric goal matrix with 1.0 diagonal and handles similarity dimensions', () => {
    for (const g1 of GOALS) {
      assert.equal(DEFAULT_GOAL_MATRIX[g1][g1], 1.0);
      for (const g2 of GOALS) {
        assert.equal(DEFAULT_GOAL_MATRIX[g1][g2], DEFAULT_GOAL_MATRIX[g2][g1]);
      }
    }
    assert.equal(cleanlinessSimilarity({ cleanliness: 5 }, { cleanliness: 1 }), 0);
    assert.equal(cleanlinessSimilarity({ cleanliness: 3 }, { cleanliness: 3 }), 1);
    assert.equal(goalSimilarity({ primaryGoal: 'placements' }, { primaryGoal: 'competitive_programming' }), 0.8);
    assert.equal(interestsSimilarity({ interests: ['coding', 'chess'] }, { interests: ['coding', 'music'] }), 1 / 3);

    // Startup cross-branch is not penalized
    const sA = makeStudent(1, { department: 'Computer Science', answers: { primaryGoal: 'startup' } });
    const sB = makeStudent(2, { department: 'Mechanical', answers: { primaryGoal: 'startup' } });
    assert.equal(branchYearSimilarity(sA, sB, 'ignore'), 1.0);

    assert.ok(languageBonus({ languages: ['English', 'Hindi'] }, { languages: ['Hindi'] }) > 0);
  });

  it('normalizes weights within ±0.001 tolerance without throwing', () => {
    const w = normalizeWeights({ sleep: 0.1805, cleanliness: 0.14, goal: 0.14, study: 0.12, noiseLight: 0.10, social: 0.10, interests: 0.08, lifestyle: 0.08, branchYear: 0.06 });
    const sum = Object.values(w).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1.0) < 1e-9);
  });

  it('enforces asymmetric dealbreakers, block lists, room eligibility, and mutual-request conflicts', () => {
    const smoker = makeStudent(1, { answers: { doesSmoking: true, forbidsSmoking: false } });
    const antiSmoker = makeStudent(2, { answers: { doesSmoking: false, forbidsSmoking: true } });

    const ab = checkPairEligibility(smoker, antiSmoker, {});
    const ba = checkPairEligibility(antiSmoker, smoker, {});
    assert.equal(ab.eligible, false);
    assert.equal(ba.eligible, false);

    const a = makeStudent(3);
    const b = makeStudent(4);
    const blocked = checkPairEligibility(a, b, { blocks: [{ blocker_id: 3, blocked_id: 4 }] });
    assert.equal(blocked.eligible, false);

    // Mutual request that conflicts with block list -> warned, not locked
    const map = new Map([[3, a], [4, b]]);
    const res = resolveMutualRequests(
      map,
      [{ requester_id: 3, target_id: 4, status: 'Pending' }, { requester_id: 4, target_id: 3, status: 'Pending' }],
      [{ blocker_id: 3, blocked_id: 4 }],
      { yearPolicy: 'prefer' }
    );
    assert.equal(res.lockedPairs.length, 0);
    assert.equal(res.warnings.length, 1);

    // Room eligibility excludes Single and Maintenance
    assert.equal(checkRoomEligibility({ id: 1, capacity: 1, type: 'Single', status: 'Available' }), false);
    assert.equal(checkRoomEligibility({ id: 2, capacity: 2, type: 'Double', status: 'Maintenance' }), false);
    assert.equal(checkRoomEligibility({ id: 3, capacity: 2, type: 'Double', status: 'Available' }), true);
  });

  it('computes geometric-mean importance, conflict penalty, confidence scaling, and room score', () => {
    const a = makeStudent(1, { answers: { cleanliness: 5 }, importance: { cleanliness: 3 } });
    const b = makeStudent(2, { answers: { cleanliness: 1 }, importance: { cleanliness: 2 } });
    const res = computePairScore(a, b);
    assert.equal(res.eligible, true);
    assert.ok(res.penalties >= 12);
    assert.ok(res.conflicts.includes('cleanliness'));

    // Missing data scales confidence < 1
    const partial = makeStudent(3, { answers: { bedtime: null, wakeTime: null, cleanliness: null } });
    const resPartial = computePairScore(a, partial);
    assert.ok(resPartial.confidence < 1);

    // Room score = 0.6 * mean + 0.4 * min
    const c = makeStudent(4);
    const roomRes = computeRoomScore([a, b, c], (x, y) => computePairScore(x, y));
    assert.equal(roomRes.eligible, true);
    const expected = Math.round((0.6 * roomRes.meanPair + 0.4 * roomRes.minPair) * 10) / 10;
    assert.ok(Math.abs(roomRes.score - expected) <= 0.1);
  });

  it('separates student-facing explanations from warden-only flags', () => {
    const a = makeStudent(1, { answers: { accessibilityNeeds: true, accessibilityNote: 'Ground floor' } });
    const b = makeStudent(2);
    const scoreRes = computePairScore(a, b);
    const studentExp = explainPair(a, b, scoreRes);

    assert.ok(Array.isArray(studentExp.reasons));
    assert.ok(studentExp.reasons.length <= 3);
    assert.ok(Array.isArray(studentExp.conflicts));
    assert.ok(studentExp.conflicts.length <= 2);
    assert.equal(JSON.stringify(studentExp).includes('Ground floor'), false);
    assert.equal(JSON.stringify(studentExp).includes('accessibility'), false);

    const flags = buildWardenFlags([a, b], {
      blocks: [{ blocker_id: 3, blocked_id: 2 }, { blocker_id: 4, blocked_id: 2 }, { blocker_id: 5, blocked_id: 2 }],
      disciplinaryByStudent: new Map([[2, 'Moderate']]),
      room: { floor: 2 },
    });
    assert.equal(flags.length, 3);
  });

  it('handles odd pools, fewer beds, pins, locked pairs, pre-occupied beds, manualReview, and determinism', () => {
    const s1 = makeStudent(1);
    const s2 = makeStudent(2);
    const s3 = makeStudent(3); // odd student
    const s4 = makeStudent(4, { gender: 'Other' }); // manualReview
    const s5 = makeStudent(5, { completeness: 0.2 }); // manualReview
    const fixedOccupant = makeStudent(6);

    const rooms = [
      { id: 10, room_number: '101', capacity: 1, type: 'Single', status: 'Available' },
      { id: 11, room_number: '102', capacity: 2, type: 'Double', status: 'Partial' },
      { id: 12, room_number: '103', capacity: 2, type: 'Double', status: 'Available' },
    ];
    const preOccupied = new Map([[11, [fixedOccupant]]]);

    const run1 = optimizeHostelAssignment({
      hostel: { id: 3, type: 'Boys' },
      rooms,
      students: [s1, s2, s3, s4, s5],
      preOccupiedByRoom: preOccupied,
      requests: [{ requester_id: 1, target_id: 2, status: 'Pending' }, { requester_id: 2, target_id: 1, status: 'Pending' }],
      seed: 123,
    });
    const run2 = optimizeHostelAssignment({
      hostel: { id: 3, type: 'Boys' },
      rooms,
      students: [s1, s2, s3, s4, s5],
      preOccupiedByRoom: preOccupied,
      requests: [{ requester_id: 1, target_id: 2, status: 'Pending' }, { requester_id: 2, target_id: 1, status: 'Pending' }],
      seed: 123,
    });

    assert.deepEqual(run1, run2);
    assert.equal(run1.manualReview.length, 2);
    // Locked pair (1,2) placed in room 103 (only room with 2 free beds)
    const r103 = run1.assignments.find(a => a.room_id === 12);
    assert.deepEqual(r103.student_ids.sort(), [1, 2]);
    // Student 3 placed with fixedOccupant (6) in pre-occupied room 102
    const r102 = run1.assignments.find(a => a.room_id === 11);
    assert.deepEqual(r102.student_ids.sort(), [3, 6]);

    // Fingerprint determinism & sensitivity
    const fp1 = computeMatchFingerprint({ students: [s1, s2], rooms });
    const fp2 = computeMatchFingerprint({ students: [s2, s1], rooms });
    assert.equal(fp1, fp2);
    const fp3 = computeMatchFingerprint({ students: [makeStudent(1, { answers: { cleanliness: 1 } }), s2], rooms });
    assert.notEqual(fp1, fp3);
  });

  it('measures optimality gap of 2-opt optimizer vs brute-force exact optimum on random pools (n <= 10)', () => {
    const rng = createSeededRng(2025);
    const poolSizes = [6, 8, 10];
    const gaps = [];

    for (const n of poolSizes) {
      for (let trial = 0; trial < 3; trial++) {
        const students = [];
        for (let i = 1; i <= n; i++) {
          const bedHour = 21 + Math.floor(rng() * 5); // 21..25 (wraps past midnight)
          const bedStr = `${String(bedHour % 24).padStart(2, '0')}:${rng() > 0.5 ? '30' : '00'}`;
          students.push(makeStudent(i, {
            answers: {
              bedtime: bedStr,
              cleanliness: 1 + Math.floor(rng() * 5),
              primaryGoal: GOALS[Math.floor(rng() * GOALS.length)],
              extroversion: 1 + Math.floor(rng() * 5),
            },
            importance: {
              sleep: 1 + Math.floor(rng() * 3),
              cleanliness: 1 + Math.floor(rng() * 3),
              goal: 1 + Math.floor(rng() * 3),
            },
          }));
        }

        const rooms = [];
        for (let r = 1; r <= n / 2; r++) {
          rooms.push({ id: r, room_number: `R${r}`, capacity: 2, type: 'Double', status: 'Available' });
        }

        const optResult = optimizeHostelAssignment({
          hostel: { id: 1, type: 'Boys' },
          rooms,
          students,
          seed: 42 + trial,
        });
        const heuristicTotal = optResult.assignments.reduce((sum, a) => sum + (a.room_score || 0), 0);

        const exact = bruteForceOptimalCapacity2(students, (a, b) => computePairScore(a, b));
        const gapPct = exact.score > 0 ? ((exact.score - heuristicTotal) / exact.score) * 100 : 0;
        gaps.push({ n, trial, exact: Math.round(exact.score * 10) / 10, heuristic: Math.round(heuristicTotal * 10) / 10, gapPct: Math.round(gapPct * 100) / 100 });
        assert.ok(gapPct <= 10, `Optimality gap too large: ${gapPct}%`);
      }
    }

    console.log('Optimality-Gap Results (n <= 10):');
    console.table(gaps);
  });
});
