const { mergeConfig } = require('./config');
const { evaluateStudentEligibility, checkRoomEligibility, resolveMutualRequests } = require('./constraints');
const { computePairScore, computeRoomScore, compareStudentsDeterministic } = require('./scoring');
const { explainRoom, buildWardenFlags } = require('./explain');

function createSeededRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes total objective across rooms: sum(roomScore) - poorMatchPenalty * count(below threshold).
 */
function evaluateSolutionObjective(roomStates, pairScoreFn, poorThreshold) {
  let totalScore = 0;
  let scoredRooms = 0;
  let poorCount = 0;

  for (const rs of roomStates) {
    if (rs.members.length < 2) continue;
    const res = computeRoomScore(rs.members, pairScoreFn);
    if (!res.eligible) return -Infinity;
    totalScore += res.score;
    scoredRooms++;
    if (res.score < poorThreshold) poorCount++;
  }

  return totalScore - poorCount * 15;
}

/**
 * Exact brute-force solver for capacity=2 pools (n <= 10) for optimality-gap benchmarking.
 */
function bruteForceOptimalCapacity2(students, pairScoreFn) {
  const n = students.length;
  const memo = new Map();

  function dp(mask) {
    if (mask === 0) return { score: 0, pairs: [] };
    if (memo.has(mask)) return memo.get(mask);

    // Find first set bit
    let i = 0;
    while (((mask >> i) & 1) === 0) i++;
    const restMask = mask ^ (1 << i);

    // Option 1: leave student i unmatched (if odd n)
    let best = dp(restMask);

    // Option 2: pair student i with j > i
    for (let j = i + 1; j < n; j++) {
      if (((restMask >> j) & 1) === 0) continue;
      const res = pairScoreFn(students[i], students[j]);
      if (!res.eligible || res.score === null) continue;
      const sub = dp(restMask ^ (1 << j));
      const candidateScore = res.score + sub.score;
      if (candidateScore > best.score) {
        best = { score: candidateScore, pairs: [[students[i].id, students[j].id, res.score], ...sub.pairs] };
      }
    }

    memo.set(mask, best);
    return best;
  }

  return dp((1 << n) - 1);
}

/**
 * Optimizes room assignments for a single hostel pool (Double/Triple+ rooms, excluding Single).
 */
