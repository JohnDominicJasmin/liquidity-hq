import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as cronAuth from '../lib/cronAuth.ts';
import * as backupTables from '../lib/backupTables.ts';
import * as backupVerify from '../lib/backupVerify.ts';

/* QA: PR #3534, GET /api/backup?mode=verify (and ?restore=1 of #3535), the route cases of the PR's "How to test (QA)" item 2. The real app/api/backup/route.ts is transpiled and run; only the three things it
 * reaches outside itself are stood in for: NextResponse (a plain {status, body}), the admin client (a recorder over a bucket) and nothing else (cronAuth, the table list and the verifier are the real modules).
 * Expected values come from the PR text and the route's own header ("READ ONLY ... the answer holds table names, integers and fixed codes, never a row, a key, a bucket name or an error text. Any problem is an error status").
 *   A1  no secret, a wrong secret, and CRON_SECRET unset all give 401 and the admin client is never created (nothing is read)
 *   A2  a mode that is not count / export / verify gives 400, nothing read
 *   B1  mode=verify with BACKUP_BUCKET unset gives 500 `bucket_not_set` and reads nothing
 *   B2  an empty bucket gives 500 `no_file`; a bucket with only non-backup names gives 500 `no_file`
 *   B3  the NEWEST file is the first `backup-*.json` of a name-descending list: it asks for the list name-descending, skips names that are not backups, downloads that one and only that one
 *   B4  a good file gives 200 and ok:true, with the file name, bytes and every table OK
 *   B5  one table short -> 500 `table_problem` with TABLE_MISSING; one repeated key -> DUPLICATE_KEYS; one count changed -> COUNT_MISMATCH; an old file -> `too_old`; no manifest -> `no_manifest`; each is an error STATUS
 *   B6  a list error -> 502 `bucket_unreadable`; a download error or no blob -> 502 `download_failed`; a file that is not JSON -> 500 `not_json`; none of the answers carries the text of the error, the bucket name or the file's content
 *   B7  READ ONLY: across every case above the stand-in saw no upload, remove, move, update, insert, upsert, delete, and (without restore=1) no rpc
 *   C1  restore=1 on a good file: one rpc per table of the list, in order, with that table's own rows; an all-OK answer gives 200; a failing table or a failing rpc gives 500 with the fixed code and no text of the error
 *   C2  restore=1 is not reached when the file already failed (no rpc after a COUNT_MISMATCH)
 * WHAT THIS CANNOT PROVE: the database function itself (migration 20261223c) and the real bucket: those are the dev proofs (item 4 of the PR). */

const SECRET = 'qa-test-secret-3534';
const SENTINEL = 'SENTINEL-route-do-not-leak';
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

type Answer = { status: number; body: Record<string, any> };
type Opts = {
  list?: { data: Array<{ name: string }> | null; error: { message: string } | null };
  download?: (name: string) => { data: { size: number; text: () => Promise<string> } | null; error: { message: string } | null };
  rpc?: (fn: string, args: { p_table: string; p_rows: unknown[] }) => { data: unknown; error: { message: string } | null };
};
type Rec = { calls: Array<[string, ...unknown[]]>; adminCreated: number };

function load(source: string, rec: Rec, opts: Opts) {
  const admin = {
    storage: { from: (bucket: string) => ({
      list: async (path: string, o: unknown) => { rec.calls.push(['list', bucket, path, o]); return opts.list ?? { data: [], error: null }; },
      download: async (name: string) => { rec.calls.push(['download', bucket, name]); return (opts.download ?? (() => ({ data: null, error: { message: 'no download stand-in' } })))(name); },
      upload: async () => { rec.calls.push(['WRITE upload']); return { data: null, error: null }; },
      remove: async () => { rec.calls.push(['WRITE remove']); return { data: null, error: null }; },
      move: async () => { rec.calls.push(['WRITE move']); return { data: null, error: null }; },
      getBucket: async () => { rec.calls.push(['getBucket']); return { data: { public: false }, error: null }; },
    }) },
    rpc: async (fn: string, args: { p_table: string; p_rows: unknown[] }) => { rec.calls.push(['rpc', fn, args.p_table, args.p_rows.length]); return (opts.rpc ?? (() => ({ data: null, error: { message: 'no rpc stand-in' } })))(fn, args); },
    from: (table: string) => new Proxy({}, { get: (_t, k) => (..._a: unknown[]) => { rec.calls.push([`TABLE ${table}.${String(k)}`]); throw new Error('the verify route must not read or write a table'); } }),
  };
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const m: { exports: Record<string, unknown> } = { exports: {} };
  const mocks: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    '@/lib/cronAuth': cronAuth,
    '@/lib/supabase-admin': { getSupabaseAdmin: () => { rec.adminCreated++; return admin; } },
    '@/lib/backupTables': backupTables,
    '@/lib/backupVerify': backupVerify,
  };
  new Function('exports', 'module', 'require', js)(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`route imports an unexpected module: ${id}`); });
  return m.exports as { GET: (req: Request) => Promise<Answer> };
}

