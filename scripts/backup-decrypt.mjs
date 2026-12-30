// READ ONE SECOND-COPY BACKUP BACK, offline:  node scripts/backup-decrypt.mjs <downloaded file> <private-key file> > dump.json
// Refuses a file whose tag or digest does not match. The dump then goes through the usual verify (lib/backupVerify.ts) and, to restore, Mode B.
import { readFileSync } from 'node:fs';
import { decryptBackup } from '../lib/backupEnvelope.ts';
const [file, keyFile] = process.argv.slice(2);
if (!file || !keyFile) { console.error('Usage: node scripts/backup-decrypt.mjs <file> <private-key file>'); process.exit(1); }
try { process.stdout.write(decryptBackup(readFileSync(file), readFileSync(keyFile, 'utf8'))); } catch (e) { console.error(`Not decrypted: ${e instanceof Error ? e.message : e}`); process.exit(1); }
