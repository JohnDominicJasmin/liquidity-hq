/* QA (31 Dec): #3761 the backup's encrypted second copy at another provider. The REAL envelope (lib/backupEnvelope.ts) and the REAL uploader (lib/b2Upload.ts, with a fake fetch) RUN; the route's own secondCopy is cut out of
 * app/api/backup/route.ts and run with those two and a recording health table; the five places that call it are pinned by source. Throwaway keys only (RSA-2048 here for speed; the owner's script makes RSA-4096).
 *   E1  round trip: encrypt, decrypt = the same bytes, with the keys as PEM and as the base64 DER that scripts/backup-keygen.mjs prints
 *   E2  a fresh key and nonce per copy; the file holds no plaintext; the file name follows the signed date
 *   E3  refused: a changed byte, a changed tag, a shortened tag, a wrong private key, an unsigned copy, a copy signed by another key, an edited date, a renamed file, another digest, not JSON, another version
 *   E4  the owner's script: its two printed values and its key file work together, and it refuses to overwrite a file
 *   U1  the uploader: authorize with Basic keyId:key, the key must be limited to the named bucket, upload with the SHA-1 and the encoded name; the result carries the file id and size
 *   U2  every failure is a reason, never a throw and never the key: authorize 401, a key for another bucket, no upload url, upload 500, a fetch that throws, a provider that NEVER answers (deadline)
 *   S1  secondCopy: off (and the health row says so) when ANY ONE of the five values is missing; written; failed with the reason; a malformed public key is a failure, not a throw
 *   S2  the route: the second copy runs after the main copy is stored, and also when the bucket is not set, unreadable, public, or the main upload failed; the main answers (status and reason) are as before; it never fails the backup
 * WHAT IT CANNOT PROVE: a real B2 bucket, the route's whole run (it cannot be loaded here), or the owner's offline drill. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, createHash } from 'node:crypto';
import * as nodeModule from 'node:module';
import { encryptBackup, decryptBackup, backupCopyName, readKeyFile } from '../lib/backupEnvelope.ts';
import { uploadToB2 } from '../lib/b2Upload.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const rsa2 = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ed = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ed2 = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const keys = { privateKey: rsa.privateKey, verifyKey: ed.publicKey };
const AT = '2026-12-31T03:15:00.123Z'; const CLEAR = Buffer.from(JSON.stringify({ takenAt: AT, counts: { a: 1 }, tables: { a: [{ id: 1, secret: 'PLAINTEXT-MARKER-xyz' }] } }));
const enc = () => encryptBackup(CLEAR, rsa.publicKey, ed.privateKey, AT);
const tamper = (file: Buffer, f: (e: Record<string, unknown>) => void) => { const e = JSON.parse(file.toString('utf8')) as Record<string, unknown>; f(e); return Buffer.from(JSON.stringify(e)); };
const flip = (b64: string) => { const b = Buffer.from(b64, 'base64'); b[Math.floor(b.length / 2)] ^= 1; return b.toString('base64'); };

test('E1. round trip: the same bytes, keys as PEM and as base64 DER', () => {
  assert.deepEqual(decryptBackup(enc(), keys), CLEAR);
  const der = (pem: string) => Buffer.from(pem.replace(/-----[A-Z ]+-----|\s/g, ''), 'base64').toString('base64');
  assert.deepEqual(decryptBackup(encryptBackup(CLEAR, der(rsa.publicKey), der(ed.privateKey), AT), keys), CLEAR, 'the base64 DER form that the keygen prints does not work');
  assert.deepEqual(decryptBackup(enc(), keys, { fileName: backupCopyName(AT), expectSha256: createHash('sha256').update(CLEAR).digest('hex').toUpperCase() }), CLEAR, 'the recorded digest (any case) and the right file name are refused');
});
test('E2. fresh key and nonce per copy; no plaintext in the file; the name follows the signed date', () => {
  const a = JSON.parse(enc().toString('utf8')), b = JSON.parse(enc().toString('utf8')); assert.notEqual(a.key, b.key); assert.notEqual(a.iv, b.iv); assert.notEqual(a.data, b.data);
  assert.equal(enc().includes('PLAINTEXT-MARKER'), false, 'the file holds the plaintext'); assert.equal(Buffer.from(a.data, 'base64').includes('PLAINTEXT-MARKER'), false);
  assert.equal(backupCopyName(AT), 'backup-2026-12-31T03-15-00-123Z.json.enc'); assert.equal(a.v, 2); assert.equal(a.alg, 'RSA-OAEP-256+A256GCM+Ed25519');
});
test('E3. refused: every kind of changed or wrong copy', () => {
  const f = enc(); const sha = createHash('sha256').update(CLEAR).digest('hex');
  const refuse = (name: string, file: Buffer, k = keys, check = {}) => assert.throws(() => decryptBackup(file, k, check), Error, `NOT refused: ${name}`);
  refuse('a changed data byte', tamper(f, (e) => { e.data = flip(String(e.data)); })); refuse('a changed tag', tamper(f, (e) => { e.tag = flip(String(e.tag)); })); refuse('a shortened tag', tamper(f, (e) => { e.tag = String(e.tag).slice(0, 8); }));
  refuse('a wrong private key', f, { privateKey: rsa2.privateKey, verifyKey: ed.publicKey }); refuse('an unsigned copy', tamper(f, (e) => { delete e.sig; })); refuse('an empty signature', tamper(f, (e) => { e.sig = ''; }));
  refuse('signed by another key', f, { privateKey: rsa.privateKey, verifyKey: ed2.publicKey }); refuse('an edited date', tamper(f, (e) => { e.takenAt = '2026-12-30T03:15:00.123Z'; }));
  refuse('a renamed file (another day)', f, keys, { fileName: backupCopyName('2026-12-30T03:15:00.123Z') }); refuse('another digest recorded', f, keys, { expectSha256: '0'.repeat(64) });
  refuse('not JSON', Buffer.from('not json')); refuse('another version', tamper(f, (e) => { e.v = 1; })); refuse('another algorithm', tamper(f, (e) => { e.alg = 'none'; }));
  assert.deepEqual(decryptBackup(f, keys, { expectSha256: sha }), CLEAR, 'CONTROL: the untouched copy is read');
  /* the reason is told apart, so a wrong key is not mistaken for tampering */
  assert.throws(() => decryptBackup(tamper(f, (e) => { e.takenAt = 'x'; }), keys), /signature does not match/); assert.throws(() => decryptBackup(f, keys, { fileName: 'backup-2026-01-01T00-00-00-000Z.json.enc' }), /does not match the file name/); assert.throws(() => decryptBackup(f, keys, { expectSha256: 'a'.repeat(64) }), /not the copy that was recorded/);
});
test('E4. the owner\'s key script: its values and its file work together; it refuses to overwrite', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-keygen-')), file = join(dir, 'keys.txt');
  const run = () => spawnSync(process.execPath, [new URL('../scripts/backup-keygen.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), file], { encoding: 'utf8' });
  const r = run(); assert.equal(r.status, 0, r.stderr); const pub = /BACKUP_PUBKEY=(\S+)/.exec(r.stdout)?.[1], sign = /BACKUP_SIGNKEY=(\S+)/.exec(r.stdout)?.[1]; assert.ok(pub && sign, 'the script did not print both values');
  assert.equal(r.stdout.includes('PRIVATE'), false, 'the script prints a private key'); assert.ok(existsSync(file));
  const k = readKeyFile(readFileSync(file, 'utf8')); assert.deepEqual(decryptBackup(encryptBackup(CLEAR, pub!, sign!, AT), k, { fileName: backupCopyName(AT) }), CLEAR);
  const again = run(); assert.notEqual(again.status, 0, 'the script overwrote the key file'); assert.deepEqual(decryptBackup(encryptBackup(CLEAR, pub!, sign!, AT), readKeyFile(readFileSync(file, 'utf8'))), CLEAR, 'the key file changed');
  assert.throws(() => readKeyFile('-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----'), /needs the private key and the verify key/);
});

type Call = { url: string; init?: RequestInit };
function fakeB2(over: Partial<Record<'auth' | 'url' | 'up', Response | Error | 'hang'>> = {}) {
  const calls: Call[] = [];
  const f = (async (u: unknown, init?: RequestInit) => {
    const url = String(u); calls.push({ url, init }); const pick = (k: 'auth' | 'url' | 'up', d: Response) => { const o = over[k]; if (o === 'hang') return new Promise<Response>((_, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal!.reason))); if (o instanceof Error) throw o; return o ?? d; };
    if (url.includes('b2_authorize_account')) return pick('auth', new Response(JSON.stringify({ authorizationToken: 'TOK-A', apiInfo: { storageApi: { apiUrl: 'https://api001.example.test', allowed: { buckets: [{ id: 'bid1', name: 'my-bucket' }] } } } })));
    if (url.includes('b2_get_upload_url')) return pick('url', new Response(JSON.stringify({ uploadUrl: 'https://up.example.test/x', authorizationToken: 'TOK-U' })));
    return pick('up', new Response(JSON.stringify({ fileId: 'FILE-123', contentLength: 5 })));
  }) as typeof fetch; return { f, calls };
}
async function withFetch<T>(f: typeof fetch, run: () => Promise<T>) { const o = globalThis.fetch; globalThis.fetch = f; try { return await run(); } finally { globalThis.fetch = o; } }
const IN = { keyId: 'KEYID-secret', appKey: 'APPKEY-secret', bucket: 'my-bucket', name: 'backup-2026-12-31T03-15-00-123Z.json.enc', body: Buffer.from('hello') };

test('U1. the uploader: Basic auth, the named bucket, the SHA-1 and the encoded name, the file id back', async () => {
  const { f, calls } = fakeB2(); const r = await withFetch(f, () => uploadToB2(IN)); assert.deepEqual(r, { ok: true, fileId: 'FILE-123', bytes: 5 });
  assert.equal(calls.length, 3); assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, `Basic ${Buffer.from('KEYID-secret:APPKEY-secret').toString('base64')}`);
  assert.equal(JSON.parse(String(calls[1].init?.body)).bucketId, 'bid1', 'not the named bucket'); assert.equal((calls[1].init?.headers as Record<string, string>).Authorization, 'TOK-A');
  const h = calls[2].init?.headers as Record<string, string>; assert.equal(h['X-Bz-Content-Sha1'], createHash('sha1').update(IN.body).digest('hex')); assert.equal(h['X-Bz-File-Name'], encodeURIComponent(IN.name)); assert.equal(h.Authorization, 'TOK-U'); assert.equal(calls[2].url, 'https://up.example.test/x');
});
test('U2. every failure is a reason, never a throw and never the key', async () => {
  const cases: Array<[string, ReturnType<typeof fakeB2>, RegExp]> = [
    ['authorize 401', fakeB2({ auth: new Response('no', { status: 401 }) }), /^authorize 401$/],
    ['a key for another bucket', fakeB2({ auth: new Response(JSON.stringify({ authorizationToken: 'T', apiInfo: { storageApi: { apiUrl: 'https://a', allowed: { buckets: [{ id: 'x', name: 'other' }] } } } })) }), /not limited to the named bucket/],
    ['a key for no bucket (all buckets)', fakeB2({ auth: new Response(JSON.stringify({ authorizationToken: 'T', apiInfo: { storageApi: { apiUrl: 'https://a', allowed: { buckets: null } } } })) }), /not limited to the named bucket/],
    ['no upload url', fakeB2({ url: new Response(JSON.stringify({})) }), /^no upload url$/], ['upload url 503', fakeB2({ url: new Response('x', { status: 503 }) }), /^upload url 503$/],
    ['upload 500', fakeB2({ up: new Response('x', { status: 500 }) }), /^upload 500$/], ['a fetch that throws', fakeB2({ up: new TypeError('network down') }), /^TypeError$/],
  ];
  for (const [name, { f }, re] of cases) { const r = await withFetch(f, () => uploadToB2(IN)); assert.equal(r.ok, false, name); assert.match((r as { reason: string }).reason, re, name); assert.equal(JSON.stringify(r).includes('secret'), false, `${name}: the key is in the answer`); }
  const t0 = Date.now(); const never = await withFetch(fakeB2({ up: 'hang' }).f, () => uploadToB2({ ...IN, timeoutMs: 40 })); assert.equal(never.ok, false, 'an upload that never answers'); assert.ok(Date.now() - t0 < 3000, `waited ${Date.now() - t0} ms`);
  const noAnswer = await withFetch(fakeB2({ auth: 'hang' }).f, () => uploadToB2({ ...IN, timeoutMs: 40 })); assert.equal(noAnswer.ok, false, 'authorize that never answers');
});

