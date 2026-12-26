/* QA: PR #3510, the server reads only the changed label rows every 10 minutes, English once. The REAL lib/labelsServer.ts runs over a stand-in database that keeps real rows (key, locale, value, updated_at),
 * answers `in` / `eq` / `gt` / `order` / `range` and the count-only request, caps a page at 1,000 rows, and logs every request. Time is a variable (Date.now), so ten minutes and a day cost nothing.
 *   D1  first read of ko: English read once and ko read once, no request asks for both languages at once, English under ko per key, ko wins where it has the key, no OPS_ key served
 *   D2  ten minutes later with nothing changed: a count and a changes request per language, ZERO rows, no whole read, the same words
 *   D3  a changed ko row shows after the next refresh (1 row read); a changed English row shows under ko and ru; English is checked ONCE for both languages inside the minute
 *   D4  a deleted row: that language is read whole (fullFallbacks +1) and a key it no longer has falls back to English
 *   D5  a page of 1,000 changes (and a language of more than 1,000 rows): read whole, all rows right
 *   D6  a failed count, a failed changes read, an odd row: the SAME refresh reads the language whole and serves the right words; when the whole read fails too the old words stay (stale) and the next read of ko AND English is whole
 *   D7  clearLabelsCache() then a request: whole; 24 hours after the last whole read: whole
 *   D8  a renamed key (one row deleted, one added: the count stays equal): the new key shows and the old one is gone
 *   D9  the trigger migration: every change of a value stamps updated_at, in both tables, no data touched
 * WHAT THIS CANNOT PROVE: the real database (timestamp precision, PostgREST paging, the trigger running), or production egress itself. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { __labelsTestSeam, getLabels, clearLabelsCache, labelsReadStats, LABELS_TTL_MS, LABELS_FULL_READ_MS } from '@/lib/labelsServer';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const realNow = Date.now;
let clock = Date.parse('2026-12-24T00:00:00.000Z');
Date.now = () => clock;
after(() => { Date.now = realNow; __labelsTestSeam(); });

type R = { key: string; locale: string; value: string; updated_at: string };
type Log = { kind: 'whole' | 'count' | 'changes'; locales: string[]; rows: number; from?: number };
const w = { rows: [] as R[], log: [] as Log[], failCount: false, failChanges: false, failWhole: false, oddRows: false };
const iso = (ms: number) => new Date(ms).toISOString();
const put = (key: string, locale: string, value: string, at = clock) => { const i = w.rows.findIndex((r) => r.key === key && r.locale === locale); const row = { key, locale, value, updated_at: iso(at) }; if (i >= 0) w.rows[i] = row; else w.rows.push(row); };
const del = (key: string, locale: string) => { w.rows = w.rows.filter((r) => !(r.key === key && r.locale === locale)); };
const touch = (key: string, locale: string, value: string) => { clock += 1000; put(key, locale, value); };

function builder(table: string) {
  const f = { cols: '', count: false, head: false, inLoc: null as string[] | null, eq: null as string | null, gt: null as string | null, order: [] as string[], range: null as [number, number] | null };
  const q: Record<string, unknown> = {
    select: (cols: string, o?: { count?: string; head?: boolean }) => { f.cols = cols; f.count = o?.count === 'exact'; f.head = !!o?.head; return q; },
    in: (c: string, v: string[]) => { assert.equal(c, 'locale'); f.inLoc = v; return q; },
    eq: (c: string, v: string) => { assert.equal(c, 'locale'); f.eq = v; return q; },
    gt: (c: string, v: string) => { assert.equal(c, 'updated_at'); f.gt = v; return q; },
    order: (c: string) => { f.order.push(c); return q; },
    range: (a: number, b: number) => { f.range = [a, b]; return q; },
    then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve().then(() => run()).then(ok, bad),
  };
  const run = () => {
    assert.ok(/labels$/.test(table), `an unexpected table ${table}`);
    const locales = f.inLoc ?? (f.eq ? [f.eq] : []);
    const kind: Log['kind'] = f.head ? 'count' : f.gt ? 'changes' : 'whole';
    if ((kind === 'count' && w.failCount) || (kind === 'changes' && w.failChanges) || (kind === 'whole' && w.failWhole)) { w.log.push({ kind, locales, rows: 0 }); return { data: null, error: { message: 'down' }, count: null }; }
    let hit = w.rows.filter((r) => locales.includes(r.locale));
    if (f.gt) hit = hit.filter((r) => Date.parse(r.updated_at) > Date.parse(f.gt as string));
    const total = hit.length;
    if (f.order.length) hit = [...hit].sort((a, b) => { for (const c of f.order) { const x = String((a as never)[c]), y = String((b as never)[c]); if (x !== y) return x < y ? -1 : 1; } return 0; });
    if (f.head) { w.log.push({ kind, locales, rows: 0 }); return { data: null, error: null, count: total }; }
    const [from, to] = f.range ?? [0, 999];
    assert.ok(to - from + 1 <= 1000, 'a page above 1,000 rows was asked for (the server caps it)');
    let page = hit.slice(from, to + 1).map(({ key, value, updated_at }) => ({ key, value, updated_at })) as unknown[];
    if (w.oddRows && kind === 'changes' && page.length) page = [{ ...(page[0] as object), value: 42 as never }, ...page.slice(1)];   /* the same key with a value that is not text: the count still agrees, only the shape is odd */
    w.log.push({ kind, locales, rows: page.length, from });
    return { data: page, error: null, count: f.count ? total : null };
  };
  return q;
}
const admin = () => ({ from: (t: string) => builder(t) }) as never;
const settle = async () => { for (let i = 0; i < 40; i += 1) await new Promise((r) => setImmediate(r)); };
const later = async (ms: number) => { clock += ms; };
/** ask for a language, let its background refresh finish, then read the fresh table */
const refreshed = async (l: string) => { await getLabels(l as never); await settle(); return getLabels(l as never); };
const wholes = () => w.log.filter((l) => l.kind === 'whole');

