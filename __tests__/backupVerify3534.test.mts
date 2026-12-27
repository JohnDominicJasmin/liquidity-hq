/* #3534: GET /api/backup?mode=verify and lib/backupVerify.ts (verifyDump).
 *   PART 1  verifyDump on a generated dump of every table of BACKUP_TABLES, rows carrying SENTINEL values: the good file passes, and each defect fails with its own code and reason.
 *   PART 2  the REAL route handler with the storage and the database stood in by a fake fetch: the secret gate, the bucket, an empty bucket, a good file, one fault per file, a download error, what the answer may contain.
 * The planted-defect method: every check, turned off in a copy of verifyDump, must turn at least one test red (PART 3 runs the copy with the check removed and expects the same cases to go green, i.e. the tests
 * really depend on that check). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.CRON_SECRET = 'cron_stand_in_secret';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const { verifyDump, MAX_DUMP_AGE_HOURS } = await import('../lib/backupVerify.ts');
const { BACKUP_TABLES } = await import('../lib/backupTables.ts');

const NOW = Date.parse('2026-12-27T12:00:00.000Z');
const HOUR = 3_600_000;
const SENTINEL = 'SENTINEL-do-not-leak-7731';
type Row = Record<string, unknown>;

/** A good dump: every table of the list with `n` rows, a unique key tuple per row, a SENTINEL value in a plain column, and a manifest that matches. */
function goodDump(n = 3, takenMs = NOW - 2 * HOUR): { takenAt: string; counts: Record<string, number>; tables: Record<string, Row[]> } {
  const tables: Record<string, Row[]> = {}; const counts: Record<string, number> = {};
  for (const { table, orderBy } of BACKUP_TABLES) {
    tables[table] = Array.from({ length: n }, (_, i) => { const r: Row = { note: `${SENTINEL}-${table}-${i}` }; for (const c of orderBy) r[c] = `${c}-${i}`; return r; });
    counts[table] = n;
  }
  return { takenAt: new Date(takenMs).toISOString(), counts, tables };
}
const verify = (d: unknown, now = NOW) => verifyDump(structuredClone(d), BACKUP_TABLES, now);
const firstTable = BACKUP_TABLES[0].table;
const composite = BACKUP_TABLES.find(t => t.orderBy.length > 1)!;

