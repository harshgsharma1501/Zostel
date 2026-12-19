const DEALBREAKER_PAIRS = [
  { does: 'doesSmoking', forbids: 'forbidsSmoking', label: 'smoking/vaping' },
  { does: 'doesAlcohol', forbids: 'forbidsAlcohol', label: 'alcohol' },
  { does: 'doesNonVeg', forbids: 'forbidsNonVeg', label: 'non-veg food in room' },
  { does: 'hasPets', forbids: 'forbidsPets', label: 'pets/allergens' },
  { does: 'needsLightsOn', forbids: 'forbidsLightsOn', label: 'lights on at night' },
];

function getYearGroup(year) {
  const y = Number(year);
  if (!Number.isFinite(y)) return 'unknown';
  return y >= 5 ? 'PG' : `UG-${y}`;
}

/**
 * Evaluates whether a student can be auto-matched or must go to manualReview.
 * Unspecified/non-binary gender or completeness < minCompleteness -> manualReview.
 */
function evaluateStudentEligibility(student, config) {
  const reasons = [];
  const gender = student.gender;
  if (gender !== 'Male' && gender !== 'Female') {
    reasons.push('Unspecified or non-binary gender requires manual hostel assignment');
  }
  const completeness = typeof student.completeness === 'number' ? student.completeness : 1;
  if (completeness < config.minCompleteness) {
    reasons.push(`Questionnaire completeness (${Math.round(completeness * 100)}%) is below minimum (${Math.round(config.minCompleteness * 100)}%)`);
  }
  if (student.answers?.accessibilityNeeds) {
    // Operational flag only (never used in similarity); still eligible if hostel/room matches,
    // but surfaced to warden.
  }
  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

/**
 * Checks hard constraints between two students A and B.
 * Returns { eligible: boolean, hardFailures: string[] } (warden-only details).
 */
function checkPairEligibility(a, b, { blocks = [], config } = {}) {
  const hardFailures = [];

  if (a.id === b.id) {
    hardFailures.push('Cannot match student with self');
    return { eligible: false, hardFailures };
  }

  // Gender must match
  if (!a.gender || !b.gender || a.gender !== b.gender || (a.gender !== 'Male' && a.gender !== 'Female')) {
    hardFailures.push('Gender/hostel block eligibility mismatch');
  }

  // Strict year policy
  if (config?.yearPolicy === 'strict' && Number(a.year) !== Number(b.year)) {
    hardFailures.push('Year policy (strict) requires same academic year');
  }

  // Block list (either direction)
  const isBlocked = blocks.some(
    blk => (blk.blocker_id === a.id && blk.blocked_id === b.id) || (blk.blocker_id === b.id && blk.blocked_id === a.id)
  );
  if (isBlocked) {
    hardFailures.push('Private block list conflict');
  }

  // Mutual dealbreakers (A's behaviour violates B's dealbreaker OR B's violates A's)
  const ansA = a.answers || {};
  const ansB = b.answers || {};
  for (const db of DEALBREAKER_PAIRS) {
    if (ansA[db.does] && ansB[db.forbids]) {
      hardFailures.push(`Dealbreaker conflict on ${db.label}`);
    } else if (ansB[db.does] && ansA[db.forbids]) {
      hardFailures.push(`Dealbreaker conflict on ${db.label}`);
    }
  }

  return {
    eligible: hardFailures.length === 0,
    hardFailures,
  };
}

/**
 * Checks if a room is eligible for auto-assignment (Double/Triple+, not Single, not Maintenance).
 */
function checkRoomEligibility(room, hostel) {
  if (!room || room.status === 'Maintenance') return false;
  if (Number(room.capacity) <= 1 || room.type === 'Single') return false;
  if (hostel && hostel.type) {
    // Hostel type is 'Boys' or 'Girls'
    return hostel.type === 'Boys' || hostel.type === 'Girls';
  }
  return true;
}

/**
 * Resolves mutual roommate requests into lockedPairs and warnings.
 * If A and B both request each other and pass hard constraints, lock them.
 * If they fail hard constraints or conflict with a block list, warn warden and do NOT lock.
 */
function resolveMutualRequests(studentsById, requests = [], blocks = [], config) {
  const reqSet = new Set(requests.map(r => `${r.requester_id}:${r.target_id}`));
  const seenPairs = new Set();
  const lockedPairs = [];
  const warnings = [];
  const lockedStudentIds = new Set();

  for (const r of requests) {
    if (r.status === 'Cancelled') continue;
    const reverseKey = `${r.target_id}:${r.requester_id}`;
    if (!reqSet.has(reverseKey)) continue;

    const minId = Math.min(r.requester_id, r.target_id);
    const maxId = Math.max(r.requester_id, r.target_id);
    const pairKey = `${minId}:${maxId}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const a = studentsById.get(minId);
    const b = studentsById.get(maxId);
    if (!a || !b) continue;

    if (lockedStudentIds.has(a.id) || lockedStudentIds.has(b.id)) {
      warnings.push({ type: 'DUPLICATE_MUTUAL_REQUEST', studentIds: [a.id, b.id], message: 'Student has multiple mutual requests; only first valid pair locked' });
      continue;
    }

    const elig = checkPairEligibility(a, b, { blocks, config });
    if (!elig.eligible) {
      warnings.push({
        type: 'MUTUAL_REQUEST_HARD_CONFLICT',
        studentIds: [a.id, b.id],
        reasons: elig.hardFailures,
        message: `Mutual request between ${a.id} and ${b.id} failed hard constraints and was not locked`,
      });
      continue;
    }

    lockedPairs.push([a.id, b.id]);
    lockedStudentIds.add(a.id);
    lockedStudentIds.add(b.id);
  }

  return { lockedPairs, warnings };
}

module.exports = {
  DEALBREAKER_PAIRS,
  getYearGroup,
  evaluateStudentEligibility,
  checkPairEligibility,
  checkRoomEligibility,
  resolveMutualRequests,
};
