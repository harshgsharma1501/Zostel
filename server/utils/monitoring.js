const config = require('../config');
const logger = require('./logger');

let sentry = null;
if (config.sentryDsn) {
  try {
    sentry = require('@sentry/node');
    sentry.init({ dsn: config.sentryDsn, environment: config.env });
    logger.info('Sentry monitoring initialized');
  } catch {
    logger.warn('SENTRY_DSN is set but @sentry/node is not installed');
  }
}

function captureException(err, context = {}) {
  if (sentry) {
    sentry.captureException(err, { extra: context });
  }
}

module.exports = { captureException };