beforeEach(() => {
  clock = Date.parse('2026-12-24T00:00:00.000Z');
  w.rows = []; w.log = []; w.failCount = false; w.failChanges = false; w.failWhole = false; w.oddRows = false;
  const t0 = clock - 86_400_000;
  for (let i = 0; i < 30; i += 1) put(`K${String(i).padStart(2, '0')}`, 'en', `en ${i}`, t0);
  put('OPS_SECRET_COPY', 'en', 'admin only', t0);
  for (let i = 0; i < 10; i += 1) put(`K${String(i).padStart(2, '0')}`, 'ko', `ko ${i}`, t0);
  put('ONLY_KO', 'ko', 'only in ko', t0);
  for (let i = 0; i < 5; i += 1) put(`K${String(i).padStart(2, '0')}`, 'ru', `ru ${i}`, t0);
  __labelsTestSeam(admin);
});

test('D1. first read of ko: English once, ko once, never both in one request; English under ko; no OPS_ key', async () => {
  const r = await getLabels('ko');
  assert.equal(r.state, 'miss');
  assert.deepEqual(wholes().map((l) => l.locales.join('+')).sort(), ['en', 'ko'], 'the first read of ko must be one whole read of English and one of ko');
  assert.ok(w.log.every((l) => l.locales.length === 1), `a request carried two languages: ${JSON.stringify(w.log)}`);
  assert.equal(labelsReadStats().rowsRead, 31 + 11, 'English (31 rows) and ko (11 rows) once each');
  assert.equal(r.data.K00, 'ko 0'); assert.equal(r.data.K20, 'en 20', 'a key ko does not have must resolve to English'); assert.equal(r.data.ONLY_KO, 'only in ko');
  assert.equal(Object.keys(r.data).some((k) => k.startsWith('OPS_')), false, 'an OPS_ key was served');
  assert.equal(Object.keys(r.data).length, 30 + 1, 'the table is English (without OPS_) plus the ko-only key');
});

test('D2. ten minutes later, nothing changed: counts and change requests, zero rows, the same words', async () => {
  const first = await getLabels('ko');
  const before = labelsReadStats(); w.log = [];
  await later(LABELS_TTL_MS + 1);
  const stale = await getLabels('ko');
  assert.equal(stale.state, 'stale', 'an expired table is served at once');
  await settle();
  const after = labelsReadStats();
  assert.equal(after.rowsRead, before.rowsRead, 'rows were read although nothing changed');
  assert.equal(after.fullReads, before.fullReads, 'a whole read happened although nothing changed');
  assert.deepEqual(w.log.map((l) => `${l.kind}:${l.locales.join('')}:${l.rows}`).sort(), ['changes:en:0', 'changes:ko:0', 'count:en:0', 'count:ko:0']);
  const now = await getLabels('ko');
  assert.equal(now.state, 'fresh'); assert.deepEqual(now.data, first.data);
});

