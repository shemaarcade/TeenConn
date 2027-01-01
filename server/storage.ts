import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import pg from 'pg';
import { logEvent } from './security.js';

const { Pool } = pg;

export type DbBackendMode = 'postgres' | 'json';
export type MediaBackendMode = 's3' | 'postgres' | 'local';

const COLLECTION_KEYS = [
  'posts',
  'stories',
  'moods',
  'faceoffs',
  'liveSessions',
  'conversations',
  'notifications',
  'follows',
  'communities',
  'challenges',
  'events',
  'memories',
  'reports',
  'announcements',
  'auditLogs',
  'aiThreads',
  'moodPlaylists',
  'adOrders',
  'helpQuestions',
  'otpChallenges',
  'securityEvents',
  'recoverySessions',
] as const;

let pool: pg.Pool | null = null;
let dbMode: DbBackendMode = 'json';
let dbHealthy = true;
let lastDbError: string | null = null;
let flushInFlight: Promise<void> | null = null;
let pendingSnapshot: Record<string, any> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const explicitRoleWrites = new Set<string>();

export function markAccountRoleUpdated(uid: string): void {
  if (uid && typeof uid === 'string') explicitRoleWrites.add(uid);
}

function buildPgPoolConfig(databaseUrl: string): pg.PoolConfig {
  const isLocal =
    /localhost|127\.0\.0\.1/i.test(databaseUrl) || /sslmode=disable/i.test(databaseUrl);
  const rejectUnauthorized =
    process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true' ? true : false;
  return {
    connectionString: databaseUrl,
    max: Math.max(2, Math.min(20, Number(process.env.PG_POOL_MAX) || 10)),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocal ? undefined : { rejectUnauthorized },
  };
}

export function isS3Configured(): boolean {
  return Boolean(
    (process.env.S3_ENDPOINT || '').trim() &&
      (process.env.S3_BUCKET || '').trim() &&
      (process.env.S3_ACCESS_KEY_ID || '').trim() &&
      (process.env.S3_SECRET_ACCESS_KEY || '').trim()
  );
}

export function getMediaBackendMode(): MediaBackendMode {
  if (isS3Configured()) return 's3';
  if (dbMode === 'postgres' && pool) return 'postgres';
  return 'local';
}

export function getStorageStatus() {
  return {
    db: dbMode,
    dbHealthy,
    dbConfigured: Boolean((process.env.DATABASE_URL || '').trim()),
    lastDbError: lastDbError || undefined,
    media: getMediaBackendMode(),
    s3Configured: isS3Configured(),
  };
}

