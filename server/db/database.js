const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'hostel.db');
let db = null;
let dbReady = null;

function initDb() {
  if (dbReady) return dbReady;
  dbReady = initSqlJs().then(SQL => {
    let data = null;
    if (DB_PATH !== ':memory:' && fs.existsSync(DB_PATH)) {
      data = fs.readFileSync(DB_PATH);
      db = new SQL.Database(data);
      db.run('PRAGMA foreign_keys = ON;');
      const { migrateUp } = require('./migrate');
      migrateUp(db);
      db.run(`
        CREATE TABLE IF NOT EXISTS sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id),
          token_hash TEXT NOT NULL UNIQUE,
          csrf_token TEXT NOT NULL,
          expires_at DATETIME NOT NULL,
          revoked_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
      db.run("UPDATE users SET email_verified = 1 WHERE email LIKE '%@hostel.edu';");
      console.log('🗄️  Database loaded from file');
    } else {
      db = new SQL.Database();
      console.log('🗄️  Creating new database...');
      const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
      db.run(schema);
      console.log('✅ Schema created');
      const seed = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
      db.run(seed);
      db.run('UPDATE users SET email_verified = 1;');
      const { migrateUp } = require('./migrate');
      migrateUp(db);
      console.log('✅ Seed data loaded');
      saveDb();
    }
    return db;
  });
  return dbReady;
}

function getDb() {
  return db;
}

function saveDb() {
  if (!db || DB_PATH === ':memory:') return;
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

// Auto-save every 30 seconds
setInterval(() => { if (db) saveDb(); }, 30000).unref();

// Save on process exit
process.on('exit', saveDb);
process.on('SIGINT', () => { saveDb(); process.exit(); });

module.exports = { initDb, getDb, saveDb };
