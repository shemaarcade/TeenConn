import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import pg from 'pg';

const { Pool } = pg;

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
  'securityEvents',
];

function getRecordId(col, item, idx) {
  if (item && typeof item.id === 'string' && item.id.trim()) return item.id.trim();
  if (col === 'follows' && item) return `${item.followerId || ''}::${item.followingId || ''}`;
  return `row_${idx}`;
}

function guessMime(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.ogg': 'audio/ogg',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.pdf': 'application/pdf',
  };
  return map[ext] || 'application/octet-stream';
}

async function main() {
  const root = process.cwd();
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    throw new Error('Set DATABASE_URL before running migration to PostgreSQL.');
  }

  const inputFile = process.argv[2]
    ? path.resolve(root, process.argv[2])
    : path.resolve(root, 'data', 'teenconn-db.json');

  if (!fs.existsSync(inputFile)) {
    throw new Error(`Input export/database file not found: ${inputFile}`);
  }

  const data = JSON.parse(fs.readFileSync(inputFile, 'utf-8'));
  if (!data || !Array.isArray(data.accounts)) {
    throw new Error('Invalid export file: missing accounts array.');
  }

  // Validate accounts before opening a transaction
  const seenUids = new Set();
  const seenUsernames = new Set();
  for (const acc of data.accounts) {
    if (!acc.uid || !acc.username || !acc.passwordHash) {
      throw new Error(`Invalid account record missing uid/username/passwordHash: ${JSON.stringify(acc?.username || acc?.uid)}`);
    }
    if (seenUids.has(acc.uid)) {
      throw new Error(`Duplicate UID in source file: ${acc.uid}`);
    }
    const uname = String(acc.username).trim().toLowerCase();
    if (seenUsernames.has(uname)) {
      throw new Error(`Duplicate username in source file: ${uname}`);
    }
    seenUids.add(acc.uid);
    seenUsernames.add(uname);
  }

  const isLocal = /localhost|127\.0\.0\.1|sslmode=disable/i.test(databaseUrl);
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });

  const client = await pool.connect();
  try {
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
      CREATE TABLE IF NOT EXISTS tc_records (
        collection TEXT NOT NULL,
        id TEXT NOT NULL,
        sort_idx INTEGER NOT NULL DEFAULT 0,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (collection, id)
      );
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

    await client.query('BEGIN');

    let accountsInserted = 0;
    let accountsSkipped = 0;
    for (const acc of data.accounts) {
      const usernameLower = String(acc.username).trim().toLowerCase();
      const emailLower = acc.email ? String(acc.email).trim().toLowerCase() : null;
      const phoneNorm = acc.phone ? String(acc.phone).trim() : null;
      const res = await client.query(
        `INSERT INTO tc_accounts (uid, username_lower, email_lower, phone_norm, role, status, data, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, COALESCE($8::timestamptz, NOW()), NOW())
         ON CONFLICT DO NOTHING`,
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
      if (res.rowCount > 0) accountsInserted += 1;
      else accountsSkipped += 1;
    }

    const recordCounts = {};
    for (const col of COLLECTION_KEYS) {
      const items = Array.isArray(data[col]) ? data[col] : [];
      let inserted = 0;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const id = getRecordId(col, item, i);
        const res = await client.query(
          `INSERT INTO tc_records (collection, id, sort_idx, data, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (collection, id) DO NOTHING`,
          [col, id, i, JSON.stringify(item)]
        );
        if (res.rowCount > 0) inserted += 1;
      }
      recordCounts[col] = { source: items.length, inserted };
    }

    if (data.settings && typeof data.settings === 'object' && Object.keys(data.settings).length > 0) {
      await client.query(
        `INSERT INTO tc_meta (key, value, updated_at)
         VALUES ('settings', $1::jsonb, NOW())
         ON CONFLICT (key) DO NOTHING`,
        [JSON.stringify(data.settings)]
      );
    }

    // Migrate local uploaded files into PostgreSQL durable bytea storage idempotently
    const uploadsDir = path.resolve(root, 'uploads');
    let mediaInserted = 0;
    if (fs.existsSync(uploadsDir)) {
      for (const fname of fs.readdirSync(uploadsDir)) {
        if (fname.startsWith('.')) continue;
        const fp = path.join(uploadsDir, fname);
        if (!fs.statSync(fp).isFile()) continue;
        const buf = fs.readFileSync(fp);
        const res = await client.query(
          `INSERT INTO tc_media_files (filename, mime_type, size_bytes, data)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (filename) DO NOTHING`,
          [fname, guessMime(fname), buf.length, buf]
        );
        if (res.rowCount > 0) mediaInserted += 1;
      }
    }

    await client.query('COMMIT');

    // Post-migration verification query
    const verifyAcc = await client.query('SELECT COUNT(*)::int AS cnt FROM tc_accounts');
    const verifyMedia = await client.query('SELECT COUNT(*)::int AS cnt FROM tc_media_files');

    console.log('Idempotent PostgreSQL migration completed!');
    console.log(`Accounts: inserted=${accountsInserted}, alreadyPresent=${accountsSkipped}, totalInPostgres=${verifyAcc.rows[0].cnt}`);
    console.log(`Media files: inserted=${mediaInserted}, totalInPostgres=${verifyMedia.rows[0].cnt}`);
    console.log('Collections:', JSON.stringify(recordCounts));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
