/* ROW 388 (e) x THE ARENA HEADER ROW (Dev's hand-over, 2 Jan 2027): when the last signal is OVER, the Strategy cell of the verdict row says the plain wait word (ARENA_LINE_WAIT), never "Wait, last Buy/Sell <time>" (ARENA_LINE_WAIT_LAST_*); and every phrase the cell can say is among the words the header's hidden measuring copy holds, so the row neither jumps nor cuts.
 *   OV1  the Arena page hands the row no `last` signal while the signal is over (`strategyState.lastSignal?.turned ? null : ...`), and the row's Strategy chain (components/ArenaVerdictRow.tsx, run as cut out of the source) says ARENA_LINE_WAIT for it, ARENA_LINE_WAIT_LAST_BUY / _SELL for a standing signal (control).
 *   OV2  every key the chain can say, over all its inputs, is in the measuring words: KEYS.strategy, the two wait-last phrases and the shared words (components/ArenaHeadFit.tsx); the phone's hidden copy (ArenaVerdictRow `live`) holds the cell's own current text and both wait-last phrases.
 * EACH IS RED ON A PLANTED FAULT: the page source with the over rule removed, the chain with WAIT_LAST taken for an over signal, and the measuring words with one key dropped are each run through the same checks, which must report them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const page = read('app/(main)/arena/page.tsx'); const row = read('components/ArenaVerdictRow.tsx'); const fit = read('components/ArenaHeadFit.tsx');

type Last = { dir: 'long' | 'short'; ts: number | null } | null;
type In = { picked: boolean; custom: boolean; locked: boolean; unavailable: boolean; loading: boolean; side: 'long' | 'short' | 'wait' | null; last: Last; timeText: ((ms: number) => string) | null };
/** the Strategy chain of buildVerdictCells, cut out of the real source and run with a `t` that answers the key it was asked for */
function chainOf(src: string) {
  const a = src.indexOf('/* Strategy */'), b = src.indexOf('return [ai, conf, ema, tf, st];'); assert.ok(a > 0 && b > a, 'CONTROL: the Strategy chain was not found in ArenaVerdictRow.tsx');
  const body = strip(`function chain(i: any, t: (k: string, v?: unknown) => string, loading: string, unavail: (c: any) => void): any { ${src.slice(a, b)} return st; }`);
  return new Function(`${body}; return chain;`)() as (i: { strategy: In }, t: (k: string) => string, loading: string, unavail: (c: { text: string }) => void) => { text: string };
}
const say = (chain: ReturnType<typeof chainOf>, strategy: Partial<In>) => chain({ strategy: { picked: true, custom: false, locked: false, unavailable: false, loading: false, side: 'wait', last: null, timeText: (ms) => `T${ms}`, ...strategy } }, (k) => k, 'ARENA_VERDICT_LOADING', (c) => { c.text = 'ARENA_VERDICT_UNAVAILABLE'; }).text;
/** every key the chain can say, over the inputs it can get */
function allWords(chain: ReturnType<typeof chainOf>): Set<string> {
  const out = new Set<string>();
  for (const picked of [false, true]) for (const custom of [false, true]) for (const locked of [false, true]) for (const unavailable of [false, true]) for (const loading of [false, true]) for (const side of ['long', 'short', 'wait', null] as const) for (const last of [null, { dir: 'long' as const, ts: 1 }, { dir: 'short' as const, ts: 2 }, { dir: 'long' as const, ts: null }]) for (const timeText of [null, (ms: number) => `T${ms}`]) out.add(say(chain, { picked, custom, locked, unavailable, loading, side, last, timeText }));
  return out;
}
function measuringWords(src: string): Set<string> {
  const arr = (re: RegExp) => { const m = re.exec(src); assert.ok(m, `CONTROL: ${re} not found in ArenaHeadFit.tsx`); return [...m![1].matchAll(/'([A-Z0-9_]+)'/g)].map((x) => x[1]); };
  const shared = arr(/const SHARED: LabelKey\[\] = \[([^\]]*)\]/), waitLast = arr(/const WAIT_LAST: LabelKey\[\] = \[([^\]]*)\]/);
  const strategy = [...new Set([...arr(/strategy: \[([^\]]*)\.\.\.SHARED\]/), ...shared])];
  return new Set([...strategy, ...waitLast, ...shared, 'ARENA_VERDICT_PRO']);   /* PRO is the Pro lock's own word, which the row shows for every locked cell */
}
const problemsOf = (pageSrc: string, rowSrc: string, fitSrc: string): string[] => {
  const out: string[] = [];
  if (!pageSrc.includes('last: strategyState.lastSignal?.turned ? null')) out.push('page: the row is given a last signal while the signal is over');
  const chain = chainOf(rowSrc);
  if (say(chain, { last: null }) !== 'ARENA_LINE_WAIT') out.push(`row: with no last signal (over) the cell says ${say(chain, { last: null })}, not ARENA_LINE_WAIT`);
  if (say(chain, { last: { dir: 'long', ts: 5 } }) !== 'ARENA_LINE_WAIT_LAST_BUY') out.push('row: CONTROL: a standing Buy does not say ARENA_LINE_WAIT_LAST_BUY');
  if (say(chain, { last: { dir: 'short', ts: 5 } }) !== 'ARENA_LINE_WAIT_LAST_SELL') out.push('row: CONTROL: a standing Sell does not say ARENA_LINE_WAIT_LAST_SELL');
  const allowed = measuringWords(fitSrc); const missing = [...allWords(chain)].filter((k) => !allowed.has(k)); if (missing.length) out.push(`measuring words: the cell can say ${missing.join(', ')}, which the hidden copy does not hold`);
  if (!/strategy'\s*\?\s*\[phoneWord\(c\), inputs\.t\('ARENA_LINE_WAIT_LAST_BUY', \{ time: fit\.time \}\), inputs\.t\('ARENA_LINE_WAIT_LAST_SELL', \{ time: fit\.time \}\)\]/.test(rowSrc)) out.push('row: the phone copy no longer holds the current text and both wait-last phrases');
  return out;
};

test('OV1 and OV2. an over signal says the plain wait word, and every phrase of the cell is among the measuring words', () => {
  assert.deepEqual(problemsOf(page, row, fit), []);
  const words = allWords(chainOf(row)); assert.ok(words.has('ARENA_LINE_WAIT') && words.has('ARENA_LINE_WAIT_LAST_BUY') && words.has('ARENA_LINE_WAIT_LAST_SELL'), `CONTROL: the chain did not reach its wait words: ${[...words].join(', ')}`);
});
test('OV plants. each fault is reported by the same checks', () => {
  const plants: Array<[string, string, string, string]> = [
    ['the page hands a last signal to the row while it is over', page.replace('last: strategyState.lastSignal?.turned ? null', 'last: false ? null'), row, fit],
    ['the row names the last signal for no-last input', page, row.replace("else { st.text = t('ARENA_LINE_WAIT'); st.tone = 'neutral'; }", "else { st.text = t('ARENA_LINE_WAIT_LAST_BUY', { time: '' }); st.tone = 'neutral'; }"), fit],
    ['the measuring words drop the plain wait word', page, row, fit.replace("'ARENA_LINE_WAIT', 'ARENA_VERDICT_AUTO'", "'ARENA_VERDICT_AUTO'")],
    ['the measuring words drop the wait-last phrases', page, row, fit.replace("const WAIT_LAST: LabelKey[] = ['ARENA_LINE_WAIT_LAST_BUY', 'ARENA_LINE_WAIT_LAST_SELL'];", "const WAIT_LAST: LabelKey[] = [];")],
    ['the phone copy no longer holds the wait-last phrases', page, row.replace("inputs.t('ARENA_LINE_WAIT_LAST_SELL', { time: fit.time })", "''"), fit],
  ];
  for (const [name, p, r, f] of plants) { assert.ok(p !== page || r !== row || f !== fit, `PLANT "${name}" did not change the source`); assert.ok(problemsOf(p, r, f).length > 0, `the checks stayed silent on the plant "${name}"`); }
});
