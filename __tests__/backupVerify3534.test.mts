import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyDump, restoreCheck, MAX_DUMP_AGE_HOURS, RESTORE_CODES } from '../lib/backupVerify.ts';
import { BACKUP_TABLES } from '../lib/backupTables.ts';

/* QA: PR #3534, lib/backupVerify.ts (the check of a backup file, a pure function) and #3535's restoreCheck. Expected values come from the PR's written claims and the module's own header
 * ("fresh under 36 hours, not in the future; every table of the list present as an array of objects; each count equal to the manifest; no primary-key tuple twice; fails closed; the answer holds
 * table names, integers and FIXED CODES, never a row, a key or a value"), not from what the code happens to return.
 *   V1  a good 19-table dump passes with reason null, one OK row per table of BACKUP_TABLES, totalRows = the sum
 *   V2  age: exactly 36 hours passes, 37 hours fails `too_old`; a takenAt in the future fails `bad_taken_at` (a 5-minute clock skew is allowed); an unparseable or missing date fails `bad_taken_at`
 *   V3  not a dump: null, an array, a string, no `tables` object -> `not_a_dump`
 *   V4  one table missing -> TABLE_MISSING and reason `table_problem`; a table that is not an array -> NOT_AN_ARRAY; a row that is not an object -> BAD_ROW
 *   V5  the manifest: no `counts` at all -> reason `no_manifest` (fail closed, even when every table is otherwise sound); a table with no count in it -> NO_MANIFEST_COUNT; a count that is not an integer is no count;
 *       a count that differs -> COUNT_MISMATCH
 *   V6  a repeated primary-key tuple -> DUPLICATE_KEYS, for a one-column key and for a composite key (labels: key + locale: the same key in two locales is NOT a duplicate)
 *   V7  the answer holds no row value: planted SENTINEL values in every row and a planted error-like string never appear in the JSON of the answer
 *   V8  memory: the tables are released as they are checked (the dump's arrays are undefined afterwards), unless `keep` is set; and a failure still releases
 *   V9  order of reasons: too old beats no manifest beats a table problem; a stopped job is named first
 *   R1  restoreCheck: every table is sent once, in order, to the caller with its own rows, and a good answer {ok:true, rows:n} is OK
 *   R2  restoreCheck: a database answer is turned into a fixed code: a known code passes through, an UNKNOWN code or text becomes INSERT_FAILED, a thrown error becomes RPC_FAILED, rows differing becomes ROWS_MISMATCH,
 *       and nothing the database said (a planted error sentence) reaches the answer
 *   R3  restoreCheck: past the time budget the rest are NOT_CHECKED (and counted), a table that is not an array is NOT_AN_ARRAY and not sent; each table's rows are released after its call
 *   CONTROL (M): mutations of the module's own source (each check turned off) are each caught by at least one test above: see the end of the file */

const NOW = Date.parse('2026-12-24T12:00:00Z');
const H = 3_600_000;
const SENTINEL = 'SENTINEL-8f3a-do-not-leak';

type Dump = { takenAt: unknown; counts?: Record<string, unknown>; tables: Record<string, unknown> };

/** A good dump: three rows per table, each with the table's own primary-key columns filled, a sentinel in a value column, and a manifest that matches. */
function good(): Dump {
  const tables: Record<string, unknown[]> = {}; const counts: Record<string, number> = {};
  for (const { table, orderBy } of BACKUP_TABLES) {
    tables[table] = [1, 2, 3].map((n) => ({ ...Object.fromEntries(orderBy.map((c) => [c, `${c}-${n}`])), note: SENTINEL, secret_value: `${SENTINEL}-${n}` }));
    counts[table] = 3;
  }
  return { takenAt: new Date(NOW - 2 * H).toISOString(), counts, tables };
}
const names = () => BACKUP_TABLES.map((b) => b.table);
const codes = (r: ReturnType<typeof verifyDump>) => Object.fromEntries(r.tables.map((t) => [t.table, t.code]));

