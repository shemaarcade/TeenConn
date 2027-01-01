# TeenConnect Deployment & Free Permanent Hosting Guide

TeenConnect is a **full-stack TypeScript application**:
- **Frontend**: React 19 + Vite 8 + Tailwind CSS + installable PWA (`vite-plugin-pwa`)
- **Backend**: Express 4 (`server.ts`) + WebSockets (`/ws`) + **PostgreSQL** (`server/storage.ts`)
- **Media Storage**: Stored permanently inside PostgreSQL `tc_media_files` (`BYTEA`) on the free setup (optional S3/R2 later using `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL`).

---

## 100% Free Permanent Setup (Render + Neon PostgreSQL — No Credit Card)

### 1. Create a Free Permanent PostgreSQL Database on Neon
1. Sign up free at **neon.tech** (no 30-day expiration, no credit card, **1 GB storage per project**).
2. Create a project named `teenconnect-db` in the region closest to your Render Web Service.
3. Click **Connect** and copy the `postgresql://...` connection string.

> Do **not** use Render's free Postgres — it expires and deletes after 30 days.

### 2. Migrate Existing Data *Before* Starting Production
```bash
node scripts/export-db.mjs backups/teenconn-export.json
DATABASE_URL="<your-neon-connection-string>" node scripts/migrate-to-postgres.mjs backups/teenconn-export.json
```
This preserves exact user IDs (`uid`), `scrypt` password hashes, admin roles, posts, stories, messages, settings, and local `uploads/` files idempotently (`ON CONFLICT DO NOTHING`).

### 3. Configure the Render Web Service
- **Build Command**: `npm ci --include=dev && npm run build && npm run build:server`
- **Start Command**: `node dist-server/server.mjs`
- **Health Check Path**: `/api/health`

### 4. Required Environment Variables in Render (Zero Paid Services)
Set these in **Render → Your Service → Environment** (never commit secrets to GitHub):

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Your Neon PostgreSQL `postgresql://...` connection string |
| `SESSION_SECRET` | 32+ random characters (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `APP_URL` | Your Render URL, e.g. `https://your-app.onrender.com` (no trailing slash) |
| `ALLOWED_ORIGINS` | Same URL(s), comma-separated |
| `GEMINI_API_KEY` | Free-tier Gemini API key from `aistudio.google.com` (for **Ask Vox**) |

**Not required on the free setup:**
- `RESEND_API_KEY` / `EMAIL_FROM` — Email verification and email password reset are disabled. Forgot Password submits a request to **Admin Centre**, where an admin can set a temporary password directly (`Reset Password`).
- `S3_*` — Optional; uploads automatically save to PostgreSQL `tc_media_files` on the free setup.
- `TURN_*` — Optional; Video Calls & Live Rooms fall back to 3 free Google STUN servers.
- `TWILIO_*` — Optional paid SMS service.

### 5. Verify After Deploy
Open `https://<your-render-url>/api/health` and confirm:
- `"ok": true`
- `"db": "postgres"`
- `"dbHealthy": true`
- `"aiConfigured": true`