/* ---------------------------------------------------------------- PART 1 */
test('P1.0 control: the generated dump covers every table of the list, and the list is not tiny', () => {
  assert.ok(BACKUP_TABLES.length >= 10, `only ${BACKUP_TABLES.length} tables: the cases below would prove little`);
  assert.ok(composite, 'no composite-key table in the list: the repeated-key case needs one');
  const d = goodDump(); assert.equal(Object.keys(d.tables).length, BACKUP_TABLES.length);
});
test('P1.1 a good file passes: ok, no reason, every table OK, rows summed', () => {
  const r = verify(goodDump(3));
  assert.equal(r.ok, true); assert.equal(r.reason, null); assert.equal(r.totalRows, 3 * BACKUP_TABLES.length);
  assert.equal(r.tables.length, BACKUP_TABLES.length); assert.ok(r.tables.every(t => t.ok && t.code === 'OK' && t.manifest === 3 && t.rows === 3));
  assert.equal(r.ageHours, 2); assert.equal(r.maxAgeHours, MAX_DUMP_AGE_HOURS);
});
test('P1.2 age: exactly 36 hours passes, 37 hours fails too_old (and still reports the tables)', () => {
  assert.equal(verify(goodDump(2, NOW - 36 * HOUR)).ok, true);
  const r = verify(goodDump(2, NOW - 37 * HOUR)); assert.equal(r.ok, false); assert.equal(r.reason, 'too_old'); assert.equal(r.ageHours, 37);
  assert.equal(r.tables.length, BACKUP_TABLES.length, 'an old file still has its tables listed, so the answer says what else is wrong');
});
test('P1.3 takenAt: five minutes ahead is allowed (clock skew), six minutes ahead fails; an unparseable or missing date fails bad_taken_at', () => {
  assert.equal(verify(goodDump(2, NOW + 5 * 60_000)).ok, true);
  assert.equal(verify(goodDump(2, NOW + 6 * 60_000)).reason, 'bad_taken_at');
  const d = goodDump(2); (d as { takenAt: unknown }).takenAt = 'yesterday-ish'; assert.equal(verify(d).reason, 'bad_taken_at');
  const m = goodDump(2) as Record<string, unknown>; delete m.takenAt; assert.equal(verify(m).reason, 'bad_taken_at');
  const n = goodDump(2) as Record<string, unknown>; n.takenAt = 12345; assert.equal(verify(n).reason, 'bad_taken_at', 'a number is not a date string');
});
test('P1.4 a missing table fails that table TABLE_MISSING and the file table_problem; the others stay OK', () => {
  const d = goodDump(2); delete d.tables[firstTable];
  const r = verify(d); assert.equal(r.ok, false); assert.equal(r.reason, 'table_problem');
  const t = r.tables.find(x => x.table === firstTable)!; assert.equal(t.code, 'TABLE_MISSING'); assert.equal(t.ok, false);
  assert.equal(r.tables.filter(x => x.ok).length, BACKUP_TABLES.length - 1);
});
test('P1.5 a count different from the manifest fails COUNT_MISMATCH, one row short and one row over', () => {
  const short = goodDump(3); short.tables[firstTable].pop();
  assert.equal(verify(short).tables.find(x => x.table === firstTable)!.code, 'COUNT_MISMATCH');
  const over = goodDump(3); over.tables[firstTable].push({ note: SENTINEL, ...Object.fromEntries(BACKUP_TABLES[0].orderBy.map(c => [c, `${c}-extra`])) });
  assert.equal(verify(over).tables.find(x => x.table === firstTable)!.code, 'COUNT_MISMATCH');
  const manifestOnly = goodDump(3); manifestOnly.counts[firstTable] = 4;
  assert.equal(verify(manifestOnly).tables.find(x => x.table === firstTable)!.code, 'COUNT_MISMATCH', 'the manifest changed, not the rows');
});
test('P1.6 a repeated primary key fails DUPLICATE_KEYS; for a composite key it is the whole tuple that must repeat', () => {
  const d = goodDump(3); d.tables[composite.table][2] = { ...d.tables[composite.table][0] };
  assert.equal(verify(d).tables.find(x => x.table === composite.table)!.code, 'DUPLICATE_KEYS');
  const sameFirstPart = goodDump(3);
  sameFirstPart.tables[composite.table].forEach(r => { r[composite.orderBy[0]] = 'same'; });
  assert.equal(verify(sameFirstPart).tables.find(x => x.table === composite.table)!.code, 'OK', 'the first part of a composite key may repeat; only the tuple must be unique');
});
test('P1.7 no manifest fails closed: reason no_manifest, even though every table is present', () => {
  const d = goodDump(2) as Record<string, unknown>; delete d.counts;
  const r = verify(d); assert.equal(r.ok, false); assert.equal(r.reason, 'no_manifest'); assert.ok(r.tables.every(t => t.code === 'NO_MANIFEST_COUNT'));
  const half = goodDump(2); delete half.counts[firstTable];
  const h = verify(half); assert.equal(h.tables.find(x => x.table === firstTable)!.code, 'NO_MANIFEST_COUNT'); assert.equal(h.reason, 'table_problem');
  const bad = goodDump(2) as { counts: Record<string, unknown> }; bad.counts[firstTable] = '2';
  assert.equal(verify(bad).tables.find(x => x.table === firstTable)!.code, 'NO_MANIFEST_COUNT', 'a count that is a string is not a count');
  const frac = goodDump(2) as { counts: Record<string, unknown> }; frac.counts[firstTable] = 2.5;
  assert.equal(verify(frac).tables.find(x => x.table === firstTable)!.code, 'NO_MANIFEST_COUNT', 'a count that is not a whole number is not a count');
});
test('P1.8 a table that is not an array fails NOT_AN_ARRAY; a row that is not an object fails BAD_ROW', () => {
  for (const bad of [{}, 'rows', 7, null]) { const d = goodDump(2); (d.tables as Record<string, unknown>)[firstTable] = bad; assert.equal(verify(d).tables.find(x => x.table === firstTable)!.code, bad === null ? 'NOT_AN_ARRAY' : 'NOT_AN_ARRAY', `table value ${JSON.stringify(bad)}`); }
  for (const badRow of [null, 'x', 3, [1, 2]]) { const d = goodDump(2); d.tables[firstTable][1] = badRow as unknown as Row; assert.equal(verify(d).tables.find(x => x.table === firstTable)!.code, 'BAD_ROW', `row ${JSON.stringify(badRow)}`); }
});
test('P1.9 not a dump: null, a string, a number, an array, an object with no tables, tables as an array', () => {
  for (const v of [null, undefined, 'x', 5, [], {}, { takenAt: new Date(NOW).toISOString() }, { takenAt: new Date(NOW).toISOString(), tables: [] }]) {
    const r = verify(v); assert.equal(r.ok, false, JSON.stringify(v)); assert.equal(r.reason, 'not_a_dump', JSON.stringify(v)); assert.deepEqual(r.tables, []);
  }
});
test('P1.10 the answer never carries a row value, a key or text from the file: only table names from the list, integers and fixed codes', () => {
  const d = goodDump(3); delete d.tables[firstTable]; d.tables[composite.table][1] = { ...d.tables[composite.table][0] };
  const r = verify(d); const text = JSON.stringify(r);
  assert.ok(!text.includes('SENTINEL'), 'a row value reached the answer');
  for (const c of composite.orderBy) assert.ok(!text.includes(`${c}-0`), `a key value (${c}) reached the answer`);
  const allowedNames = new Set(BACKUP_TABLES.map(t => t.table));
  assert.ok(r.tables.every(t => allowedNames.has(t.table)));
  const extra = goodDump(2) as { tables: Record<string, unknown> }; extra.tables['lhq_not_in_the_list_SENTINEL'] = [{ a: 1 }];
  assert.ok(!JSON.stringify(verify(extra)).includes('lhq_not_in_the_list'), 'a table name that came from the file reached the answer');
});
test('P1.11 a dump with extra tables or extra keys is not a failure (the list decides what must be there)', () => {
  const d = goodDump(2) as { tables: Record<string, unknown>; counts: Record<string, number> }; d.tables.lhq_extra = [{ a: 1 }]; d.counts.lhq_extra = 1; (d as Record<string, unknown>).note = 'x';
  assert.equal(verify(d).ok, true);
});
test('P1.12 an empty table is fine when the manifest says 0', () => {
  const d = goodDump(2); d.tables[firstTable] = []; d.counts[firstTable] = 0; const r = verify(d);
  assert.equal(r.ok, true); assert.equal(r.tables.find(x => x.table === firstTable)!.rows, 0);
});

