// READ ONE SECOND-COPY BACKUP BACK, offline:
//   node scripts/backup-decrypt.mjs <downloaded file> <key file> [expected sha256] > dump.json
// Refuses an unsigned or wrongly signed copy, a copy whose signed date does not match its file name (keep the name as downloaded), and a changed or
// malformed one. Given the sha256 the run recorded, it also refuses any other copy. The dump then goes through the usual verify (lib/backupVerify.ts).
import { readFileSync } from 'node:fs';
import { decryptBackup, readKeyFile } from '../lib/backupEnvelope.ts';
const [file, keyFile, expect] = process.argv.slice(2);
if (!file || !keyFile) { console.error('Usage: node scripts/backup-decrypt.mjs <file> <key file> [expected sha256]'); process.exit(1); }
try {
  process.stdout.write(decryptBackup(readFileSync(file), readKeyFile(readFileSync(keyFile, 'utf8')), { fileName: file, expectSha256: expect }));
  if (!expect) console.error('Note: no expected sha256 given; the copy was checked by its signature and its name only.');
} catch (e) { console.error(`Not decrypted: ${e instanceof Error ? e.message : e}`); process.exit(1); }
