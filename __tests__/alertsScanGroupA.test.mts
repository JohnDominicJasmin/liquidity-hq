/* QA, group A (alerts). Stub tests: the scan route's own functions are cut out of the source and run against stub candles; nothing is sent.
 *   A1  signal age: a signal confirmed 2, 3 or 6 candles after its cross is queued once in default mode; with Anti-Chop on a confirmed signal is queued on every timeframe (15m with its 8-candle hold, 1m with 4 ...);
 *       one confirmed more than 3 candles ago is not queued; one already in the dedup map (the state a restart hydrates) is not queued again
 *   A2  a default person and an Anti-Chop person each get their own entry, with their own price, once
 *   A3  push: an RSI/squeeze entry that has a cooldown is held by it on the push path too (one push per cooldown, not one per run); a push-only person keeps a timeframe and a coin alive for the scan
 *   A4  one headline is one message even when the feed lists it under two ids
 *   A5  the dedup is saved after the send, so a restart right after a send does not repeat it
 *   A6  the macro reminder is not hard-coded English
 * The EMA stub gives each signal the fields the detector gives it (timestamp = the cross candle, index = the confirming candle, fillIndex = the candle on which the hold is complete); "confirmed N candles ago" is counted from fillIndex.
 * NOT unit-testable (needs the live route): the real Telegram and push delivery, and that the live candles produce these signals. A3, A5, A6 are source-shape checks; a correct fix with a different shape needs its line adjusted. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { closedCandles } from '../lib/ribbonCandles.ts';
import { PERSIST_BY_TF, STRICT_FILTER_PARAMS, DEFAULT_FILTER_PARAMS } from '../lib/strategyCore.ts';
import { classifyNews, isBreaking } from '../lib/classify.ts';
import { appPath } from './_appPath.mts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let start = m!.index + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
function scopeOf(stubs: Record<string, unknown>) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${k}`); }),
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;
const ROUTE = read('app/api/telegram/alert/route.ts');

/* ───────────── A1, A2 ───────────── */
const TF_MS: Record<string, number> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000 };
type Entry = { coin: string; dir: string; antiChopMode: boolean; price: number; body: string; onSent?: () => void };
const candlesFor = (tf: string) => { const ms = TF_MS[tf], open = Math.floor(Date.now() / ms) * ms; return Array.from({ length: 80 }, (_, i) => ({ time: open - (79 - i) * ms, open: 100, high: 101, low: 99, close: 100, volume: 1 })); };
const checkSrc = strip(cut(ROUTE, /async function checkEMASignal\([\s\S]*?\): Promise<string\[\]> \{/));
type Spec = { modes: ('default' | 'strict')[]; armBefore: number; confirmAgo: number };
async function scan(tf: string, spec: Spec, seen = new Map<string, number>()) {
  const queue: Entry[] = [];
  const detect = (c: { time: number }[], _tf: string, params: unknown) => {
    const strict = params === STRICT_FILTER_PARAMS;
    if (!spec.modes.includes(strict ? 'strict' : 'default')) return { signalLongs: [], signalShorts: [] };
    const hold = strict ? PERSIST_BY_TF[tf] : 0, last = c.length - 1;
    const fill = last - spec.confirmAgo, k = fill - hold, arm = k - spec.armBefore;
    return { signalLongs: [{ timestamp: c[arm].time, index: k, fillIndex: fill, armIndex: arm, dir: 'long', entryPrice: strict ? 101 : 100, sl: 99, tp: 102, pending: false }], signalShorts: [] };
  };
  const fn = run<(stamp: string, q: Entry[], muted: Set<string>, tf: string) => Promise<string[]>>(`${checkSrc}\nreturn checkEMASignal;`, scopeOf({
    COINS: ['btc'], LABELS: { btc: 'BTC' }, fmtSignalPrice: (n: number) => String(n), TF_MS, closedCandles, fetchRibbonCandles: async () => candlesFor(tf), detectEMASignals: detect,
    DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS, emaSignalLastTs: seen,
  }));
  await fn('stamp', queue, new Set(), tf);
  return { queue, seen };
}
for (const gap of [2, 3, 6]) {
  test(`A1a. default mode: a signal confirmed ${gap} candles after its cross is queued once`, async () => {
    const first = await scan('1h', { modes: ['default'], armBefore: gap, confirmAgo: 0 });
    assert.equal(first.queue.length, 1, `queued ${first.queue.length}: a signal that has just been confirmed is dropped as old because its age is counted from the cross`);
    assert.equal(first.queue[0].antiChopMode, false);
    first.queue[0].onSent?.();
    const again = await scan('1h', { modes: ['default'], armBefore: gap, confirmAgo: 0 }, first.seen);
    assert.equal(again.queue.length, 0, 'the same signal is queued again on the next run');
  });
}
test('A1b. Anti-Chop: a confirmed signal is queued on every timeframe, its hold included', async () => {
  const wrong: string[] = [];
  for (const tf of Object.keys(TF_MS)) {
    const r = await scan(tf, { modes: ['strict'], armBefore: 2, confirmAgo: 0 });
    if (r.queue.length !== 1 || r.queue[0].antiChopMode !== true) wrong.push(`${tf} (hold ${PERSIST_BY_TF[tf]} candles): queued ${r.queue.length}`);
  }
  assert.deepEqual(wrong, []);
});
test('A1c. CONTROL: a signal confirmed more than 3 candles ago is not queued (either mode)', async () => {
  for (const modes of [['default'], ['strict']] as const) {
    const r = await scan('1h', { modes: [...modes], armBefore: 0, confirmAgo: 4 });
    assert.equal(r.queue.length, 0, `${modes[0]}: a signal confirmed 4 candles ago was queued`);
  }
});
test('A1d. CONTROL: a signal already in the dedup map (what a restart hydrates) is not queued again', async () => {
  const c = candlesFor('1h'); const closed = closedCandles(c, '1h');
  const ts = closed[closed.length - 1].time;
  const r = await scan('1h', { modes: ['default'], armBefore: 0, confirmAgo: 0 }, new Map([['btc_1h_default', ts]]));
  assert.equal(r.queue.length, 0);
});
test('A2. a default person and an Anti-Chop person each get their own entry, with their own price, once', async () => {
  const r = await scan('1h', { modes: ['default', 'strict'], armBefore: 0, confirmAgo: 0 });
  assert.equal(r.queue.length, 2, 'both variants are queued (a strict signal with its hold counted)');
  const passes = run<(e: Entry, t: { antiChopEnabled: boolean } | undefined) => boolean>(`${strip(cut(ROUTE, /function passesThreshold\(e: SignalEntry, t: UserThresholds \| undefined\): boolean \{/))}\nreturn passesThreshold;`, scopeOf({ DEFAULT_THRESHOLDS: { antiChopEnabled: false, rsiOb: 70, rsiOs: 30, squeezeThreshold: 70 } }));
  const forDefault = r.queue.filter((e) => passes(e, { antiChopEnabled: false })), forStrict = r.queue.filter((e) => passes(e, { antiChopEnabled: true }));
  assert.deepEqual(forDefault.map((e) => e.price), [100]); assert.deepEqual(forStrict.map((e) => e.price), [101]);
  assert.equal(r.queue.filter((e) => passes(e, undefined)).length, 1, 'a person with no saved settings gets exactly one of the two');
});

/* ───────────── A3 ───────────── */
test('A3a. the push path holds an entry with a cooldown by it, so RSI over the level gives one push per cooldown', () => {
  const body = cut(ROUTE, /async function dispatchPush\(queue: SignalEntry\[\][^\n]*\{/);
  assert.match(body, /dispatchPush/, 'CONTROL');
  assert.ok(/onCooldown\(/.test(body) && /\.cooldown\b/.test(body), 'dispatchPush never reads an entry\'s cooldown: an RSI over the level is pushed on every run');
  assert.ok(/markSent\(|startCooldowns/.test(body), 'dispatchPush never starts the cooldown after a push');
});
test('A3b. a push-only person keeps a coin and a timeframe alive for the scan', () => {
  const wrong: string[] = [];
  for (const [what, re] of [['timeframes (fullyMutedTfs)', /const fullyMutedTfs = new Set\(\s*EMA_SIGNAL_TFS\.filter\(tf => (\w+)\.every/], ['coins (fullyMutedCoins)', /const fullyMutedCoins = new Set\(\s*COINS\.filter\(coin => (\w+)\.every/]] as const) {
    const who = re.exec(ROUTE)?.[1];
    assert.ok(who, `CONTROL: ${what} was not found`);
    if (who === 'recipients') wrong.push(`${what} looks only at Telegram recipients, so a person with push only and no Telegram chat gets no BUY/SELL on their timeframes`);
  }
  assert.deepEqual(wrong, []);
});

/* ───────────── A4 ───────────── */
test('A4. one headline is one message, even when the feed lists it under two ids', async () => {
  const candidates = ['Bitcoin crashes as exchange hack drains hot wallet', 'Breaking: war escalates, markets plunge, bitcoin crash', 'Fed emergency rate cut shocks markets', 'SEC sues major crypto exchange, bitcoin plunges'];
  const headline = candidates.find((h) => classifyNews(h) === 'red' && isBreaking('red', h, 60));
  assert.ok(headline, 'CONTROL: no candidate headline is classed as breaking');
  const sent: string[] = []; const seen = new Set<string>();
  const nowS = Math.floor(Date.now() / 1000) - 30;
  const items = [{ id: 111, headline, datetime: nowS, source: 'A' }, { id: 222, headline, datetime: nowS, source: 'B' }];
  const recipients = [{ userId: 'u1', chatId: 'c1' }];
  const fn = run<(t: string, r: unknown[], m: Map<string, Set<string>>, s: string) => Promise<string[]>>(`${strip(cut(ROUTE, /async function checkNews\(\n[\s\S]*?\): Promise<string\[\]> \{/))}\nreturn checkNews;`, scopeOf({
    FINNHUB_KEY: 'k', recipientChatIds: (r: { chatId: string }[]) => r.map((x) => x.chatId), isMutedFor: () => false, classifyNews, isBreaking, CD: { news: 1 }, escapeHtml: (s: string) => s, alertAtToken: (ms: number) => String(ms),
    onCooldown: (k: string) => seen.has(k), markSent: (k: string) => { seen.add(k); }, tg: async (_t: string, _to: unknown, text: string) => { sent.push(text); return { sent: 1, failed: 0 }; },
    fetch: async (url: string) => ({ ok: true, json: async () => (String(url).includes('category=crypto') ? items : []) }),
  }));
  await fn('tok', recipients, new Map(), 'stamp');
  assert.equal(sent.length, 1, `${sent.length} messages for one headline listed under two ids`);
});

/* ───────────── A5 ───────────── */
test('A5. the dedup is saved after the send, so a restart right after a send does not repeat it', () => {
  const flush = ROUTE.indexOf('await flushSignals(');
  assert.ok(flush > 0, 'CONTROL: the send was not found');
  const wrong: string[] = [];
  for (const name of ['persistEMASignalDedup', 'persistStructureDedup']) { const at = ROUTE.lastIndexOf(`await ${name}()`); if (at < 0) wrong.push(`${name} is never awaited`); else if (at < flush) wrong.push(`${name}() is saved before the signals are sent, so what this run sent is not in the saved copy`); }
  assert.deepEqual(wrong, []);
});

/* ───────────── A6 ───────────── */
test('A6. the macro reminder is not hard-coded English', () => {
  const src = read('app/api/macro-alert/route.ts');
  const problems: string[] = [];
  if (/Macro Event in ~/.test(src)) problems.push('the reminder headline is the literal English "Macro Event in ~N min"');
  if (/`Estimate: |`Prev: /.test(src)) problems.push('the Estimate / Prev words are literal English');
  if (!/(tgLocaleOf|tgLabelsForAll|\blocale\b|langByChat|languageByChat)/.test(src)) problems.push('the route never reads a reader language');
  assert.deepEqual(problems, []);
});