/* ---------------------------------------------------------------- PART 2 */
type Call = { method: string; host: string; path: string; body: string };
const w = {
  list: { status: 200, body: [] as { name: string }[] } as { status: number; body: unknown },
  files: {} as Record<string, string | { status: number }>,
  calls: [] as Call[],
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const body = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
  if (url.host !== 'stand-in.invalid') return realFetch(input, init);
  w.calls.push({ method: req.method, host: url.host, path: url.pathname, body });
  const list = url.pathname.match(/^\/storage\/v1\/object\/list\/([^/]+)$/);
  if (list && req.method === 'POST') return json(w.list.status, w.list.body);
  const get = url.pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/)?([^/]+)\/(.+)$/);
  if (get && req.method === 'GET') {
    const f = w.files[decodeURIComponent(get[2])];
    if (f === undefined) return json(404, { message: `Object not found SENTINEL-error-text-${get[2]}`, statusCode: '404', error: 'not_found' });
    if (typeof f !== 'string') return json(f.status, { message: 'Internal error SENTINEL-error-text', statusCode: String(f.status), error: 'boom' });
    return new Response(f, { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return json(500, { message: `unexpected call ${req.method} ${url.pathname}` });
}) as typeof fetch;
const { GET } = await import('../app/api/backup/route.ts');

const ask = (query: string, secret: string | null = 'cron_stand_in_secret') => GET(new Request(`http://localhost/api/backup${query}`, { headers: secret === null ? {} : { 'x-cron-secret': secret } }));
const fileOf = (d: unknown) => JSON.stringify(d);
const storeNewest = (name: string, d: unknown) => { w.list.body = [{ name }]; w.files[name] = typeof d === 'string' ? d : fileOf(d); };
const NAME = 'backup-2026-12-27T10-00-00-000Z.json';
beforeEach(() => { w.list = { status: 200, body: [] }; w.files = {}; w.calls.length = 0; process.env.BACKUP_BUCKET = 'qa-private-bucket'; process.env.CRON_SECRET = 'cron_stand_in_secret'; });
/* the file's age is judged against the real clock inside the route, so the generated dumps are stamped with the real time */
const fresh = (n = 2) => { const d = goodDump(n); d.takenAt = new Date(Date.now() - 2 * HOUR).toISOString(); return d; };

test('P2.1 no secret and a wrong secret: 401 and nothing read; the secret in the address does nothing', async () => {
  for (const s of [null, 'wrong', 'cron_stand_in_secre', 'cron_stand_in_secret-']) { w.calls.length = 0; const r = await ask('?mode=verify', s); assert.equal(r.status, 401, `secret ${String(s)}`); assert.equal(w.calls.length, 0, 'a refused call read something'); }
  w.calls.length = 0; const q = await GET(new Request('http://localhost/api/backup?mode=verify&secret=cron_stand_in_secret')); assert.equal(q.status, 401); assert.equal(w.calls.length, 0);
  delete process.env.CRON_SECRET; const none = await ask('?mode=verify', 'anything'); assert.equal(none.status, 401, 'with no secret set the route is closed, not open'); assert.equal(w.calls.length, 0);
});
test('P2.2 an unknown mode is 400 and names the three modes', async () => {
  const r = await ask('?mode=restore'); assert.equal(r.status, 400); const b = await r.json() as { error: string }; assert.match(b.error, /count, export or verify/);
});
test('P2.3 BACKUP_BUCKET unset: 500 bucket_not_set and no storage call', async () => {
  delete process.env.BACKUP_BUCKET; const r = await ask('?mode=verify'); const b = await r.json() as Record<string, unknown>;
  assert.equal(r.status, 500); assert.equal(b.ok, false); assert.equal(b.reason, 'bucket_not_set'); assert.equal(b.mode, 'verify'); assert.equal(w.calls.length, 0);
});
test('P2.4 an empty bucket: 500 no_file; a bucket holding only other files: 500 no_file', async () => {
  const r = await ask('?mode=verify'); assert.equal(r.status, 500); assert.equal(((await r.json()) as { reason: string }).reason, 'no_file');
  w.list.body = [{ name: 'notes.txt' }, { name: 'backup-2026-12-27.txt' }, { name: 'old-backup-2026.json' }];
  const o = await ask('?mode=verify'); assert.equal(o.status, 500); assert.equal(((await o.json()) as { reason: string }).reason, 'no_file');
});
test('P2.5 a good file: 200, ok true, the file name and size, every table OK, and it read only (one list, one download, nothing else)', async () => {
  storeNewest(NAME, fresh(3)); const r = await ask('?mode=verify'); const b = await r.json() as Record<string, unknown> & { tables: { ok: boolean }[] };
  assert.equal(r.status, 200); assert.equal(b.ok, true); assert.equal(b.file, NAME); assert.equal(typeof b.bytes, 'number'); assert.ok((b.bytes as number) > 100);
  assert.equal(b.tables.length, BACKUP_TABLES.length); assert.ok(b.tables.every(t => t.ok));
  const kinds = w.calls.map(c => `${c.method} ${c.path.replace(/^\/storage\/v1\/object\//, '')}`);
  assert.deepEqual(kinds, [`POST list/qa-private-bucket`, `GET qa-private-bucket/${NAME}`], 'verify must only list and download');
  assert.ok(w.calls.every(c => c.method === 'GET' || c.path.includes('/object/list/')), 'a write reached storage');
});
test('P2.6 the NEWEST backup is the one checked: the first backup-*.json of the name-descending page, other names skipped', async () => {
  const newer = 'backup-2026-12-27T11-00-00-000Z.json'; const older = 'backup-2026-12-26T11-00-00-000Z.json';
  w.list.body = [{ name: 'readme.txt' }, { name: newer }, { name: older }]; w.files[newer] = fileOf(fresh(2)); w.files[older] = '{"broken":';
  const r = await ask('?mode=verify'); assert.equal(r.status, 200); assert.equal(((await r.json()) as { file: string }).file, newer);
  assert.ok(!w.calls.some(c => c.path.endsWith(older)), 'the older file was downloaded');
  const sorted = JSON.parse(w.calls[0].body) as { sortBy?: { column: string; order: string }; limit?: number };
  assert.deepEqual(sorted.sortBy, { column: 'name', order: 'desc' }, 'the listing must be name-descending, or "first" is not "newest"');
});
test('P2.7 one fault per file gives 500 and its own code: a table short, a table gone, a repeated key, a changed count, no manifest, too old', async () => {
  const cases: { label: string; make: () => unknown; reason: string; table?: string; code?: string }[] = [
    { label: 'a table short by one row', make: () => { const d = fresh(3); d.tables[firstTable].pop(); return d; }, reason: 'table_problem', table: firstTable, code: 'COUNT_MISMATCH' },
    { label: 'a table gone', make: () => { const d = fresh(3); delete d.tables[firstTable]; return d; }, reason: 'table_problem', table: firstTable, code: 'TABLE_MISSING' },
    { label: 'a repeated key', make: () => { const d = fresh(3); d.tables[composite.table][2] = { ...d.tables[composite.table][0] }; return d; }, reason: 'table_problem', table: composite.table, code: 'DUPLICATE_KEYS' },
    { label: 'a changed count', make: () => { const d = fresh(3); d.counts[firstTable] = 99; return d; }, reason: 'table_problem', table: firstTable, code: 'COUNT_MISMATCH' },
    { label: 'no manifest', make: () => { const d = fresh(3) as Record<string, unknown>; delete d.counts; return d; }, reason: 'no_manifest' },
    { label: 'too old', make: () => { const d = fresh(3); d.takenAt = new Date(Date.now() - 40 * HOUR).toISOString(); return d; }, reason: 'too_old' },
  ];
  for (const c of cases) {
    w.files = {}; storeNewest(NAME, c.make()); const r = await ask('?mode=verify'); const b = await r.json() as { ok: boolean; reason: string; tables: { table: string; code: string }[] };
    assert.equal(r.status, 500, c.label); assert.equal(b.ok, false, c.label); assert.equal(b.reason, c.reason, c.label);
    if (c.table) assert.equal(b.tables.find(t => t.table === c.table)!.code, c.code, c.label);
  }
});
test('P2.8 a file that is not JSON: 500 not_json; a download error: 502 download_failed; a listing error: 502 bucket_unreadable; none of them carries the error text', async () => {
  storeNewest(NAME, '{"takenAt": "2026-12-27T10:00:00Z", "tables": {'); let r = await ask('?mode=verify'); let b = await r.json() as { reason: string };
  assert.equal(r.status, 500); assert.equal(b.reason, 'not_json'); assert.ok(!JSON.stringify(b).includes('SENTINEL'));
  w.list.body = [{ name: NAME }]; w.files = { [NAME]: { status: 500 } }; r = await ask('?mode=verify'); const t = JSON.stringify(await r.json());
  assert.equal(r.status, 502); assert.match(t, /"reason":"download_failed"/); assert.ok(!t.includes('SENTINEL') && !t.includes('Internal error'), 'the download error text reached the answer');
  w.list = { status: 500, body: { message: 'storage down SENTINEL-error-text', statusCode: '500' } }; r = await ask('?mode=verify'); const l = JSON.stringify(await r.json());
  assert.equal(r.status, 502); assert.match(l, /"reason":"bucket_unreadable"/); assert.ok(!l.includes('SENTINEL') && !l.includes('storage down'), 'the listing error text reached the answer');
  assert.ok(!l.includes('qa-private-bucket'), 'the bucket name reached the answer');
});
test('P2.9 the answer never contains a row value or a key, for a good file and for a bad one', async () => {
  storeNewest(NAME, fresh(3)); const good = JSON.stringify(await (await ask('?mode=verify')).json());
  const bad = fresh(3); bad.tables[composite.table][1] = { ...bad.tables[composite.table][0] }; delete bad.tables[firstTable]; storeNewest(NAME, bad); const worse = JSON.stringify(await (await ask('?mode=verify')).json());
  for (const [label, text] of [['good', good], ['bad', worse]] as const) {
    assert.ok(!text.includes('SENTINEL'), `${label}: a row value reached the answer`);
    for (const c of composite.orderBy) assert.ok(!text.includes(`${c}-0`), `${label}: a key (${c}) reached the answer`);
    assert.ok(!text.includes('qa-private-bucket'), `${label}: the bucket name reached the answer`);
  }
});
test('P2.10 mode=verify never writes: the same calls whatever the file says, and the default mode is still count', async () => {
  for (const make of [() => fresh(2), () => { const d = fresh(2); delete d.tables[firstTable]; return d; }, () => '{"x":'] as (() => unknown)[]) { w.calls.length = 0; storeNewest(NAME, make() as never); await ask('?mode=verify'); assert.ok(w.calls.every(c => c.method === 'GET' || c.path.includes('/object/list/')), JSON.stringify(w.calls.map(c => c.method + c.path))); }
  const src = readFileSync(new URL('../app/api/backup/route.ts', import.meta.url), 'utf8');
  assert.match(src, /searchParams\.get\('mode'\) \?\? 'count'/, 'the default mode changed');
});
test('P2.11 the export writes the manifest next to the tables, and the restore tools read only tables and takenAt', () => {
  const src = readFileSync(new URL('../app/api/backup/route.ts', import.meta.url), 'utf8');
  assert.match(src, /JSON\.stringify\(\{ takenAt: startedAt, counts, tables: dump \}\)/, 'the payload does not carry counts');
  assert.match(src, /counts\[table\] = rows\.length;/, 'the manifest is not filled from the rows put into the file');
  for (const f of ['../scripts/restore-test/run.mjs', '../scripts/restore-backup.mjs']) {
    let t = ''; try { t = readFileSync(new URL(f, import.meta.url), 'utf8'); } catch { continue; }
    assert.ok(!/\.counts\b|\['counts'\]/.test(t), `${f} reads the manifest: a file written with it would change behaviour`);
  }
});

/* ---------------------------------------------------------------- PART 3 */
/* Each check removed from a COPY of verifyDump must make at least one of the cases above go the other way. The copy is the source text with one line changed, written to a temporary .ts file and imported. */
const SRC = readFileSync(new URL('../lib/backupVerify.ts', import.meta.url), 'utf8');
const mutants: { name: string; from: string; to: string; expect: (v: typeof verifyDump) => boolean }[] = [
  { name: 'age check off', from: "if (ageHours > MAX_DUMP_AGE_HOURS) return", to: "if (false) return", expect: v => v(structuredClone(goodDump(2, NOW - 40 * HOUR)), BACKUP_TABLES, NOW).ok === true },
  { name: 'future date allowed', from: "takenMs > nowMs + 5 * 60_000", to: "false", expect: v => v(structuredClone(goodDump(2, NOW + 6 * HOUR)), BACKUP_TABLES, NOW).ok === true },
  { name: 'missing manifest allowed', from: "if (manifest === null) return", to: "if (false) return", expect: v => { const d = goodDump(2) as Record<string, unknown>; delete d.counts; const r = v(structuredClone(d), BACKUP_TABLES, NOW); return r.reason !== 'no_manifest'; } },
  { name: 'count check off', from: "else if (m !== n) code = 'COUNT_MISMATCH';", to: "", expect: v => { const d = goodDump(3); d.tables[firstTable].pop(); return v(structuredClone(d), BACKUP_TABLES, NOW).ok === true; } },
  { name: 'duplicate-key check off', from: "else if (new Set(", to: "else if (false && new Set(", expect: v => { const d = goodDump(3); d.tables[composite.table][2] = { ...d.tables[composite.table][0] }; return v(structuredClone(d), BACKUP_TABLES, NOW).ok === true; } },
  { name: 'key uses only the first column', from: "JSON.stringify(cols.map(c => row[c]))", to: "JSON.stringify([row[cols[0]]])", expect: v => { const d = goodDump(3); d.tables[composite.table].forEach(r => { r[composite.orderBy[0]] = 'same'; }); return v(structuredClone(d), BACKUP_TABLES, NOW).ok === false; } },
  { name: 'row-shape check off', from: "if (!rows.every(isObject)) code = 'BAD_ROW';", to: "if (false) code = 'BAD_ROW';", expect: v => { const d = goodDump(2); d.tables[firstTable][1] = null as unknown as Row; try { return v(structuredClone(d), BACKUP_TABLES, NOW).ok === true; } catch { return true; } } },
  { name: 'table-missing check off', from: "if (rows === undefined) { out.push({ table, rows: 0, manifest: m, ok: false, code: 'TABLE_MISSING' }); continue; }", to: "if (rows === undefined) { continue; }", expect: v => { const d = goodDump(2); delete d.tables[firstTable]; return v(structuredClone(d), BACKUP_TABLES, NOW).ok === true; } },
  { name: 'failed table does not fail the file', from: "if (out.some(t => !t.ok)) return", to: "if (false) return", expect: v => { const d = goodDump(3); d.tables[firstTable].pop(); return v(structuredClone(d), BACKUP_TABLES, NOW).ok === true; } },
];
for (const m of mutants) {
  test(`P3 planted defect (${m.name}): the check really is what turns the case red`, async () => {
    assert.ok(SRC.includes(m.from), `the line to remove is not in the file any more: ${m.from.slice(0, 60)}`);
    const copy = SRC.replace(m.from, () => m.to);
    const file = join(mkdtempSync(join(tmpdir(), 'qa-mutant-')), `mutant-${m.name.replace(/\W+/g, '-')}.ts`); writeFileSync(file, copy);
    const mod = await import(pathToFileURL(file).href) as { verifyDump: typeof verifyDump };
    assert.equal(m.expect(mod.verifyDump), true, `with "${m.name}" the bad file still came out as the test expects it NOT to: the cases above do not depend on this check`);
    /* and the real function is not fooled by the same file */
    assert.equal(m.expect(verifyDump), false, `the real verifyDump already behaves like the planted copy for "${m.name}"`);
  });
}