test('D3. a changed ko row shows after the next refresh with one row read; an English change shows under ko AND ru; English is checked once for both', async () => {
  await getLabels('ko'); await getLabels('ru');
  await later(LABELS_TTL_MS + 1);
  touch('K03', 'ko', 'ko three, corrected');
  let s0 = labelsReadStats(); w.log = [];
  const k = await refreshed('ko');
  assert.equal(k.data.K03, 'ko three, corrected');
  assert.equal(labelsReadStats().rowsRead - s0.rowsRead, 1, 'a one-row change must read one row');
  assert.equal(labelsReadStats().fullReads, s0.fullReads, 'a one-row change read a language whole');
  /* English changes: both languages pick it up, English is asked once */
  await later(LABELS_TTL_MS + 1);
  touch('K25', 'en', 'en 25, corrected');
  w.log = []; s0 = labelsReadStats();
  const [a, b] = await Promise.all([getLabels('ko'), getLabels('ru')]); await settle();
  assert.equal(a.state, 'stale'); assert.equal(b.state, 'stale');
  const enReqs = w.log.filter((l) => l.locales.join('') === 'en');
  assert.equal(enReqs.length, 2, `English was asked ${enReqs.length} times for two languages (one count and one changes request expected): ${JSON.stringify(enReqs)}`);
  assert.equal((await getLabels('ko')).data.K25, 'en 25, corrected'); assert.equal((await getLabels('ru')).data.K25, 'en 25, corrected');
});

test('D3b. English is asked once for two languages that refresh one after the other inside the minute', async () => {
  await getLabels('ko'); await getLabels('ru');
  await later(LABELS_TTL_MS + 1);
  w.log = [];
  await getLabels('ko'); await settle();
  await later(5000);
  await getLabels('ru'); await settle();
  const enReqs = w.log.filter((l) => l.locales.join('') === 'en');
  assert.equal(enReqs.length, 2, `English was asked ${enReqs.length} times (one count and one changes request expected for both languages): ${JSON.stringify(enReqs)}`);
  assert.equal(w.log.filter((l) => l.locales.join('') === 'ru').length, 2);
});

test('D4. a deleted ko row: ko is read whole and its key falls back to English', async () => {
  await getLabels('ko');
  await later(LABELS_TTL_MS + 1);
  del('K05', 'ko');
  const s0 = labelsReadStats();
  const k = await refreshed('ko');
  assert.equal(k.data.K05, 'en 5', 'the deleted row still shows its ko word');
  assert.equal(labelsReadStats().fullFallbacks - s0.fullFallbacks, 1);
  assert.equal(wholes().filter((l) => l.locales[0] === 'ko').length, 2, 'ko was not read whole again (first read + the fallback)');
});

test('D5. a full page of changes, and a language of more than 1,000 rows, is read whole and complete', async () => {
  const t0 = clock - 86_400_000;
  for (let i = 0; i < 1200; i += 1) put(`R${String(i).padStart(4, '0')}`, 'ru', `ru old ${i}`, t0);
  __labelsTestSeam(admin);
  const first = await getLabels('ru');
  assert.equal(first.data.R1199, 'ru old 1199', 'a language of 1,200 rows came back short');
  await later(LABELS_TTL_MS + 1);
  clock += 1000; for (let i = 0; i < 1200; i += 1) put(`R${String(i).padStart(4, '0')}`, 'ru', `ru new ${i}`);
  const s0 = labelsReadStats();
  const r = await refreshed('ru');
  assert.equal(r.data.R0000, 'ru new 0'); assert.equal(r.data.R1199, 'ru new 1199', 'rows past the first page of changes were missed');
  assert.equal(labelsReadStats().fullFallbacks - s0.fullFallbacks, 1, 'a full page of changes was not turned into a whole read');
});

test('D6. a failed count, a failed changes read, an odd row: the same refresh reads whole and serves the right words', async () => {
  for (const [name, set] of [['count', () => { w.failCount = true; }], ['changes', () => { w.failChanges = true; }], ['odd row', () => { w.oddRows = true; }]] as const) {
    __labelsTestSeam(admin); w.failCount = w.failChanges = w.oddRows = false; w.log = [];
    await getLabels('ko'); await later(LABELS_TTL_MS + 1);
    touch('K02', 'ko', `ko two after ${name}`); set();
    const s0 = labelsReadStats();
    const k = await refreshed('ko');
    assert.equal(k.data.K02, `ko two after ${name}`, `${name}: the corrected word is not shown`);
    assert.equal(k.state, 'fresh');
    assert.ok(labelsReadStats().fullFallbacks - s0.fullFallbacks >= 1, `${name}: nothing was read whole`);
    assert.ok(wholes().some((l) => l.locales[0] === 'ko' && l.rows === 11), `${name}: ko itself was not read whole: ${JSON.stringify(w.log)}`);
  }
});

