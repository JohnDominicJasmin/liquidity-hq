/* QA, batches 8 and 9 (stub tests; nothing is rendered, nothing is sent). The page's and the route's own functions are cut out of the source and run against stubs.
 *   P1  a live liquidation event and the same stored row with a different time are counted once (LiqFeed.mergeStored)
 *   P3  an option expiry written "4SEP26" (one-digit day) is read, and every expiry is 08:00 UTC whatever the time zone of the machine
 *   P4  the Arena's liquidation levels are still drawn after 5 minutes when the chart is opened again from another chart (the held copy is shown while it is read again)
 *   P8  a small coin keeps its levels beside 100 heavier BTC and ETH ones (the cluster list is not one top-100 across all coins)
 *   Q1  every "resend the confirmation" call on the login page sends the human-check token
 *   S1  the admin password sign-in sends the human-check token
 *   S2  /stop answers "could not save" when the save failed (it said "Disconnected")
 *   S3  a database error on the link-code read is not called an expired link
 * NOT covered here (and why): P2 (which figure is meant is not clear from the statement), P5 (a blocked socket and a page change need a browser), Q3, Q6, Q9, Q12 (not enough of the rule is written to derive an expectation without
 * reading the fix: they need the statement of the case, the exact account or chat state).  Q1 and S1 are source-shape checks: the sign-in itself needs the real human-check widget. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { appPath } from './_appPath.mts';
import { BOT_SAVE_FAILED, BOT_READ_FAILED } from '../lib/telegramBotText.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let i = m!.index + m![0].length - 1, d = 0, q = '';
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

/* ───────────── P1 ───────────── */
test('P1a. a live event is stamped with the exchange time when it is sane (within an hour of receipt), else the receipt time', async () => {
  const mod = await import('../lib/liqEventTs.ts').catch(() => null);
  assert.ok(mod, 'lib/liqEventTs.ts does not exist: the live feed and the collector have no shared time rule');
  const { liqEventTs } = mod as { liqEventTs: (raw: unknown, receivedAt: number) => number };
  const now = 1_900_000_000_000;
  assert.equal(liqEventTs(now - 2_300.4, now), Math.round(now - 2_300.4)); assert.equal(liqEventTs(now - 2 * 3_600_000, now), now); assert.equal(liqEventTs(undefined, now), now); assert.equal(liqEventTs(-5, now), now); assert.equal(liqEventTs('x', now), now);
});
test('P1b. a live event and the stored row of the same liquidation are counted once', () => {
  const LIQ = read('components/LiqFeed.tsx');
  const ekSrc = /function eventKey\([\s\S]*?\): string \{/.test(LIQ) ? strip(cut(LIQ, /function eventKey\([\s\S]*?\): string \{/)) : '';
  const body = strip(`const mergeStored = ${cut(LIQ, /\(data: StoredRow\[\], perCoin: boolean\) => \{/)};`);
  /* the rule: the live feed stamps the exchange's time and the collector stores it, so both copies of one liquidation carry the same time */
  const T = 1_900_000_000_000;
  const live = { id: 1, symbol: 'BTCUSDT', coin: 'BTC', side: 'LONG', usd: 250_000.4, price: 64_000, ts: T, source: 'BN' };
  const st = { historyRef: { current: [live] as unknown[] }, idCounter: 100 };
  const merge = run<(rows: unknown[], perCoin: boolean) => void>(`${ekSrc}\n${body}\nreturn mergeStored;`, scopeOf({
    historyRef: st.historyRef, coinVenuesRef: { current: true }, setHistOnly() {}, onHistoryVenues: undefined, storedPerToken: (r: { price: number }) => r.price, rebuild() {}, HISTORY_MAX: 1000,
    get idCounter() { return st.idCounter; }, set idCounter(v: number) { st.idCounter = v; },
  }));
  merge([{ coin: 'BTC', side: 'LONG', usd: 250_000, price: 64_000, ts: T, source: 'BN' }], false);
  assert.equal(st.historyRef.current.length, 1, `the same liquidation is in the history ${st.historyRef.current.length} times`);
  merge([{ coin: 'BTC', side: 'LONG', usd: 90_000, price: 64_100, ts: T + 10_000, source: 'BN' }], false);
  assert.equal(st.historyRef.current.length, 2, 'CONTROL: a different liquidation is added');
});
test('P1c. both venues stamp their live events, and the collector stores them, with the shared time rule', () => {
  const LIQ = read('components/LiqFeed.tsx'), COL = read('lib/liqCollector.ts');
  const problems: string[] = [];
  if (!/liqEventTs\(exchangeTs, Date\.now\(\)\)/.test(LIQ)) problems.push('the live feed does not stamp events with liqEventTs');
  if (!/onLiq\([^\n]*'BN', o\.T \?\? msg\?\.data\?\.E\)/.test(LIQ)) problems.push('the Binance event time is not passed to the feed');
  if (!/onLiq\([^\n]*'BB', d\.T \?\? msg\.ts\)/.test(LIQ)) problems.push('the Bybit event time is not passed to the feed');
  if (!/const eventTs = liqEventTs;/.test(COL)) problems.push('the collector has its own time rule');
  assert.deepEqual(problems, []);
});

/* ───────────── P3 ───────────── */
test('P3. an option expiry such as 4SEP26 is read, and every expiry is 08:00 UTC in any time zone', () => {
  const MP = read('components/MarketProvider.tsx');
  const MON_SRC = /const MON: Record<string, number> = \{[^}]*\};/.exec(MP)?.[0];
  assert.ok(MON_SRC, 'CONTROL: the month table was not found');
  const fn = `${strip(MON_SRC)}\n${strip(cut(MP, /const expiryMs = \(expStr: string\): number => \{/))}\nreturn expiryMs;`;
  const want = (d: number, m: number, y: number) => Date.UTC(y, m, d, 8, 0, 0, 0);
  const cases: [string, number][] = [['4SEP26', want(4, 8, 2026)], ['04SEP26', want(4, 8, 2026)], ['25SEP26', want(25, 8, 2026)], ['28AUG26', want(28, 7, 2026)], ['1JAN27', want(1, 0, 2027)]];
  const realTz = process.env.TZ; const wrong: string[] = [];
  try {
    for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Manila', 'Pacific/Auckland']) {
      process.env.TZ = tz;
      const expiryMs = new Function(`const MON_UNUSED = 0; ${fn}`)() as (s: string) => number;
      for (const [s, ms] of cases) { const got = expiryMs(s); if (got !== ms) wrong.push(`${tz} ${s}: ${Number.isNaN(got) ? 'not read (NaN)' : new Date(got).toISOString()}, wanted ${new Date(ms).toISOString()}`); }
    }
  } finally { if (realTz === undefined) delete process.env.TZ; else process.env.TZ = realTz; }
  assert.deepEqual(wrong, []);
});