function optimizeHostelAssignment({
  hostel = null,
  rooms = [],
  students = [],
  preOccupiedByRoom = new Map(),
  requests = [],
  blocks = [],
  pins = [],
  disciplinaryByStudent = new Map(),
  config: rawConfig = {},
  seed = 42,
} = {}) {
  const config = mergeConfig(rawConfig);
  const rng = createSeededRng(seed);

  const pairCache = new Map();
  const getPairScore = (a, b) => {
    const k = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
    if (!pairCache.has(k)) {
      pairCache.set(k, computePairScore(a, b, { blocks, config }));
    }
    return pairCache.get(k);
  };

  // 1. Separate manualReview students (unspecified/Other gender or incomplete questionnaire)
  const manualReview = [];
  const eligibleStudents = [];
  for (const s of [...students].sort(compareStudentsDeterministic)) {
    if (hostel?.type === 'Boys' && s.gender === 'Female') {
      manualReview.push({ student: s, reasons: ['Gender does not match Boys hostel pool'] });
      continue;
    }
    if (hostel?.type === 'Girls' && s.gender === 'Male') {
      manualReview.push({ student: s, reasons: ['Gender does not match Girls hostel pool'] });
      continue;
    }
    const elig = evaluateStudentEligibility(s, config);
    if (!elig.eligible) {
      manualReview.push({ student: s, reasons: elig.reasons });
    } else {
      eligibleStudents.push(s);
    }
  }

  const studentsById = new Map(eligibleStudents.map(s => [s.id, s]));

  // 2. Filter eligible rooms (Double/Triple+, exclude Single & Maintenance)
  const eligibleRooms = rooms.filter(r => checkRoomEligibility(r, hostel));
  const roomStates = eligibleRooms.map(r => {
    const fixedMembers = [...(preOccupiedByRoom.get(r.id) || [])];
    return {
      room: r,
      fixedIds: new Set(fixedMembers.map(m => m.id)),
      members: [...fixedMembers],
      pinnedIds: new Set(),
    };
  });
  const roomById = new Map(roomStates.map(rs => [rs.room.id, rs]));
  const assignedIds = new Set();

  // Mark pre-occupied students as already assigned
  for (const rs of roomStates) {
    for (const m of rs.members) assignedIds.add(m.id);
  }

  // 3. Apply warden pins first
  const warnings = [];
  for (const pin of pins) {
    const s = studentsById.get(pin.student_id);
    const rs = roomById.get(pin.room_id);
    if (!s || !rs || assignedIds.has(s.id)) continue;
    if (rs.members.length >= rs.room.capacity) {
      warnings.push({ type: 'PIN_ROOM_FULL', studentId: s.id, roomId: rs.room.id, message: 'Pinned room is already at capacity' });
      continue;
    }
    rs.members.push(s);
    rs.fixedIds.add(s.id);
    rs.pinnedIds.add(s.id);
    assignedIds.add(s.id);
  }

  // 4. Resolve mutual roommate requests and lock valid pairs
  const { lockedPairs, warnings: reqWarnings } = resolveMutualRequests(studentsById, requests, blocks, config);
  warnings.push(...reqWarnings);

  for (const [idA, idB] of lockedPairs) {
    if (assignedIds.has(idA) || assignedIds.has(idB)) continue;
    const a = studentsById.get(idA);
    const b = studentsById.get(idB);
    // Find best room with >= 2 free beds where all existing fixed members are compatible with both
    let bestRs = null;
    let bestScore = -Infinity;
    for (const rs of roomStates) {
      if (rs.room.capacity - rs.members.length < 2) continue;
      const candidate = [...rs.members, a, b];
      const sc = computeRoomScore(candidate, getPairScore);
      if (sc.eligible && sc.score > bestScore) {
        bestScore = sc.score;
        bestRs = rs;
      }
    }
    if (bestRs) {
      bestRs.members.push(a, b);
      bestRs.fixedIds.add(a.id);
      bestRs.fixedIds.add(b.id);
      assignedIds.add(a.id);
      assignedIds.add(b.id);
    } else {
      warnings.push({ type: 'LOCKED_PAIR_NO_ROOM', studentIds: [idA, idB], message: 'No eligible room with 2 free beds for locked mutual pair' });
    }
  }

  // 5. Remaining unassigned eligible students
  const remaining = eligibleStudents.filter(s => !assignedIds.has(s.id));

  // Order remaining students: most constrained first (fewest eligible partners)
  const compatCount = new Map();
  for (const s of remaining) {
    let cnt = 0;
    for (const other of remaining) {
      if (other.id !== s.id && getPairScore(s, other).eligible) cnt++;
    }
    compatCount.set(s.id, cnt);
  }
  remaining.sort((a, b) => (compatCount.get(a.id) - compatCount.get(b.id)) || compareStudentsDeterministic(a, b));

  // Greedy seeding
  const unmatchedPool = [];
  for (const s of remaining) {
    let bestRs = null;
    let bestGain = -Infinity;

    for (const rs of roomStates) {
      if (rs.members.length >= rs.room.capacity) continue;

      if (rs.members.length === 0) {
        // Empty room: small preference to fill partially occupied rooms first, or start a new one
        if (0.1 > bestGain) {
          bestGain = 0.1;
          bestRs = rs;
        }
      } else {
        const before = rs.members.length >= 2 ? computeRoomScore(rs.members, getPairScore).score : 0;
        const afterRes = computeRoomScore([...rs.members, s], getPairScore);
        if (!afterRes.eligible) continue;
        const gain = afterRes.score - before + (afterRes.score >= config.poorMatchThreshold ? 5 : -10);
        if (gain > bestGain) {
          bestGain = gain;
          bestRs = rs;
        }
      }
    }

    if (bestRs) {
      bestRs.members.push(s);
      assignedIds.add(s.id);
    } else {
      unmatchedPool.push(s);
    }
  }

  // 6. Local search (2-opt swaps) with O(1) incremental room-delta evaluation
  const roomObjective = (members) => {
    if (members.length < 2) return 0;
    const res = computeRoomScore(members, getPairScore);
    if (!res.eligible) return -Infinity;
    return res.score - (res.score < config.poorMatchThreshold ? 15 : 0);
  };

  const roomObjs = roomStates.map(rs => roomObjective(rs.members));
  let improved = true;
  let iterations = 0;
  const maxIterations = 12;

  while (improved && iterations < maxIterations) {
    improved = false;
    iterations++;

    const slots = [];
    for (let rIdx = 0; rIdx < roomStates.length; rIdx++) {
      const rs = roomStates[rIdx];
      for (let mIdx = 0; mIdx < rs.members.length; mIdx++) {
        if (!rs.fixedIds.has(rs.members[mIdx].id)) {
          slots.push({ rIdx, mIdx });
        }
      }
    }

    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }

    for (let i = 0; i < slots.length; i++) {
      const s1 = slots[i];
      const rs1 = roomStates[s1.rIdx];

      for (let j = i + 1; j < slots.length; j++) {
        const s2 = slots[j];
        if (s1.rIdx === s2.rIdx) continue;

        const rs2 = roomStates[s2.rIdx];
        const stu1 = rs1.members[s1.mIdx];
        const stu2 = rs2.members[s2.mIdx];

        const oldPairObj = roomObjs[s1.rIdx] + roomObjs[s2.rIdx];

        rs1.members[s1.mIdx] = stu2;
        rs2.members[s2.mIdx] = stu1;

        const newObj1 = roomObjective(rs1.members);
        if (newObj1 === -Infinity) {
          rs1.members[s1.mIdx] = stu1;
          rs2.members[s2.mIdx] = stu2;
          continue;
        }
        const newObj2 = roomObjective(rs2.members);
        if (newObj2 === -Infinity || newObj1 + newObj2 <= oldPairObj + 1e-6) {
          rs1.members[s1.mIdx] = stu1;
          rs2.members[s2.mIdx] = stu2;
          continue;
        }

        roomObjs[s1.rIdx] = newObj1;
        roomObjs[s2.rIdx] = newObj2;
        improved = true;
      }
    }
  }

  // 7. Handle odd/single-occupant rooms: if a room has 1 non-fixed student and no other compatible partner,
  // move them to unmatched with best room suggestions rather than leaving an accidental single in a Double room.
  for (const rs of roomStates) {
    if (rs.members.length === 1 && !rs.fixedIds.has(rs.members[0].id)) {
      unmatchedPool.push(rs.members[0]);
      rs.members = [];
    }
  }

  // 8. Build structured output (separating student-facing explanations from warden-only flags)
  const assignments = [];
  let scoreSum = 0;
  let scoredRoomCount = 0;
  let poorMatchCount = 0;

  for (const rs of roomStates) {
    if (!rs.members.length) continue;
    const roomScoreRes = computeRoomScore(rs.members, getPairScore);
    const explanation = explainRoom(rs.members, roomScoreRes);
    const wardenFlags = buildWardenFlags(rs.members, { blocks, disciplinaryByStudent, room: rs.room });

    if (roomScoreRes.score !== null) {
      scoreSum += roomScoreRes.score;
      scoredRoomCount++;
      if (roomScoreRes.score < config.poorMatchThreshold) poorMatchCount++;
    }

    assignments.push({
      room_id: rs.room.id,
      room_number: rs.room.room_number,
      capacity: rs.room.capacity,
      student_ids: rs.members.map(m => m.id),
      room_score: roomScoreRes.score,
      explanation, // Student-safe: { score, reasons, conflicts }
      warden_flags: wardenFlags, // Warden-only: accessibility, block count, disciplinary hint
      is_pinned: rs.pinnedIds.size > 0,
    });
  }

  // Unmatched suggestions
  const unmatched = unmatchedPool.map(s => {
    const suggestions = [];
    for (const rs of roomStates) {
      if (rs.members.length >= rs.room.capacity) continue;
      if (rs.members.length === 0) {
        suggestions.push({ room_id: rs.room.id, room_number: rs.room.room_number, projected_score: null });
      } else {
        const proj = computeRoomScore([...rs.members, s], getPairScore);
        if (proj.eligible) {
          suggestions.push({ room_id: rs.room.id, room_number: rs.room.room_number, projected_score: proj.score });
        }
      }
    }
    suggestions.sort((a, b) => (b.projected_score ?? -1) - (a.projected_score ?? -1));
    return {
      student_id: s.id,
      suggestions: suggestions.slice(0, 3),
    };
  });

  if (eligibleStudents.length > 0 && eligibleStudents.length < 4) {
    warnings.push({ type: 'SMALL_POOL', message: 'Pool is small; match confidence may be limited' });
  }

  const avgRoomScore = scoredRoomCount > 0 ? Math.round((scoreSum / scoredRoomCount) * 10) / 10 : null;

  return {
    assignments,
    unmatched,
    manualReview: manualReview.map(m => ({ student_id: m.student.id, reasons: m.reasons })),
    warnings,
    stats: {
      total_students: students.length,
      eligible_students: eligibleStudents.length,
      assigned_students: eligibleStudents.length - unmatchedPool.length,
      unmatched_count: unmatchedPool.length,
      manual_review_count: manualReview.length,
      scored_rooms: scoredRoomCount,
      average_room_score: avgRoomScore,
      poor_match_count: poorMatchCount,
    },
  };
}

module.exports = {
  createSeededRng,
  bruteForceOptimalCapacity2,
  optimizeHostelAssignment,
};
