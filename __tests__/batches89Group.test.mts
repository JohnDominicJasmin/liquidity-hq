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
test('P1. a live liquidation event and the same stored row with a different time are counted once', () => {
  const LIQ = read('components/LiqFeed.tsx');
  const body = strip(`const mergeStored = ${cut(LIQ, /\(data: StoredRow\[\], perCoin: boolean\) => \{/)};`);
  const live = { id: 1, symbol: 'BTCUSDT', coin: 'BTC', side: 'LONG', usd: 250_000, price: 64_000, ts: 1_900_000_000_000, source: 'BN' };
  const st = { historyRef: { current: [live] as unknown[] }, idCounter: 100 };
  const merge = run<(rows: unknown[], perCoin: boolean) => void>(`${body}\nreturn mergeStored;`, scopeOf({
    historyRef: st.historyRef, coinVenuesRef: { current: true }, setHistOnly() {}, onHistoryVenues: undefined, storedPerToken: (r: { price: number }) => r.price, rebuild() {}, HISTORY_MAX: 1000,
    get idCounter() { return st.idCounter; }, set idCounter(v: number) { st.idCounter = v; },
  }));
  /* the stored row of the same event: the server stamped it a couple of seconds after the browser saw it */
  merge([{ coin: 'BTC', side: 'LONG', usd: 250_000, price: 64_000, ts: live.ts + 2_300, source: 'BN' }], false);
  assert.equal(st.historyRef.current.length, 1, `the same event is in the history ${st.historyRef.current.length} times (the duplicate check compares the exact time)`);
  merge([{ coin: 'BTC', side: 'LONG', usd: 90_000, price: 64_100, ts: live.ts + 10_000, source: 'BN' }], false);
  assert.equal(st.historyRef.current.length, 2, 'CONTROL: a different event is added');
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
test('P4. the liquidation levels are still drawn after 5 minutes when the chart is opened again from another chart', () => {
  const code = strip(read('lib/useLiqWindow.ts')).replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const slots: { v?: unknown; deps?: unknown[] }[] = []; let idx = 0; const effects: (() => void)[] = [];
  const hooks = {
    useState: (init: unknown) => { const i = idx++; slots[i] ??= { v: init }; return [slots[i].v, (n: unknown) => { slots[i].v = n; }]; },
    useEffect: (fn: () => void) => { idx++; effects.push(fn); },
  };
  const pending = new Promise(() => {});
  const useLiqWindow = new Function('useEffect', 'useState', 'getSupabase', 'T', 'readStored', 'storedCoinNames', 'storedPerToken', 'bucketWindowRows', 'liqWindowPages',
    `${code}\nreturn { useLiqWindow, CACHE };`) as (...a: unknown[]) => { useLiqWindow: (coin: string, days: number) => { buckets: unknown[] | null; loading: boolean }; CACHE: Map<string, unknown> };
  const mod = useLiqWindow(hooks.useEffect, hooks.useState, () => ({ rpc: () => pending }), { liq_buckets: 'liq_buckets' }, () => pending, (c: string) => [c], (r: unknown) => r, () => [], () => 1);
  const levels = [{ price: 64_000, longUsd: 1, shortUsd: 0, total: 1 }];
  mod.CACHE.set('btc:7', { at: Date.now() - 6 * 60_000, buckets: levels, partial: false });
  idx = 0; effects.length = 0;
  const out = mod.useLiqWindow('btc', 7);
  assert.ok(out.buckets && out.buckets.length === 1, 'the levels held from 6 minutes ago are not shown while they are read again: the chart draws none until the read lands');
});

/* ───────────── P8 ───────────── */
test('P8. a small coin keeps its levels beside 100 heavier BTC and ETH ones', () => {
  const LIQ = read('components/LiqFeed.tsx');
  const from = LIQ.indexOf('const cWin = history.filter('), to = LIQ.indexOf('setClusters(buckets);', from);
  assert.ok(from > 0 && to > from, 'CONTROL: the cluster block was not found');
  const f = new Function('history', 'now', 'CLUSTER_WIN', 'snapBucket', 'fmtBucket', `${strip(`function f(history: unknown[], now: number): unknown[] { ${LIQ.slice(from, to)} return buckets; }`)}\nreturn f(history, now);`);
  const now = 1_900_000_000_000;
  const ev = (coin: string, price: number, usd: number) => ({ coin, side: 'LONG', usd, price, ts: now - 1000 });
  const history = [...Array.from({ length: 60 }, (_, i) => ev('BTC', 60_000 + i * 100, 5_000_000)), ...Array.from({ length: 60 }, (_, i) => ev('ETH', 3_000 + i * 10, 4_000_000)), ev('SOL', 150, 20_000), ev('SOL', 152, 15_000)];
  const buckets = f(history, now, 3_600_000, (p: number) => p, (p: number) => String(p)) as { coin: string }[];
  assert.ok(buckets.some((b) => b.coin === 'SOL'), `SOL has no level among the ${buckets.length} kept: one top-100 across all coins leaves a small coin empty`);
});

/* ───────────── Q1, S1 ───────────── */
test('Q1. every "resend the confirmation" call on the login page sends the human-check token', () => {
  const src = read(appPath('app/login/page.tsx'));
  const calls = [...src.matchAll(/sb\.auth\.resend\(\{[^\n]*/g)].map((m) => m[0]);
  assert.ok(calls.length >= 2, `CONTROL: ${calls.length} resend calls found`);
  const without = calls.filter((c) => !/captchaToken/.test(c));
  assert.deepEqual(without.map((c) => c.slice(0, 90)), [], `${without.length} of ${calls.length} resend calls carry no captchaToken`);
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
  const said: string[] = [];
  const fn = run<() => Promise<void>>(`${strip(`async function f(): Promise<void> { ${block} }`)}\nreturn f;`, scopeOf({
    text: '/stop', chat: { id: 7 }, T: { user_settings: 'user_settings' }, pageButton: () => ({}), BOT_SAVE_FAILED,
    getSupabaseAdmin: () => ({ from: () => ({ update: () => ({ eq: async () => ({ error: { message: 'db down' } }) }) }) }),
    say: async (t: string) => { said.push(t); },
  }));
  await fn();
  assert.equal(said.length, 1, 'CONTROL: one reply');
  assert.doesNotMatch(said[0], /Disconnected/, `the chat is told "${said[0].slice(0, 40)}..." although the save failed`);
  assert.ok(said[0].includes(BOT_SAVE_FAILED), `the reply is "${said[0].slice(0, 50)}"`);
});
test('S3. a database error on the link-code read is not called an expired link', async () => {
  const start = /const \{ data: row(?:, error: \w+)? \} = await admin\.from\(T\.telegram_link_codes\)/.exec(HOOK)?.index ?? -1;
  const read1 = start < 0 ? '' : HOOK.slice(start, HOOK.indexOf('.maybeSingle();', start) + '.maybeSingle();'.length);
  const ifBlock = cut(HOOK, /if \(!row\?\.user_id\) \{/);
  assert.ok(read1.length > 50 && ifBlock, 'CONTROL: the code read was not found');
  const said: string[] = [];
  const chain = (result: unknown) => new Proxy({}, { get: (_t, k) => (k === 'maybeSingle' ? async () => result : () => chain(result)) });
  const fn = run<() => Promise<void>>(`${strip(`async function f(): Promise<void> { ${read1.replace(/const \{ data: row(?:, error: \w+)? \}/, 'const { data: row, error: readError }')}\n ${ifBlock} }`)}\nreturn f;`, scopeOf({
    admin: { from: () => chain({ data: null, error: { message: 'db down' } }) }, T: { telegram_link_codes: 'x' }, code: 'ABC123', pageButton: () => ({}), BOT_READ_FAILED,
    say: async (t: string) => { said.push(t); },
  }));
  await fn();
  assert.equal(said.length, 1, 'CONTROL: one reply');
  assert.doesNotMatch(said[0], /expired or was already used/, 'a database error was answered "That link has expired or was already used"');
});
