/* THE SECOND BACKUP COPY'S ENVELOPE (version 2). Each copy is encrypted and signed on our server before it leaves:
 *   - a fresh 256-bit key encrypts the dump with AES-256-GCM, and that key is encrypted with the public key (RSA-OAEP, SHA-256): BACKUP_PUBKEY;
 *   - the envelope's parts, its date and the dump's SHA-256 are signed with an Ed25519 key: BACKUP_SIGNKEY.
 * The server holds only those two (it can write and sign, never read back). The owner keeps one file offline with the RSA private key and the Ed25519 verify key
 * (scripts/backup-keygen.mjs makes both pairs in one run). Reading a copy (scripts/backup-decrypt.mjs) refuses an unsigned or wrongly signed copy, a copy whose
 * signed date does not match its file name, a malformed one, and, given the digest the run recorded, any other copy. */
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, privateDecrypt, publicEncrypt, randomBytes, constants, sign, verify, type KeyObject } from 'node:crypto';

export interface BackupEnvelope { v: 2; alg: 'RSA-OAEP-256+A256GCM+Ed25519'; takenAt: string; key: string; iv: string; tag: string; sha256: string; data: string; sig: string }

const ALG = 'RSA-OAEP-256+A256GCM+Ed25519' as const;

/** The copy's file name, from the date inside its signed part: a renamed or replayed copy no longer matches. */
export function backupCopyName(takenAt: string): string {
  return `backup-${takenAt.replace(/[:.]/g, '-')}.json.enc`;
}

/** A key as an env var or the key file holds it: a PEM, or base64 of the DER (SPKI for a public key, PKCS#8 for a private one). */
function keyFrom(value: string, kind: 'public' | 'private'): KeyObject {
  const v = value.trim();
  if (v.includes('BEGIN')) return kind === 'public' ? createPublicKey(v) : createPrivateKey(v);
  const der = Buffer.from(v, 'base64');
  return kind === 'public' ? createPublicKey({ key: der, format: 'der', type: 'spki' }) : createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
}

/** The bytes the signature covers: every field but the signature itself, in a fixed order. */
function signedBytes(e: Omit<BackupEnvelope, 'sig'>): Buffer {
  return Buffer.from([e.v, e.alg, e.takenAt, e.key, e.iv, e.tag, e.sha256, e.data].join('\n'));
}

export function encryptBackup(clear: Buffer, publicKey: string, signKey: string, takenAt: string): Buffer {
  const dataKey = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', dataKey, iv, { authTagLength: 16 });
  const data = Buffer.concat([cipher.update(clear), cipher.final()]);
  const key = publicEncrypt({ key: keyFrom(publicKey, 'public'), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, dataKey);
  const body: Omit<BackupEnvelope, 'sig'> = {
    v: 2, alg: ALG, takenAt,
    key: key.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
    sha256: createHash('sha256').update(clear).digest('hex'), data: data.toString('base64'),
  };
  const sig = sign(null, signedBytes(body), keyFrom(signKey, 'private')).toString('base64');
  return Buffer.from(JSON.stringify({ ...body, sig } satisfies BackupEnvelope));
}

/** The owner's key file: the RSA private key and the Ed25519 verify key, both PEM, in one file. */
export function readKeyFile(text: string): { privateKey: string; verifyKey: string } {
  const priv = text.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)?.[0];
  const pub = text.match(/-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/)?.[0];
  if (!priv || !pub) throw new Error('the key file needs the private key and the verify key');
  return { privateKey: priv, verifyKey: pub };
}

export function decryptBackup(file: Buffer, keys: { privateKey: string; verifyKey: string }, check: { fileName?: string; expectSha256?: string } = {}): Buffer {
  const env = JSON.parse(file.toString('utf8')) as Partial<BackupEnvelope>;
  if (env.v !== 2 || env.alg !== ALG || typeof env.sig !== 'string' || !env.sig) throw new Error('not a signed version 2 backup copy');
  const { sig, ...body } = env as BackupEnvelope;
  if (!verify(null, signedBytes(body), keyFrom(keys.verifyKey, 'public'), Buffer.from(sig, 'base64'))) throw new Error('signature does not match');
  if (check.fileName !== undefined && check.fileName.replace(/^.*[\\/]/, '') !== backupCopyName(body.takenAt)) throw new Error('the signed date does not match the file name');
  const dataKey = privateDecrypt({ key: keyFrom(keys.privateKey, 'private'), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(body.key, 'base64'));
  const iv = Buffer.from(body.iv, 'base64'), tag = Buffer.from(body.tag, 'base64');
  if (dataKey.length !== 32 || iv.length !== 12 || tag.length !== 16) throw new Error('malformed envelope');
  const decipher = createDecipheriv('aes-256-gcm', dataKey, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  const clear = Buffer.concat([decipher.update(Buffer.from(body.data, 'base64')), decipher.final()]);   // a changed byte or a wrong key throws here
  const digest = createHash('sha256').update(clear).digest('hex');
  if (digest !== body.sha256) throw new Error('digest does not match');
  if (check.expectSha256 && digest !== check.expectSha256.trim().toLowerCase()) throw new Error('not the copy that was recorded');
  return clear;
}
