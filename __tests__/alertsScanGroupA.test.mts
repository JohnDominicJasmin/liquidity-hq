/* QA, group A (alerts). Stub tests: the scan route's own functions are cut out of the source and run against stub candles; nothing is sent.
 *   A1  signal age: a signal confirmed 2, 3 or 6 candles after its cross is queued once in default mode; with Anti-Chop on a confirmed signal is queued on every timeframe (15m with its 8-candle hold, 1m with 4 ...);
 *       one confirmed more than 3 candles ago is not queued; one already in the dedup map (the state a restart hydrates) is not queued again
 *   A2  a default person and an Anti-Chop person each get their own entry, with their own price, once
 *   A3  push (behaviour: the dispatch is cut out and run with a stub push service and the real cooldown ledger): an RSI/squeeze entry that has a cooldown is held by it on the push path too (one push per cooldown, not one per run); a push-only person keeps a timeframe and a coin alive for the scan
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
    COINS: ['btc'], LABELS: { btc: 'BTC' }, fmtSignalPrice: (n: number) => String(n), TF_MS, closedCandles, fetchRibbonCandles: async () => candlesFor(tf), heldCandleVenue: () => 'binance-futures', noteCandleVenue: () => {}, detectEMASignals: detect,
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

/* ───────────── A3, A4 and PM's four asserts: behaviour, not source shape ───────────── */
import { createHash } from 'node:crypto';
import { onCooldown as ledgerOnCooldown, markSent as ledgerMarkSent } from '../lib/alertCooldown.ts';
const pushMarkSrc = /const pushMark = [^\n]*\n/.exec(ROUTE)?.[0] ?? '';
const dispatchSrc = strip(pushMarkSrc + cut(ROUTE, /async function dispatchPush\(queue: SignalEntry\[\][^\n]*\{/));
type PushEntry = { coin: string; ruleKey: string; dir: string; title: string; cooldown?: { key: string; ms: number }; pushKey?: { key: string; ms: number }; onSent?: () => void };
const SUB = (u: string, n = 1) => ({ endpoint: `https://push.example/${u}/${n}`, p256dh: 'x', auth: 'y', user_id: u });
async function pushRun(queue: PushEntry[], subs: ReturnType<typeof SUB>[], pro: string[]) {
  const sent: string[] = [];
  const fn = run<(q: PushEntry[], m: Map<string, Set<string>>, t: Map<string, unknown>, p: Set<string>) => Promise<void>>(`${dispatchSrc}\nreturn dispatchPush;`, scopeOf({
    isFeatureEnabled: async () => true, process: { env: { NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'k', VAPID_PRIVATE_KEY: 'p', VAPID_EMAIL: 'e' } }, T: { push_subscriptions: 'ps', user_settings: 'us' },
    getSupabaseAdmin: () => ({ from: () => ({ select: () => ({ in: async () => ({ data: [] }) }), delete: () => ({ in: async () => ({}) }) }) }),
    selectAllRows: async () => ({ data: subs, error: null }), HELD_USERS: new Set(), webpush: { setVapidDetails() {}, sendNotification: async (sub: { endpoint: string }) => { sent.push(sub.endpoint); } },
    tgLocaleOf: () => 'en', tgLabelsForAll: async () => new Map(), LABELS: { btc: 'BTC' }, isEligibleFor: () => true, passesThreshold: () => true, localizeTelegram: (x: string) => x, tgText: () => 'x',
    validPushEndpoint: (e: string) => e, PUSH_SEND_TIMEOUT_MS: 1000, reportHealth() {}, onCooldown: ledgerOnCooldown, markSent: ledgerMarkSent,
    sendAllowed: () => true, trackSend: (p: unknown) => p,   /* ROW 354: dispatchPush starts no push past the pass's deadline and tracks the one on its way */
  }));
  await fn(queue, new Map(), new Map(), new Set(pro));
  return sent;
}
const HOURS4 = 4 * 3_600_000;
test('A3a. RSI over the level gives one push per cooldown, not one per run (three runs, one push)', async () => {
  const mk = (): PushEntry => ({ coin: 'btc', ruleKey: 'rsi', dir: 'short', title: 'RSI over the level', cooldown: { key: 'rsi_ob_btc_a3a', ms: HOURS4 } });
  const all: string[] = [];
  for (let i = 0; i < 3; i += 1) all.push(...await pushRun([mk()], [SUB('a3a')], ['a3a']));
  assert.equal(all.length, 1, `${all.length} pushes in three runs`);
});
test('PM-a. an EMA signal is pushed once over three runs (the push key holds it)', async () => {
  const sent: string[] = []; let onSentCalls = 0;
  for (let i = 0; i < 3; i += 1) sent.push(...await pushRun([{ coin: 'btc', ruleKey: 'ema_signal_1h', dir: 'long', title: 'BUY Signal (1H)', pushKey: { key: 'ema_btc_1h_df_long_pa', ms: HOURS4 }, onSent: () => { onSentCalls += 1; } }], [SUB('pa')], ['pa']));
  assert.equal(sent.length, 1, `${sent.length} pushes in three runs`);
  assert.equal(onSentCalls, 0, 'push marked the signal as seen (onSent), which would silence a Telegram person whose send failed');
});
test('PM-b. a second subscriber who arrives late gets the signal once; the first is not pushed again', async () => {
  const mk = (): PushEntry => ({ coin: 'btc', ruleKey: 'ema_signal_1h', dir: 'long', title: 'BUY Signal (1H)', pushKey: { key: 'ema_btc_1h_df_long_pb', ms: HOURS4 }, cooldown: undefined });
  const run1 = await pushRun([mk()], [SUB('pb1')], ['pb1', 'pb2']);
  const run2 = await pushRun([mk()], [SUB('pb1'), SUB('pb2')], ['pb1', 'pb2']);
  const run3 = await pushRun([mk()], [SUB('pb1'), SUB('pb2')], ['pb1', 'pb2']);
  assert.deepEqual([run1.length, run2.length, run3.length], [1, 1, 0], `pushes per run: ${run1.length}, ${run2.length}, ${run3.length}`);
  assert.ok(run2[0].includes('/pb2/'), 'the second push went to the late subscriber');
});
test('PM-c. a failed Telegram send is tried again next run even when push delivered: push never marks the signal seen, a failed send does not either', async () => {
  let seen = 0;
  const entry = (): PushEntry => ({ coin: 'btc', ruleKey: 'ema_signal_1h', dir: 'long', title: 'BUY Signal (1H)', pushKey: { key: 'ema_btc_1h_df_long_pc', ms: HOURS4 }, onSent: () => { seen += 1; } });
  const pushed = await pushRun([entry()], [SUB('pc')], ['pc']);
  assert.equal(pushed.length, 1, 'CONTROL: push delivered');
  assert.equal(seen, 0, 'after push delivered the signal is marked seen, so a failed Telegram send is never tried again');
  /* the Telegram side: a send that reached nobody does not mark it either; the next run's send does */
  const flush = run<(...a: unknown[]) => Promise<number>>(`${strip(cut(ROUTE, /async function flushSignals\([\s\S]*?\): Promise<number> \{/))}\nreturn flushSignals;`, scopeOf({
    LABELS: { btc: 'BTC' }, isEligibleFor: () => true, passesThreshold: () => true, onCooldown: () => false, markSent() {}, typeMuteKeyboard: () => ({}),
    tg: async () => (tgMode.ok ? { sent: 1, failed: 0, ok: ['c1'] } : { sent: 0, failed: 1, ok: [] }),
  }));
  const tgMode = { ok: false };
  const e = entry(); await flush('tok', [{ userId: 'pc', chatId: 'c1' }], new Map(), new Map(), 's', [e]);
  assert.equal(seen, 0, 'a failed Telegram send marked the signal seen');
  tgMode.ok = true; await flush('tok', [{ userId: 'pc', chatId: 'c1' }], new Map(), new Map(), 's', [e]);
  assert.equal(seen, 1, 'the retried Telegram send did not mark it seen');
});
test('PM-d1. with no Telegram recipient the run is not ended when there are push subscriptions (and is when there are none)', async () => {
  const at = ROUTE.indexOf('if (allChatIds.length === 0 && HELD_USERS.size === 0)');
  assert.ok(at > 0, 'CONTROL: the guard was not found');
  const code = ROUTE.slice(at, ROUTE.indexOf('\n\n', at));
  const guard = (count: number | null, error: unknown) => run<Promise<{ status: number } | undefined>>(`${strip(`async function g(): Promise<unknown> { ${code}\n return undefined; }`)}\nreturn g();`, scopeOf({
    allChatIds: [], HELD_USERS: new Set(), T: { push_subscriptions: 'ps' }, NextResponse: { json: (_b: unknown, o?: { status?: number }) => ({ status: o?.status ?? 200 }) },
    getSupabaseAdmin: () => ({ from: () => ({ select: async () => ({ count, error }) }) }),
  }));
  assert.equal((await guard(2, null)), undefined, 'two push subscriptions, no Telegram recipient: the run is ended with 503');
  assert.equal((await guard(0, null))?.status, 503, 'CONTROL: no recipient and no subscription is still a 503');
  assert.equal((await guard(null, { message: 'down' })), undefined, 'a count that could not be read ends the run (nothing should be skipped on an unreadable read)');
});
test('A3b / PM-d2. a push-only person keeps a coin and a timeframe alive for the scan; an unreadable subscription list skips nothing', async () => {
  const from = ROUTE.indexOf('let pushUserIds') >= 0 ? ROUTE.indexOf('let pushUserIds') : ROUTE.indexOf('const fullyMutedCoins = new Set(');
  const tfsAt = ROUTE.indexOf('const fullyMutedTfs = new Set(');
  assert.ok(from > 0 && tfsAt > from, 'CONTROL: the pre-filter was not found');
  const code = ROUTE.slice(from, ROUTE.indexOf('\n  );', tfsAt) + '\n  );'.length);
  const sets = async (read: { data: unknown; error: unknown }) => run<Promise<{ coins: Set<string>; tfs: Set<string> }>>(`${strip(`async function f(): Promise<unknown> { ${code}\n return { coins: fullyMutedCoins, tfs: fullyMutedTfs }; }`)}\nreturn f();`, scopeOf({
    recipients: [], thresholdsByUser: new Map(), COINS: ['btc', 'eth'], EMA_SIGNAL_TFS: ['1h', '4h'], T: { push_subscriptions: 'ps' }, getSupabaseAdmin: () => ({ from: () => ({ select: () => ({}) }) }), selectAllRows: async () => read,
    mutedByUser: new Map([['u9', new Set(['coin:eth', 'ema_signal_4h'])]]),
  }));
  const ok = await sets({ data: [{ endpoint: 'e', user_id: 'u9' }], error: null });
  assert.deepEqual([...ok.coins].sort(), ['eth'], `coins skipped for everybody: [${[...ok.coins]}] (the push person has BTC on)`);
  assert.deepEqual([...ok.tfs].sort(), ['4h'], `timeframes skipped for everybody: [${[...ok.tfs]}] (the push person has 1h on)`);
  const bad = await sets({ data: null, error: { message: 'down' } });
  assert.deepEqual([[...bad.coins], [...bad.tfs]], [[], []], 'an unreadable subscription list skipped coins or timeframes');
});
/* 2 Jan 2027 (fix/alert-thresholds-count-push-people, Dev 8af7e65b3): the loosest RSI and squeeze thresholds are taken across the SAME audience as the muted-coin pre-filter (Telegram recipients plus push users); with the subscriptions unreadable, everyone with saved thresholds counts too (only more sensitive, never less). THE CELLS: a) push readable: tg at squeeze 70 and push-only p at 40 give thresholdAudience [tg, p]; b) push unreadable: a user x with saved thresholds who is neither a recipient nor a push user is in the audience with tg; c) BTC muted by tg and p stays in fullyMutedCoins, and the audience does not change the mute set. */
test('A3c. the threshold audience: push people count; an unreadable subscription list adds the users with saved thresholds; the mute set is unchanged', async () => {
  const from = ROUTE.indexOf('let pushUserIds'); const tfsAt = ROUTE.indexOf('const fullyMutedTfs = new Set('); assert.ok(from > 0 && tfsAt > from, 'CONTROL: the pre-filter was not found');
  const code = ROUTE.slice(from, ROUTE.indexOf('\n  );', tfsAt) + '\n  );'.length);
  const out = async (read: { data: unknown; error: unknown }, recipients: Array<{ userId: string }>, thresholds: Map<string, unknown>, muted: Map<string, Set<string>>) => run<Promise<{ audience: string[]; coins: string[] }>>(`${strip(`async function f(): Promise<unknown> { ${code}\n return { audience: thresholdAudience, coins: [...fullyMutedCoins] }; }`)}\nreturn f();`, scopeOf({ recipients, thresholdsByUser: thresholds, COINS: ['btc', 'eth'], EMA_SIGNAL_TFS: ['1h', '4h'], T: { push_subscriptions: 'ps' }, getSupabaseAdmin: () => ({ from: () => ({ select: () => ({}) }) }), selectAllRows: async () => read, mutedByUser: muted }));
  const tg = [{ userId: 'tg' }]; const th = new Map<string, unknown>([['tg', { squeeze: 70 }], ['p', { squeeze: 40 }]]);
  const a = await out({ data: [{ endpoint: 'e', user_id: 'p' }], error: null }, tg, th, new Map()); assert.deepEqual([...a.audience].sort(), ['p', 'tg'], 'a) the push-only person is in the threshold audience');
  const b = await out({ data: null, error: { message: 'down' } }, tg, new Map<string, unknown>([['x', { squeeze: 40 }]]), new Map()); assert.deepEqual([...b.audience].sort(), ['tg', 'x'], 'b) unreadable subscriptions: the recipients and every user with saved thresholds'); assert.deepEqual(b.coins, [], 'b) nothing is muted for everybody when the list is unreadable');
  const c = await out({ data: [{ endpoint: 'e', user_id: 'p' }], error: null }, tg, th, new Map([['tg', new Set(['coin:btc'])], ['p', new Set(['coin:btc'])]])); assert.deepEqual(c.coins, ['btc'], 'c) BTC muted by both stays skipped'); assert.deepEqual([...c.audience].sort(), ['p', 'tg'], 'c) the audience is not changed by the mutes');
});
test('A4. one headline is one alert: the same headline seen again 6 minutes later (the cooldown in the New York session is 5 minutes, a run reads a 10-minute window) is not sent twice', async (t) => {
  const candidates = ['Bitcoin crashes as exchange hack drains hot wallet', 'Breaking: war escalates, markets plunge, bitcoin crash', 'Fed emergency rate cut shocks markets', 'SEC sues major crypto exchange, bitcoin plunges'];
  const T0 = 1_900_000_000_000;
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const headline = candidates.find((h) => classifyNews(h) === 'red' && isBreaking('red', h, 60));
  assert.ok(headline, 'CONTROL: no candidate headline is classed as breaking');
  const sent: string[] = [];
  const fn = run<(t: string, r: unknown[], m: Map<string, Set<string>>, s: string) => Promise<string[]>>(`${strip(cut(ROUTE, /async function checkNews\(\n[\s\S]*?\): Promise<string\[\]> \{/))}\nreturn checkNews;`, scopeOf({
    FINNHUB_KEY: 'k', recipientChatIds: (r: { chatId: string }[]) => r.map((x) => x.chatId), isMutedFor: () => false, classifyNews, isBreaking, CD: { news: 5 * 60_000 }, escapeHtml: (x: string) => x, alertAtToken: (ms: number) => String(ms),
    onCooldown: ledgerOnCooldown, markSent: ledgerMarkSent, owedChats: () => null, addOwed: () => {}, clearOwed: () => {}, clearOwedKey: () => {}, tg: async (_t: string, _to: unknown, text: string) => { sent.push(text); return { sent: 1, failed: 0 }; },   /* RE-ANCHORED for #3648 (row 187): checkNews now calls owedChats / addOwed / clearOwed / clearOwedKey; no chat is owed here, so the old behaviour is unchanged */
    fetch: async (url: string) => ({ ok: true, json: async () => (String(url).includes('category=crypto') ? [{ id: 777001, headline, datetime: Math.floor((Date.now() - 30_000) / 1000), source: 'A' }] : []) }),
  }));
  await fn('tok', [{ userId: 'u1', chatId: 'c1' }], new Map(), 'stamp');
  t.mock.timers.setTime(T0 + 6 * 60_000);
  await fn('tok', [{ userId: 'u1', chatId: 'c1' }], new Map(), 'stamp');
  assert.equal(sent.length, 1, `${sent.length} alerts for one headline`);
});

/* ───────────── the macro reminder rows (migration 20261225g) ───────────── */
test('A6b. migration 20261225g: one upsert per project, four keys in en, ko, zh and ru, the same rows in both, the reviewed md5 per row, placeholders kept', () => {
  const FILE = 'supabase/migrations/20261225g_labels_macro_alert.sql';
  const sql = read(FILE);
  const KEYS = ['TG_MACRO_EVENT_SOON', 'TG_MACRO_ESTIMATE', 'TG_MACRO_PREV', 'TG_MACRO_HIGH_IMPACT'], LOC = ['en', 'ko', 'zh', 'ru'];
  const MD5: Record<string, string> = {
    'TG_MACRO_EVENT_SOON/en': 'dd9f414763252313954cc5ce20d02b8b', 'TG_MACRO_EVENT_SOON/ko': 'f25615e4fbc3b0f4ecdb162c97b89631', 'TG_MACRO_EVENT_SOON/zh': '096f5553d5b23235b4e8a9e03ed1541b', 'TG_MACRO_EVENT_SOON/ru': 'c7e620117951b06b6bbfb40a76ea5145',
    'TG_MACRO_ESTIMATE/en': '9a6720352802653ad38c1a6c4960b0a3', 'TG_MACRO_ESTIMATE/ko': '9b76a2d972de02d6a66c38689dd04d58', 'TG_MACRO_ESTIMATE/zh': '408a5ce6e6661fead90b9a33ed166a58', 'TG_MACRO_ESTIMATE/ru': '627ff2055eba154bac68009fb246fcd0',
    'TG_MACRO_PREV/en': '5d34eddc635cec6a648025cc8c57f8fa', 'TG_MACRO_PREV/ko': '8cd0e939d4f554bd7a1e36ddf02583bc', 'TG_MACRO_PREV/zh': '86c230fdfd432df34d4870b2a3fa14bc', 'TG_MACRO_PREV/ru': 'b7faa523085447796caf6091f2debd9f',
    'TG_MACRO_HIGH_IMPACT/en': 'ef79545e2fb96d134dfdaabd3508821b', 'TG_MACRO_HIGH_IMPACT/ko': '3a89f0da3cc869a8bd18461c482a9105', 'TG_MACRO_HIGH_IMPACT/zh': '1ab3c56334fbed6a6f302af16cc1d33d', 'TG_MACRO_HIGH_IMPACT/ru': 'ca3cda103cb13f5ad0b7e704e11e2566',
  };
  const iProd = sql.indexOf('insert into lhq_labels'), iDev = sql.indexOf('insert into lhq_dev_labels');
  assert.ok(iProd > 0 && iDev > iProd, 'one PROD insert (lhq_labels) then one DEV insert (lhq_dev_labels)');
  assert.equal(sql.match(/insert into lhq_labels/g)?.length, 1); assert.equal(sql.match(/insert into lhq_dev_labels/g)?.length, 1);
  const rowRe = /\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g;
  const rows = (txt: string) => [...txt.matchAll(rowRe)].map((m) => [m[1], m[2], m[3].replace(/''/g, "'")] as [string, string, string]);
  const prod = rows(sql.slice(iProd, iDev)), dev = rows(sql.slice(iDev));
  assert.deepEqual(prod, dev, 'the PROD and DEV blocks differ');
  assert.deepEqual(prod.map((r) => `${r[0]}/${r[1]}`).sort(), KEYS.flatMap((k) => LOC.map((l) => `${k}/${l}`)).sort(), 'the key and language set');
  for (const block of [sql.slice(iProd, iDev), sql.slice(iDev)].map((b) => b.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n'))) assert.match(block.trimEnd(), /on conflict \(key, locale\) do update set value = excluded\.value, updated_at = now\(\);$/);
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').replace(rowRe, '(row)');
  assert.deepEqual([...code.matchAll(/\b(insert|update|delete|drop|alter|truncate|create|grant|revoke)\b/gi)].map((m) => m[1].toLowerCase()), ['insert', 'update', 'insert', 'update']);
  const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const bad: string[] = [];
  const ph = (x: string) => [...x.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join(',');
  for (const [k, l, v] of prod) {
    if (createHash('md5').update(v, 'utf8').digest('hex') !== MD5[`${k}/${l}`]) bad.push(`${k}/${l}: md5 differs from the reviewed value`);
    if (l === 'en' && v !== EN[k]) bad.push(`${k}/en differs from lib/labelDefaults.en.json`);
    const en = prod.find((r) => r[0] === k && r[1] === 'en')![2];
    if (l !== 'en' && v === en) bad.push(`${k}/${l}: the English text`);
    if (ph(v) !== ph(en)) bad.push(`${k}/${l}: placeholders differ`);
  }
  assert.deepEqual(bad, []);
});

/* ───────────── A5 ───────────── */
test('A5. the dedup is saved after the send, so a restart right after a send does not repeat it', () => {
  const flush = ROUTE.indexOf('await beforeDeadline(flushSignals(');   /* ROW 354: the flush runs against the pass's deadline */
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