test('D6b. when the whole read fails too the old words stay, and the next read of ko AND English is whole', async () => {
  const first = await getLabels('ko');
  await later(LABELS_TTL_MS + 1);
  touch('K01', 'ko', 'ko one, corrected');
  w.failCount = true; w.failWhole = true;
  const bad = await refreshed('ko');
  assert.equal(bad.data.K01, first.data.K01, 'a failed read replaced the good table');
  assert.equal(bad.state, 'stale');
  w.failCount = false; w.failWhole = false; w.log = [];
  await later(20_000);   // past the 10 s back-off
  const k = await refreshed('ko');
  assert.equal(k.data.K01, 'ko one, corrected');
  assert.deepEqual(wholes().map((l) => l.locales[0]).sort(), ['en', 'ko'], 'after a failure the next read must be whole for ko and for English');
});

test('D7. a flush reads whole; so does the 24th hour after the last whole read', async () => {
  await getLabels('ko');
  clearLabelsCache(); w.log = [];
  const r = await getLabels('ko');
  assert.equal(r.state, 'miss');
  assert.deepEqual(wholes().map((l) => l.locales[0]).sort(), ['en', 'ko'], 'a flush must make the next read whole');
  /* a day: refresh every 10 minutes, no change, until the whole read comes round */
  assert.equal(LABELS_FULL_READ_MS, 24 * 60 * 60_000);
  const s0 = labelsReadStats();
  await later(LABELS_FULL_READ_MS - 5 * 60_000); await refreshed('ko');
  assert.equal(labelsReadStats().fullReads, s0.fullReads, 'a whole read happened before the day was up');
  await later(LABELS_TTL_MS + 1); w.log = [];
  await refreshed('ko');
  assert.equal(labelsReadStats().fullReads - s0.fullReads, 2, 'after 24 hours both English and ko must be read whole');
  assert.deepEqual(wholes().map((l) => l.locales[0]).sort(), ['en', 'ko']);
});

test('D8. a renamed key (one deleted, one added, count equal): the new key shows, the old one is gone', async () => {
  await getLabels('ko');
  await later(LABELS_TTL_MS + 1);
  del('ONLY_KO', 'ko'); clock += 1000; put('ONLY_KO_RENAMED', 'ko', 'renamed in ko');
  const k = await refreshed('ko');
  assert.equal(k.data.ONLY_KO_RENAMED, 'renamed in ko'); assert.equal('ONLY_KO' in k.data, false, 'the old key is still served');
});

test('D9. the trigger migration stamps updated_at on every change of a value, in both tables, and touches no data', () => {
  const sql = read('supabase/migrations/20261223a_touch_updated_at_on_label_edits.sql');
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  for (const [table, fn, trg] of [['lhq_labels', 'lhq_labels_touch_updated_at', 'lhq_labels_touch'], ['lhq_dev_labels', 'lhq_dev_labels_touch_updated_at', 'lhq_dev_labels_touch']]) {
    assert.match(code, new RegExp(`create or replace function ${fn}\\(\\) returns trigger[\\s\\S]*?new\\.updated_at := now\\(\\);[\\s\\S]*?return new;`), `${table}: the function`);
    /* RE-ANCHORED 2026-12-25 (#3589): idempotent is now ONE statement, `create or replace trigger` (Postgres 14 or later), instead of drop-if-exists plus create; a bare `create trigger` without either is the failure this pins (a second apply would stop) */
    assert.doesNotMatch(code, new RegExp(`(?<!or replace )create trigger ${trg}`), `${table}: a bare create trigger is not idempotent`);
    assert.match(code, new RegExp(`create or replace trigger ${trg}\\s+before update on ${table}\\s+for each row\\s+when \\(old\\.value is distinct from new\\.value\\)\\s+execute function ${fn}\\(\\);`), `${table}: the trigger must fire before an update, per row, only when the value changes`);
  }
  assert.doesNotMatch(code, /\b(insert|delete|truncate|alter table)\b|\bupdate\s+\w+\s+set\b/i, 'the migration touches data');
  assert.equal(sql.split('-- ===================== PROD =====================').length, 2); assert.equal(sql.split('-- ===================== DEV =====================').length, 2);
});
