/**
 * FAIRNESS & PRIVACY RULE:
 * This matching engine EXPLICITLY DOES NOT USE religion, caste, community,
 * region/ethnicity, family income, CGPA/marks, or disability status as
 * similarity or scoring features. Accessibility/medical needs are stored
 * solely as a warden-only operational flag for room suitability.
 */

const DEFAULT_WEIGHTS = {
  sleep: 0.18,
  cleanliness: 0.14,
  goal: 0.14,
  study: 0.12,
  noiseLight: 0.10,
  social: 0.10,
  interests: 0.08,
  lifestyle: 0.08,
  branchYear: 0.06,
};

const GOALS = [
  'placements',
  'startup',
  'higher_studies',
  'research',
  'competitive_programming',
  'sports',
  'creative',
  'balanced',
];

// Symmetric 8x8 goal-compatibility matrix (diagonal = 1.0)
const DEFAULT_GOAL_MATRIX = {
  placements:              { placements: 1.0, startup: 0.6, higher_studies: 0.5, research: 0.4, competitive_programming: 0.8, sports: 0.3, creative: 0.3, balanced: 0.6 },
  startup:                 { placements: 0.6, startup: 1.0, higher_studies: 0.3, research: 0.4, competitive_programming: 0.7, sports: 0.3, creative: 0.5, balanced: 0.5 },
  higher_studies:          { placements: 0.5, startup: 0.3, higher_studies: 1.0, research: 0.8, competitive_programming: 0.5, sports: 0.3, creative: 0.3, balanced: 0.6 },
  research:                { placements: 0.4, startup: 0.4, higher_studies: 0.8, research: 1.0, competitive_programming: 0.5, sports: 0.3, creative: 0.4, balanced: 0.5 },
  competitive_programming: { placements: 0.8, startup: 0.7, higher_studies: 0.5, research: 0.5, competitive_programming: 1.0, sports: 0.3, creative: 0.3, balanced: 0.5 },
  sports:                  { placements: 0.3, startup: 0.3, higher_studies: 0.3, research: 0.3, competitive_programming: 0.3, sports: 1.0, creative: 0.5, balanced: 0.7 },
  creative:                { placements: 0.3, startup: 0.5, higher_studies: 0.3, research: 0.4, competitive_programming: 0.3, sports: 0.5, creative: 1.0, balanced: 0.7 },
  balanced:                { placements: 0.6, startup: 0.5, higher_studies: 0.6, research: 0.5, competitive_programming: 0.5, sports: 0.7, creative: 0.7, balanced: 1.0 },
};

const DEFAULT_CONFIG = {
  weights: { ...DEFAULT_WEIGHTS },
  goalMatrix: DEFAULT_GOAL_MATRIX,
  yearPolicy: 'prefer', // 'ignore' | 'prefer' | 'strict'
  conflictPenalty: 12,
  conflictSimThreshold: 0.3,
  minCompleteness: 0.5,
  poorMatchThreshold: 55,
  languageBonusMax: 3,
};

/**
 * Normalizes weights safely. Accepts minor float drift (±0.001 or any positive sum)
 * and normalizes so weights sum to 1.0 without throwing on floating-point error.
 */
function normalizeWeights(weights = DEFAULT_WEIGHTS) {
  const merged = { ...DEFAULT_WEIGHTS, ...weights };
  const keys = Object.keys(DEFAULT_WEIGHTS);
  let sum = 0;
  for (const k of keys) {
    const val = Number(merged[k]);
    merged[k] = Number.isFinite(val) && val >= 0 ? val : 0;
    sum += merged[k];
  }
  if (sum <= 0) {
    return { ...DEFAULT_WEIGHTS };
  }
  // If within ±0.001 of 1.0, still normalize cleanly so exact sum = 1
  const normalized = {};
  for (const k of keys) {
    normalized[k] = merged[k] / sum;
  }
  return normalized;
}

function mergeConfig(custom = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...custom,
    weights: normalizeWeights(custom.weights || DEFAULT_WEIGHTS),
    goalMatrix: custom.goalMatrix || DEFAULT_GOAL_MATRIX,
  };
}

module.exports = {
  DEFAULT_WEIGHTS,
  DEFAULT_GOAL_MATRIX,
  DEFAULT_CONFIG,
  GOALS,
  normalizeWeights,
  mergeConfig,
};
