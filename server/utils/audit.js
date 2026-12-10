const { run } = require('../db/helpers');
const logger = require('../utils/logger');

function logAudit({ userId = null, action, entity, entityId = null, details = null, ipAddress = null }) {
  try {
    run(
      'INSERT INTO audit_log (user_id, action, entity, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
      [
        userId,
        action,
        entity,
        entityId,
        details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null,
        ipAddress,
      ]
    );
  } catch (err) {
    logger.warn('Failed to write audit log', { action, entity, error: err.message });
  }
}

module.exports = { logAudit };
