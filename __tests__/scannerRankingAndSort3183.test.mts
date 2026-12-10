/* QA: #3183 (SC2), the ranking and sort worked examples. The pieces are sliced from our own checked-in source (never input) and run; no network.
 *   R1  Setup scanner order: real setups (Long- or Short-heavy) first by score, then Balanced by score, then Not enough data; a "Balanced" 60 sits BELOW a "Long-heavy" 52
 *   R2  Markets Signal sort rank: bullish (smart buyers, new buyers, shorts squeezed) 0, short covering 1, longs exiting 2, no signal 3, bearish 4; a coin with no derivatives read (null key) is none of them
 *   R3  Markets Signal sort: ascending puts Smart buyers first and bearish last, and a coin with no data is LAST in both directions (the comparator's early return skips the direction flip)
 *   R4  the taker badge colours at 58% buys / 42% (the score's lowest rungs), 60/40 no longer; a coin whose taker share is a short trade sample (takerBasis 'trades') is never coloured
 * WHAT IT CANNOT PROVE: the rendered pills. Each cell pairs an ordered case with its swapped twin. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SC = read('components/SetupScanner.tsx'), MK = read('components/MarketsTerminal.tsx');

/* R1 */
const gi = SC.indexOf('const group = (r: ScanRow)'); assert.ok(gi > 0, 'CONTROL: the scanner group function was not found');
const sortLine = SC.slice(SC.indexOf('return [...rows].sort(', gi), SC.indexOf('\n', SC.indexOf('return [...rows].sort(', gi)));
const groupLine = SC.slice(gi, SC.indexOf('\n', gi));
type Row = { id: string; dir: 'LONG_LIQ' | 'SHORT_SQ' | 'NEUTRAL'; enough: boolean; score: number };
const rank = new Function(`return (${stripTypeScriptTypes(`(rows: Row[]) => { ${groupLine} ${sortLine} }`)});`)() as (rows: Row[]) => Row[];

test('R1. Setup scanner: real setups first by score, then Balanced, then Not enough data; Balanced 60 is below Long-heavy 52', () => {
  const rows: Row[] = [
    { id: 'bal60', dir: 'NEUTRAL', enough: true, score: 60 }, { id: 'long52', dir: 'LONG_LIQ', enough: true, score: 52 }, { id: 'none70', dir: 'NEUTRAL', enough: false, score: 70 },
    { id: 'short80', dir: 'SHORT_SQ', enough: true, score: 80 }, { id: 'bal40', dir: 'NEUTRAL', enough: true, score: 40 }, { id: 'none10', dir: 'NEUTRAL', enough: false, score: 10 },
  ];
  assert.deepEqual(rank(rows).map((r) => r.id), ['short80', 'long52', 'bal60', 'bal40', 'none70', 'none10']);
  assert.deepEqual(rank([...rows].reverse()).map((r) => r.id), ['short80', 'long52', 'bal60', 'bal40', 'none70', 'none10'], 'the order depends on the input order');
  const plain = [...rows].sort((a, b) => b.score - a.score).map((r) => r.id);
  assert.notDeepEqual(plain, rank(rows).map((r) => r.id), 'CONTROL: a score-only sort must differ, otherwise this fixture proves nothing');
});

/* R2, R3 */
const ri = MK.indexOf('const SIGNAL_RANK'); assert.ok(ri > 0, 'CONTROL: SIGNAL_RANK not found');
const rankSrc = MK.slice(ri, MK.indexOf('\n};\n', ri) + 4);
const SIGNAL_RANK = new Function(`return (${stripTypeScriptTypes(rankSrc.replace(/^const SIGNAL_RANK = /, '').replace(/;\s*$/, '').replace(/\(key: LabelKey \| null\)/, '(key: string | null)'))});`)() as (k: string | null) => number | null;

