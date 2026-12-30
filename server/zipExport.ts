import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Precomputed CRC32 table for standard ZIP archives
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { dosTime, dosDate };
}

interface ZipEntryInput {
  relPath: string;
  data: Buffer;
  mtime: Date;
}

function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const normalizedPath = entry.relPath.replace(/\\/g, '/');
    const nameBuf = Buffer.from(normalizedPath, 'utf-8');
    const crc = crc32(entry.data);
    const uncompressedSize = entry.data.length;
    const compressed = zlib.deflateRawSync(entry.data, { level: 6 });
    const compressedSize = compressed.length;
    const useStore = compressedSize >= uncompressedSize;
    const payload = useStore ? entry.data : compressed;
    const method = useStore ? 0 : 8;
    const { dosTime, dosDate } = toDosDateTime(entry.mtime);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localChunks.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressedSize, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirSize = centralChunks.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, ...centralChunks, eocd]);
}

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.aistudio',
  'dist',
  'dist-server',
  'dev-dist',
  'data',
  'uploads',
  'backups',
  'tmp',
  '.firebase',
]);

const ALLOWED_ROOT_FILES = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'server.ts',
  'eslint.config.js',
  'Dockerfile',
  '.dockerignore',
  '.gitignore',
  '.env.example',
  'firestore.rules',
  'storage.rules',
  'firebase-blueprint.json',
  'metadata.json',
  'CLOUD_RUN_DEPLOY.md',
  'DEPLOYMENT_AND_HOSTING.md',
  'STORAGE_ARCHITECTURE.md',
  'security_spec.md',
  'README.md',
]);

const ALLOWED_ROOT_DIRS = new Set(['src', 'server', 'public', 'scripts']);

function isSensitiveFileName(fileName: string, relPath: string): boolean {
  const lower = fileName.toLowerCase();
  const relLower = relPath.toLowerCase();

  // Always allow safe template
  if (lower === '.env.example') return false;

  // Exclude all real environment files
  if (lower === '.env' || lower.startsWith('.env.')) return true;

  // Exclude private keys, certificates, keystores, and service accounts
  if (
    lower.endsWith('.pem') ||
    lower.endsWith('.key') ||
    lower.endsWith('.p12') ||
    lower.endsWith('.pfx') ||
    lower.endsWith('.keystore') ||
    lower.endsWith('.jks') ||
    lower.endsWith('.sqlite') ||
    lower.endsWith('.sqlite3') ||
    lower.endsWith('.db') ||
    lower.endsWith('.log') ||
    lower.endsWith('.zip') ||
    lower.endsWith('.tmp')
  ) {
    return true;
  }

  if (
    lower.includes('service-account') ||
    lower.includes('serviceaccount') ||
    lower.includes('credentials') ||
    lower.includes('private-key') ||
    lower.includes('teenconn-db') ||
    lower.includes('firebase-adminsdk')
  ) {
    return true;
  }

  // Exclude uploaded user assets if somehow stored under public/uploads
  if (relLower.startsWith('public/uploads/') || relLower.startsWith('public/assets/aistudio/')) {
    return true;
  }

  return false;
}

function collectFiles(rootDir: string, currentDir: string, out: ZipEntryInput[], maxBytes: number, state: { bytes: number }) {
  const items = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const item of items) {
    const abs = path.join(currentDir, item.name);
    const rel = path.relative(rootDir, abs).replace(/\\/g, '/');

    if (item.isDirectory()) {
      if (EXCLUDED_DIRS.has(item.name)) continue;
      if (currentDir === rootDir && !ALLOWED_ROOT_DIRS.has(item.name)) continue;
      collectFiles(rootDir, abs, out, maxBytes, state);
      continue;
    }

    if (!item.isFile()) continue;
    if (currentDir === rootDir && !ALLOWED_ROOT_FILES.has(item.name)) continue;
    if (isSensitiveFileName(item.name, rel)) continue;

    const stat = fs.statSync(abs);
    // Skip any unexpectedly large binary (> 10 MB)
    if (stat.size > 10 * 1024 * 1024) continue;
    if (state.bytes + stat.size > maxBytes) continue;

    const data = fs.readFileSync(abs);
    state.bytes += data.length;
    out.push({ relPath: rel, data, mtime: stat.mtime });
  }
}

export function createSafeProjectZip(rootDir: string): {
  buffer: Buffer;
  filesCount: number;
  totalUncompressedBytes: number;
  excludedNotice: string[];
} {
  const entries: ZipEntryInput[] = [];
  const state = { bytes: 0 };
  const maxBytes = 60 * 1024 * 1024;

  collectFiles(rootDir, rootDir, entries, maxBytes, state);

  // Sort deterministically for clean archive structure
  entries.sort((a, b) => a.relPath.localeCompare(b.relPath));

  // Include a clean safety README inside the exported archive
  const exportNotes = [
    '# TeenConnect Safe Source Export',
    '',
    `Exported at: ${new Date().toISOString()}`,
    `Included source files: ${entries.length}`,
    '',
    '## Security Exclusions Applied',
    'The following sensitive paths and secrets were intentionally EXCLUDED:',
    '- Real `.env` and `.env.*` files (only safe `.env.example` is included)',
    '- `data/` (live user database and accounts)',
    '- `uploads/` (private uploaded media)',
    '- `backups/`',
    '- `node_modules/`, `dist/`, `dist-server/`, `dev-dist/`, `.git/`',
    '- Any `*.pem`, `*.key`, `*.keystore`, `*service-account*.json`, or credential files',
    '',
    '## Quick Start',
    '1. Copy `.env.example` to `.env` and set your own `SESSION_SECRET` and optional keys.',
    '2. Run `npm install`.',
    '3. Run `npm run dev` for local development, or `npm run build && npm run build:server` for production.',
    '4. See `DEPLOYMENT_AND_HOSTING.md` and `STORAGE_ARCHITECTURE.md` for hosting and database setup.',
    '',
  ].join('\n');

  entries.push({
    relPath: 'EXPORT_README.md',
    data: Buffer.from(exportNotes, 'utf-8'),
    mtime: new Date(),
  });

  const buffer = buildZipBuffer(entries);
  return {
    buffer,
    filesCount: entries.length,
    totalUncompressedBytes: state.bytes,
    excludedNotice: [
      '.env / .env.* secrets',
      'data/ (live user records)',
      'uploads/ (user media)',
      'backups/',
      'node_modules/ & build artifacts',
      'private keys, keystores & service accounts',
    ],
  };
}