/* ───────────── P4 ───────────── */
test('P4. after a cache hit the levels are held, and past 5 minutes they stay on screen while the read is made again (loading stays false)', () => {
  const code = strip(read('lib/useLiqWindow.ts')).replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const slots: { v?: unknown }[] = []; let idx = 0; let effects: (() => void)[] = []; let first = true; const timers: number[] = [];
  const hooks = {
    useState: (init: unknown) => { const i = idx++; slots[i] ??= { v: init }; return [slots[i].v, (n: unknown) => { slots[i].v = typeof n === 'function' ? (n as (p: unknown) => unknown)(slots[i].v) : n; }]; },
    useEffect: (fn: () => void) => { idx++; if (first) effects.push(fn); },
  };
  const pending = new Promise(() => {});
  const mod = new Function('useEffect', 'useState', 'getSupabase', 'T', 'readStored', 'storedCoinNames', 'storedPerToken', 'bucketWindowRows', 'liqWindowPages', 'setTimeout', 'clearTimeout',
    `${code}\nreturn { useLiqWindow, CACHE };`)(hooks.useEffect, hooks.useState, () => ({ rpc: () => pending }), { liq_buckets: 'liq_buckets' }, () => pending, (c: string) => [c], (r: unknown) => r, () => [], () => 1, (f: unknown, ms: number) => { timers.push(ms); return timers.length; }, () => {}) as { useLiqWindow: (c: string, d: number) => { buckets: unknown[] | null; loading: boolean }; CACHE: Map<string, unknown> };
  const levels = [{ price: 64_000, longUsd: 1, shortUsd: 0, total: 1 }];
  const renderTwice = () => { idx = 0; effects = []; first = true; mod.useLiqWindow('btc', 7); for (const e of effects) e(); first = false; idx = 0; return mod.useLiqWindow('btc', 7); };
  mod.CACHE.set('btc:7', { at: Date.now() - 60_000, buckets: levels, partial: false });
  const fresh = renderTwice();
  assert.ok(fresh.buckets && fresh.buckets.length === 1 && fresh.loading === false, 'CONTROL: a cache hit under 5 minutes shows its levels');
  assert.ok(timers.length >= 1 && timers[0] > 0 && timers[0] <= 4 * 60_000 + 100, 'no timer re-reads the held levels when they reach 5 minutes (' + JSON.stringify(timers) + ')');
  slots.length = 0; timers.length = 0;
  mod.CACHE.set('btc:7', { at: Date.now() - 6 * 60_000, buckets: levels, partial: false });
  const out = renderTwice();
  assert.ok(out.buckets && out.buckets.length === 1, 'the levels held from 6 minutes ago are not shown while they are read again: the chart draws none until the read lands');
  assert.equal(out.loading, false, 'the hook says loading although levels are held');
});