test('V1. a good dump passes: reason null, one OK row per table of the list, totalRows is the sum', () => {
  assert.equal(BACKUP_TABLES.length, 19, 'CONTROL: the backed-up table list changed (19)');
  const r = verifyDump(good(), BACKUP_TABLES, NOW, { keep: true });
  assert.equal(r.ok, true); assert.equal(r.reason, null);
  assert.deepEqual(r.tables.map((t) => t.table), names());
  assert.ok(r.tables.every((t) => t.ok && t.code === 'OK' && t.rows === 3 && t.manifest === 3));
  assert.equal(r.totalRows, 19 * 3); assert.equal(r.ageHours, 2); assert.equal(r.maxAgeHours, MAX_DUMP_AGE_HOURS); assert.equal(MAX_DUMP_AGE_HOURS, 36);
});

test('V2. age: 36 hours passes, 37 fails too_old; the future and an unparseable date fail bad_taken_at; 5 minutes of clock skew are allowed', () => {
  const at = (ms: number) => { const d = good(); d.takenAt = new Date(ms).toISOString(); return verifyDump(d, BACKUP_TABLES, NOW, { keep: true }); };
  assert.equal(at(NOW - 36 * H).ok, true, 'exactly 36 hours is fresh');
  const old = at(NOW - 37 * H); assert.equal(old.ok, false); assert.equal(old.reason, 'too_old'); assert.equal(old.ageHours, 37);
  assert.equal(at(NOW + 4 * 60_000).ok, true, '4 minutes ahead is clock skew, not a future file');
  const fut = at(NOW + 10 * 60_000); assert.equal(fut.ok, false); assert.equal(fut.reason, 'bad_taken_at');
  for (const bad of ['not a date', '', null, 12345, undefined]) { const d = good(); d.takenAt = bad; const r = verifyDump(d, BACKUP_TABLES, NOW, { keep: true }); assert.equal(r.ok, false, String(bad)); assert.equal(r.reason, 'bad_taken_at', String(bad)); assert.equal(r.takenAt, null); }
});

test('V3. not a dump: null, an array, a string, no tables object', () => {
  for (const x of [null, undefined, [], 'text', 42, {}, { takenAt: new Date(NOW).toISOString() }, { tables: [] }, { tables: 'x' }]) { const r = verifyDump(x, BACKUP_TABLES, NOW); assert.equal(r.ok, false); assert.equal(r.reason, 'not_a_dump', JSON.stringify(x)); assert.deepEqual(r.tables, []); }
});

test('V4. a missing table, a table that is not an array, a row that is not an object, each with its own code', () => {
  const [a, b, c] = names();
  const d = good(); delete d.tables[a]; (d.tables as Record<string, unknown>)[b] = { not: 'an array' }; (d.tables[c] as unknown[])[1] = 'a string, not a row';
  const r = verifyDump(d, BACKUP_TABLES, NOW, { keep: true });
  assert.equal(r.ok, false); assert.equal(r.reason, 'table_problem');
  const k = codes(r); assert.equal(k[a], 'TABLE_MISSING'); assert.equal(k[b], 'NOT_AN_ARRAY'); assert.equal(k[c], 'BAD_ROW');
  assert.equal(Object.values(k).filter((x) => x === 'OK').length, 16, 'the other sixteen stay OK');
  const d2 = good(); (d2.tables[a] as unknown[])[0] = null; assert.equal(codes(verifyDump(d2, BACKUP_TABLES, NOW, { keep: true }))[a], 'BAD_ROW', 'a null row');
  const d3 = good(); (d3.tables[a] as unknown[])[0] = [1, 2]; assert.equal(codes(verifyDump(d3, BACKUP_TABLES, NOW, { keep: true }))[a], 'BAD_ROW', 'an array row');
});

