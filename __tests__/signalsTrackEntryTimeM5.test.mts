/* #3593 M5 (PM's review of PR 6): THE LIVE SIGNAL TRACKER LOGS A SIGNAL ON CLOSED CANDLES ONLY, STORES ITS ENTRY TIME, AND JUDGES THE OUTCOME ONLY AFTER THAT ENTRY. Expectations are PM's rules, written as literals.
 * WHAT RUNS: three stretches of app/api/signals/track/route.ts, CUT OUT of the source and run on the real helper `isMissingColumnError`, with the database stood in for (a recorder that answers what each cell plans):
 *   A  the write: a row carries entry_time = the fill candle's time (not the cross's signal_time); a fill index with no candle gives a row without it
 *   B  before migration 20261225j: PostgREST answers 42703 or PGRST204 for the missing column; the same rows are written again WITHOUT entry_time and are counted as logged; any other error is not retried and is reported
 *   C  the outcome: a signal is judged only on candles after its entry_time (or after signal_time when the row has none), so the fill candle's own wick never resolves it
 *   D  only CLOSED candles can log a signal: the candles are passed through dropForming with the settle skew before detection (source pin; dropForming itself is tested with the candle helpers)
 * If the route is rewritten so that a stretch cannot be cut out, the cell stops with CONTROL "re-point". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { isMissingColumnError } from '../lib/journalStats.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../app/api/signals/track/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const between = (a: string, b: string, what: string) => { const i = SRC.indexOf(a); assert.ok(i >= 0, `CONTROL re-point: ${what}: start not found`); const j = SRC.indexOf(b, i); assert.ok(j > i, `CONTROL re-point: ${what}: end not found`); return SRC.slice(i, j); };
const WRITE = between('const rowsOf = (withEntry: boolean)', '          if (insErr) errors.push', 'the write');
const SINCE = between('const sinceTime = new Date(', 'const forward = candles.filter(c => c.time > sinceTime);', 'the outcome window') + 'const forward = candles.filter(c => c.time > sinceTime);';

type Call = { rows: Array<Record<string, unknown>> };
async function write(plan: Array<{ data?: Array<{ dir: string }>; error?: { code?: string; message?: string } | null }>, fresh: unknown[], candles: Array<{ time: number }>) {
  const calls: Call[] = []; let i = 0;
  const admin = { from: () => ({ upsert: (rows: Array<Record<string, unknown>>) => ({ select: async () => { calls.push({ rows }); const r = plan[Math.min(i++, plan.length - 1)]; return { data: r.data ?? null, error: r.error ?? null }; } }) }) };
  const body = strip(`async function f(admin, T, coin, tf, fresh, candles, isMissingColumnError) { ${WRITE}\n return { written, insErr }; }`);
  const f = new Function(`${body}\nreturn f;`)() as (...a: unknown[]) => Promise<{ written: Array<{ dir: string }> | null; insErr: { message?: string } | null }>;
  const out = await f(admin, { live_signals: 'lhq_live_signals' }, 'btc', '1h', fresh, candles, isMissingColumnError);
  return { calls, ...out };
}
const T0 = Date.UTC(2026, 11, 25, 6, 0, 0), H = 3_600_000;
const candles = Array.from({ length: 10 }, (_, k) => ({ time: T0 + k * H }));
const sig = (idx: number, fill: number) => ({ dir: 'long', entryPrice: 100, sl: 95, tp: 110, timestamp: candles[idx].time, fillIndex: fill });

test('A. the row carries entry_time = the fill candle\'s time, later than the cross; a fill index with no candle writes the row without it', async () => {
  const r = await write([{ data: [{ dir: 'long' }, { dir: 'short' }] }], [sig(3, 4), { ...sig(5, 99), dir: 'short' }], candles);
  assert.equal(r.calls.length, 1, 'one upsert for the batch');
  const [a, b] = r.calls[0].rows;
  assert.equal(a.entry_time, new Date(candles[4].time).toISOString(), 'entry_time is not the fill candle time'); assert.equal(a.signal_time, new Date(candles[3].time).toISOString(), 'signal_time is not the cross time');
  assert.notEqual(a.entry_time, a.signal_time); assert.equal('entry_time' in b, false, 'a fill index with no candle still wrote an entry_time');
  assert.equal(r.written?.length, 2);
});
for (const error of [{ code: '42703', message: 'column "entry_time" of relation "lhq_live_signals" does not exist' }, { code: 'PGRST204', message: "Could not find the 'entry_time' column of 'lhq_live_signals' in the schema cache" }]) {
  test(`B. before the migration (${error.code}): the rows are written again without entry_time and counted as logged`, async () => {
    const r = await write([{ error }, { data: [{ dir: 'long' }] }], [sig(3, 4)], candles);
    assert.equal(r.calls.length, 2, 'the missing column was not retried'); assert.equal('entry_time' in r.calls[0].rows[0], true, 'CONTROL: the first try carries entry_time'); assert.equal('entry_time' in r.calls[1].rows[0], false, 'the retry still carries entry_time');
    assert.equal(r.insErr, null, 'the retry\'s answer was not taken'); assert.equal(r.written?.length, 1, 'the row written by the retry is not counted');
  });
}
test('B2. any other error is not retried and is reported', async () => {
  const r = await write([{ error: { code: '42501', message: 'permission denied' } }, { data: [{ dir: 'long' }] }], [sig(3, 4)], candles);
  assert.equal(r.calls.length, 1, 'an error that is not a missing column was retried'); assert.equal(r.insErr?.message, 'permission denied');
});

function forward(row: { signal_time: string; entry_time?: string | null }, cs: Array<{ time: number }>) {
  const f = new Function(`${strip(`function g(sig, candles) { ${SINCE}\n return { sinceTime, forward }; }`)}\nreturn g;`)() as (s: unknown, c: unknown) => { sinceTime: number; forward: Array<{ time: number }> };
  return f(row, cs);
}
test('C. the outcome is judged only after the entry: the fill candle and everything before it are never read', () => {
  const row = { signal_time: new Date(candles[3].time).toISOString(), entry_time: new Date(candles[4].time).toISOString() };
  const r = forward(row, candles);
  assert.deepEqual(r.forward.map((c) => c.time), candles.slice(5).map((c) => c.time), 'the candles judged are not exactly those after the fill candle');
});
test('C2. a row logged before the column existed (no entry_time) keeps signal_time', () => {
  const r = forward({ signal_time: new Date(candles[3].time).toISOString(), entry_time: null }, candles);
  assert.deepEqual(r.forward.map((c) => c.time), candles.slice(4).map((c) => c.time), 'an old row is judged from a different moment than its signal time');
});
test('D. only closed candles can log a signal: the fetched candles go through dropForming with the settle skew before the detection reads them (source pin)', () => {
  assert.match(SRC, /const candles = dropForming\(await fetchOHLCV\(coin, tf, 500\), TF_MS\[tf\], Date\.now\(\) - CLOSE_SKEW_MS\);/, 'the signal detection reads candles that may still be forming');
  const at = SRC.indexOf('dropForming(await fetchOHLCV(coin, tf, 500)'); const det = SRC.indexOf('candles', at + 80);
  assert.ok(at > 0 && det > at, 'CONTROL: the detection call is not found after the candles are fetched');
});
