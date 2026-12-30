# teenConn — Google Cloud Run Production Deployment Guide

## 1. Before You Deploy (Required Secrets)
Store these in **Google Secret Manager** (never commit them to git or prefix them with `VITE_`):

| Secret / Variable | Requirement | Purpose |
| --- | --- | --- |
| `SESSION_SECRET` | Required in production | Random 32+ byte hex secret for signing session cookies/tokens (required when `NODE_ENV=production`). |
| `RESEND_API_KEY` / `EMAIL_FROM` | Optional (not required) | Preserved Resend email integration. Registration, login, and security-question password recovery do not require email OTP delivery. |
| `APP_URL` | Recommended | Your primary public HTTPS URL (used for strict CORS & CSRF Origin verification). |
| `ALLOWED_ORIGINS` | Recommended | Comma-separated list of allowed TeenConnect origins (dev, shared, and custom domain URLs). |
| `GEMINI_API_KEY` | Required for Ask Vox AI | Server-side API key for Ask Vox AI. |
| `ADMIN_BOOTSTRAP_SECRET` | Required to claim admin | One-time secret passed to `POST /api/auth/claim-admin` to promote your account to `super_admin`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional (not required) | Preserved optional SMTP fallback support. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | Optional (not required) | Preserved optional SMS integration support. |

> **Important:** Email and SMS provider secrets are **not** required to start teenConn, register accounts, log in, or recover passwords via security questions.

## 2. Build & Deploy Command
```bash
gcloud run deploy teenconn \
  --source . \
  --region asia-east1 \
  --allow-unauthenticated \
  --session-affinity \
  --set-env-vars NODE_ENV=production,APP_URL=https://YOUR-SERVICE-URL \
  --set-secrets SESSION_SECRET=SESSION_SECRET:latest,GEMINI_API_KEY=GEMINI_API_KEY:latest,ADMIN_BOOTSTRAP_SECRET=ADMIN_BOOTSTRAP_SECRET:latest
```
Add your chosen email/SMS secrets to `--set-secrets` as well.

## 3. Existing Data & Cloud Run Architecture Notes
- **Back up first:** Run `node scripts/backup-data.mjs` to create a timestamped snapshot in `backups/` without modifying existing data.
- **Persistent Database:** The current Express backend stores records in `data/teenconn-db.json` and uploads in `uploads/`. Because Cloud Run container disks are **ephemeral** and reset on redeploy/scale-to-zero, plan to migrate persistence to **Firestore** (or **Cloud SQL**) and uploads to **Google Cloud Storage** (`storage.rules` is already included) before running multiple instances or long-term production traffic.
- **Multi-Instance WebSockets:** Real-time calls, typing, and Live Rooms currently track sockets in server memory. Enable `--session-affinity` on single-instance deployments (`--max-instances=1`) until adding Redis Pub/Sub (Memorystore) for horizontal fan-out.
- **Remove stale local secret file:** If `data/.session-secret` exists from earlier local runs, delete it once `SESSION_SECRET` is configured in Secret Manager.
- **Firestore & Storage Rules:** Review and deploy `firestore.rules` and `storage.rules` to your existing Firebase project (`gen-lang-client-0080953312`) only after running ESLint checks (`npx eslint firestore.rules`).

## 4. Cost Safety
- Set Cloud Run `--min-instances=0` (scale to zero when idle), `--max-instances=1` while using JSON/in-memory WebSockets, and configure a GCP billing budget alert.
- Use Cloud Armor or API Gateway rate limits in front of Cloud Run for internet-scale DDoS protection.
