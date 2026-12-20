# VJTI FAM — Facilities & Accommodation Management

*Managing Spaces. Building Community.*

**Author:** Harsh Sharma  
**Institution:** Veermata Jijabai Technological Institute (VJTI), Mumbai  
**Live Frontend (Vercel):** https://vjti-hostel.vercel.app  
**Live Backend API (Render):** https://zostel-api.onrender.com/api/health

VJTI FAM (Facilities & Accommodation Management) is a centralized full-stack hostel operations and accommodation platform for Veermata Jijabai Technological Institute (VJTI), Mumbai. It digitizes student onboarding, room allocation, fee tracking, maintenance requests, complaints, disciplinary records, notifications, smart roommate matching, and administrative configuration with strict role-based access control (RBAC).

---

## Table of Contents

1. [Features](#features)
2. [Technology Stack](#technology-stack)
3. [Architecture](#architecture)
4. [Project Structure](#project-structure)
5. [Installation & Local Setup](#installation--local-setup)
6. [Environment Variables](#environment-variables)
7. [Deployment](#deployment)
8. [API Documentation](#api-documentation)
9. [Testing](#testing)
10. [Screenshots & Demo](#screenshots--demo)
11. [Future Improvements](#future-improvements)
12. [Contributing](#contributing)

---

## Features

### Implemented — Authentication & Security
- **VJTI Student Self-Registration**: Validates `@vjti.ac.in` and legitimate subdomains (e.g., `@ce.vjti.ac.in`, `@it.vjti.ac.in`) before generating or sending OTPs, rejecting external and lookalike domains.
- **Email OTP Verification (Brevo)**: 6-digit cryptographically random OTP, 5-minute expiry, max 5 verification attempts, 60-second resend cooldown, single-use enforcement, and automatic re-issue for unverified signups.
- **Session & CSRF Security**: `bcryptjs` password hashing, server-side `sessions` table with rotation on login and revocation on logout, `HttpOnly` + `SameSite` cookies, `X-CSRF-Token` validation, in-memory Bearer fallback for cross-origin browsers, security headers, and endpoint rate limiting.
- **Password Recovery**: Time-limited reset tokens (`password_resets`), generic responses to prevent account enumeration, and automatic session revocation on password reset.
- **Staff Invitations (`sysadmin`)**: Role-locked invitation tokens (`/api/admin/invitations`) for `admin`, `warden`, and `accounts` staff; public staff registration is disabled.

### Implemented — Student Portal
- **Student Dashboard Overview**: Real-time summary cards from the database (allocated room, pending complaints, active maintenance requests, outstanding fees, unread notices).
- **Profile & Room Information**: View verification status, registration details, and active room/hostel allocation; edit permitted personal details (`phone`, `guardian_name`, `guardian_phone`, `address`); submit room-change requests.
- **Maintenance Requests**: Submit requests by category and priority (student identity and active `room_id` are derived server-side from JWT + `room_allocations`, preventing spoofing), and track status/resolution notes.
- **Complaints**: Submit complaints (`Mess`, `Discipline`, `Noise`, `Safety`, `Facilities`, `Other`), track status (`Open`, `In Review`, `Resolved`, `Dismissed`), and edit or cancel `Open` complaints.
- **Fees & Receipts**: View hostel fee structure, paid/pending/overdue totals, transaction references, and printable receipts (`Paid` records).
- **Announcements & Notifications**: View broadcast and personal hostel notices and mark them read.

### Implemented — Admin & Staff Portals (`sysadmin`, `admin`, `warden`, `accounts`)
- **Student Management**: Search, create, edit, and safely soft-delete student accounts (`users.is_active = 0`, session revocation, active room vacation, and financial/historical record preservation).
- **Room Allocation & Occupancy**: Transactional room allocation enforcing room capacity and one-active-allocation-per-student constraints; hostel-wide and floor-level occupancy analytics.
- **Fee Management**: Record fee payments with generated receipt numbers, filter by status, and view collection summaries (`accounts`, `admin`, `sysadmin`).
- **Maintenance, Complaints & Disciplinary**: Update request/complaint statuses with resolution notes; log and update disciplinary records.
- **Reports, Audit Log & Admin Config**: `Chart.js` operational analytics, `admin_config` management, user activation toggling (`sysadmin`), and `audit_log` tracking for sensitive mutations.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router DOM 7, Axios, Chart.js / `react-chartjs-2`, `react-hot-toast`, `react-icons` |
| **Backend** | Node.js, Express 4, `jsonwebtoken`, `bcryptjs`, `dotenv`, `cors` |
| **Database** | SQLite via `sql.js` (WASM) with `PRAGMA foreign_keys = ON`, transactional helpers, and migration/backup scripts |
| **Email Service** | Brevo Transactional Email API (`/v3/smtp/email`) with mock provider support for tests |
| **Testing & CI** | Node.js built-in test runner (`node:test`), GitHub Actions (`.github/workflows/ci.yml`) |
| **Deployment** | Vercel (Frontend + `/api` rewrite), Render (Backend Web Service + `Dockerfile`) |

---

## Architecture

VJTI FAM uses a decoupled client-server architecture:
1. **Frontend (React + Vite)** communicates with `/api/*` via Axios (`withCredentials: true`). On Vercel, `client/vercel.json` proxies `/api/*` to the Render backend and falls back to `/index.html` for SPA routes.
2. **Backend (Express)** applies security headers, CORS, JSON size limits, rate limiters, JWT/session authentication, CSRF validation, role-based authorization (`authorize`), and request body validation (`validateBody`).
3. **Database (`sql.js`)** persists relational tables (`users`, `students`, `staff_profiles`, `staff_invitations`, `email_verifications`, `password_resets`, `sessions`, `hostels`, `rooms`, `room_allocations`, `fee_types`, `fee_payments`, `maintenance_requests`, `complaints`, `disciplinary_records`, `notifications`, `admin_config`, `audit_log`) with foreign-key enforcement and transaction wrappers.

```mermaid
flowchart LR
    User["Browser (Student / Staff / Admin)"] -->|"HTTPS / SPA"| Vercel["Vercel Frontend (React + Vite)"]
    Vercel -->|"/api/* Proxy + X-CSRF-Token + Cookie/Bearer"| Render["Render Backend (Express API)"]
    Render -->|"Auth / RBAC / Validation"| Routes["API Routes & Services"]
    Routes -->|"SQL + Transactions"| DB[("SQLite (sql.js)")]
    Routes -->|"OTP / Reset / Invites"| Brevo["Brevo Email API"]
```

---

## Project Structure

```text
Zostel/
├── .github/workflows/
│   └── ci.yml                  # Automated backend & frontend tests + Vite build
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── components/         # Header, role-filtered Sidebar
│   │   ├── context/            # AuthContext (session hydration, login, logout)
│   │   ├── pages/              # Dashboard, Students, Rooms, Fees, Maintenance, Complaints, Occupancy, Disciplinary, Reports, Notifications, AdminConfig, Auth pages
│   │   └── utils/              # Axios API client (CSRF + Bearer/cookie), payload helpers
│   ├── tests/                  # Frontend unit tests
│   ├── .env.example
│   └── vercel.json             # Vercel /api proxy & SPA rewrites
├── server/                     # Node.js + Express backend
│   ├── config/                 # Centralized env config
│   ├── db/                     # schema.sql, seed.sql, database.js, helpers.js, migrate.js
│   ├── middleware/             # auth.js (JWT/session/CSRF/RBAC), security.js, validate.js, errorHandler.js
│   ├── routes/                 # Modular REST routes (auth, adminInvitations, students, rooms, fees, maintenance, complaints, occupancy, disciplinary, reports, notifications, config)
│   ├── services/               # emailService.js (Brevo), roomService.js (transactional allocation)
│   ├── tests/                  # Integration & unit tests (node:test)
│   ├── utils/                  # rbac.js, emailValidator.js, rateLimiter.js, audit.js, logger.js, errors.js, monitoring.js
│   ├── .env.example
│   ├── Dockerfile
│   └── server.js
├── DEPLOYMENT.md               # Step-by-step cloud deployment guide
├── render.yaml                 # Render Blueprint configuration
└── README.md
```

---

## Installation & Local Setup

### Prerequisites
- **Node.js** 18+ (tested on Node 22/24)
- **npm**

### 1. Clone the Repository
```bash
git clone https://github.com/harshgsharma1501/Zostel.git
cd Zostel
```

### 2. Configure & Start the Backend
```bash
cd server
npm install
cp .env.example .env
# Edit .env with your JWT_SECRET and Brevo credentials (optional for local seeded login)
npm start
```
The API runs on `http://localhost:5000` (`GET /api/health`).

### 3. Configure & Start the Frontend
Open a second terminal:
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:3000`. Vite proxies `/api` requests to `http://localhost:5000`.

### Seeded Demo Accounts (Local / Demo DB)
Password for all seeded `@hostel.edu` demo accounts is `demo1234`:

| Role | Email |
| :--- | :--- |
| System Admin (`sysadmin`) | `sysadmin@hostel.edu` |
| Hostel Admin (`admin`) | `admin@hostel.edu` |
| Warden (`warden`) | `warden@hostel.edu` |
| Accounts Staff (`accounts`) | `accounts@hostel.edu` |
| Student (`student`) | `student@hostel.edu` |

---

## Environment Variables

### Backend (`server/.env`)
See [server/.env.example](file:///C:/Users/harsh/Desktop/Zostel%20for%20Production/Zostel/server/.env.example):

```env
NODE_ENV=development
PORT=5000
DB_PATH=./db/hostel.db
DATABASE_URL=postgresql://user:password@ep-example.neon.tech/zostel?sslmode=require
DATABASE_URL_POOLED=postgresql://user:password@ep-example-pooler.neon.tech/zostel?sslmode=require
JWT_SECRET=replace-with-a-strong-random-secret
JWT_EXPIRES_IN=24h
CORS_ORIGIN=http://localhost:3000
APP_BASE_URL=http://localhost:3000
BREVO_API_KEY=your-brevo-api-key
BREVO_SENDER_EMAIL=noreply@vjti.ac.in
BREVO_SENDER_NAME=VJTI FAM
SENTRY_DSN=
```

### Frontend (`client/.env`)
See [client/.env.example](file:///C:/Users/harsh/Desktop/Zostel%20for%20Production/Zostel/client/.env.example):

```env
# Optional: set to your Render API URL (e.g. https://zostel-api.onrender.com/api),
# or leave unset to use Vite dev proxy locally and Vercel's /api rewrite in production.
VITE_API_BASE_URL=
```

---

## Deployment

- **Frontend (Vercel)**: Deployed from `client/` (`https://zostel-harshgsharma1501.vercel.app`) using [client/vercel.json](file:///C:/Users/harsh/Desktop/Zostel%20for%20Production/Zostel/client/vercel.json) for SPA routing and `/api/*` proxying to Render.
- **Backend (Render)**: Deployed from `server/` (`https://zostel-api.onrender.com`) using [render.yaml](file:///C:/Users/harsh/Desktop/Zostel%20for%20Production/Zostel/render.yaml) with `healthCheckPath: /api/health`.
- Set `CORS_ORIGIN` and `APP_BASE_URL` on Render to `https://zostel-harshgsharma1501.vercel.app`, and configure `JWT_SECRET`, `BREVO_API_KEY`, and `BREVO_SENDER_EMAIL` in Render's Environment Variables.
- Full deployment steps are documented in [DEPLOYMENT.md](file:///C:/Users/harsh/Desktop/Zostel%20for%20Production/Zostel/DEPLOYMENT.md).

---

## API Documentation

All protected endpoints require a valid session (`zostel_session` cookie or `Authorization: Bearer <token>`). State-changing cookie-authenticated requests require `X-CSRF-Token`.

| Module | Method & Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/health` | Public | API and database readiness check |
| **Auth** | `POST /api/auth/register` | Public | Student signup (`@vjti.ac.in`) + sends OTP |
| **Auth** | `POST /api/auth/verify-otp` / `resend-otp` | Public | Verify 6-digit OTP or resend with 60s cooldown |
| **Auth** | `POST /api/auth/login` / `logout` / `GET /me` | Public / Auth | Session creation, revocation, and current user |
| **Auth** | `POST /api/auth/forgot-password` / `reset-password` | Public | Password recovery and session invalidation |
| **Auth** | `GET /api/auth/invitations/:token` / `POST /accept` | Public (Token) | Staff invitation verification and activation |
| **Invites** | `GET / POST /api/admin/invitations`, `PUT /:id/revoke` | `sysadmin` | Create, list, and revoke staff invitations |
| **Students** | `GET /api/students/me/dashboard`, `PUT /me` | `student` | Student dashboard overview and profile update |
| **Students** | `GET / POST /api/students`, `PUT / DELETE /:id` | Staff / Admin | Manage students (`DELETE` soft-deletes & vacates room) |
| **Rooms** | `GET /api/rooms`, `POST /allocate`, `PUT /:id` | Auth / Hostel Staff | List rooms and perform transactional allocation |
| **Fees** | `GET /api/fees`, `GET /types`, `GET /summary`, `POST /` | Student (own) / Finance | View fee records/structure and record payments |
| **Maintenance** | `GET / POST /api/maintenance`, `PUT /:id` | Student (own) / Hostel Staff | Submit (server-derived room) and update requests |
| **Complaints** | `GET / POST /api/complaints`, `PUT /:id` | Student (own) / Hostel Staff | Submit, edit/cancel (`Open`), and resolve complaints |
| **Operations** | `GET /api/occupancy`, `GET /api/reports`, `GET / POST /api/disciplinary` | Staff / Admin | Occupancy, analytics, and disciplinary records |
| **System** | `GET / PUT /api/notifications/*`, `/api/config/*` | Auth / Admin | Notifications and system settings/audit log |

---

## Testing

All automated tests run against an isolated in-memory SQLite database (`DB_PATH=:memory:`) with a mocked email provider:

```bash
# Backend test suite (31 tests across 6 suites)
cd server
npm test

# Frontend unit tests & production build check
cd client
npm test
npm run build
```

---

## Screenshots & Demo

- **Live Application**: https://vjti-hostel.vercel.app
- **API Health Endpoint**: https://zostel-api.onrender.com/api/health
<img width="1876" height="866" alt="image" src="https://github.com/user-attachments/assets/0278db66-42a4-4bd1-888d-99c8ff91aa35" />


<img width="1917" height="877" alt="Screenshot 2026-12-10 154509" src="https://github.com/user-attachments/assets/22264a2c-aa22-41fe-83e8-36bb82754d91" />

<img width="1913" height="873" alt="Screenshot 2026-12-10 154525" src="https://github.com/user-attachments/assets/478fe6d2-8d73-4454-adbf-00f25b553d13" />

<img width="1908" height="873" alt="Screenshot 2026-12-10 154549" src="https://github.com/user-attachments/assets/6751a0d2-5aaa-4a73-862c-867a00de0dc6" />

<img width="1917" height="867" alt="Screenshot 2026-12-10 154603" src="https://github.com/user-attachments/assets/154318ef-72b4-4903-99cd-0e21e45259a9" />

<img width="1916" height="872" alt="Screenshot 2026-12-10 154613" src="https://github.com/user-attachments/assets/e24aa30c-49d0-43c5-a854-5b7e697e68bf" />

<img width="1917" height="877" alt="Screenshot 2026-12-10 154624" src="https://github.com/user-attachments/assets/37025b71-dc7c-4f67-8509-5d40c53815dd" />

<img width="1917" height="880" alt="Screenshot 2026-12-10 154634" src="https://github.com/user-attachments/assets/2dd6bdbf-4bbb-4234-8e86-74b152f6cf27" />

<img width="1912" height="877" alt="Screenshot 2026-12-10 154644" src="https://github.com/user-attachments/assets/29600026-03ef-4bc7-acf0-b71b1d226c81" />

<img width="1912" height="876" alt="Screenshot 2026-12-10 154659" src="https://github.com/user-attachments/assets/c9cd7c98-2677-4dfb-bc99-6172335f279d" />

<img width="1915" height="877" alt="Screenshot 2026-12-10 154753" src="https://github.com/user-attachments/assets/4faf03ee-489e-4b3f-883a-6a236e4019d2" />

<img width="1917" height="871" alt="Screenshot 2026-12-10 154859" src="https://github.com/user-attachments/assets/5fb23289-7841-4c1f-9dda-6b60c32dc611" />

<img width="1917" height="878" alt="Screenshot 2026-12-10 154805" src="https://github.com/user-attachments/assets/d05edb88-57ba-413e-8e58-7171addff75a" />

<img width="1882" height="871" alt="Screenshot 2026-12-10 154928" src="https://github.com/user-attachments/assets/4303efc4-abe0-49dd-b14f-da9a0f20b580" />



---

## Future Improvements

- **PostgreSQL Runtime Driver**: Switch runtime queries from `sql.js` to Neon PostgreSQL (`DATABASE_URL` is already provisioned and documented in config/deployment).
- **Online Payment Gateway**: Integrate a real payment gateway (e.g., Razorpay/Stripe) with webhook verification for self-service student fee payments.
- **End-to-End Browser Tests**: Add Playwright/Cypress E2E tests covering full UI flows.
- **Post-Move Satisfaction Survey (30-Day)**: Collect a 30-day roommate satisfaction check-in to empirically calibrate dimension weights.
- **Swap-Driven Weight Learning**: Learn dimension weight adjustments from historical roommate-swap requests and conflict reports.

---

## Smart Roommate Matching

VJTI FAM includes a pure, unit-testable roommate compatibility and global room-allocation engine (`server/services/matching/`) paired with student questionnaires, warden preview/commit/rollback workflows, and admin weight configuration.

### 1. Hard Constraints & Eligibility
- **Pool Partitioning**: Students are grouped by eligible hostel (`Boys` / `Girls`) across `Double` and `Triple`+ rooms (`Single` and `Maintenance` rooms are excluded). Students with unspecified/`Other` gender or completeness below `minCompleteness` are routed to a `manualReview` list.
- **Mutual Dealbreakers**: A pair is ineligible if either student's habit violates the other's dealbreaker (`smoking/vaping`, `alcohol`, `non-veg in room`, `pets/allergens`, `lights on at night`).
- **Private Block Lists & Mutual Requests**: Private blocks (`roommate_blocks`) are enforced silently (visible only to wardens). Valid mutual requests (`roommate_requests`) are locked before optimization; conflicting mutual requests trigger a warden warning instead of locking.

### 2. Scoring Formula
For eligible pairs $(a, b)$ across soft dimensions $d$ (sleep schedule with midnight wrap-around, cleanliness, 8×8 goal-compatibility matrix, study style, noise/light sensitivity, social/guest style, Jaccard interests, lifestyle, and branch/year with a cross-branch startup bonus):

$$\text{PairScore}(a, b) = \text{clamp}_{[0,100]}\!\left(\frac{\sum_d w_d \cdot m_d \cdot \text{sim}_d(a, b)}{\sum_d w_d \cdot m_d} \times 100 \cdot c(a,b) + \text{langBonus}(a,b) - \text{penalty}(a,b)\right)$$

- $m_d = \sqrt{\text{imp}_a(d) \cdot \text{imp}_b(d)}$ is the geometric mean of both students' importance ratings ($1..3$).
- $c(a,b) = 0.7 + 0.3 \cdot \text{answeredRatio}$ scales confidence when answers are partial (neutral $0.5$ similarity for unanswered dimensions).
- **Asymmetric Conflict Penalty**: If either student rates a dimension $3$ (*Very important*) and $\text{sim}_d < 0.3$, `conflictPenalty` (default `12`) is subtracted.
- **Room Score (capacity $> 2$)**: $\text{RoomScore} = 0.6 \cdot \text{mean}(\text{pairScores}) + 0.4 \cdot \min(\text{pairScores})$.
- **Global Optimization**: Greedy constrained-first seeding followed by deterministic seeded 2-opt local search with $O(1)$ incremental room-delta evaluation (`server/services/matching/assignment.js`).

### 3. Fairness & Privacy Rule (DPDP Act 2023)
- **Explicitly Excluded**: Religion, caste, community, region/ethnicity, family income, CGPA/marks, and disability status are **never** used as similarity or scoring features.
- **Data Minimization**: Students only see compatibility percentages and top positive/conflict reason chips for consented peers (`GET /api/roommate/my-matches`). Accessibility/medical flags, block lists, and M7 disciplinary hints are strictly warden-only. Students can withdraw consent and delete their preference data at any time (`DELETE /api/roommate/preferences`).

### 4. Benchmark Results (`node scripts/benchmarkMatching.js`)
Tested on synthetic clustered pools across mixed Double & Triple rooms:

| Students | Strategy | Avg Room Score | Poor Matches (<55%) | Hard Violations | Runtime |
| :---: | :--- | :---: | :---: | :---: | :---: |
| 200 | Random | 60.4 | 60.7% | 39 | 9 ms |
| 200 | Greedy | 81.9 | 6.7% | 0 | 247 ms |
| 200 | **Optimizer (2-opt)** | **85.3** | **0%** | **0** | **559 ms** |
| 500 | Random | 59.4 | 60.8% | 94 | 3 ms |
| 500 | Greedy | 86.7 | 0.5% | 0 | 674 ms |
| 500 | **Optimizer (2-opt)** | **87.5** | **0%** | **0** | **3,213 ms** |

---

## Contributing

1. Fork the repository and create a feature branch (`git checkout -b feature/your-change`).
2. Run backend and frontend tests (`npm test` in both `server/` and `client/`) and `npm run build` in `client/` before opening a pull request.
3. Do not commit `.env` files or secrets.