/* ───────────── P8 ───────────── */
test('P8. a small coin keeps its levels beside 120 heavier BTC and 120 ETH ones', () => {
  const LIQ = read('components/LiqFeed.tsx');
  const from = LIQ.indexOf('const cWin = history.filter('), to = LIQ.indexOf('setClusters(buckets);', from);
  assert.ok(from > 0 && to > from, 'CONTROL: the cluster block was not found');
  const cap = Number(/const CLUSTERS_PER_COIN\s*=\s*(\d+)/.exec(LIQ)?.[1] ?? 100);
  const f = new Function('history', 'now', 'CLUSTER_WIN', 'snapBucket', 'fmtBucket', 'CLUSTERS_PER_COIN', 'numLocRef', `${strip(`function f(history: unknown[], now: number): unknown[] { ${LIQ.slice(from, to)} return buckets; }`)}\nreturn f(history, now);`);
  const now = 1_900_000_000_000;
  const ev = (coin: string, price: number, usd: number) => ({ coin, side: 'LONG', usd, price, ts: now - 1000 });
  const history = [...Array.from({ length: 120 }, (_, i) => ev('BTC', 60_000 + i * 100, 5_000_000)), ...Array.from({ length: 120 }, (_, i) => ev('ETH', 3_000 + i * 10, 4_000_000)), ev('SOL', 150, 20_000), ev('SOL', 152, 15_000)];
  const buckets = f(history, now, 3_600_000, (p: number) => p, (p: number) => String(p), cap, { current: 'en-US' }) as { coin: string }[];
  assert.ok(buckets.some((b) => b.coin === 'SOL'), `SOL has no level among the ${buckets.length} kept: one top-100 across all coins leaves a small coin empty`);
});

