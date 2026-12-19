const express = require('express');
const cors = require('cors');
const config = require('./config');
const logger = require('./utils/logger');
const { initDb } = require('./db/database');
const { queryOne } = require('./db/helpers');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { csrfProtect } = require('./middleware/auth');
const { securityHeaders } = require('./middleware/security');

const app = express();
const PORT = config.port;

app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(cors({ origin: config.cors.origin, credentials: true }));
app.use(express.json({ limit: '100kb' }));

// Routes
app.use('/api/public', require('./routes/public'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin/invitations', require('./routes/adminInvitations'));
app.use(csrfProtect);
app.use('/api/students', require('./routes/students'));
app.use('/api/rooms', require('./routes/rooms'));
app.use('/api/fees', require('./routes/fees'));
app.use('/api/maintenance', require('./routes/maintenance'));
app.use('/api/occupancy', require('./routes/occupancy'));
app.use('/api/disciplinary', require('./routes/disciplinary'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/config', require('./routes/config'));
app.use('/api/complaints', require('./routes/complaints'));
app.use('/api/roommate', require('./routes/roommate'));

app.get('/api/health', (req, res) => {
  try {
    const dbCheck = queryOne('SELECT 1 as ok');
    res.json({ status: 'ok', db: dbCheck?.ok === 1 ? 'connected' : 'error', env: config.env, timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'error', db: 'disconnected', env: config.env, timestamp: new Date().toISOString() });
  }
});

app.use(notFoundHandler);
app.use(errorHandler);

// Init DB then start server when run directly
if (require.main === module) {
  initDb().then(() => {
    app.listen(PORT, () => {
      console.log(`\n🏨 Smart Hostel MIS API running on http://localhost:${PORT}`);
      console.log(`📋 Health check: http://localhost:${PORT}/api/health\n`);
    });
  }).catch(err => {
    console.error('Failed to init database:', err);
    process.exit(1);
  });
}

module.exports = { app, initDb };
