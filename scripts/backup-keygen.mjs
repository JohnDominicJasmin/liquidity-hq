// THE SECOND BACKUP COPY'S KEYS, made on the owner's own computer, offline, in one run:
//   node scripts/backup-keygen.mjs <file for the private keys>
// It makes two pairs: RSA-4096 (encryption) and Ed25519 (signing). It writes ONE file (refusing to overwrite one) with the RSA private key and the Ed25519
// verify key, and prints the two values for Render: BACKUP_PUBKEY and BACKUP_SIGNKEY. Keep the file in the password manager and on one offline copy; it never
// goes to Supabase, Render, GitHub or a chat. Paste the two printed values into Render yourself.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
const out = process.argv[2];
if (!out) { console.error('Usage: node scripts/backup-keygen.mjs <file for the private keys>'); process.exit(1); }
if (existsSync(out)) { console.error(`${out} exists already; nothing written.`); process.exit(1); }
const rsa = generateKeyPairSync('rsa', { modulusLength: 4096, publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ed = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'der' } });
writeFileSync(out, `${rsa.privateKey.trim()}\n${ed.publicKey.trim()}\n`, { mode: 0o600, flag: 'wx' });
console.log(`BACKUP_PUBKEY=${Buffer.from(rsa.publicKey).toString('base64')}`);
console.log(`BACKUP_SIGNKEY=${Buffer.from(ed.privateKey).toString('base64')}`);
