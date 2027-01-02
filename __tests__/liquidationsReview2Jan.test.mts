/* The two liquidation fixes of the 2 Jan 2027 review (PM): c10a550f6 (fix/liquidations-keep-coin-names-that-start-with-a-digit) and fe6804ee3 (fix/liquidations-read-again-after-a-failed-first-page).
 *   C1  coin names: 1INCH, 0G, 2Z, 4 keep their names; 1000PEPE, 10000SATS, 1000000MOG lose only the multiplier; BOTH places (the feed, components/LiqFeed.tsx, and the collector, lib/liqCollector.ts) use the same two replacements (the regex literals are read from each source, so a change in either is caught)
 *   C2  CONTROL: the old replacement (any leading digits) turns 1INCH into INCH, 0G into G and 4 into nothing, so the cases above can tell the fault from the fix
 *   L1  a failed first stored page (no rows and partial) is a failed read, not an empty window: in the feed the coin goes to the catch (it is read again on the next switch to it); in the window hook it answers fail() (the window says failed, not empty); a read that came back with rows, or with no rows and not partial, is unchanged
 * L1 is pinned on the source lines; the behaviour in the page (switch to the coin again, the window says failed) is a browser cell owed to the next batch (named, not claimed). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FEED = read('components/LiqFeed.tsx'), COLLECTOR = read('lib/liqCollector.ts'), WINDOW = read('lib/useLiqWindow.ts');
/** the two replacements of the coin-name function in one source: [first regex, second regex] */
const replacements = (src: string, name: string): RegExp[] => {
  const at = src.indexOf(`function ${name}(sym: string): string {`); assert.ok(at > 0, `CONTROL: ${name} was not found`);
  const body = src.slice(at, src.indexOf('\n}', at)); const lits = [...body.matchAll(/\.replace\((\/(?:[^/\\\n]|\\.)+\/[a-z]*), ''\)/g)].map((m) => m[1]);
  assert.equal(lits.length, 2, `${name}: two replacements expected, found ${lits.length}`);
  return lits.map((l) => new RegExp(l.slice(1, l.lastIndexOf('/')), l.slice(l.lastIndexOf('/') + 1)));
};
const apply = (res: RegExp[], sym: string) => res.reduce((s, r) => s.replace(r, ''), sym);
const CASES: Array<[string, string]> = [['1INCHUSDT', '1INCH'], ['0GUSDT', '0G'], ['2ZUSDT', '2Z'], ['4USDT', '4'], ['1000PEPEUSDT', 'PEPE'], ['10000SATSUSDT', 'SATS'], ['1000000MOGUSDT', 'MOG'], ['BTCUSDT', 'BTC'], ['ETHBUSD', 'ETH'], ['SOLUSDC', 'SOL'], ['1000SHIBUSDT', 'SHIB']];

test('C2. CONTROL: the old replacement (any leading digits) gets the digit-named coins wrong', () => {
  const old = [/^\d+/, /USDT$|BUSD$|USDC$/]; assert.equal(apply(old, '1INCHUSDT'), 'INCH'); assert.equal(apply(old, '0GUSDT'), 'G'); assert.equal(apply(old, '4USDT'), '');
});
test('C1. digit-named coins keep their names, multiplier coins lose only the multiplier, in the feed AND in the collector', () => {
  for (const [label, res] of [['feed (components/LiqFeed.tsx coinFromSym)', replacements(FEED, 'coinFromSym')], ['collector (lib/liqCollector.ts coinFromSymbol)', replacements(COLLECTOR, 'coinFromSymbol')]] as Array<[string, RegExp[]]>)
    for (const [sym, want] of CASES) assert.equal(apply(res, sym), want, `${label}: ${sym} gave ${apply(res, sym)}, wanted ${want}`);
});
test('C3. the feed and the collector use the same replacements (they must agree on a coin\'s name)', () => {
  const a = replacements(FEED, 'coinFromSym').map(String), b = replacements(COLLECTOR, 'coinFromSymbol').map(String); assert.deepEqual(a, b);
});
test('L1. a failed first stored page is a failed read: the feed throws to its catch, the window hook answers fail()', () => {
  assert.match(FEED, /\.then\(rows => \{ if \(rows\.length === 0 && partial\) throw new Error\('first stored page failed'\); setPartialBy\(/, 'the feed: nothing read and partial goes to the catch before the coin is marked as read');
  assert.ok(FEED.indexOf("throw new Error('first stored page failed')") < FEED.indexOf('setReadAtBy(m => ({ ...m, [cf]: Date.now() }))', FEED.indexOf("first stored page failed")), 'the feed: the throw comes BEFORE the read is stamped');
  assert.match(WINDOW, /\.then\(rows => \(rows\.length === 0 && partial \? fail\(\) : done\(rows\.map\(/, 'the window hook: nothing read and partial is fail(), anything else is done(rows)');
});
