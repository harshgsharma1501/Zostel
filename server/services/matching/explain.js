const DIMENSION_LABELS = {
  sleep: { pos: 'Compatible sleep schedules', neg: 'Different sleep/wake schedules' },
  cleanliness: { pos: 'Similar cleanliness standards', neg: 'Different cleanliness expectations' },
  goal: { pos: 'Aligned primary goals', neg: 'Different primary focus/goals' },
  study: { pos: 'Compatible study habits', neg: 'Conflicting study styles' },
  noiseLight: { pos: 'Compatible noise & light tolerance', neg: 'Noise or light sensitivity mismatch' },
  social: { pos: 'Matching social & guest preferences', neg: 'Social/visitor frequency mismatch' },
  interests: { pos: 'Shared hobbies & interests', neg: 'Few overlapping interests' },
  lifestyle: { pos: 'Compatible daily lifestyle habits', neg: 'Lifestyle routine differences' },
  branchYear: { pos: 'Shared academic context', neg: 'Different branch/year' },
};

/**
 * Generates strictly student-facing explanation:
 * { score, reasons (top 3), conflicts (top 2) }.
 * NEVER includes warden-only data (medical/accessibility flags, block-list, disciplinary hints, hard failures).
 */
function explainPair(a, b, scoreResult) {
  if (!scoreResult || !scoreResult.eligible) {
    return { score: null, reasons: [], conflicts: [] };
  }

  const dims = scoreResult.dimensions || {};
  const entries = Object.entries(dims).filter(([, d]) => !d.missing);

  const positives = entries
    .filter(([, d]) => d.sim >= 0.65)
    .sort((x, y) => y[1].sim * y[1].weight - x[1].sim * x[1].weight)
    .slice(0, 3)
    .map(([key]) => {
      if (key === 'goal' && a.answers?.primaryGoal && a.answers.primaryGoal === b.answers?.primaryGoal) {
        return `Same goal: ${a.answers.primaryGoal.replace('_', ' ')}`;
      }
      if (key === 'sleep' && a.answers?.bedtime && b.answers?.bedtime) {
        return `Similar sleep schedule (around ${a.answers.bedtime})`;
      }
      return DIMENSION_LABELS[key]?.pos || key;
    });

  const conflicts = entries
    .filter(([, d]) => d.sim < 0.4)
    .sort((x, y) => x[1].sim - y[1].sim)
    .slice(0, 2)
    .map(([key]) => DIMENSION_LABELS[key]?.neg || `Difference in ${key}`);

  return {
    score: scoreResult.score,
    reasons: positives,
    conflicts,
  };
}

/**
 * Student-safe room-level explanation aggregated across pairs.
 */
function explainRoom(members, roomScoreResult) {
  if (!roomScoreResult || !roomScoreResult.pairResults?.length) {
    return { score: roomScoreResult?.score ?? null, reasons: [], conflicts: [] };
  }

  const reasonCounts = new Map();
  const conflictCounts = new Map();

  for (const p of roomScoreResult.pairResults) {
    const ex = explainPair(p.a, p.b, p.result);
    for (const r of ex.reasons) reasonCounts.set(r, (reasonCounts.get(r) || 0) + 1);
    for (const c of ex.conflicts) conflictCounts.set(c, (conflictCounts.get(c) || 0) + 1);
  }

  const reasons = [...reasonCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([r]) => r);
  const conflicts = [...conflictCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([c]) => c);

  return {
    score: roomScoreResult.score,
    reasons,
    conflicts,
  };
}

/**
 * Warden-only operational flags (never exposed to students).
 */
function buildWardenFlags(members, { blocks = [], disciplinaryByStudent = new Map(), room = null } = {}) {
  const flags = [];
  const blockCounts = new Map();
  for (const blk of blocks) {
    blockCounts.set(blk.blocked_id, (blockCounts.get(blk.blocked_id) || 0) + 1);
  }

  for (const m of members) {
    if (m.answers?.accessibilityNeeds) {
      flags.push({
        type: 'ACCESSIBILITY_NEED',
        studentId: m.id,
        detail: m.answers.accessibilityNote || 'Accessibility/medical room need flagged',
        roomFloor: room?.floor ?? null,
      });
    }
    const cnt = blockCounts.get(m.id) || 0;
    if (cnt >= 3) {
      flags.push({
        type: 'HIGH_BLOCK_COUNT',
        studentId: m.id,
        detail: `Blocked by ${cnt} students`,
      });
    }
    const disc = disciplinaryByStudent.get(m.id);
    if (disc) {
      flags.push({
        type: 'DISCIPLINARY_HINT',
        studentId: m.id,
        detail: `Disciplinary severity: ${disc}`,
      });
    }
  }

  return flags;
}

module.exports = {
  explainPair,
  explainRoom,
  buildWardenFlags,
};
