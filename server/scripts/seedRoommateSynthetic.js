const bcrypt = require('bcryptjs');
const { createSeededRng } = require('../services/matching');

const CLUSTERS = [
  {
    name: 'early_riser_placements',
    bedtime: ['22:30', '23:00', '23:15'],
    wakeTime: ['06:00', '06:30', '07:00'],
    cleanliness: [4, 5],
    primaryGoal: ['placements', 'competitive_programming'],
    studyLocation: 'library',
    silenceNeeded: [4, 5],
    extroversion: [2, 3],
    earlyGym: true,
    gaming: false,
  },
  {
    name: 'night_owl_startup',
    bedtime: ['01:00', '01:30', '02:00'],
    wakeTime: ['09:00', '09:30', '10:00'],
    cleanliness: [2, 3, 4],
    primaryGoal: ['startup', 'competitive_programming'],
    studyLocation: 'room',
    silenceNeeded: [2, 3],
    extroversion: [3, 4, 5],
    earlyGym: false,
    gaming: true,
  },
  {
    name: 'academic_research',
    bedtime: ['23:00', '23:30'],
    wakeTime: ['07:00', '07:30'],
    cleanliness: [4, 5],
    primaryGoal: ['higher_studies', 'research'],
    studyLocation: 'room',
    silenceNeeded: [5],
    extroversion: [1, 2],
    earlyGym: false,
    gaming: false,
  },
  {
    name: 'balanced_sports',
    bedtime: ['23:00', '23:30', '00:00'],
    wakeTime: ['06:30', '07:00', '07:30'],
    cleanliness: [3, 4],
    primaryGoal: ['sports', 'balanced', 'creative'],
    studyLocation: 'both',
    silenceNeeded: [3],
    extroversion: [4, 5],
    earlyGym: true,
    gaming: true,
  },
];

const DEPTS = ['Computer Science', 'Information Technology', 'Electronics', 'Mechanical', 'Civil', 'Electrical'];
const INTERESTS = ['coding', 'cricket', 'football', 'music', 'reading', 'gaming', 'gym', 'chess', 'movies', 'robotics'];
const LANGS = ['English', 'Hindi', 'Marathi', 'Gujarati'];

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

function generateSyntheticStudents(count = 200, seed = 2025, startId = 1000) {
  const rng = createSeededRng(seed);
  const students = [];

  for (let i = 0; i < count; i++) {
    const id = startId + i;
    const cluster = CLUSTERS[i % CLUSTERS.length];
    const gender = i % 3 === 0 ? 'Female' : 'Male';
    const year = 1 + (i % 4);
    const dept = DEPTS[i % DEPTS.length];

    const doesSmoking = rng() < 0.08;
    const forbidsSmoking = !doesSmoking && rng() < 0.8;
    const doesAlcohol = rng() < 0.12;
    const forbidsAlcohol = !doesAlcohol && rng() < 0.7;

    const myInterests = INTERESTS.filter(() => rng() < 0.3);
    if (!myInterests.length) myInterests.push(pick(INTERESTS, rng));

    const myLangs = ['English', pick(LANGS, rng)];

    students.push({
      id,
      name: `Synthetic Student ${id}`,
      reg_no: `SYN${id}`,
      gender,
      department: dept,
      year,
      completeness: 1.0,
      created_at: `2025-08-01 10:${String(i % 60).padStart(2, '0')}:00`,
      answers: {
        bedtime: pick(cluster.bedtime, rng),
        wakeTime: pick(cluster.wakeTime, rng),
        cleanliness: pick(cluster.cleanliness, rng),
        primaryGoal: pick(cluster.primaryGoal, rng),
        studyLocation: cluster.studyLocation,
        silenceNeeded: pick(cluster.silenceNeeded, rng),
        studyAudio: rng() < 0.6 ? 'headphones' : 'silence',
        lateNightStudy: cluster.name === 'night_owl_startup',
        noiseTolerance: 1 + Math.floor(rng() * 5),
        lightSleeper: rng() < 0.3,
        extroversion: pick(cluster.extroversion, rng),
        guestFrequency: 1 + Math.floor(rng() * 4),
        interests: myInterests,
        acPreference: 2 + Math.floor(rng() * 3),
        earlyGym: cluster.earlyGym,
        phoneCallHabits: 2 + Math.floor(rng() * 3),
        gaming: cluster.gaming,
        sharingBelongings: 2 + Math.floor(rng() * 3),
        languages: [...new Set(myLangs)],
        doesSmoking,
        forbidsSmoking,
        doesAlcohol,
        forbidsAlcohol,
        doesNonVeg: rng() < 0.4,
        forbidsNonVeg: rng() < 0.15,
        hasPets: false,
        forbidsPets: rng() < 0.5,
        needsLightsOn: cluster.name === 'night_owl_startup' && rng() < 0.3,
        forbidsLightsOn: cluster.name === 'early_riser_placements' && rng() < 0.4,
      },
      importance: {
        sleep: 1 + Math.floor(rng() * 3),
        cleanliness: 1 + Math.floor(rng() * 3),
        goal: 1 + Math.floor(rng() * 3),
        study: 1 + Math.floor(rng() * 3),
        noiseLight: 1 + Math.floor(rng() * 3),
        social: 1 + Math.floor(rng() * 3),
        interests: 1 + Math.floor(rng() * 3),
        lifestyle: 1 + Math.floor(rng() * 3),
        branchYear: 1 + Math.floor(rng() * 3),
      },
    });
  }

  return students;
}

async function seedIntoDb(count = 200) {
  const { initDb } = require('../db/database');
  const { run, transaction } = require('../db/helpers');
  await initDb();
  const students = generateSyntheticStudents(count);
  const hash = bcrypt.hashSync('demo1234', 8);

  transaction(() => {
    for (const s of students) {
      const email = `syn${s.id}@ce.vjti.ac.in`;
      const u = run(
        'INSERT OR IGNORE INTO users (name, email, password, role, is_active, email_verified) VALUES (?, ?, ?, ?, 1, 1)',
        [s.name, email, hash, 'student']
      );
      if (!u.lastInsertRowid) continue;
      const st = run(
        `INSERT OR IGNORE INTO students (user_id, reg_no, department, year, gender, admission_date)
         VALUES (?, ?, ?, ?, ?, date('now'))`,
        [u.lastInsertRowid, s.reg_no, s.department, s.year, s.gender]
      );
      if (st.lastInsertRowid) {
        run(
          `INSERT OR IGNORE INTO student_preferences (student_id, answers_json, importance_json, completeness, consent_given, consent_at)
           VALUES (?, ?, ?, 1.0, 1, CURRENT_TIMESTAMP)`,
          [st.lastInsertRowid, JSON.stringify(s.answers), JSON.stringify(s.importance)]
        );
      }
    }
  });
  console.log(`Seeded ${students.length} synthetic students with clustered preferences.`);
}

if (require.main === module) {
  const count = Number(process.argv[2]) || 200;
  seedIntoDb(count).catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { generateSyntheticStudents };
