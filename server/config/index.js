require('dotenv').config();
const path = require('path');

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';
const isTest = env === 'test';

const jwtSecret = process.env.JWT_SECRET;
if (isProd && !jwtSecret) {
  throw new Error('FATAL: JWT_SECRET environment variable must be set in production.');
}

const config = {
  env,
  isProd,
  isTest,
  port: Number(process.env.PORT) || 5000,
  dbPath: process.env.DB_PATH || path.join(__dirname, '..', 'db', 'hostel.db'),
  databaseUrl: process.env.DATABASE_URL || '',
  sentryDsn: process.env.SENTRY_DSN || '',
  jwt: {
    secret: jwtSecret || 'dev-only-jwt-secret-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
  },
  cors: {
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map(s => s.trim())
      : ['http://localhost:3000', 'http://127.0.0.1:3000'],
  },
  brevo: {
    apiKey: process.env.BREVO_API_KEY || '',
    senderEmail: process.env.BREVO_SENDER_EMAIL || 'noreply@vjti.ac.in',
    senderName: process.env.BREVO_SENDER_NAME || 'Zostel Hostel MIS',
  },
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:3000',
};

module.exports = config;
