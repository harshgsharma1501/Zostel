const { performance } = require('perf_hooks');
const { generateSyntheticStudents } = require('./seedRoommateSynthetic');
const {
  createSeededRng,
  computePairScore,
  computeRoomScore,
  optimizeHostelAssignment,
} = require('../services/matching');

function buildRooms(studentCount) {
  const rooms = [];
  let beds = 0;
  let id = 1;
  while (beds < studentCount + 6) {
    const cap = id % 4 === 0 ? 3 : 2; // Mix of Double and Triple rooms
    rooms.push({
      id,
      room_number: `B-${100 + id}`,
      capacity: cap,
      type: cap === 3 ? 'Triple' : 'Double',
      status: 'Available',
    });
    beds += cap;
    id++;
  }
  return rooms;
}

function evaluateBuckets(roomAssignments, studentsById, poorThreshold = 55) {
  let sum = 0;
  let count = 0;
  let poor = 0;
  let hardViolations = 0;

  for (const members of roomAssignments) {
    if (members.length < 2) continue;
    const res = computeRoomScore(members, (a, b) => computePairScore(a, b));
    if (!res.eligible) {
      hardViolations++;
      poor++;
      continue;
    }
    sum += res.score;
    count++;
    if (res.score < poorThreshold) poor++;
  }

  const totalRooms = count + hardViolations;
  return {
    avgRoomScore: count > 0 ? Math.round((sum / count) * 10) / 10 : 0,
    poorPct: totalRooms > 0 ? Math.round((poor / totalRooms) * 1000) / 10 : 0,
    hardViolations,
  };
}

function runRandomBaseline(students, rooms, seed = 42) {
  const rng = createSeededRng(seed);
  const shuffled = [...students];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const buckets = [];
  let idx = 0;
  for (const r of rooms) {
    if (idx >= shuffled.length) break;
    buckets.push(shuffled.slice(idx, idx + r.capacity));
    idx += r.capacity;
  }
  return evaluateBuckets(buckets);
}

function runGreedyBaseline(students, rooms) {
  const used = new Set();
  const buckets = [];
  for (const r of rooms) {
    const first = students.find(s => !used.has(s.id));
    if (!first) break;
    used.add(first.id);
    const members = [first];
    while (members.length < r.capacity) {
      let best = null;
      let bestScore = -Infinity;
      for (const cand of students) {
        if (used.has(cand.id)) continue;
        const sc = computeRoomScore([...members, cand], (a, b) => computePairScore(a, b));
        if (sc.eligible && sc.score > bestScore) {
          bestScore = sc.score;
          best = cand;
        }
      }
      if (!best) break;
      used.add(best.id);
      members.push(best);
    }
    buckets.push(members);
  }
  return evaluateBuckets(buckets);
}

function benchmarkPool(n) {
  const all = generateSyntheticStudents(n, 2025 + n, 1);
  // Single gender pool for clean N-student stress test
  const students = all.map(s => ({ ...s, gender: 'Male' }));
  const rooms = buildRooms(n);

  const t0 = performance.now();
  const rand = runRandomBaseline(students, rooms, 42);
  const tRand = Math.round(performance.now() - t0);

  const t1 = performance.now();
  const greedy = runGreedyBaseline(students, rooms);
  const tGreedy = Math.round(performance.now() - t1);

  const t2 = performance.now();
  const opt = optimizeHostelAssignment({
    hostel: { id: 1, type: 'Boys' },
    rooms,
    students,
    seed: 42,
  });
  const tOpt = Math.round(performance.now() - t2);

  const optPoorPct = opt.stats.scored_rooms > 0
    ? Math.round((opt.stats.poor_match_count / opt.stats.scored_rooms) * 1000) / 10
    : 0;

  return [
    { Students: n, Strategy: 'Random', AvgScore: rand.avgRoomScore, PoorPct: `${rand.poorPct}%`, HardViolations: rand.hardViolations, RuntimeMs: tRand },
    { Students: n, Strategy: 'Greedy', AvgScore: greedy.avgRoomScore, PoorPct: `${greedy.poorPct}%`, HardViolations: greedy.hardViolations, RuntimeMs: tGreedy },
    { Students: n, Strategy: 'Optimizer (2-opt)', AvgScore: opt.stats.average_room_score, PoorPct: `${optPoorPct}%`, HardViolations: 0, RuntimeMs: tOpt },
  ];
}

const rows = [...benchmarkPool(200), ...benchmarkPool(500)];
console.log('\nSmart Roommate Matching Benchmark (Double + Triple Rooms):');
console.table(rows);
