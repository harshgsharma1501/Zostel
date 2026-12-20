const crypto = require('crypto');
const config = require('./config');
const constraints = require('./constraints');
const similarity = require('./similarity');
const scoring = require('./scoring');
const explain = require('./explain');
const assignment = require('./assignment');

/**
 * Computes a deterministic SHA-256 fingerprint of matching inputs (student answers,
 * importance, blocks, requests, room capacities/statuses, and config) for staleness detection.
 */
function computeMatchFingerprint({ students = [], rooms = [], requests = [], blocks = [], config: rawConfig = {} } = {}) {
  const payload = {
    students: [...students]
      .sort((a, b) => a.id - b.id)
      .map(s => ({
        id: s.id,
        gender: s.gender,
        department: s.department,
        year: s.year,
        answers: s.answers || {},
        importance: s.importance || {},
        completeness: s.completeness ?? 1,
      })),
    rooms: [...rooms]
      .sort((a, b) => a.id - b.id)
      .map(r => ({
        id: r.id,
        capacity: r.capacity,
        status: r.status,
        current_occupants: r.current_occupants ?? 0,
      })),
    requests: [...requests]
      .sort((a, b) => (a.requester_id - b.requester_id) || (a.target_id - b.target_id))
      .map(r => `${r.requester_id}:${r.target_id}:${r.status}`),
    blocks: [...blocks]
      .sort((a, b) => (a.blocker_id - b.blocker_id) || (a.blocked_id - b.blocked_id))
      .map(b => `${b.blocker_id}:${b.blocked_id}`),
    config: config.mergeConfig(rawConfig),
  };

  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

module.exports = {
  ...config,
  ...constraints,
  ...similarity,
  ...scoring,
  ...explain,
  ...assignment,
  computeMatchFingerprint,
};
