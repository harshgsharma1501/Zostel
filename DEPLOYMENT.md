# Zostel Deployment & Monitoring Guide

## 1. Architecture Overview

- **Frontend**: React + Vite on **Vercel** (`client/vercel.json`)
- **Backend**: Node.js + Express on **Render** (`render.yaml`, `server/Dockerfile`)
- **Database**: **Neon** PostgreSQL (`DATABASE_URL`)
- **Email**: **Brevo** Transactional Email API (`BREVO_API_KEY`)
- **CI/CD**: **GitHub Actions** (`.github/workflows/ci.yml`)
- **Monitoring**: Render Logs + Sentry (`SENTRY_DSN`) + Neon Console + Better Stack (`/api/health`)

## 2. Step-by-Step Deployment

### A. Neon PostgreSQL
1. Create a free-tier project in **Neon** and copy the pooled `DATABASE_URL` connection string (`?sslmode=require`).
2. Note: Neon provides automated point-in-time restore/branching in the Neon Console for backups.

### B. Render Backend (`zostel-api`)
1. Connect your GitHub repository to **Render** using the Blueprint (`render.yaml`) or create a Web Service with `Root Directory: server`.
2. Set the environment variables in Render Dashboard:
   - `NODE_ENV=production`
   - `JWT_SECRET` (auto-generated or strong 32+ char secret)
   - `DATABASE_URL` (from Neon)
   - `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`
   - `CORS_ORIGIN` and `APP_BASE_URL` (set to your Vercel URL once deployed)
   - `SENTRY_DSN` (optional, from Sentry project)
3. Verify `GET https://<your-render-url>/api/health` returns `200 { "status": "ok", "db": "connected" }`.

### C. Vercel Frontend
1. Import the GitHub repository in **Vercel** with `Root Directory: client` and Framework Preset `Vite`.
2. Add Environment Variable:
   - `VITE_API_BASE_URL=https://<your-render-url>/api`
3. Deploy and copy the Vercel production URL (`https://<your-vercel-app>.vercel.app`), then update `CORS_ORIGIN` and `APP_BASE_URL` on Render.

### D. Monitoring
- **Better Stack**: Add an HTTP monitor pointing to `https://<your-render-url>/api/health` (expect `200`).
- **Sentry**: Install `@sentry/node` in `server` and set `SENTRY_DSN` on Render to capture unhandled 500 errors.
- **Render Logs & Neon Console**: Monitor API logs and database metrics directly in their respective dashboards.