const SRC = read('app/api/backup/route.ts');
const NOW = Date.now();
type Dump = { takenAt: string; counts: Record<string, number>; tables: Record<string, Array<Record<string, unknown>>> };
function goodDump(): Dump {
  const tables: Dump['tables'] = {}; const counts: Dump['counts'] = {};
  for (const { table, orderBy } of backupTables.BACKUP_TABLES) { tables[table] = [1, 2].map((n) => ({ ...Object.fromEntries(orderBy.map((c) => [c, `${c}-${n}`])), note: SENTINEL })); counts[table] = 2; }
  return { takenAt: new Date(NOW - 3_600_000).toISOString(), counts, tables };
}
const blobOf = (text: string) => ({ size: text.length, text: async () => text });
const NAMES = [{ name: 'backup-2026-12-24T03-00-00Z.json' }, { name: 'backup-2026-12-23T03-00-00Z.json' }, { name: 'notes.txt' }];
const withFile = (dump: unknown, list = NAMES): Opts => ({ list: { data: list, error: null }, download: () => ({ data: blobOf(typeof dump === 'string' ? dump : JSON.stringify(dump)), error: null }) });
const BUCKET = 'qa-bucket-name-3534';

async function call(opts: Opts, url = 'http://x/api/backup?mode=verify', headers: Record<string, string> = { 'x-cron-secret': SECRET }, env: { bucket?: string | undefined; secret?: string | undefined } = { bucket: BUCKET, secret: SECRET }, source = SRC) {
  const saved = { b: process.env.BACKUP_BUCKET, s: process.env.CRON_SECRET };
  if (env.bucket === undefined) delete process.env.BACKUP_BUCKET; else process.env.BACKUP_BUCKET = env.bucket;
  if (env.secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = env.secret;
  try {
    const rec: Rec = { calls: [], adminCreated: 0 };
    const route = load(source, rec, opts);
    const ans = await route.GET(new Request(url, { headers }));
    ALL.push(rec);
    return { ans, rec, json: JSON.stringify(ans.body) };
  } finally { if (saved.b === undefined) delete process.env.BACKUP_BUCKET; else process.env.BACKUP_BUCKET = saved.b; if (saved.s === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved.s; }
}
const ALL: Rec[] = [];

test('A1. no secret, a wrong secret, an unset CRON_SECRET: 401 and the admin client is never created', async () => {
  for (const [why, headers, env] of [['no header', {}, { bucket: BUCKET, secret: SECRET }], ['wrong secret', { 'x-cron-secret': 'nope' }, { bucket: BUCKET, secret: SECRET }], ['a secret of another length', { 'x-cron-secret': SECRET + 'x' }, { bucket: BUCKET, secret: SECRET }], ['CRON_SECRET unset', { 'x-cron-secret': SECRET }, { bucket: BUCKET, secret: undefined }]] as const) {
    const { ans, rec } = await call(withFile(goodDump()), 'http://x/api/backup?mode=verify', { ...headers }, { ...env });
    assert.equal(ans.status, 401, why); assert.equal(rec.adminCreated, 0, `${why}: the admin client was created`); assert.equal(rec.calls.length, 0, `${why}: something was read`);
  }
  const viaUrl = await call(withFile(goodDump()), `http://x/api/backup?mode=verify&secret=${SECRET}`, {});
  assert.equal(viaUrl.ans.status, 401, 'a secret in the web address must not count');
});

test('A2. a mode that is not count / export / verify gives 400 and reads nothing', async () => {
  const { ans, rec } = await call(withFile(goodDump()), 'http://x/api/backup?mode=restore');
  assert.equal(ans.status, 400); assert.equal(rec.calls.length, 0);
});

test('B1. BACKUP_BUCKET unset: 500 bucket_not_set, nothing read', async () => {
  const { ans, rec } = await call(withFile(goodDump()), undefined, undefined, { bucket: undefined, secret: SECRET });
  assert.equal(ans.status, 500); assert.equal(ans.body.reason, 'bucket_not_set'); assert.equal(ans.body.ok, false); assert.equal(rec.calls.length, 0);
});

test('B2. an empty bucket, or one with no backup-*.json name: 500 no_file', async () => {
  for (const list of [[], [{ name: '.emptyFolderPlaceholder' }, { name: 'notes.txt' }, { name: 'backup-x.json.bak' }, { name: 'xbackup-1.json' }]]) {
    const { ans, rec } = await call({ list: { data: list, error: null } });
    assert.equal(ans.status, 500, JSON.stringify(list)); assert.equal(ans.body.reason, 'no_file'); assert.ok(!rec.calls.some((c) => c[0] === 'download'), 'a file was downloaded');
  }
  const none = await call({ list: { data: null, error: null } }); assert.equal(none.ans.body.reason, 'no_file', 'a null list');
});

test('B3. the newest file: asks for the list name-descending, takes the first backup-*.json, downloads that one only', async () => {
  const names = [{ name: '.emptyFolderPlaceholder' }, ...NAMES];
  const { ans, rec } = await call(withFile(goodDump(), names));
  const list = rec.calls.find((c) => c[0] === 'list')!;
  assert.equal(list[1], BUCKET); assert.deepEqual((list[3] as { sortBy: unknown }).sortBy, { column: 'name', order: 'desc' }, 'the list is not asked name-descending: "first" would not be "newest"');
  const downloads = rec.calls.filter((c) => c[0] === 'download'); assert.equal(downloads.length, 1); assert.equal(downloads[0][2], 'backup-2026-12-24T03-00-00Z.json');
  assert.equal(ans.body.file, 'backup-2026-12-24T03-00-00Z.json');
});

test('B4. a good file: 200, ok true, every table OK, the file name and its size', async () => {
  const dump = goodDump(); const text = JSON.stringify(dump);
  const { ans } = await call({ list: { data: NAMES, error: null }, download: () => ({ data: blobOf(text), error: null }) });
  assert.equal(ans.status, 200); assert.equal(ans.body.ok, true); assert.equal(ans.body.reason, null); assert.equal(ans.body.mode, 'verify');
  assert.equal(ans.body.bytes, text.length); assert.equal(ans.body.tables.length, 19); assert.ok(ans.body.tables.every((t: { ok: boolean; code: string }) => t.ok && t.code === 'OK'));
  assert.match(String(ans.body.checkedAt), /^\d{4}-\d{2}-\d{2}T/);
});

test('B5. a damaged file is an ERROR status with the right reason and code: short table, repeated key, changed count, old file, no manifest', async () => {
  const names = backupTables.BACKUP_TABLES.map((b) => b.table);
  const cases: Array<[string, (d: Dump) => void, number, string, string, string?]> = [
    ['one table missing', (d) => { delete d.tables[names[0]]; }, 500, 'table_problem', 'TABLE_MISSING', names[0]],
    ['one primary key twice', (d) => { const r = d.tables[names[1]]; r[1] = { ...r[0] }; }, 500, 'table_problem', 'DUPLICATE_KEYS', names[1]],
    ['one count changed', (d) => { d.counts[names[2]] = 7; }, 500, 'table_problem', 'COUNT_MISMATCH', names[2]],
    ['a row short of its manifest', (d) => { d.tables[names[3]].pop(); }, 500, 'table_problem', 'COUNT_MISMATCH', names[3]],
    ['an old file', (d) => { d.takenAt = new Date(NOW - 50 * 3_600_000).toISOString(); }, 500, 'too_old', 'OK'],
    ['no manifest (a file written before the change)', (d) => { delete (d as Partial<Dump>).counts; }, 500, 'no_manifest', 'OK'],
  ];
  for (const [why, mutate, status, reason, code, table] of cases) {
    const d = goodDump(); mutate(d);
    const { ans } = await call(withFile(d));
    assert.equal(ans.status, status, why); assert.equal(ans.body.ok, false, why); assert.equal(ans.body.reason, reason, why);
    if (table) assert.equal(ans.body.tables.find((t: { table: string }) => t.table === table).code, code, why);
  }
});

test('B6. a list error is 502, a download error 502, a file that is not JSON 500; no answer carries an error text, the bucket name or the file\'s content', async () => {
  const leaks = (json: string) => [SENTINEL, BUCKET, 'secret-detail'].filter((s) => json.includes(s));
  const a = await call({ list: { data: null, error: { message: `boom ${SENTINEL} secret-detail ${BUCKET}` } } });
  assert.equal(a.ans.status, 502); assert.equal(a.ans.body.reason, 'bucket_unreadable'); assert.deepEqual(leaks(a.json), []);
  const b = await call({ list: { data: NAMES, error: null }, download: () => ({ data: null, error: { message: `denied ${SENTINEL} secret-detail ${BUCKET}` } }) });
  assert.equal(b.ans.status, 502); assert.equal(b.ans.body.reason, 'download_failed'); assert.deepEqual(leaks(b.json), []);
  const c = await call({ list: { data: NAMES, error: null }, download: () => ({ data: null, error: null }) });
  assert.equal(c.ans.status, 502); assert.equal(c.ans.body.reason, 'download_failed', 'no blob and no error is still a failed download');
  const d = await call(withFile(`this is not json ${SENTINEL}`));
  assert.equal(d.ans.status, 500); assert.equal(d.ans.body.reason, 'not_json'); assert.deepEqual(leaks(d.json), []);
  const e = await call(withFile(goodDump())); assert.deepEqual(leaks(e.json), [], 'a good answer carries the file content or the bucket name');
  const dd = goodDump(); delete dd.tables[backupTables.BACKUP_TABLES[0].table]; const f = await call(withFile(dd)); assert.deepEqual(leaks(f.json), [], 'a bad answer carries the file content');
});

test('C1. restore=1 on a good file: one rpc per table in list order with its own rows; all OK is 200; a failing table or rpc is 500 with a fixed code and no text', async () => {
  const names = backupTables.BACKUP_TABLES.map((b) => b.table);
  const ok = await call({ ...withFile(goodDump()), rpc: (_fn, a) => ({ data: { ok: true, rows: a.p_rows.length }, error: null }) }, 'http://x/api/backup?mode=verify&restore=1');
  const rpcs = ok.rec.calls.filter((c) => c[0] === 'rpc');
  assert.deepEqual(rpcs.map((c) => c[2]), names, 'one rpc per table, in the list order'); assert.ok(rpcs.every((c) => c[1] === 'lhq_backup_verify_table' && c[3] === 2));
  assert.equal(ok.ans.status, 200); assert.equal(ok.ans.body.ok, true); assert.equal(ok.ans.body.restore, true); assert.equal(ok.ans.body.restored.tables.length, 19);
  const bad = await call({ ...withFile(goodDump()), rpc: (_fn, a) => (a.p_table === names[4] ? { data: { ok: false, code: 'NOT_NULL', detail: SENTINEL }, error: null } : a.p_table === names[5] ? { data: null, error: { message: `rpc down ${SENTINEL}` } } : { data: { ok: true, rows: a.p_rows.length }, error: null }) }, 'http://x/api/backup?mode=verify&restore=1');
  assert.equal(bad.ans.status, 500); assert.equal(bad.ans.body.ok, false);
  const k = Object.fromEntries(bad.ans.body.restored.tables.map((t: { table: string; code: string }) => [t.table, t.code])); assert.equal(k[names[4]], 'NOT_NULL'); assert.equal(k[names[5]], 'RPC_FAILED');
  assert.ok(!bad.json.includes(SENTINEL), 'text of the database answer reached the response');
});

test('C2. restore=1 is not reached when the file already failed: no rpc after a COUNT_MISMATCH', async () => {
  const d = goodDump(); d.counts[backupTables.BACKUP_TABLES[0].table] = 99;
  const { ans, rec } = await call({ ...withFile(d), rpc: () => ({ data: { ok: true, rows: 2 }, error: null }) }, 'http://x/api/backup?mode=verify&restore=1');
  assert.equal(ans.status, 500); assert.equal(rec.calls.filter((c) => c[0] === 'rpc').length, 0, 'the rows of a failed file were sent to the database');
});

test('B7. READ ONLY: across every case the route never uploaded, removed, moved or touched a table, and called no rpc without restore=1', () => {
  assert.ok(ALL.length >= 20, `CONTROL: only ${ALL.length} calls were recorded`);
  const writes = ALL.flatMap((r) => r.calls.filter((c) => /^(WRITE|TABLE)/.test(String(c[0]))));
  assert.deepEqual(writes, [], 'the verify route wrote or read a table');
});