test('R2. Markets Signal rank: bullish 0, short covering 1, longs exiting 2, no signal 3, bearish 4; no derivatives read is null', () => {
  for (const k of ['MARKETS_SIGNAL_SMART_BUYERS', 'MARKETS_SIGNAL_NEW_BUYERS', 'MARKETS_SIGNAL_SHORTS_SQUEEZED']) assert.equal(SIGNAL_RANK(k), 0, k);
  assert.equal(SIGNAL_RANK('MARKETS_SIGNAL_SHORT_COVERING'), 1); assert.equal(SIGNAL_RANK('MARKETS_SIGNAL_LONGS_EXITING'), 2); assert.equal(SIGNAL_RANK('MARKETS_SIGNAL_NONE'), 3);
  for (const k of ['MARKETS_SIGNAL_SMART_SELLERS', 'MARKETS_SIGNAL_NEW_SELLERS', 'MARKETS_SIGNAL_LONGS_OVERCROWDED']) assert.equal(SIGNAL_RANK(k), 4, k);
  assert.equal(SIGNAL_RANK(null), null, 'a coin with no derivatives read must not rank as "no signal"');
});

test('R3. Markets Signal sort: bullish first and bearish last ascending; no data last in BOTH directions', () => {
  const at = MK.indexOf("if (sort === 'signal') {"); assert.ok(at > 0, 'CONTROL: the signal branch was not found');
  const block = MK.slice(at, MK.indexOf("return sortAsc ? cmp : -cmp;", at));
  const cmpFn = new Function('SIGNAL_RANK', 'topSignal', `return (${stripTypeScriptTypes(`function f(da: any, db: any, sortAsc: boolean) { let cmp = 0; const sort = 'signal'; ${block} return sortAsc ? cmp : -cmp; }`).replace(/^function f/, 'function')});`)(SIGNAL_RANK, (d: { key: string | null }) => ({ key: d.key })) as (a: unknown, b: unknown, asc: boolean) => number;
  const coins = [{ id: 'bear', key: 'MARKETS_SIGNAL_SMART_SELLERS' }, { id: 'none', key: 'MARKETS_SIGNAL_NONE' }, { id: 'nodata', key: null }, { id: 'buyers', key: 'MARKETS_SIGNAL_SMART_BUYERS' }, { id: 'exit', key: 'MARKETS_SIGNAL_LONGS_EXITING' }, { id: 'cover', key: 'MARKETS_SIGNAL_SHORT_COVERING' }];
  assert.deepEqual([...coins].sort((x, y) => cmpFn(x, y, true)).map((c) => c.id), ['buyers', 'cover', 'exit', 'none', 'bear', 'nodata']);
  assert.deepEqual([...coins].sort((x, y) => cmpFn(x, y, false)).map((c) => c.id), ['bear', 'none', 'exit', 'cover', 'buyers', 'nodata'], 'descending: the no-data coin must still be last');
});

/* R4 */
test('R4. the taker badge colours at 58% / 42% and never for a short trade sample', () => {
  const tb = SC.slice(SC.indexOf('function TakerBadge('), SC.indexOf('\n}\n', SC.indexOf('function TakerBadge(')) + 3);
  assert.ok(tb.length > 50, 'CONTROL: TakerBadge not found');
  assert.ok(/ratio >= 0\.58\) return <span className="scan-badge scan-badge-bull"/.test(tb) && /ratio <= 0\.42\) return <span className="scan-badge scan-badge-bear"/.test(tb), 'the badge cut-offs are not 58% / 42%');
  assert.equal(/ratio >= 0\.60|ratio <= 0\.40/.test(tb), false, 'the old 60 / 40 cut-offs are back: the badge would stay grey where the score counted the signal');
  assert.ok(/if \(!scored\) return <span className="scan-badge scan-badge-neu"/.test(tb), 'an unscored (trade-sample) taker share is coloured');
  assert.ok(SC.includes("scored={cd.takerBasis !== 'trades'}"), 'the badge is not told which basis the share was measured on');
});
