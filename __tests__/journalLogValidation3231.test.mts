/* QA: PR #3231 (paying customer bug hunt): the Journal log form says what is wrong and saves nothing: a missing or zero price (line "prices"), a LONG with the stop at or above the entry ("stopLong"), a SHORT with the stop at or below it ("stopShort").
 * V1 runs the REAL two guard lines (cut out of saveTrade) over a grid of inputs; V2 pins their position before any insert and the error line's wiring; V3 the three labels in five languages in both projects.
 * WHAT THIS CANNOT PROVE: the form in a browser (picture run on the PR) or the database insert. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('components/TradeJournal.tsx');
const start = SRC.indexOf('const saveTrade = async');
const guardA = SRC.indexOf("if (!(entryNum > 0) || !(stopNum > 0))", start);
const guardB = SRC.indexOf("if (direction === 'LONG' ? stopNum >= entryNum : stopNum <= entryNum)", start);
assert.ok(start > 0 && guardA > start && guardB > guardA, 'CONTROL: the two guards were not found in saveTrade');
const lineOf = (i: number) => SRC.slice(i, SRC.indexOf('\n', i));
const run = new Function('direction', 'entryNum', 'stopNum', 'let out = null; const setLogError = (v) => { out = v; };\n' + lineOf(guardA).replace('return; }', 'return out; }') + '\n' + lineOf(guardB).replace('return; }', 'return out; }') + '\nreturn out;') as (d: string, e: number, s: number) => string | null;

test('V1. the guard: zero, empty or negative prices say "prices"; a wrong-side stop says its side; a good trade says nothing', () => {
  for (const [e, s] of [[0, 90], [100, 0], [NaN, 90], [100, NaN], [-1, 90], [100, -5], [0, 0]]) for (const d of ['LONG', 'SHORT']) assert.equal(run(d, e, s), 'prices', `${d} ${e}/${s}`);
  for (const [e, s] of [[100, 100], [100, 101], [100, 150]]) assert.equal(run('LONG', e, s), 'stopLong', `LONG ${e}/${s}`);
  for (const [e, s] of [[100, 100], [100, 99], [100, 50]]) assert.equal(run('SHORT', e, s), 'stopShort', `SHORT ${e}/${s}`);
  assert.equal(run('LONG', 100, 99.99), null); assert.equal(run('SHORT', 100, 100.01), null); assert.equal(run('LONG', 0.00001234, 0.00001), null, 'a small price is a price');
});
test('V2. both guards come before anything is inserted, the error is cleared on a valid save and when a field changes, and the line sits in the form as an alert', () => {
  const firstInsert = SRC.indexOf('.insert(', start);
  assert.ok(guardA < firstInsert && guardB < firstInsert, 'a guard comes after the insert: an invalid trade would be saved');
  assert.ok(SRC.indexOf('setLogError(null);', guardB) > guardB && SRC.indexOf('setLogError(null);', guardB) < firstInsert, 'the error is not cleared before a valid save');
  assert.ok(SRC.includes('useEffect(() => { setLogError(null); }, [coin, entry, stopLoss, direction]);'), 'the line stays after the coin, the numbers or the side change'); /* RE-ANCHORED 2026-12-25 (#3589): the coin picked in the form also clears the line */
  assert.ok(SRC.includes('role="alert" data-testid="journal-log-error"'), 'the error line is not an alert');
  for (const k of ['TRADE_JOURNAL_LOG_ERR_PRICES', 'TRADE_JOURNAL_LOG_ERR_STOP_LONG', 'TRADE_JOURNAL_LOG_ERR_STOP_SHORT']) assert.ok(SRC.includes(`'${k}'`), `${k} is not shown`);
});
test('V3. the three labels have an English default and one row per language (en, ar, ko, ru, zh) in the PROD block and the DEV block of the held migration; the English rows equal the defaults', () => {
  const d = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  const file = readdirSync(new URL('../supabase/migrations/', import.meta.url)).find((f) => /labels_journal_log_errors/.test(f)); assert.ok(file, 'CONTROL: the migration was not found');
  const sql = read('supabase/migrations/' + file!); const [prod, dev] = sql.split(/-- =+ DEV =+/);
  assert.ok(dev, 'no DEV block');
  for (const k of ['TRADE_JOURNAL_LOG_ERR_PRICES', 'TRADE_JOURNAL_LOG_ERR_STOP_LONG', 'TRADE_JOURNAL_LOG_ERR_STOP_SHORT']) {
    assert.ok(d[k], `${k} has no English default`);
    for (const [name, block] of [['PROD', prod], ['DEV', dev]] as const) {
      for (const l of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(block.split(`('${k}','${l}',`).length - 1, 1, `${name}: ${k} ${l} must appear exactly once`);
      assert.ok(block.includes(`('${k}','en','${d[k].replace(/'/g, "''")}')`), `${name}: the English row of ${k} differs from the default`);
    }
  }
  assert.ok(/NOT YET APPLIED/.test(sql), 'the migration lost its held note');
});
