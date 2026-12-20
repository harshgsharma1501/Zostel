const { mergeConfig } = require('./config');
const { checkPairEligibility } = require('./constraints');
const { computeDimensionSimilarities, languageBonus } = require('./similarity');

function clampImportance(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 2;
  return Math.min(3, Math.max(1, Math.round(n)));
}

/**
 * Deterministic tie-break comparator (by registration time, then student id).
 */
function compareStudentsDeterministic(a, b) {
  const tA = a.created_at || a.admission_date || '';
  const tB = b.created_at || b.admission_date || '';
  if (tA !== tB) return tA < tB ? -1 : 1;
  return (a.id || 0) - (b.id || 0);
}

/**
 * Computes pairwise compatibility score in [0, 100], or { eligible: false, score: null }.
 */
function computePairScore(a, b, { blocks = [], config: rawConfig } = {}) {
  const config = mergeConfig(rawConfig);
  const elig = checkPairEligibility(a, b, { blocks, config });
  if (!elig.eligible) {
    return {
      eligible: false,
      score: null,
      hardFailures: elig.hardFailures,
      dimensions: {},
      conflicts: [],
      confidence: 0,
      penalties: 0,
    };
  }

  const rawDims = computeDimensionSimilarities(a, b, config);
  const weights = config.weights;
  const impA = a.importance || {};
  const impB = b.importance || {};

  let numerator = 0;
  let denominator = 0;
  let totalPossibleWeight = 0;
  let answeredWeight = 0;
  let penalties = 0;
  const conflictDims = [];
  const dimDetails = {};

  for (const [dim, w] of Object.entries(weights)) {
    const rA = clampImportance(impA[dim]);
    const rB = clampImportance(impB[dim]);
    const m = Math.sqrt(rA * rB);
    const rawSim = rawDims[dim];
    const isMissing = rawSim === null || rawSim === undefined;
    const sim = isMissing ? 0.5 : rawSim;

    totalPossibleWeight += w * m;
    if (!isMissing) answeredWeight += w * m;

    numerator += w * m * sim;
    denominator += w * m;

    // Asymmetric penalty: if either rates 3 ("very important") and sim < threshold
    if (!isMissing && (rA === 3 || rB === 3) && sim < config.conflictSimThreshold) {
      penalties += config.conflictPenalty;
      conflictDims.push(dim);
    }

    dimDetails[dim] = { sim, rawSim, importanceA: rA, importanceB: rB, multiplier: m, weight: w, missing: isMissing };
  }

  const base = denominator > 0 ? (numerator / denominator) * 100 : 50;
  const answeredRatio = totalPossibleWeight > 0 ? answeredWeight / totalPossibleWeight : 1;
  const confidence = 0.7 + 0.3 * answeredRatio;
  const langBonus = languageBonus(a.answers, b.answers, config.languageBonusMax);

  const finalScore = Math.max(0, Math.min(100, base * confidence + langBonus - penalties));

  return {
    eligible: true,
    score: Math.round(finalScore * 10) / 10,
    hardFailures: [],
    dimensions: dimDetails,
    conflicts: conflictDims,
    confidence: Math.round(confidence * 100) / 100,
    penalties,
    langBonus,
  };
}

/**
 * Room score = 0.6 * mean(pairwise) + 0.4 * min(pairwise).
 * For a single-member room, returns null (no roommate pairs yet).
 */
function computeRoomScore(members, pairScoreFn) {
  if (!members || members.length < 2) {
    return { eligible: true, score: null, meanPair: null, minPair: null, pairResults: [] };
  }
  const pairResults = [];
  let sum = 0;
  let minPair = Infinity;

  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const res = pairScoreFn(members[i], members[j]);
      if (!res.eligible || res.score === null) {
        return { eligible: false, score: 0, meanPair: 0, minPair: 0, pairResults: [] };
      }
      pairResults.push({ a: members[i], b: members[j], result: res });
      sum += res.score;
      if (res.score < minPair) minPair = res.score;
    }
  }

  const meanPair = sum / pairResults.length;
  const score = 0.6 * meanPair + 0.4 * minPair;
  return {
    eligible: true,
    score: Math.round(score * 10) / 10,
    meanPair: Math.round(meanPair * 10) / 10,
    minPair: Math.round(minPair * 10) / 10,
    pairResults,
  };
}

module.exports = {
  clampImportance,
  compareStudentsDeterministic,
  computePairScore,
  computeRoomScore,
};
