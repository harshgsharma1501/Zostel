const fs = require('fs');
const path = require('path');

const MIGRATION_ID = '002_phase2_foundation';

function backupDatabase(dbPath) {
  if (!dbPath || dbPath === ':memory:' || !fs.existsSync(dbPath)) {
    return null;
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${dbPath}.bak.${timestamp}`;
  fs.copyFileSync(dbPath, backupPath);
  return backupPath;
}

function getUserColumns(db) {
  const res = db.exec('PRAGMA table_info(users);');
  if (!res.length) return [];
  return res[0].values.map(row => row[1]);
}

function validateIntegrity(db) {
  const fkErrors = db.exec('PRAGMA foreign_key_check;');
  if (fkErrors.length && fkErrors[0].values.length > 0) {
    throw new Error(`Foreign key integrity check failed: ${JSON.stringify(fkErrors[0].values)}`);
  }
  const dupAlloc = db.exec(
    `SELECT student_id, COUNT(*) as cnt FROM room_allocations WHERE status = 'Active' GROUP BY student_id HAVING cnt > 1;`
  );
  if (dupAlloc.length && dupAlloc[0].values.length > 0) {
    throw new Error(`Duplicate active room allocations detected: ${JSON.stringify(dupAlloc[0].values)}`);
  }
  return true;
}

function migrateUp(db) {
  db.run('PRAGMA foreign_keys = ON;');
  db.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const applied = db.exec(`SELECT id FROM schema_migrations WHERE id = '${MIGRATION_ID}';`);
  if (applied.length && applied[0].values.length > 0) {
    return { status: 'already_applied', migration: MIGRATION_ID };
  }

  db.run('BEGIN TRANSACTION;');
  try {
    const userCols = getUserColumns(db);
    if (!userCols.includes('email_verified')) {
      db.run('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;');
    }

    db.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_alloc_one_active_per_student
      ON room_allocations(student_id) WHERE status = 'Active';
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS staff_profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
        employee_id TEXT UNIQUE,
        department TEXT,
        designation TEXT,
        phone TEXT,
        joined_at DATE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS staff_invitations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('warden','admin','sysadmin','accounts')),
        token_hash TEXT NOT NULL UNIQUE,
        invited_by INTEGER NOT NULL REFERENCES users(id),
        expires_at DATETIME NOT NULL,
        accepted_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS email_verifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        email TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        verified_at DATETIME,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS password_resets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        token_hash TEXT NOT NULL UNIQUE,
        expires_at DATETIME NOT NULL,
        used_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS complaints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id),
        category TEXT NOT NULL CHECK(category IN ('Mess','Discipline','Noise','Safety','Facilities','Other')),
        subject TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('Open','In Review','Resolved','Dismissed')) DEFAULT 'Open',
        resolution_note TEXT,
        handled_by INTEGER REFERENCES users(id),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        resolved_at DATETIME
      );
    `);

    db.run('CREATE INDEX IF NOT EXISTS idx_staff_user ON staff_profiles(user_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_invite_email ON staff_invitations(email);');
    db.run('CREATE INDEX IF NOT EXISTS idx_email_verif_user ON email_verifications(user_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_pw_reset_user ON password_resets(user_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_complaints_student ON complaints(student_id);');

    validateIntegrity(db);

    db.run(`INSERT INTO schema_migrations (id) VALUES ('${MIGRATION_ID}');`);
    db.run('COMMIT;');
    return { status: 'migrated', migration: MIGRATION_ID };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

function migrateDown(db) {
  db.run('BEGIN TRANSACTION;');
  try {
    db.run('DROP TABLE IF EXISTS complaints;');
    db.run('DROP TABLE IF EXISTS password_resets;');
    db.run('DROP TABLE IF EXISTS email_verifications;');
    db.run('DROP TABLE IF EXISTS staff_invitations;');
    db.run('DROP TABLE IF EXISTS staff_profiles;');
    db.run('DROP INDEX IF EXISTS idx_alloc_one_active_per_student;');
    db.run(`DELETE FROM schema_migrations WHERE id = '${MIGRATION_ID}';`);
    db.run('COMMIT;');
    return { status: 'rolled_back', migration: MIGRATION_ID };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

module.exports = { backupDatabase, migrateUp, migrateDown, validateIntegrity, MIGRATION_ID };
