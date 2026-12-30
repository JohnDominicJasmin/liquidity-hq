/* THE SECOND BACKUP COPY'S ENVELOPE. Each copy is encrypted on our server before it leaves: a fresh 256-bit key encrypts the dump with AES-256-GCM, and that key
 * is encrypted with the public key (RSA-OAEP, SHA-256). The server holds only the public key (BACKUP_PUBKEY), so it cannot read a copy back; the private key is
 * kept offline by the owner (scripts/backup-keygen.mjs makes the pair, scripts/backup-decrypt.mjs reads a copy). The envelope also carries the SHA-256 of the
 * clear dump, and decrypting refuses a copy whose tag or digest does not match. One JSON object, version 1. */
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, privateDecrypt, publicEncrypt, randomBytes, constants } from 'node:crypto';

export interface BackupEnvelope { v: 1; alg: 'RSA-OAEP-256+A256GCM'; key: string; iv: string; tag: string; sha256: string; data: string }

/** The public key as the env var holds it: base64 of the SPKI DER (one line), or a PEM. */
function publicKeyFrom(value: string) {
  const v = value.trim();
  return v.includes('BEGIN') ? createPublicKey(v) : createPublicKey({ key: Buffer.from(v, 'base64'), format: 'der', type: 'spki' });
}

export function encryptBackup(clear: Buffer, publicKey: string): Buffer {
  const dataKey = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', dataKey, iv);
  const data = Buffer.concat([cipher.update(clear), cipher.final()]);
  const key = publicEncrypt({ key: publicKeyFrom(publicKey), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, dataKey);
  const env: BackupEnvelope = {
    v: 1, alg: 'RSA-OAEP-256+A256GCM',
    key: key.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
    sha256: createHash('sha256').update(clear).digest('hex'), data: data.toString('base64'),
  };
  return Buffer.from(JSON.stringify(env));
}

export function decryptBackup(file: Buffer, privateKeyPem: string): Buffer {
  const env = JSON.parse(file.toString('utf8')) as BackupEnvelope;
  if (env.v !== 1 || env.alg !== 'RSA-OAEP-256+A256GCM') throw new Error('not a version 1 backup envelope');
  const dataKey = privateDecrypt({ key: createPrivateKey(privateKeyPem), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(env.key, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', dataKey, Buffer.from(env.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
  const clear = Buffer.concat([decipher.update(Buffer.from(env.data, 'base64')), decipher.final()]);   // a changed byte or a wrong key throws here
  if (createHash('sha256').update(clear).digest('hex') !== env.sha256) throw new Error('digest does not match');
  return clear;
}
