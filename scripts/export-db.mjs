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

async function exportFromPostgres(databaseUrl) {
  const isLocal = /localhost|127\.0\.0\.1|sslmode=disable/i.test(databaseUrl);
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });
  try {
    const [accRes, recRes, metaRes, mediaRes] = await Promise.all([
      pool.query('SELECT data FROM tc_accounts ORDER BY created_at ASC, uid ASC'),
      pool.query('SELECT collection, data FROM tc_records ORDER BY collection ASC, sort_idx ASC'),
      pool.query('SELECT key, value FROM tc_meta'),
      pool.query('SELECT filename, mime_type, size_bytes FROM tc_media_files ORDER BY created_at ASC'),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'postgres',
      note: 'Sessions and active reset tokens are intentionally excluded. All user UIDs, password hashes, roles, and content are preserved.',
      accounts: accRes.rows.map((r) => r.data),
      mediaManifest: mediaRes.rows,
      settings: {},
    };
    for (const key of COLLECTION_KEYS) payload[key] = [];
    for (const row of recRes.rows) {
      if (COLLECTION_KEYS.includes(row.collection)) {
        payload[row.collection].push(row.data);
      }
    }
    for (const row of metaRes.rows) {
      if (row.key === 'settings') payload.settings = row.value;
    }
    return payload;
  } finally {
    await pool.end();
  }
}

function exportFromJson(dbFile) {
  if (!fs.existsSync(dbFile)) {
    throw new Error(`Database file not found at ${dbFile}`);
  }
  const raw = JSON.parse(fs.readFileSync(dbFile, 'utf-8'));
  const payload = {
    exportedAt: new Date().toISOString(),
    source: 'json',
    note: 'Sessions and active reset tokens are intentionally excluded. All user UIDs, password hashes, roles, and content are preserved.',
    accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
    settings: raw.settings || {},
    mediaManifest: [],
  };
  for (const key of COLLECTION_KEYS) {
    payload[key] = Array.isArray(raw[key]) ? raw[key] : [];
  }
  const uploadsDir = path.resolve(path.dirname(dbFile), '..', 'uploads');
  if (fs.existsSync(uploadsDir)) {
    payload.mediaManifest = fs
      .readdirSync(uploadsDir)
      .filter((f) => !f.startsWith('.') && fs.statSync(path.join(uploadsDir, f)).isFile())
      .map((filename) => ({
        filename,
        size_bytes: fs.statSync(path.join(uploadsDir, filename)).size,
      }));
  }
  return payload;
}

async function main() {
  const root = process.cwd();
  const dbFile = path.resolve(root, 'data', 'teenconn-db.json');
  const backupsDir = path.resolve(root, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });

  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  const data = databaseUrl ? await exportFromPostgres(databaseUrl) : exportFromJson(dbFile);

  // Basic integrity check before saving
  const uids = new Set();
  for (const acc of data.accounts) {
    if (!acc.uid || !acc.username || !acc.passwordHash) {
      console.warn(`Warning: account missing uid/username/passwordHash: ${acc?.username || acc?.uid}`);
    }
    if (uids.has(acc.uid)) {
      throw new Error(`Duplicate UID detected in export: ${acc.uid}`);
    }
    uids.add(acc.uid);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = process.argv[2]
    ? path.resolve(root, process.argv[2])
    : path.resolve(backupsDir, `teenconn-export-${stamp}.json`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(data, null, 2), 'utf-8');

  console.log(`Export complete (${data.source}) -> ${path.relative(root, outPath)}`);
  console.log(
    `Counts: accounts=${data.accounts.length}, posts=${data.posts.length}, stories=${data.stories.length}, conversations=${data.conversations.length}, follows=${data.follows.length}, mediaFiles=${data.mediaManifest.length}`
  );
  const admins = data.accounts
    .filter((a) => ['super_admin', 'admin', 'moderator', 'support'].includes(a.role))
    .map((a) => `@${a.username} (${a.role})`);
  console.log(`Admin accounts preserved: ${admins.length > 0 ? admins.join(', ') : 'none'}`);
}

main().catch((err) => {
  console.error('Export failed:', err.message);
  process.exit(1);
});