const ROUTE = readFileSync(new URL('../app/api/backup/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function secondCopyFor(env: Record<string, string | undefined>, upload: (i: unknown) => Promise<unknown>, health: Array<[string, string, boolean, string]>) {
  const a = ROUTE.indexOf('async function secondCopy('); const z = ROUTE.indexOf('\n}\n', a) + 3; assert.ok(a > 0 && z > a, 'CONTROL: secondCopy was not found');
  const js = stripTypeScriptTypes(ROUTE.slice(a, z));
  return new Function('process', 'uploadToB2', 'encryptBackup', 'backupCopyName', 'reportHealth', `${js}\nreturn secondCopy;`)({ env }, upload, encryptBackup, backupCopyName, (n: string, k: string, ok: boolean, d: string) => { health.push([n, k, ok, d]); }) as (p: Buffer, at: string, sha: string) => Promise<Record<string, unknown>>;
}
const FIVE = { B2_KEY_ID: 'k', B2_APP_KEY: 'a', B2_BUCKET: 'b', BACKUP_PUBKEY: rsa.publicKey, BACKUP_SIGNKEY: ed.privateKey };
test('S1. secondCopy: off when any one of the five values is missing; written; failed with the reason; a malformed key is a failure, not a throw', async () => {
  for (const missing of Object.keys(FIVE)) { const health: Array<[string, string, boolean, string]> = []; let called = 0; const env = { ...FIVE, [missing]: undefined };
    const r = await secondCopyFor(env, async () => { called++; return { ok: true, fileId: 'f', bytes: 1 }; }, health)(CLEAR, AT, 'sha'); assert.deepEqual(r, { state: 'off' }, `${missing} missing`); assert.equal(called, 0, `${missing} missing: it uploaded`); assert.deepEqual(health, [['backup-offsite', 'other', true, 'off: not configured']]); }
  const h1: Array<[string, string, boolean, string]> = []; let sent: { name?: string; body?: Buffer } = {};
  const ok = await secondCopyFor(FIVE, async (i) => { sent = i as typeof sent; return { ok: true, fileId: 'FILE-ABCDEFGHIJKLMNOPQRSTUVWXYZ', bytes: 777 }; }, h1)(CLEAR, AT, 'sha-1');
  assert.deepEqual(ok, { state: 'written', bytes: 777, fileId: 'FILE-ABCDEFGHIJKLMNOPQRSTUVWXYZ', sha256: 'sha-1' }); assert.equal(sent.name, backupCopyName(AT)); assert.deepEqual(decryptBackup(sent.body!, keys, { fileName: sent.name }), CLEAR, 'what is uploaded is the encrypted copy of the payload');
  assert.equal(h1[0][2], true); assert.match(h1[0][3], /^written 777 bytes, sha256 sha-1, file FILE-ABCDEFGHIJKLMNOPQRS$/);
  const h2: Array<[string, string, boolean, string]> = []; const bad = await secondCopyFor(FIVE, async () => ({ ok: false, reason: 'upload 500' }), h2)(CLEAR, AT, 's'); assert.deepEqual(bad, { state: 'failed', reason: 'upload 500' }); assert.equal(h2[0][2], false, 'a failed second copy is reported OK'); assert.match(h2[0][3], /upload failed: upload 500/);
  const h3: Array<[string, string, boolean, string]> = []; const mal = await secondCopyFor({ ...FIVE, BACKUP_PUBKEY: 'not a key' }, async () => ({ ok: true, fileId: 'f', bytes: 1 }), h3)(CLEAR, AT, 's'); assert.equal(mal.state, 'failed'); assert.equal(h3[0][2], false); assert.equal(JSON.stringify([mal, h3]).includes('not a key'), false, 'the key text is in the answer or the health row');
  const thrown = await secondCopyFor(FIVE, async () => { throw new RangeError('boom'); }, []).call(null, CLEAR, AT, 's'); assert.deepEqual(thrown, { state: 'failed', reason: 'RangeError' });
});
test('S2. the route: the second copy runs after the main copy is stored and also when there is no main copy; the main answers are as before', () => {
  const lines = ROUTE.split('\n'); const calls = lines.map((l, i) => ({ l, i })).filter(({ l }) => /body\.offsite = await secondCopy\(Buffer\.from\(payload\), startedAt, sha256\);/.test(l)); assert.equal(calls.length, 5, 'the second copy is called from five places: no bucket, unreadable, public, main upload failed, main stored');
  const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
  const noBucket = at(/reason: 'BACKUP_BUCKET not set'/), unreadable = at(/reason: `bucket unreadable:/), isPublic = at(/reason: 'REFUSED - bucket is public'/), upFail = at(/reason: `upload failed: \$\{upErr\.message\}`/), stored = at(/const \{ error: upErr \} = await admin\.storage\.from\(bucket\)\.upload\(name, payload/);
  for (const [name, idx] of [['no bucket', noBucket], ['unreadable', unreadable], ['public', isPublic], ['main upload failed', upFail]] as const) { assert.ok(idx > 0, `CONTROL: ${name} line not found`); assert.ok(calls.some((c) => c.i === idx - 1), `${name}: the second copy does not run just before that answer`); }
  assert.ok(calls.some((c) => c.i > upFail), 'the second copy does not run after the main copy is stored'); assert.ok(upFail > stored, 'CONTROL: the upload line comes before its failure answer');
  /* the main answers keep their status codes and reasons */
  assert.match(lines[unreadable], /\{ status: 502 \}/); assert.match(lines[isPublic], /\{ status: 500 \}/); assert.match(lines[upFail], /\{ status: 502 \}/); assert.match(lines[noBucket], /written: false, reason: 'BACKUP_BUCKET not set', bytes, sha256 \}\)/);
  assert.ok(lines[noBucket].indexOf('status') < 0, 'the no-bucket answer got a status');
  const stored2 = calls.find((c) => c.i > upFail)!; assert.ok(!/await secondCopy.*\n.*return NextResponse\.json\(\{[^)]*error/.test(lines.slice(stored2.i, stored2.i + 2).join('\n')), 'the second copy decides the main answer');
});
