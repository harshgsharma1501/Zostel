PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ─── M1: Users & Roles ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    email           TEXT NOT NULL UNIQUE,
    password        TEXT NOT NULL,
    role            TEXT NOT NULL CHECK(role IN ('student','warden','admin','sysadmin','accounts')),
    avatar_url      TEXT,
    is_active       INTEGER NOT NULL DEFAULT 1,
    email_verified  INTEGER NOT NULL DEFAULT 0,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── M2: Students ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS students (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL UNIQUE REFERENCES users(id),
    reg_no          TEXT NOT NULL UNIQUE,
    department      TEXT NOT NULL,
    year            INTEGER NOT NULL CHECK(year BETWEEN 1 AND 5),
    phone           TEXT,
    dob             DATE,
    gender          TEXT CHECK(gender IN ('Male','Female','Other')),
    guardian_name   TEXT,
    guardian_phone  TEXT,
    address         TEXT,
    admission_date  DATE,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── Hostels ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS hostels (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE,
    type        TEXT NOT NULL CHECK(type IN ('Boys','Girls')),
    total_rooms INTEGER NOT NULL DEFAULT 0,
    warden_id   INTEGER REFERENCES users(id),
    address     TEXT,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── M3: Rooms ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rooms (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    hostel_id   INTEGER NOT NULL REFERENCES hostels(id),
    room_number TEXT NOT NULL,
    floor       INTEGER NOT NULL DEFAULT 0,
    type        TEXT NOT NULL CHECK(type IN ('Single','Double','Triple')) DEFAULT 'Double',
    capacity    INTEGER NOT NULL DEFAULT 2,
    status      TEXT NOT NULL CHECK(status IN ('Available','Occupied','Partial','Maintenance')) DEFAULT 'Available',
    amenities   TEXT,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(hostel_id, room_number)
);

-- ─── M3: Room Allocations ───────────────────────────────────
CREATE TABLE IF NOT EXISTS room_allocations (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id      INTEGER NOT NULL REFERENCES students(id),
    room_id         INTEGER NOT NULL REFERENCES rooms(id),
    academic_year   TEXT NOT NULL,
    alloc_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    vacate_date     DATE,
    status          TEXT NOT NULL CHECK(status IN ('Active','Vacated','Transferred')) DEFAULT 'Active',
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── M4: Fee Types ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fee_types (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    amount      REAL NOT NULL,
    frequency   TEXT NOT NULL CHECK(frequency IN ('One-Time','Monthly','Semester','Annual')),
    description TEXT,
    is_active   INTEGER NOT NULL DEFAULT 1
);

-- ─── M4: Fee Payments ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS fee_payments (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id      INTEGER NOT NULL REFERENCES students(id),
    fee_type_id     INTEGER NOT NULL REFERENCES fee_types(id),
    amount          REAL NOT NULL,
    due_date        DATE,
    paid_date       DATE,
    method          TEXT CHECK(method IN ('Online','Cash','Cheque','UPI','Bank Transfer')),
    status          TEXT NOT NULL CHECK(status IN ('Pending','Paid','Overdue','Waived')) DEFAULT 'Pending',
    txn_ref         TEXT,
    receipt_no      TEXT,
    remarks         TEXT,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── M5: Maintenance Requests ───────────────────────────────
CREATE TABLE IF NOT EXISTS maintenance_requests (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id      INTEGER NOT NULL REFERENCES students(id),
    room_id         INTEGER NOT NULL REFERENCES rooms(id),
    category        TEXT NOT NULL CHECK(category IN ('Electrical','Plumbing','Furniture','Cleaning','Internet','AC/Fan','Other')),
    description     TEXT NOT NULL,
    priority        TEXT NOT NULL CHECK(priority IN ('Low','Medium','High','Urgent')) DEFAULT 'Medium',
    status          TEXT NOT NULL CHECK(status IN ('Submitted','In Progress','Resolved','Closed','Rejected')) DEFAULT 'Submitted',
    assigned_to     TEXT,
    resolution_note TEXT,
    submitted_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
    resolved_at     DATETIME,
    closed_at       DATETIME
);

-- ─── M7: Disciplinary Records ───────────────────────────────
CREATE TABLE IF NOT EXISTS disciplinary_records (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id      INTEGER NOT NULL REFERENCES students(id),
    incident_date   DATE NOT NULL,
    category        TEXT NOT NULL CHECK(category IN ('Noise','Property Damage','Unauthorized Guest','Curfew Violation','Substance Abuse','Ragging','Other')),
    description     TEXT NOT NULL,
    severity        TEXT NOT NULL CHECK(severity IN ('Minor','Moderate','Major','Critical')),
    action_taken    TEXT CHECK(action_taken IN ('Warning','Fine','Suspension','Expulsion','Counseling','Community Service')),
    fine_amount     REAL DEFAULT 0,
    reported_by     INTEGER REFERENCES users(id),
    status          TEXT NOT NULL CHECK(status IN ('Open','Under Review','Action Taken','Closed')) DEFAULT 'Open',
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── M9: Notifications ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER REFERENCES users(id),
    title       TEXT NOT NULL,
    message     TEXT NOT NULL,
    type        TEXT NOT NULL CHECK(type IN ('Fee Due','Maintenance','Announcement','Alert','System','Welcome')),
    is_read     INTEGER NOT NULL DEFAULT 0,
    link        TEXT,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── M10: Admin Configuration ───────────────────────────────
CREATE TABLE IF NOT EXISTS admin_config (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    key         TEXT NOT NULL UNIQUE,
    value       TEXT NOT NULL,
    category    TEXT NOT NULL CHECK(category IN ('General','Academic','Fees','Hostel','Notification','System')),
    label       TEXT,
    description TEXT,
    updated_by  INTEGER REFERENCES users(id),
    updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── Audit Log ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER REFERENCES users(id),
    action      TEXT NOT NULL,
    entity      TEXT NOT NULL,
    entity_id   INTEGER,
    details     TEXT,
    ip_address  TEXT,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_students_user ON students(user_id);
CREATE INDEX IF NOT EXISTS idx_rooms_hostel ON rooms(hostel_id);
CREATE INDEX IF NOT EXISTS idx_alloc_student ON room_allocations(student_id);
CREATE INDEX IF NOT EXISTS idx_alloc_room ON room_allocations(room_id);
CREATE INDEX IF NOT EXISTS idx_payments_student ON fee_payments(student_id);
CREATE INDEX IF NOT EXISTS idx_maint_student ON maintenance_requests(student_id);
CREATE INDEX IF NOT EXISTS idx_disc_student ON disciplinary_records(student_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_alloc_one_active_per_student ON room_allocations(student_id) WHERE status = 'Active';

-- ─── Phase 2: Staff Profiles, Invitations, Verification, Resets, Complaints ───
CREATE TABLE IF NOT EXISTS staff_profiles (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL UNIQUE REFERENCES users(id),
    employee_id TEXT UNIQUE,
    department  TEXT,
    designation TEXT,
    phone       TEXT,
    joined_at   DATE,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS staff_invitations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    email       TEXT NOT NULL,
    role        TEXT NOT NULL CHECK(role IN ('warden','admin','sysadmin','accounts')),
    token_hash  TEXT NOT NULL UNIQUE,
    invited_by  INTEGER NOT NULL REFERENCES users(id),
    expires_at  DATETIME NOT NULL,
    accepted_at DATETIME,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_verifications (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    email       TEXT NOT NULL,
    otp_hash    TEXT NOT NULL,
    expires_at  DATETIME NOT NULL,
    verified_at DATETIME,
    attempts    INTEGER NOT NULL DEFAULT 0,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS password_resets (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    token_hash  TEXT NOT NULL UNIQUE,
    expires_at  DATETIME NOT NULL,
    used_at     DATETIME,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS complaints (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id      INTEGER NOT NULL REFERENCES students(id),
    category        TEXT NOT NULL CHECK(category IN ('Mess','Discipline','Noise','Safety','Facilities','Other')),
    subject         TEXT NOT NULL,
    description     TEXT NOT NULL,
    status          TEXT NOT NULL CHECK(status IN ('Open','In Review','Resolved','Dismissed')) DEFAULT 'Open',
    resolution_note TEXT,
    handled_by      INTEGER REFERENCES users(id),
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    resolved_at     DATETIME
);

CREATE INDEX IF NOT EXISTS idx_staff_user ON staff_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_invite_email ON staff_invitations(email);
CREATE INDEX IF NOT EXISTS idx_email_verif_user ON email_verifications(user_id);
CREATE INDEX IF NOT EXISTS idx_pw_reset_user ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_complaints_student ON complaints(student_id);

-- ─── Phase 3: Server-Side Sessions ──────────────────────────
CREATE TABLE IF NOT EXISTS sessions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    token_hash  TEXT NOT NULL UNIQUE,
    csrf_token  TEXT NOT NULL,
    expires_at  DATETIME NOT NULL,
    revoked_at  DATETIME,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

-- ─── Phase 3 (Roommate Matching): Smart Roommate Matching ────
CREATE TABLE IF NOT EXISTS student_preferences (
    student_id    INTEGER PRIMARY KEY REFERENCES students(id),
    answers_json  TEXT NOT NULL,
    importance_json TEXT NOT NULL,
    completeness  REAL NOT NULL DEFAULT 0,
    consent_given INTEGER NOT NULL DEFAULT 0,
    consent_at    DATETIME,
    updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS roommate_requests (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    requester_id INTEGER NOT NULL REFERENCES students(id),
    target_id    INTEGER NOT NULL REFERENCES students(id),
    status       TEXT NOT NULL CHECK(status IN ('Pending','Matched','Cancelled')) DEFAULT 'Pending',
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(requester_id, target_id)
);

CREATE TABLE IF NOT EXISTS roommate_blocks (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    blocker_id INTEGER NOT NULL REFERENCES students(id),
    blocked_id INTEGER NOT NULL REFERENCES students(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS matching_config (
    id                     INTEGER PRIMARY KEY CHECK(id = 1),
    weights_json           TEXT NOT NULL,
    thresholds_json        TEXT NOT NULL,
    goal_matrix_json       TEXT NOT NULL,
    questionnaire_open_at  DATETIME,
    questionnaire_close_at DATETIME,
    updated_by             INTEGER REFERENCES users(id),
    updated_at             DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS match_runs (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    hostel_id      INTEGER REFERENCES hostels(id),
    params_json    TEXT NOT NULL,
    stats_json     TEXT NOT NULL,
    fingerprint    TEXT NOT NULL,
    created_by     INTEGER NOT NULL REFERENCES users(id),
    status         TEXT NOT NULL CHECK(status IN ('preview','committed','rolled_back')) DEFAULT 'preview',
    created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
    committed_at   DATETIME,
    rolled_back_at DATETIME
);

CREATE TABLE IF NOT EXISTS match_results (
    id                         INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id                     INTEGER NOT NULL REFERENCES match_runs(id),
    room_id                    INTEGER REFERENCES rooms(id),
    student_ids_json           TEXT NOT NULL,
    room_score                 REAL,
    explanation_json           TEXT NOT NULL,
    warden_flags_json          TEXT,
    is_pinned                  INTEGER NOT NULL DEFAULT 0,
    is_manual_override         INTEGER NOT NULL DEFAULT 0,
    created_allocation_ids_json TEXT,
    prev_room_status           TEXT
);

CREATE TABLE IF NOT EXISTS roommate_pins (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL UNIQUE REFERENCES students(id),
    room_id    INTEGER NOT NULL REFERENCES rooms(id),
    pinned_by  INTEGER NOT NULL REFERENCES users(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rm_req_requester ON roommate_requests(requester_id);
CREATE INDEX IF NOT EXISTS idx_rm_req_target ON roommate_requests(target_id);
CREATE INDEX IF NOT EXISTS idx_rm_blk_blocker ON roommate_blocks(blocker_id);
CREATE INDEX IF NOT EXISTS idx_match_results_run ON match_results(run_id);