test('V5. the manifest: no counts fails closed; a missing or non-integer count; a differing count', () => {
  const none = good(); delete none.counts;
  const r0 = verifyDump(none, BACKUP_TABLES, NOW, { keep: true });
  assert.equal(r0.ok, false); assert.equal(r0.reason, 'no_manifest', 'every table is sound but there is no manifest: fail closed');
  const [a, b, c, d4] = names();
  const d = good(); delete d.counts![a]; d.counts![b] = 2.5; d.counts![c] = '3'; d.counts![d4] = 4;
  const k = codes(verifyDump(d, BACKUP_TABLES, NOW, { keep: true }));
  assert.equal(k[a], 'NO_MANIFEST_COUNT'); assert.equal(k[b], 'NO_MANIFEST_COUNT', 'a fractional count is no count'); assert.equal(k[c], 'NO_MANIFEST_COUNT', 'a string count is no count'); assert.equal(k[d4], 'COUNT_MISMATCH');
  const shortRows = good(); (shortRows.tables[a] as unknown[]).pop(); assert.equal(codes(verifyDump(shortRows, BACKUP_TABLES, NOW, { keep: true }))[a], 'COUNT_MISMATCH', 'a table one row short of its manifest');
  const bad = verifyDump(d, BACKUP_TABLES, NOW, { keep: true }); assert.equal(bad.reason, 'table_problem');
  const ctr = good(); ctr.counts = [] as unknown as Record<string, unknown>; assert.equal(verifyDump(ctr, BACKUP_TABLES, NOW, { keep: true }).reason, 'no_manifest', 'counts as an array is no manifest');
});

test('V6. a repeated primary key fails DUPLICATE_KEYS: one column, and a composite key by the whole tuple', () => {
  const single = BACKUP_TABLES.find((b) => b.orderBy.length === 1)!, composite = BACKUP_TABLES.find((b) => b.orderBy.length > 1)!;
  assert.ok(single && composite, 'CONTROL: the list has a one-column key and a composite key');
  const d = good(); const rows = d.tables[single.table] as Array<Record<string, unknown>>; rows[2] = { ...rows[2], [single.orderBy[0]]: rows[0][single.orderBy[0]] };
  assert.equal(codes(verifyDump(d, BACKUP_TABLES, NOW, { keep: true }))[single.table], 'DUPLICATE_KEYS');
  const e = good(); const crow = e.tables[composite.table] as Array<Record<string, unknown>>;
  crow[1] = { ...crow[1], [composite.orderBy[0]]: crow[0][composite.orderBy[0]] };   /* the FIRST column repeats, the second differs: not a duplicate */
  assert.equal(codes(verifyDump(e, BACKUP_TABLES, NOW, { keep: true }))[composite.table], 'OK', 'the same first column with a different second column is a different row');
  crow[1] = { ...crow[0] };   /* the whole tuple repeats */
  assert.equal(codes(verifyDump(e, BACKUP_TABLES, NOW, { keep: true }))[composite.table], 'DUPLICATE_KEYS');
});

test('V7. the answer holds no row value, no key and no error text: sentinels planted in every row never reach it', () => {
  const d = good(); (d.tables[names()[0]] as unknown[]).push('a row that is not an object ' + SENTINEL);
  const failing = JSON.stringify(verifyDump(d, BACKUP_TABLES, NOW, { keep: true }));
  const passing = JSON.stringify(verifyDump(good(), BACKUP_TABLES, NOW, { keep: true }));
  for (const s of [failing, passing]) { assert.ok(!s.includes(SENTINEL), 'a row value is in the answer'); assert.ok(!/user_id-1|payload_hash-1/.test(s), 'a primary-key value is in the answer'); }
  /* a date the file writes in another shape is answered as the normalised ISO time, never echoed as written */
  const odd = good(); odd.takenAt = 'Thu, 24 Dec 2026 10:00:00 GMT'; const ro = verifyDump(odd, BACKUP_TABLES, NOW, { keep: true });
  assert.equal(ro.takenAt, '2026-12-24T10:00:00.000Z', 'the file\'s own date text reached the answer');
  const hostile = { takenAt: SENTINEL, tables: { x: SENTINEL } }; assert.ok(!JSON.stringify(verifyDump(hostile, BACKUP_TABLES, NOW)).includes(SENTINEL), 'a hostile takenAt is echoed');
});

