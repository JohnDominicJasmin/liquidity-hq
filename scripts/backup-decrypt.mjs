// READ ONE SECOND-COPY BACKUP BACK, offline:  node scripts/backup-decrypt.mjs <downloaded file> <private-key file> [expected sha256] > dump.json
// The expected sha256 is the one the run recorded (its health row and the backup's answer); give it, so only that copy is accepted.
// Refuses a file whose tag or digest does not match. The dump then goes through the usual verify (lib/backupVerify.ts) and, to restore, Mode B.
import { readFileSync } from 'node:fs';
import { decryptBackup } from '../lib/backupEnvelope.ts';
const [file, keyFile, expect] = process.argv.slice(2);
if (!file || !keyFile) { console.error('Usage: node scripts/backup-decrypt.mjs <file> <private-key file>'); process.exit(1); }
try { process.stdout.write(decryptBackup(readFileSync(file), readFileSync(keyFile, 'utf8'), expect)); if (!expect) console.error('Warning: no expected sha256 given, so the copy was not matched to a recorded run.'); } catch (e) { console.error(`Not decrypted: ${e instanceof Error ? e.message : e}`); process.exit(1); }
