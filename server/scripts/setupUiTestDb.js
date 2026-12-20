const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, '..', 'data', 'test-ui.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

process.env.DB_PATH = dbPath;

const { initDb } = require('../db/database');
const { run, queryOne, transaction } = require('../db/helpers');
const { generateSyntheticStudents } = require('./seedRoommateSynthetic');

async function main() {
  await initDb();

  // Ensure one Double room in Block C (hostel 3) is Partial and one is Maintenance
  run("UPDATE rooms SET status = 'Maintenance' WHERE hostel_id = 3 AND room_number = 'G05'");
  const partialRoom = queryOne("SELECT id FROM rooms WHERE hostel_id = 3 AND status = 'Partial' LIMIT 1");
  if (!partialRoom) {
    const r = queryOne("SELECT id FROM rooms WHERE hostel_id = 3 AND capacity = 2 AND status = 'Available' LIMIT 1");
    if (r) {
      run("UPDATE rooms SET status = 'Partial' WHERE id = ?", [r.id]);
    }
  }

  const students = generateSyntheticStudents(50, 2025, 100);
  const hash = bcrypt.hashSync('demo1234', 8);
  const withoutPrefs = [];

  transaction(() => {
    for (let i = 0; i < students.length; i++) {
      const s = students[i];
      const email = `ui.student${i + 1}@ce.vjti.ac.in`;
      const u = run(
        'INSERT INTO users (name, email, password, role, is_active, email_verified) VALUES (?, ?, ?, ?, 1, 1)',
        [s.name, email, hash, 'student']
      );
      const st = run(
        `INSERT INTO students (user_id, reg_no, department, year, gender, admission_date)
         VALUES (?, ?, ?, ?, ?, date('now'))`,
        [u.lastInsertRowid, s.reg_no, s.department, s.year, s.gender]
      );

      // Leave the first 4 students (2 Male, 2 Female or mixed) WITHOUT preferences
      if (i < 4) {
        withoutPrefs.push({ id: st.lastInsertRowid, email, password: 'demo1234', gender: s.gender, name: s.name });
      } else {
        run(
          `INSERT INTO student_preferences (student_id, answers_json, importance_json, completeness, consent_given, consent_at)
           VALUES (?, ?, ?, 1.0, 1, CURRENT_TIMESTAMP)`,
          [st.lastInsertRowid, JSON.stringify(s.answers), JSON.stringify(s.importance)]
        );
      }
    }
  });

  console.log('Created isolated UI test DB:', dbPath);
  console.log('4 students WITHOUT preferences (password: demo1234):');
  console.table(withoutPrefs);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