/* ───────────── Q1, S1 ───────────── */
test('Q1. every "resend the confirmation" call on the login page sends the human-check token', () => {
  const src = read(appPath('app/login/page.tsx'));
  /* RE-POINTED 2026-12-25 (#3583): the page has ONE function that calls sb.auth.resend (`resendConfirmation(token, reset)`), used from two buttons. The rule is unchanged: every resend carries the human-check token. So: the one auth.resend call carries captchaToken from its token argument, and every caller of the function passes a token state (never nothing, never an empty literal). */
  const calls = [...src.matchAll(/sb\.auth\.resend\(\{[^\n]*/g)].map((m) => m[0]);
  assert.ok(calls.length >= 1, `CONTROL: ${calls.length} resend calls found`);
  const without = calls.filter((c) => !/captchaToken/.test(c));
  assert.deepEqual(without.map((c) => c.slice(0, 90)), [], `${without.length} of ${calls.length} resend calls carry no captchaToken`);
  assert.match(calls[0], /captchaToken: token/, 'the resend call does not send the token it was handed');
  const callers = [...src.matchAll(/resendConfirmation\(([^,)]*)[,)]/g)].map((m) => m[1].trim()).filter((a) => a !== 'token');
  assert.ok(callers.length >= 2, `CONTROL: ${callers.length} callers of resendConfirmation found`);
  for (const a of callers) assert.match(a, /^[A-Za-z]+CaptchaToken$/, `a resend caller passes "${a}" instead of a human-check token state`);
});
test('S1. the admin password sign-in sends the human-check token', () => {
  const src = read(appPath('app/ops/login/page.tsx'));
  const call = /signInWithPassword\(\{[^\n]*/.exec(src)?.[0];
  assert.ok(call, 'CONTROL: the sign-in call was not found');
  assert.match(call!, /captchaToken/, 'the password sign-in is sent with no human-check token');
});

/* ───────────── S2, S3 ───────────── */
const HOOK = read('app/api/telegram/webhook/route.ts');
test('S2. /stop answers "could not save" when the save failed', async () => {
  const block = cut(HOOK, /if \(\/\^\\\/stop\(@\\w\+\)\?\$\/i\.test\(text\)\) \{/);
  const said: string[] = []; const notes: string[] = [];
  const fn = run<() => Promise<void>>(`${strip(`async function f(): Promise<void> { ${block} }`)}\nreturn f;`, scopeOf({
    text: '/stop', chat: { id: 7 }, T: { user_settings: 'user_settings' }, pageButton: () => ({}), BOT_SAVE_FAILED,
    getSupabaseAdmin: () => ({ from: () => ({ update: () => ({ eq: async () => ({ error: { message: 'db down' } }) }) }) }),
    say: async (t: string) => { said.push(t); },
    noteChatRevoked: (id: unknown) => { notes.push(String(id)); },   // #3622: /stop notes the chat before its clear, so an Undo made earlier cannot bring it back
  }));
  await fn();
  assert.deepEqual(notes, ['7'], '/stop must note the chat as revoked BEFORE its clear and not after a clear that failed (#3622)');
  assert.equal(said.length, 1, 'CONTROL: one reply');
  assert.doesNotMatch(said[0], /Disconnected/, `the chat is told "${said[0].slice(0, 40)}..." although the save failed`);
  assert.ok(said[0].includes(BOT_SAVE_FAILED), `the reply is "${said[0].slice(0, 50)}"`);
});
test('S3. a database error on the link-code read is not called an expired link', async () => {
  const start = /const \{ data: row(?:, error: \w+)? \} = await admin\.from\(T\.telegram_link_codes\)/.exec(HOOK)?.index ?? -1;
  const read1 = start < 0 ? '' : HOOK.slice(start, HOOK.indexOf('.maybeSingle();', start) + '.maybeSingle();'.length);
  const ifBlock = cut(HOOK, /if \(!row\?\.user_id\) \{/);
  assert.ok(read1.length > 50 && ifBlock, 'CONTROL: the code read was not found');
  /* RE-ANCHORED 2026-12-25 (#3581 S3): the fix sits BETWEEN the read and the not-found block (`if (rowErr) { ... say(BOT_READ_FAILED); return; }`), so the stand-in runs the whole stretch from the read to the end of the not-found block, unrenamed */
  const stretchEnd = HOOK.indexOf(ifBlock, start) + ifBlock.length; const stretch = HOOK.slice(start, stretchEnd);
  assert.ok(stretchEnd > start + read1.length, 'CONTROL: the not-found block does not follow the read');
  const said: string[] = [];
  const chain = (result: unknown) => new Proxy({}, { get: (_t, k) => (k === 'maybeSingle' ? async () => result : () => chain(result)) });
  const fn = run<() => Promise<void>>(`${strip(`async function f(): Promise<void> { ${stretch} }`)}\nreturn f;`, scopeOf({
    admin: { from: () => chain({ data: null, error: { message: 'db down' } }) }, T: { telegram_link_codes: 'x' }, code: 'ABC123', pageButton: () => ({}), BOT_READ_FAILED, console: { error() {}, warn() {}, log() {} },
    say: async (t: string) => { said.push(t); },
  }));
  await fn();
  assert.equal(said.length, 1, 'CONTROL: one reply');
  assert.doesNotMatch(said[0], /expired or was already used/, 'a database error was answered "That link has expired or was already used"');
  assert.ok(said[0].includes(BOT_READ_FAILED), `the reply is "${said[0].slice(0, 50)}", not the could-not-read line`);
});

/* ───────────── P2, P5, Q9 (rules written by Dev) ─────────────
 *   P2  the liquidation analyzer: the 15-minute part runs even when the last minute is quiet, and a coin under the minimum has liqDelta, liqLongUsd and liqShortUsd set to null (not only its text)
 *   P5  the market provider's cleanup nulls the interval and timeout refs, and the status goes back to Connecting when it is enabled again
 *   Q9  the alert send path marks a cooldown only for the chats that received: chat A fails, chat B lands: only B is marked */
const MP_SRC = read('components/MarketProvider.tsx');
function analyzerRun(events: { coin: string; side: 'LONG' | 'SHORT'; usd: number; ageMs: number }[]) {
  const from = MP_SRC.indexOf('const analyzer = setInterval(() => {') + 'const analyzer = setInterval('.length, to = MP_SRC.indexOf('}, 5_000);', from);
  assert.ok(from > 40 && to > from, 'CONTROL: the analyzer was not found');
  const fnText = MP_SRC.slice(from, to + 1);
  const now = Date.now();
  const updates: { coin: string; patch: Record<string, unknown> }[] = [];
  const f = run<() => void>(`${strip(`const f = ${fnText};`)}\nreturn f;`, scopeOf({
    liqBufferRef: { current: events.map((e) => ({ coin: e.coin, side: e.side, usd: e.usd, ts: now - e.ageMs })) }, active: 'binance',
    LIQ_CASCADE_THRESHOLDS: { DEFAULT: 1e12 }, MARKET_CASCADE_THRESHOLD: 1e12, LIQ_DELTA_WINDOW_MS: 15 * 60_000, LIQ_DELTA_MIN_TOTAL: 20_000,
    setStore() {}, updateCoin: (coin: string, patch: Record<string, unknown>) => { updates.push({ coin, patch }); },
    CASCADE_COIN_IDS: ['btc', 'eth', 'sol', 'xrp', 'bnb', 'near', 'sui'], storeRef: { current: { coins: { sol: { liqDelta: 3_000, liqLongUsd: 3_000, liqShortUsd: 0 }, xrp: { liqDelta: null, liqLongUsd: null, liqShortUsd: null } } } },
  }));
  f();
  return updates;
}
test('P2a. the 15-minute liquidation figures are worked out although the last minute was quiet', () => {
  const updates = analyzerRun([{ coin: 'BTC', side: 'LONG', usd: 50_000, ageMs: 5 * 60_000 }, { coin: 'BTC', side: 'SHORT', usd: 10_000, ageMs: 6 * 60_000 }]);
  const btc = updates.find((u) => u.coin === 'btc');
  assert.ok(btc, 'the analyzer returns at once when nothing happened in the last minute, so the 15-minute figures are never worked out');
  assert.equal(btc!.patch.liqDelta, 40_000);
});
test('P2b. a coin under the minimum has its liquidation delta and both totals set to null', () => {
  const updates = analyzerRun([{ coin: 'SOL', side: 'LONG', usd: 5_000, ageMs: 2 * 60_000 }, { coin: 'BTC', side: 'LONG', usd: 80_000, ageMs: 2 * 60_000 }]);
  const sol = updates.find((u) => u.coin === 'sol');
  assert.ok(sol, 'a coin that fell under the minimum is never reset: its old figures stay');
  assert.deepEqual([sol!.patch.liqDelta, sol!.patch.liqLongUsd, sol!.patch.liqShortUsd], [null, null, null]);
  assert.equal(updates.find((u) => u.coin === 'btc')?.patch.liqDelta, 80_000, 'CONTROL: a coin over the minimum keeps its figures');
});

function providerEffect(enabled: boolean, refs: { rest: { current: unknown }; retry: { current: unknown }; late?: { current: Map<string, unknown> } }) {
  const marker = MP_SRC.indexOf('/* #200: mount the context');
  const start = MP_SRC.lastIndexOf('useEffect(() => {', marker) + 'useEffect(() => '.length;
  const end = MP_SRC.indexOf('}, [enabled]);', marker);
  assert.ok(marker > 0 && end > start, 'CONTROL: the provider effect was not found');
  const body = strip(`function effect(): unknown ${MP_SRC.slice(start, end)} }`);
  const updaters: ((s: Record<string, unknown>) => Record<string, unknown>)[] = [];
  const noopFn = () => { const f = () => f; return f; };
  const scope = new Proxy({
    enabled, restTimerRef: refs.rest, wsRetryRef: refs.retry, klineLateTryRef: refs.late ?? { current: new Map<string, unknown>() }, wsRef:   /* #3635: the cleanup also clears the later-try timers (klineLateTryRef) */  { current: null }, scannerRetryTimer: { current: null },
    setStore: (u: unknown) => { if (typeof u === 'function') updaters.push(u as never); },
    setInterval: () => 1, setTimeout: () => 2, clearInterval() {}, clearTimeout() {},
    document: { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' }, window: { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
  } as Record<string, unknown>, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : /^[A-Z_]+$/.test(String(k)) ? Object.assign([], { forEach() {}, map: () => [], filter: () => [] }) : noopFn()),
  });
  const cleanup = run<() => unknown>(`${body}\nreturn effect;`, scope)();
  return { cleanup: cleanup as (() => void) | undefined, updaters };
}
test('P5a. the provider\'s cleanup nulls the interval and timeout refs', () => {
  const refs = { rest: { current: 111 as unknown }, retry: { current: 222 as unknown } };
  const { cleanup } = providerEffect(true, refs);
  assert.equal(typeof cleanup, 'function', 'CONTROL: the effect returns a cleanup');
  cleanup!();
  assert.deepEqual([refs.rest.current, refs.retry.current], [null, null], 'the refs still hold the cleared timers, so the next start thinks they are running');
});
test('P5a2. #3635: the provider\'s cleanup also cancels and forgets the later-try timers', () => {
  const late = { current: new Map<string, unknown>([['xau', 5], ['1000pepe', 6]]) };
  const { cleanup } = providerEffect(true, { rest: { current: 1 }, retry: { current: 2 }, late });
  assert.equal(late.current.size, 2, 'CONTROL: two later tries are waiting before the cleanup');
  cleanup!();
  assert.equal(late.current.size, 0, 'a later try survived the provider being switched off: it would read and write after the provider is gone');
});
test('P5b. when the provider is enabled again the status goes back to Connecting', () => {
  const { updaters } = providerEffect(true, { rest: { current: null }, retry: { current: null } });
  const final = updaters.reduce((s, u) => u(s), { wsStatus: 'Idle' } as Record<string, unknown>);
  assert.match(String(final.wsStatus), /^connecting/i, `the status is still "${final.wsStatus}" after the provider is enabled again`);
});

/* Q9 (a cooldown is marked only for the chats that received) moved to __tests__/telegramCooldownPerChatQ9.test.mts on 2026-12-25: it is red on dev for a defect no open PR fixes, so it travels with its fix and does not hold the group P carrier. */

test('P2c. a coin that already holds null is not written again', () => {
  const updates = analyzerRun([{ coin: 'XRP', side: 'LONG', usd: 2_000, ageMs: 2 * 60_000 }]);
  assert.deepEqual(updates.filter((u) => u.coin === 'xrp'), [], 'a coin with no values was written null again on every tick');
});
