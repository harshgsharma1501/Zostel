const fs = require('fs');
const path = require('path');
const { DEFAULT_WEIGHTS, DEFAULT_GOAL_MATRIX, DEFAULT_CONFIG } = require('../services/matching/config');

const MIGRATION_ID = '002_phase2_foundation';
const MIGRATION_ROOMMATE_ID = '004_smart_roommate_matching';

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
  if (!applied.length || applied[0].values.length === 0) {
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
    } catch (err) {
      db.run('ROLLBACK;');
      throw err;
    }
  }

  const appliedRm = db.exec(`SELECT id FROM schema_migrations WHERE id = '${MIGRATION_ROOMMATE_ID}';`);
  if (appliedRm.length && appliedRm[0].values.length > 0) {
    return { status: 'already_applied', migration: MIGRATION_ROOMMATE_ID };
  }

  db.run('BEGIN TRANSACTION;');
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS student_preferences (
        student_id INTEGER PRIMARY KEY REFERENCES students(id),
        answers_json TEXT NOT NULL,
        importance_json TEXT NOT NULL,
        completeness REAL NOT NULL DEFAULT 0,
        consent_given INTEGER NOT NULL DEFAULT 0,
        consent_at DATETIME,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS roommate_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        requester_id INTEGER NOT NULL REFERENCES students(id),
        target_id INTEGER NOT NULL REFERENCES students(id),
        status TEXT NOT NULL CHECK(status IN ('Pending','Matched','Cancelled')) DEFAULT 'Pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(requester_id, target_id)
      );
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS roommate_blocks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        blocker_id INTEGER NOT NULL REFERENCES students(id),
        blocked_id INTEGER NOT NULL REFERENCES students(id),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(blocker_id, blocked_id)
      );
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS matching_config (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        weights_json TEXT NOT NULL,
        thresholds_json TEXT NOT NULL,
        goal_matrix_json TEXT NOT NULL,
        questionnaire_open_at DATETIME,
        questionnaire_close_at DATETIME,
        updated_by INTEGER REFERENCES users(id),
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS match_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        hostel_id INTEGER REFERENCES hostels(id),
        params_json TEXT NOT NULL,
        stats_json TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        created_by INTEGER NOT NULL REFERENCES users(id),
        status TEXT NOT NULL CHECK(status IN ('preview','committed','rolled_back')) DEFAULT 'preview',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        committed_at DATETIME,
        rolled_back_at DATETIME
      );
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS match_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id INTEGER NOT NULL REFERENCES match_runs(id),
        room_id INTEGER REFERENCES rooms(id),
        student_ids_json TEXT NOT NULL,
        room_score REAL,
        explanation_json TEXT NOT NULL,
        warden_flags_json TEXT,
        is_pinned INTEGER NOT NULL DEFAULT 0,
        is_manual_override INTEGER NOT NULL DEFAULT 0,
        created_allocation_ids_json TEXT,
        prev_room_status TEXT
      );
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS roommate_pins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL UNIQUE REFERENCES students(id),
        room_id INTEGER NOT NULL REFERENCES rooms(id),
        pinned_by INTEGER NOT NULL REFERENCES users(id),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    db.run('CREATE INDEX IF NOT EXISTS idx_rm_req_requester ON roommate_requests(requester_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_rm_req_target ON roommate_requests(target_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_rm_blk_blocker ON roommate_blocks(blocker_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_match_results_run ON match_results(run_id);');

    const thresholds = {
      yearPolicy: DEFAULT_CONFIG.yearPolicy,
      conflictPenalty: DEFAULT_CONFIG.conflictPenalty,
      conflictSimThreshold: DEFAULT_CONFIG.conflictSimThreshold,
      minCompleteness: DEFAULT_CONFIG.minCompleteness,
      poorMatchThreshold: DEFAULT_CONFIG.poorMatchThreshold,
      rollbackWindowHours: 24,
    };
    const stmt = db.prepare(
      'INSERT OR IGNORE INTO matching_config (id, weights_json, thresholds_json, goal_matrix_json) VALUES (1, ?, ?, ?)'
    );
    stmt.bind([JSON.stringify(DEFAULT_WEIGHTS), JSON.stringify(thresholds), JSON.stringify(DEFAULT_GOAL_MATRIX)]);
    stmt.step();
    stmt.free();

    validateIntegrity(db);
    db.run(`INSERT INTO schema_migrations (id) VALUES ('${MIGRATION_ROOMMATE_ID}');`);
    db.run('COMMIT;');
    return { status: 'migrated', migration: MIGRATION_ROOMMATE_ID };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

function migrateDown(db) {
  db.run('BEGIN TRANSACTION;');
  try {
    db.run('DROP TABLE IF EXISTS roommate_pins;');
    db.run('DROP TABLE IF EXISTS match_results;');
    db.run('DROP TABLE IF EXISTS match_runs;');
    db.run('DROP TABLE IF EXISTS matching_config;');
    db.run('DROP TABLE IF EXISTS roommate_blocks;');
    db.run('DROP TABLE IF EXISTS roommate_requests;');
    db.run('DROP TABLE IF EXISTS student_preferences;');
    db.run(`DELETE FROM schema_migrations WHERE id = '${MIGRATION_ROOMMATE_ID}';`);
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
