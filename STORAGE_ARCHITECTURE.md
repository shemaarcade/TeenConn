# TeenConnect Storage & Persistence Architecture

TeenConnect (`server/storage.ts`) keeps user accounts, password hashes, roles, posts, reels, stories, messages, group chats, notifications, moderation records, and uploaded media permanently when connected to PostgreSQL.

## 1. Database Priority
1. **PostgreSQL (`DATABASE_URL` set — Recommended Free Permanent Setup via Neon)**:
   - `tc_accounts`: User accounts with exact `uid`, unique `username_lower`, partial unique `email_lower`, normalized phone index `phone_norm`, preserved `scrypt` password hashes, roles (`member`, `admin`, `super_admin`), and full JSONB payload.
   - `tc_sessions`: Server-side sessions (supports `trustedResume` for "Use my saved login" without ever storing passwords in the browser).
   - `tc_records`: Ordered JSONB rows for all 22 collections (`collection`, `id`, `sort_idx`, `data JSONB`).
   - `tc_meta`: App settings and recovery lockout metadata.
   - `tc_media_files`: Permanent binary media storage (`BYTEA`) when S3/R2 is not configured.
   - Writes run inside PostgreSQL transactions (`BEGIN` / `COMMIT` / `ROLLBACK`) via a single-instance debounced snapshot sync (`schedulePostgresPersist`). **Note:** Keep Render scaled to **1 web service instance** so multiple instances do not overwrite each other's snapshots.
2. **Local JSON Fallback (`DATABASE_URL` unset — Development Only)**:
   - Atomic temp-file + rename writes to `data/teenconn-db.json` and local `uploads/`.
   - **Important**: Render container disks are ephemeral and wiped on redeploy. Always set `DATABASE_URL` in production.

## 2. Uploaded Media Priority
1. **S3 / Cloudflare R2** (optional, if all 4 required vars are set: `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, plus optional `S3_REGION` and `S3_PUBLIC_URL`).
2. **PostgreSQL `tc_media_files` (`BYTEA`)** (automatic durable free default when `DATABASE_URL` is configured).
3. **Local `uploads/` directory** (development fallback only).

## 3. Authentication & No-Email Password Recovery
- Passwords are stored strictly as salted `scrypt` hashes with timing-safe verification.
- Email verification and Resend password reset are **not required**.
- Forgot Password submits a rate-limited reset request (`POST /api/auth/request-admin-reset`) recorded in `securityEvents` (**Admin Centre → Security**) and `helpQuestions`. An admin/super admin sets a temporary password via **Admin Centre → Users → Details → Reset Password** (`POST /api/admin/users/:uid/reset-password`), which immediately signs out old sessions.
- Trusted saved login keeps an HttpOnly server-side session token flagged `trustedResume = true`. Plaintext passwords are **never** stored in cookies, `localStorage`, or `sessionStorage`.

## 4. Backup & Migration Scripts
- Export: `node scripts/export-db.mjs [output-path]` (or `GET /api/admin/export-backup` as Super Admin) — preserves UIDs, password hashes, roles, and content; excludes `sessions`, `otpChallenges`, and `recoverySessions`.
- Import to Postgres: `DATABASE_URL="postgresql://..." node scripts/migrate-to-postgres.mjs <backup.json>` — idempotent (`ON CONFLICT DO NOTHING`), also migrates local `uploads/` into `tc_media_files`.
- Keep `backups/`, `data/`, `uploads/`, and `.env` out of Git.