async function ensureSchema(client: pg.PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS tc_accounts (
      uid TEXT PRIMARY KEY,
      username_lower TEXT UNIQUE NOT NULL,
      email_lower TEXT,
      phone_norm TEXT,
      role TEXT NOT NULL DEFAULT 'member',
      status TEXT NOT NULL DEFAULT 'active',
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_tc_accounts_email_lower
      ON tc_accounts (email_lower)
      WHERE email_lower IS NOT NULL AND email_lower <> '';

    CREATE INDEX IF NOT EXISTS idx_tc_accounts_phone_norm
      ON tc_accounts (phone_norm)
      WHERE phone_norm IS NOT NULL AND phone_norm <> '';

    CREATE TABLE IF NOT EXISTS tc_sessions (
      id TEXT PRIMARY KEY,
      uid TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      revoked_at TIMESTAMPTZ,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_tc_sessions_uid ON tc_sessions (uid);
    CREATE INDEX IF NOT EXISTS idx_tc_sessions_expires_at ON tc_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS tc_records (
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      sort_idx INTEGER NOT NULL DEFAULT 0,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (collection, id)
    );

    CREATE INDEX IF NOT EXISTS idx_tc_records_collection ON tc_records (collection, sort_idx);

    CREATE TABLE IF NOT EXISTS tc_meta (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS tc_media_files (
      filename TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

function getRecordId(collection: string, item: any, fallbackIdx: number): string {
  if (item && typeof item.id === 'string' && item.id.trim()) return item.id.trim();
  if (collection === 'follows' && item) {
    return `${String(item.followerId || '')}::${String(item.followingId || '')}`;
  }
  return `row_${fallbackIdx}`;
}

async function readStateFromPostgres(client: pg.PoolClient): Promise<Record<string, any> | null> {
  const [accRes, sessRes, recRes, metaRes] = await Promise.all([
    client.query('SELECT data FROM tc_accounts ORDER BY created_at ASC, uid ASC'),
    client.query('SELECT data FROM tc_sessions'),
    client.query('SELECT collection, data FROM tc_records ORDER BY collection ASC, sort_idx ASC'),
    client.query('SELECT key, value FROM tc_meta'),
  ]);

  const accounts = accRes.rows.map((r) => r.data);
  const sessions = sessRes.rows.map((r) => r.data);
  const hasAnyMeta = metaRes.rows.length > 0;
  const hasAnyData = accounts.length > 0 || sessions.length > 0 || recRes.rows.length > 0 || hasAnyMeta;
  if (!hasAnyData) return null;

  const state: Record<string, any> = {
    accounts,
    sessions,
    recoveryLockouts: {},
  };
  for (const key of COLLECTION_KEYS) {
    state[key] = [];
  }
  for (const row of recRes.rows) {
    const col = String(row.collection);
    if (!Array.isArray(state[col])) state[col] = [];
    state[col].push(row.data);
  }
  for (const row of metaRes.rows) {
    if (row.key === 'settings') state.settings = row.value;
    if (row.key === 'recoveryLockouts') state.recoveryLockouts = row.value;
  }
  return state;
}

async function writeFullSnapshotToPostgres(state: Record<string, any>): Promise<void> {
  if (!pool) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Upsert accounts (preserving exact UIDs, password hashes, roles)
    const accounts: any[] = Array.isArray(state.accounts) ? state.accounts : [];
    const seenUids: string[] = [];
    for (const acc of accounts) {
      if (!acc || typeof acc.uid !== 'string' || !acc.uid) continue;
      seenUids.push(acc.uid);
      const usernameLower = String(acc.username || acc.uid).trim().toLowerCase();
      const emailLower = acc.email ? String(acc.email).trim().toLowerCase() : null;
      const phoneNorm = acc.phone ? String(acc.phone).trim() : null;
      const shouldWriteRole = explicitRoleWrites.has(acc.uid);
      const upsertRes = await client.query(
        shouldWriteRole
          ? `INSERT INTO tc_accounts (uid, username_lower, email_lower, phone_norm, role, status, data, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, COALESCE($8::timestamptz, NOW()), NOW())
             ON CONFLICT (uid) DO UPDATE SET
               username_lower = EXCLUDED.username_lower,
               email_lower = EXCLUDED.email_lower,
               phone_norm = EXCLUDED.phone_norm,
               role = EXCLUDED.role,
               status = EXCLUDED.status,
               data = EXCLUDED.data,
               updated_at = NOW()
             RETURNING role`
          : `INSERT INTO tc_accounts (uid, username_lower, email_lower, phone_norm, role, status, data, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, COALESCE($8::timestamptz, NOW()), NOW())
             ON CONFLICT (uid) DO UPDATE SET
               username_lower = EXCLUDED.username_lower,
               email_lower = EXCLUDED.email_lower,
               phone_norm = EXCLUDED.phone_norm,
               role = tc_accounts.role,
               status = EXCLUDED.status,
               data = jsonb_set(EXCLUDED.data, '{role}', to_jsonb(tc_accounts.role)),
               updated_at = NOW()
             RETURNING role`,
        [
          acc.uid,
          usernameLower,
          emailLower || null,
          phoneNorm || null,
          String(acc.role || 'member'),
          String(acc.status || 'active'),
          JSON.stringify(acc),
          acc.createdAt || null,
        ]
      );
      if (shouldWriteRole) {
        explicitRoleWrites.delete(acc.uid);
      } else if (upsertRes.rows[0]?.role && upsertRes.rows[0].role !== acc.role) {
        acc.role = String(upsertRes.rows[0].role);
      }
    }
    if (seenUids.length > 0) {
      await client.query('DELETE FROM tc_accounts WHERE NOT (uid = ANY($1::text[]))', [seenUids]);
    } else {
      await client.query('DELETE FROM tc_accounts');
    }

    // Sync sessions
    const sessions: any[] = Array.isArray(state.sessions) ? state.sessions : [];
    const seenSessionIds: string[] = [];
    for (const sess of sessions) {
      if (!sess || typeof sess.id !== 'string' || !sess.id) continue;
      seenSessionIds.push(sess.id);
      await client.query(
        `INSERT INTO tc_sessions (id, uid, expires_at, revoked_at, data, updated_at)
         VALUES ($1, $2, $3, $4::timestamptz, $5::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET
           uid = EXCLUDED.uid,
           expires_at = EXCLUDED.expires_at,
           revoked_at = EXCLUDED.revoked_at,
           data = EXCLUDED.data,
           updated_at = NOW()`,
        [
          sess.id,
          String(sess.uid || ''),
          Number(sess.expiresAt) || 0,
          sess.revokedAt || null,
          JSON.stringify(sess),
        ]
      );
    }
    if (seenSessionIds.length > 0) {
      await client.query('DELETE FROM tc_sessions WHERE NOT (id = ANY($1::text[]))', [seenSessionIds]);
    } else {
      await client.query('DELETE FROM tc_sessions');
    }

    // Sync generic collections preserving array order
    for (const col of COLLECTION_KEYS) {
      const items: any[] = Array.isArray(state[col]) ? state[col] : [];
      const seenIds: string[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const id = getRecordId(col, item, i);
        seenIds.push(id);
        await client.query(
          `INSERT INTO tc_records (collection, id, sort_idx, data, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (collection, id) DO UPDATE SET
             sort_idx = EXCLUDED.sort_idx,
             data = EXCLUDED.data,
             updated_at = NOW()`,
          [col, id, i, JSON.stringify(item)]
        );
      }
      if (seenIds.length > 0) {
        await client.query(
          'DELETE FROM tc_records WHERE collection = $1 AND NOT (id = ANY($2::text[]))',
          [col, seenIds]
        );
      } else {
        await client.query('DELETE FROM tc_records WHERE collection = $1', [col]);
      }
    }

    // Sync metadata
    await client.query(
      `INSERT INTO tc_meta (key, value, updated_at)
       VALUES ('settings', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(state.settings || {})]
    );
    await client.query(
      `INSERT INTO tc_meta (key, value, updated_at)
       VALUES ('recoveryLockouts', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(state.recoveryLockouts || {})]
    );

    await client.query('COMMIT');
    dbHealthy = true;
    lastDbError = null;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    dbHealthy = false;
    lastDbError = (err as Error)?.message || 'PostgreSQL write failed';
    logEvent('error', 'postgres_write_failed', { reason: lastDbError });
    throw err;
  } finally {
    client.release();
  }
}

export async function initStorage(jsonDbFile: string, uploadsDir: string): Promise<{
  mode: DbBackendMode;
  initialState: Record<string, any> | null;
}> {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    dbMode = 'json';
    dbHealthy = true;
    lastDbError = null;
    logEvent('warn', 'storage_json_fallback', {
      message: 'DATABASE_URL not set. Using local JSON file storage (not durable on ephemeral hosts like Render).',
    });
    return { mode: 'json', initialState: null };
  }

  try {
    pool = new Pool(buildPgPoolConfig(databaseUrl));
    pool.on('error', (err) => {
      dbHealthy = false;
      lastDbError = err?.message || 'PostgreSQL pool error';
      logEvent('error', 'postgres_pool_error', { reason: lastDbError });
    });

    const client = await pool.connect();
    try {
      await ensureSchema(client);
      let existing = await readStateFromPostgres(client);

      // Idempotent first-run import from local JSON DB if Postgres is empty
      if (!existing && fs.existsSync(jsonDbFile)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(jsonDbFile, 'utf-8'));
          if (parsed && Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
            client.release();
            await writeFullSnapshotToPostgres(parsed);
            const recheck = await pool.connect();
            try {
              existing = await readStateFromPostgres(recheck);
            } finally {
              recheck.release();
            }
            logEvent('info', 'postgres_initial_import_complete', {
              accountsImported: parsed.accounts.length,
            });
            // Also import any existing local uploads into tc_media_files
            if (fs.existsSync(uploadsDir)) {
              const files = fs.readdirSync(uploadsDir);
              let mediaImported = 0;
              for (const fname of files) {
                if (fname.startsWith('.')) continue;
                const fp = path.join(uploadsDir, fname);
                if (!fs.statSync(fp).isFile()) continue;
                const buf = fs.readFileSync(fp);
                const ext = path.extname(fname).toLowerCase();
                const mime =
                  ext === '.png'
                    ? 'image/png'
                    : ext === '.jpg' || ext === '.jpeg'
                    ? 'image/jpeg'
                    : ext === '.webp'
                    ? 'image/webp'
                    : ext === '.gif'
                    ? 'image/gif'
                    : ext === '.mp4'
                    ? 'video/mp4'
                    : ext === '.webm'
                    ? 'video/webm'
                    : ext === '.pdf'
                    ? 'application/pdf'
                    : 'application/octet-stream';
                await pool.query(
                  `INSERT INTO tc_media_files (filename, mime_type, size_bytes, data)
                   VALUES ($1, $2, $3, $4)
                   ON CONFLICT (filename) DO NOTHING`,
                  [fname, mime, buf.length, buf]
                );
                mediaImported += 1;
              }
              if (mediaImported > 0) {
                logEvent('info', 'postgres_media_import_complete', { mediaImported });
              }
            }
            dbMode = 'postgres';
            dbHealthy = true;
            lastDbError = null;
            return { mode: 'postgres', initialState: existing };
          }
        } catch (impErr) {
          logEvent('warn', 'postgres_initial_import_skipped', {
            reason: (impErr as Error)?.message,
          });
        }
      }

      dbMode = 'postgres';
      dbHealthy = true;
      lastDbError = null;
      logEvent('info', 'storage_postgres_ready', {
        accounts: existing?.accounts?.length || 0,
        media: getMediaBackendMode(),
      });
      return { mode: 'postgres', initialState: existing };
    } finally {
      try {
        client.release();
      } catch {
        // already released during import
      }
    }
  } catch (err) {
    dbHealthy = false;
    lastDbError = (err as Error)?.message || 'PostgreSQL connection failed';
    logEvent('error', 'storage_postgres_init_failed', { reason: lastDbError });
    // In production when DATABASE_URL is explicitly set, surface the error loudly rather than silently dropping data
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`Failed to connect to PostgreSQL database: ${lastDbError}`);
    }
    pool = null;
    dbMode = 'json';
    return { mode: 'json', initialState: null };
  }
}

