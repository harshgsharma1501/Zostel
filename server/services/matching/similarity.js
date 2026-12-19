const { DEFAULT_GOAL_MATRIX } = require('./config');

/**
 * Parses "HH:MM" into minutes since midnight [0, 1440).
 */
function parseTimeMinutes(hhmm) {
  if (typeof hhmm !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Circular distance in minutes on a 24-hour clock (handles midnight wrap-around).
 * e.g. 23:30 vs 00:30 => 60 minutes (1h), not 23h.
 */
function circularTimeDistanceMinutes(t1, t2) {
  const m1 = typeof t1 === 'number' ? t1 : parseTimeMinutes(t1);
  const m2 = typeof t2 === 'number' ? t2 : parseTimeMinutes(t2);
  if (m1 === null || m2 === null) return null;
  const diff = Math.abs(m1 - m2);
  return Math.min(diff, 1440 - diff);
}

/**
 * Converts circular time distance to [0, 1] similarity.
 * maxDiffMinutes defaults to 360 (6 hours => 0.0).
 */
function circularTimeSimilarity(t1, t2, maxDiffMinutes = 360) {
  const dist = circularTimeDistanceMinutes(t1, t2);
  if (dist === null) return null;
  return Math.max(0, 1 - dist / maxDiffMinutes);
}

function sleepSimilarity(ansA = {}, ansB = {}) {
  const bedSim = circularTimeSimilarity(ansA.bedtime, ansB.bedtime, 360);
  const wakeSim = circularTimeSimilarity(ansA.wakeTime, ansB.wakeTime, 360);
  if (bedSim === null && wakeSim === null) return null;
  if (bedSim === null) return wakeSim;
  if (wakeSim === null) return bedSim;
  return (bedSim + wakeSim) / 2;
}

function ordinalSimilarity(v1, v2, min = 1, max = 5) {
  const n1 = Number(v1);
  const n2 = Number(v2);
  if (!Number.isFinite(n1) || !Number.isFinite(n2)) return null;
  const span = max - min;
  if (span <= 0) return 1;
  return Math.max(0, 1 - Math.abs(n1 - n2) / span);
}

function cleanlinessSimilarity(ansA = {}, ansB = {}) {
  return ordinalSimilarity(ansA.cleanliness, ansB.cleanliness, 1, 5);
}

function goalSimilarity(ansA = {}, ansB = {}, goalMatrix = DEFAULT_GOAL_MATRIX) {
  const g1 = ansA.primaryGoal;
  const g2 = ansB.primaryGoal;
  if (!g1 || !g2) return null;
  if (g1 === g2) return 1.0;
  const row = goalMatrix[g1];
  if (row && typeof row[g2] === 'number') return row[g2];
  return 0.3;
}

function studySimilarity(ansA = {}, ansB = {}) {
  const parts = [];
  if (ansA.studyLocation && ansB.studyLocation) {
    parts.push(ansA.studyLocation === ansB.studyLocation ? 1.0 : 0.4);
  }
  const sil = ordinalSimilarity(ansA.silenceNeeded, ansB.silenceNeeded, 1, 5);
  if (sil !== null) parts.push(sil);
  if (ansA.studyAudio && ansB.studyAudio) {
    parts.push(ansA.studyAudio === ansB.studyAudio ? 1.0 : 0.5);
  }
  if (typeof ansA.lateNightStudy === 'boolean' && typeof ansB.lateNightStudy === 'boolean') {
    parts.push(ansA.lateNightStudy === ansB.lateNightStudy ? 1.0 : 0.35);
  }
  if (!parts.length) return null;
  return parts.reduce((s, x) => s + x, 0) / parts.length;
}

function noiseLightSimilarity(ansA = {}, ansB = {}) {
  const parts = [];
  const noise = ordinalSimilarity(ansA.noiseTolerance, ansB.noiseTolerance, 1, 5);
  if (noise !== null) parts.push(noise);
  if (typeof ansA.lightSleeper === 'boolean' && typeof ansB.lightSleeper === 'boolean') {
    parts.push(ansA.lightSleeper === ansB.lightSleeper ? 1.0 : 0.3);
  }
  if (!parts.length) return null;
  return parts.reduce((s, x) => s + x, 0) / parts.length;
}

function socialSimilarity(ansA = {}, ansB = {}) {
  const parts = [];
  const ext = ordinalSimilarity(ansA.extroversion, ansB.extroversion, 1, 5);
  if (ext !== null) parts.push(ext);
  const guests = ordinalSimilarity(ansA.guestFrequency, ansB.guestFrequency, 1, 5);
  if (guests !== null) parts.push(guests);
  if (!parts.length) return null;
  return parts.reduce((s, x) => s + x, 0) / parts.length;
}

function interestsSimilarity(ansA = {}, ansB = {}) {
  const listA = Array.isArray(ansA.interests) ? ansA.interests : null;
  const listB = Array.isArray(ansB.interests) ? ansB.interests : null;
  if (!listA || !listB || (!listA.length && !listB.length)) return null;
  const setA = new Set(listA.map(x => String(x).toLowerCase().trim()));
  const setB = new Set(listB.map(x => String(x).toLowerCase().trim()));
  let intersection = 0;
  for (const x of setA) {
    if (setB.has(x)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function branchYearSimilarity(a, b, yearPolicy = 'prefer') {
  const ansA = a.answers || {};
  const ansB = b.answers || {};
  const bothStartup = ansA.primaryGoal === 'startup' && ansB.primaryGoal === 'startup';

  let branchSim = 0.5;
  if (a.department && b.department) {
    if (a.department === b.department) {
      branchSim = bothStartup ? 0.85 : 1.0;
    } else {
      // If both students' goal is "startup", cross-branch is NOT penalized (it is a plus)
      branchSim = bothStartup ? 1.0 : 0.4;
    }
  }

  if (yearPolicy === 'ignore' || !a.year || !b.year) {
    return branchSim;
  }

  const yearDiff = Math.abs(Number(a.year) - Number(b.year));
  const yearSim = Math.max(0, 1 - yearDiff / 4);
  return 0.5 * branchSim + 0.5 * yearSim;
}

function lifestyleSimilarity(ansA = {}, ansB = {}) {
  const parts = [];
  const ac = ordinalSimilarity(ansA.acPreference, ansB.acPreference, 1, 5);
  if (ac !== null) parts.push(ac);
  if (typeof ansA.earlyGym === 'boolean' && typeof ansB.earlyGym === 'boolean') {
    parts.push(ansA.earlyGym === ansB.earlyGym ? 1.0 : 0.5);
  }
  const calls = ordinalSimilarity(ansA.phoneCallHabits, ansB.phoneCallHabits, 1, 5);
  if (calls !== null) parts.push(calls);
  if (typeof ansA.gaming === 'boolean' && typeof ansB.gaming === 'boolean') {
    parts.push(ansA.gaming === ansB.gaming ? 1.0 : 0.5);
  }
  const sharing = ordinalSimilarity(ansA.sharingBelongings, ansB.sharingBelongings, 1, 5);
  if (sharing !== null) parts.push(sharing);
  if (!parts.length) return null;
  return parts.reduce((s, x) => s + x, 0) / parts.length;
}

function languageBonus(ansA = {}, ansB = {}, maxBonus = 3) {
  const langsA = Array.isArray(ansA.languages) ? ansA.languages.map(l => String(l).toLowerCase().trim()) : [];
  const langsB = Array.isArray(ansB.languages) ? ansB.languages.map(l => String(l).toLowerCase().trim()) : [];
  if (!langsA.length || !langsB.length) return 0;
  const setB = new Set(langsB);
  const shared = langsA.filter(l => setB.has(l)).length;
  return shared > 0 ? Math.min(maxBonus, 1.5 + (shared - 1) * 0.75) : 0;
}

function computeDimensionSimilarities(a, b, config) {
  const ansA = a.answers || {};
  const ansB = b.answers || {};
  return {
    sleep: sleepSimilarity(ansA, ansB),
    cleanliness: cleanlinessSimilarity(ansA, ansB),
    goal: goalSimilarity(ansA, ansB, config.goalMatrix),
    study: studySimilarity(ansA, ansB),
    noiseLight: noiseLightSimilarity(ansA, ansB),
    social: socialSimilarity(ansA, ansB),
    interests: interestsSimilarity(ansA, ansB),
    lifestyle: lifestyleSimilarity(ansA, ansB),
    branchYear: branchYearSimilarity(a, b, config.yearPolicy),
  };
}

module.exports = {
  parseTimeMinutes,
  circularTimeDistanceMinutes,
  circularTimeSimilarity,
  sleepSimilarity,
  cleanlinessSimilarity,
  goalSimilarity,
  studySimilarity,
  noiseLightSimilarity,
  socialSimilarity,
  interestsSimilarity,
  branchYearSimilarity,
  lifestyleSimilarity,
  languageBonus,
  computeDimensionSimilarities,
};
