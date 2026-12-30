// THE SECOND BACKUP COPY'S KEY PAIR, made on the owner's own computer, offline, in one run:
//   node scripts/backup-keygen.mjs <file for the private key>
// It writes the PRIVATE key to the file named (refusing to overwrite one) and prints only the PUBLIC key, one line, for Render's BACKUP_PUBKEY.
// Keep the private-key file in the password manager and on one offline copy; it never goes to Supabase, Render, GitHub or a chat.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
const out = process.argv[2];
if (!out) { console.error('Usage: node scripts/backup-keygen.mjs <file for the private key>'); process.exit(1); }
if (existsSync(out)) { console.error(`${out} exists already; nothing written.`); process.exit(1); }
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 4096, publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
writeFileSync(out, privateKey, { mode: 0o600, flag: 'wx' });
console.log(Buffer.from(publicKey).toString('base64'));