export function schedulePostgresPersist(snapshot: Record<string, any>): void {
  if (dbMode !== 'postgres' || !pool) return;
  pendingSnapshot = snapshot;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushStorage();
  }, 150);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

export async function flushStorage(): Promise<void> {
  if (dbMode !== 'postgres' || !pool) return;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (flushInFlight) {
    await flushInFlight;
    if (!pendingSnapshot) return;
  }
  const snap = pendingSnapshot;
  pendingSnapshot = null;
  if (!snap) return;

  flushInFlight = writeFullSnapshotToPostgres(snap)
    .catch(() => {
      // keep error recorded in dbHealthy / lastDbError
    })
    .finally(() => {
      flushInFlight = null;
      if (pendingSnapshot) {
        void flushStorage();
      }
    });
  await flushInFlight;
}

export function isStorageFlushPending(): boolean {
  return Boolean(flushInFlight || flushTimer || pendingSnapshot);
}

export async function readAccountRoleFromPostgres(uid: string): Promise<string | null> {
  if (dbMode !== 'postgres' || !pool || !uid) return null;
  try {
    const res = await pool.query('SELECT role FROM tc_accounts WHERE uid = $1 LIMIT 1', [uid]);
    if (res.rows.length === 0) return null;
    return String(res.rows[0].role || '').trim() || null;
  } catch {
    return null;
  }
}

