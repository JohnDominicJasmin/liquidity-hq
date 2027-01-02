/* QA: #3171, four stale-state races on a coin or timeframe switch (race hunt #1263 C, D, E, F). CODE-LEVEL pins, and they say so: the runner cannot force these races (Binance is blocked on US
 * runners, caches are warm) and this repo has no DOM renderer to drive the page or the chart, so what is pinned is the shape that makes each race impossible. PM accepted a code-level word (2026-12-10).
 *   C  the older-candles loader: in the history loader a stale answer says NOTHING (`if (stale()) return;`), never `callback([], false)` (the library would apply that to the NEW coin and switch its older history off); the check runs again after every awaited fetch
 *   D  the read error remembers its coin: `readError` is empty unless it was set on the selected coin; both writers (the read start and the no-data-source error) store the coin
 *   E  the structure-break markers are cleared in the switch effect that clears the other overlays
 *   F  the price label's anchor (lastCloseRef and its Y) is reset in the same effect
 * Each cell has a control that feeds the OLD shape and expects red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const KL = read('components/KLineProChart.tsx'), AR = read('app/(main)/arena/page.tsx');
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function checkC(src: string): string[] {
  const out: string[] = [];
  const c = code(src);
  const loader = c.slice(c.indexOf('if (timestamp == null) { callback([], false); return; }'));
  if (loader.length < 100) return ['C: the older-candles loader was not found'];
  const end = loader.indexOf('if (!stale()) { olderRefusedRef.current');   /* the end of this loader's fetch section (2 Jan 2027: the catch now remembers a refused page before it answers forward: true; Dev: the Binance page is read inside readPage, which decides nothing; the stale checks are readOnceMore's (lib/olderPage.ts) and the one right after it) */
  if (end < 0) return ['C: the end of the older-candles fetch section was not found'];
  const body = loader.slice(0, end);
  if (/if \(stale\(\)\) \{ callback\(\[\], false\); return; \}/.test(body)) out.push('C: a stale answer still calls callback([], false)');
  const staleReturns = (body.match(/if \(stale\(\)\) return;/g) ?? []).length;
  if (staleReturns < 3) out.push(`C: expected a stale check after the Bybit fetch, the Binance fetch and the body read (3), found ${staleReturns}`);
  return out;
}
function checkD(src: string): string[] {
  const out: string[] = []; const c = code(src);
  if (!/const readError = readErrorCoin === selectedCoin \? readErrorRaw : '';/.test(c)) out.push("D: readError is not empty on another coin");
  if (!/const \[readErrorRaw, setReadError\] = useState\(''\);/.test(c) || !/const \[readErrorCoin, setReadErrorCoin\] = useState<CoinId \| null>\(null\);/.test(c)) out.push('D: the error and its coin are not both stored');
  if (!/setReadError\(t\('ARENA_ERROR_NO_DATA_SOURCE'[^\n]*setReadErrorCoin\(selectedCoin\);/.test(c)) out.push('D: the no-data-source error does not store its coin');
  if (!/setReadMode\(mode\); setReadErrorCoin\(selectedCoin\);/.test(c)) out.push('D: starting a read does not store its coin');
  const raw = (c.match(/\breadErrorRaw\b/g) ?? []).length;
  if (raw !== 2) out.push(`D: readErrorRaw must appear only in its declaration and in readError (2), found ${raw}`);
  return out;
}
function checkEF(src: string): string[] {
  const out: string[] = []; const c = code(src);
  const at = c.indexOf('emaRibbonIds.current = EMA_PERIODS.map(() => null);');
  if (at < 0) return ['E/F: the switch effect was not found'];
  const win = c.slice(at, at + 700);
  if (!/lastCloseRef\.current = 0;/.test(win)) out.push('F: lastCloseRef is not reset in the switch effect');
  if (!/setPriceLabelY\(null\);/.test(win)) out.push('F: the price label Y is not cleared in the switch effect');
  if (!/setPaSignals\(\[\]\);/.test(win)) out.push('E: the structure-break markers are not cleared in the switch effect');
  return out;
}

test('C. the older-candles loader says nothing for a stale answer and re-checks after each fetch', () => { assert.deepEqual(checkC(KL), []); });
test('D. the read error belongs to the coin it started on', () => { assert.deepEqual(checkD(AR), []); });
test('E and F. the switch effect clears the old coin\'s markers and price-label anchor', () => { assert.deepEqual(checkEF(KL), []); });

test('controls: the old shapes are flagged', () => {
  const swap = (src: string, a: string, b: string) => { const s = src.replace(a, () => b); assert.notEqual(s, src, `CONTROL: ${a.slice(0, 40)} matched nothing`); return s; };
  const firstStale = KL.indexOf('if (stale()) return;   /* STALE: SAY NOTHING');
  assert.ok(firstStale > 0, 'CONTROL: the stale check was not found');
  assert.ok(checkC(swap(KL, 'if (stale()) return;   /* STALE: SAY NOTHING', 'if (stale()) { callback([], false); return; }   /* STALE: SAY NOTHING')).length > 0, 'the old callback([], false) was not flagged');
  assert.ok(checkC(swap(KL, "              if (stale()) return;   // the coin or timeframe changed while the page was being read", '              // the coin or timeframe changed while the page was being read')).length > 0, 'a missing re-check after the body read was not flagged');
  assert.ok(checkD(swap(AR, "const readError = readErrorCoin === selectedCoin ? readErrorRaw : '';", 'const readError = readErrorRaw;')).length > 0, 'a page-wide read error was not flagged');
  assert.ok(checkD(swap(AR, 'setReadMode(mode); setReadErrorCoin(selectedCoin);', 'setReadMode(mode);')).length > 0, 'a read start that does not store its coin was not flagged');
  assert.ok(checkEF(swap(KL, '    setPaSignals([]);\n', '')).some((m) => m.startsWith('E')), 'markers left behind were not flagged');
  assert.ok(checkEF(swap(KL, '    lastCloseRef.current = 0;\n', '')).some((m) => m.startsWith('F')), 'an old price anchor was not flagged');
  assert.ok(checkEF(swap(KL, '    setPriceLabelY(null);\n', '')).some((m) => m.startsWith('F')), 'an old label Y was not flagged');
});