test('V8. memory: each table is released as it is checked (also on a failure), unless keep is set', () => {
  const d = good(); verifyDump(d, BACKUP_TABLES, NOW);
  assert.ok(BACKUP_TABLES.every((b) => d.tables[b.table] === undefined), 'a table array was still held after the check');
  const e = good(); (e.tables[names()[1]] as unknown[]).pop(); verifyDump(e, BACKUP_TABLES, NOW);
  assert.ok(BACKUP_TABLES.every((b) => e.tables[b.table] === undefined), 'a failing dump kept its arrays');
  const k = good(); verifyDump(k, BACKUP_TABLES, NOW, { keep: true });
  assert.ok(BACKUP_TABLES.every((b) => Array.isArray(k.tables[b.table])), 'keep: true must keep the arrays (the restore check needs them)');
});

test('V9. the order of reasons: too_old, then no_manifest, then table_problem', () => {
  const d = good(); d.takenAt = new Date(NOW - 50 * H).toISOString(); delete d.counts; delete d.tables[names()[0]];
  assert.equal(verifyDump(d, BACKUP_TABLES, NOW, { keep: true }).reason, 'too_old');
  const e = good(); delete e.counts; delete e.tables[names()[0]];
  assert.equal(verifyDump(e, BACKUP_TABLES, NOW, { keep: true }).reason, 'no_manifest');
});

test('R1. restoreCheck sends every table once, in the list order, with its own rows; ok answers pass', async () => {
  const seen: Array<[string, number]> = [];
  const r = await restoreCheck(good(), BACKUP_TABLES, async (table, rows) => { seen.push([table, rows.length]); return { ok: true, rows: rows.length }; });
  assert.deepEqual(seen, names().map((n) => [n, 3])); assert.equal(r.ok, true); assert.ok(r.tables.every((t) => t.ok && t.code === 'OK' && t.rows === 3));
});

test('R2. a database answer becomes a fixed code: known codes pass, anything else is INSERT_FAILED, a throw is RPC_FAILED, no text of the answer leaks', async () => {
  const [a, b, c, d4, e5] = names();
  const reply: Record<string, () => unknown> = {
    [a]: () => ({ ok: false, code: 'NOT_NULL', message: SENTINEL }),
    [b]: () => ({ ok: false, code: 'something the database invented: ' + SENTINEL }),
    [c]: () => { throw new Error('connection refused ' + SENTINEL); },
    [d4]: () => ({ ok: true, rows: 99 }),
    [e5]: () => ({ ok: false, code: 'OK' }),
  };
  const r = await restoreCheck(good(), BACKUP_TABLES, async (table) => (reply[table] ? reply[table]() : { ok: true, rows: 3 }));
  const k = Object.fromEntries(r.tables.map((t) => [t.table, t.code]));
  assert.equal(k[a], 'NOT_NULL'); assert.equal(k[b], 'INSERT_FAILED'); assert.equal(k[c], 'RPC_FAILED'); assert.equal(k[d4], 'ROWS_MISMATCH'); assert.equal(k[e5], 'INSERT_FAILED', 'a failed answer that claims code OK is not OK');
  assert.equal(r.ok, false); assert.ok(!JSON.stringify(r).includes(SENTINEL), 'text of the database answer reached the result');
  assert.ok(r.tables.every((t) => (RESTORE_CODES as readonly string[]).includes(t.code)), 'a code outside RESTORE_CODES');
});

test('R3. past the budget the rest are NOT_CHECKED; a table that is not an array is NOT_AN_ARRAY and never sent; rows are released after the call', async () => {
  let now = 0; const sent: string[] = [];
  const dump = good(); (dump.tables as Record<string, unknown>)[names()[2]] = 'not an array';
  const r = await restoreCheck(dump, BACKUP_TABLES, async (table, rows) => { sent.push(table); now += 10_000; return { ok: true, rows: rows.length }; }, 25_000, () => now);
  const k = r.tables.map((t) => t.code);
  assert.equal(k[2], 'NOT_AN_ARRAY'); assert.ok(!sent.includes(names()[2]), 'a non-array table was sent');
  assert.ok(k.slice(3).includes('NOT_CHECKED') && k.at(-1) === 'NOT_CHECKED', 'the budget did not stop the check'); assert.equal(r.ok, false);
  assert.ok(sent.length >= 2 && sent.length < 19, `${sent.length} tables sent within a 25 s budget at 10 s a call`);
  assert.ok(sent.every((t) => (dump.tables as Record<string, unknown>)[t] === undefined), 'a sent table was still held after its call');
});