export async function pingStorage(): Promise<boolean> {
  if (dbMode !== 'postgres' || !pool) return true;
  try {
    await pool.query('SELECT 1');
    dbHealthy = true;
    lastDbError = null;
    return true;
  } catch (err) {
    dbHealthy = false;
    lastDbError = (err as Error)?.message || 'Ping failed';
    return false;
  }
}

export async function closeStorage(): Promise<void> {
  await flushStorage().catch(() => {});
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
  }
}

// ------------------------------------------------------------
// Durable Media Storage (S3/R2 -> Postgres BYTEA -> local disk)
// ------------------------------------------------------------
function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

async function uploadToS3Compatible(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const endpointRaw = (process.env.S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = (process.env.S3_BUCKET || '').trim();
  const region = (process.env.S3_REGION || 'auto').trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || '').trim();
  const publicBase = (process.env.S3_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  const objectKey = `uploads/${fileName}`;
  const targetUrl = new URL(`${endpointRaw}/${bucket}/${objectKey}`);
  const host = targetUrl.host;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(buffer);

  const canonicalHeaders =
    `content-type:${mimeType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [
    'PUT',
    targetUrl.pathname,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const resp = await fetch(targetUrl.toString(), {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: authorization,
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(25_000),
  });
  if (!resp.ok) {
    throw new Error(`Object storage upload failed (${resp.status}).`);
  }
  if (publicBase) return `${publicBase}/${objectKey}`;
  return `${endpointRaw}/${bucket}/${objectKey}`;
}

export async function persistMediaFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer,
  localUploadsDir: string
): Promise<{ url: string; backend: MediaBackendMode }> {
  // 1. S3 / Cloudflare R2 compatible durable object storage
  if (isS3Configured()) {
    const publicUrl = await uploadToS3Compatible(fileName, mimeType, buffer);
    return { url: publicUrl, backend: 's3' };
  }

  // 2. PostgreSQL durable BYTEA fallback (survives Render restarts/redeploys!)
  if (dbMode === 'postgres' && pool) {
    await pool.query(
      `INSERT INTO tc_media_files (filename, mime_type, size_bytes, data)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (filename) DO UPDATE SET
         mime_type = EXCLUDED.mime_type,
         size_bytes = EXCLUDED.size_bytes,
         data = EXCLUDED.data`,
      [fileName, mimeType, buffer.length, buffer]
    );
    return { url: `/uploads/${fileName}`, backend: 'postgres' };
  }

  // 3. Local disk fallback (for local development without DATABASE_URL / S3)
  const targetPath = path.resolve(localUploadsDir, fileName);
  if (!targetPath.startsWith(localUploadsDir + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(targetPath, buffer);
  return { url: `/uploads/${fileName}`, backend: 'local' };
}

export async function getMediaFileFromPostgres(
  fileName: string
): Promise<{ mimeType: string; data: Buffer } | null> {
  if (dbMode !== 'postgres' || !pool) return null;
  const safeName = path.basename(fileName);
  if (!safeName || safeName !== fileName) return null;
  const res = await pool.query(
    'SELECT mime_type, data FROM tc_media_files WHERE filename = $1 LIMIT 1',
    [safeName]
  );
  if (res.rows.length === 0) return null;
  return {
    mimeType: String(res.rows[0].mime_type || 'application/octet-stream'),
    data: res.rows[0].data as Buffer,
  };
}

export async function listPostgresMediaCount(): Promise<number> {
  if (dbMode !== 'postgres' || !pool) return 0;
  try {
    const res = await pool.query('SELECT COUNT(*)::int AS cnt FROM tc_media_files');
    return res.rows[0]?.cnt || 0;
  } catch {
    return 0;
  }
}
