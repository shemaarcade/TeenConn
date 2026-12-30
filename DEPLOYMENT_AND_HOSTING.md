# TeenConnect Deployment & Free Hosting Guide

TeenConnect is a **full-stack TypeScript application**:
- **Frontend**: React 19 + Vite 8 + Tailwind CSS + installable PWA (`vite-plugin-pwa`)
- **Backend**: Express 4 (`server.ts`) + WebSockets (`/ws`) + persistent JSON store + local media uploads

Because TeenConnect includes a live Node.js backend and WebSockets, choose hosting carefully based on whether you want **full-stack hosting** (recommended) or **static frontend hosting + separate backend**.

---

## Option 1: Google Cloud Run (Recommended — Already Configured!)
TeenConnect already includes `Dockerfile`, `.dockerignore`, and `CLOUD_RUN_DEPLOY.md`.

- **Free Tier Reality**: Cloud Run offers generous monthly free requests, CPU-seconds, and memory, with automatic HTTPS and custom domain mapping.
- **Database Note**: Cloud Run container disks are ephemeral when scaled to zero or redeployed. For permanent multi-instance production data, attach Cloud Storage / Cloud SQL / Firebase Firestore (see `STORAGE_ARCHITECTURE.md`).
- **Build & Start**:
  ```bash
  npm ci
  npm run build
  npm run build:server
  NODE_ENV=production node dist-server/server.mjs
  ```

## Option 2: Render (Free Hobby Web Service)
- **What's Free**: 1 web service with automatic HTTPS (`*.onrender.com`) and Git auto-deploy.
- **Honest Limits**: Free tier sleeps after ~15 minutes of inactivity (first load takes ~30–60s to wake) and uses an ephemeral filesystem unless you add a persistent disk (paid) or external DB.
- **Setup**:
  - Build command: `npm ci --include=dev && npm run build && npm run build:server`
  - Start command: `node dist-server/server.mjs`
  - Env vars: set `NODE_ENV=production`, `SESSION_SECRET` (random 32+ character string), `APP_URL`, `ALLOWED_ORIGINS`.

## Option 3: Firebase Hosting or Cloudflare Pages (Static Frontend Only)
- **What's Free**:
  - **Firebase Hosting**: Free Spark tier (10 GB storage, 360 MB/day transfer, automatic SSL, custom domains).
  - **Cloudflare Pages**: Unlimited static bandwidth on the free plan, global CDN, automatic SSL, custom domains.
- **Important Limit**: Static hosts **cannot run `server.ts`, WebSockets (`/ws`), or Express `/api/*` routes directly**. You must deploy the Express backend separately (e.g., Cloud Run or Render) and proxy `/api/*` and `/ws` or set the API origin.

---

## Environment Variables Checklist
Copy `.env.example` to `.env` locally (or configure secrets in your hosting dashboard):

**Required for Production**
- `SESSION_SECRET` — Strong random secret (never reuse defaults or commit to Git)
- `APP_URL` — Public HTTPS origin of your app (required for PWA/CSRF/share links)
- `ALLOWED_ORIGINS` — Comma-separated allowed browser origins

**Optional (Not Required to Start)**
- `GEMINI_API_KEY` — Enables Ask Vox AI web search & assistant replies
- `RESEND_API_KEY`, `EMAIL_FROM` — Optional future email features (signup/recovery use security questions directly)
- `SMTP_*`, `TWILIO_*` — Optional future email/SMS providers

---

## Rolling Out Updates to Installed Apps (Windows, Android, iOS)
1. Bump `appVersion` and update `releaseNotes` inside **Admin Centre → System**.
2. Rebuild and redeploy (`npm run build && npm run build:server`).
3. Installed PWAs automatically check `/api/app/version` and `/sw.js` on launch, focus, reconnect, and periodically, then prompt users with a clean **Update** button without signing them out or wiping user data.

## Before Exporting / Sharing Source Code
- Use **Admin Centre → System → Download Project ZIP** (Super Admin only).
- It automatically strips real `.env` files, `data/`, `uploads/`, `backups/`, `node_modules/`, build outputs, and private keys/keystores.
- **Never commit secrets or real user database dumps to public repositories.**
