import fs from 'fs';
import path from 'path';

const root = process.cwd();
const dbFile = path.resolve(root, 'data', 'teenconn-db.json');
const backupsDir = path.resolve(root, 'backups');

if (!fs.existsSync(dbFile)) {
  console.log('No data/teenconn-db.json file found to back up.');
  process.exit(0);
}

fs.mkdirSync(backupsDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dest = path.resolve(backupsDir, `teenconn-db-${stamp}.json`);
if (!dest.startsWith(backupsDir + path.sep)) {
  throw new Error('Invalid backup destination path.');
}

fs.copyFileSync(dbFile, dest);
console.log(`Snapshot saved to ${path.relative(root, dest)}`);
