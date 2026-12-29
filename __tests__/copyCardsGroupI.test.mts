/* QA, group I (copy and cards). Stub tests; nothing is rendered, nothing is sent.
 *   I1  whale totals name the minutes they cover until a full hour exists (source shape: a rendered feed needs a browser)
 *   I2  the whales text on /alerts matches the thresholds in the alert route, in en, ko, zh and ru: the amounts in each text are compared with the amounts in the code
 *   I3  a falling coin with falling open interest never reads "Selling into strength" (the dashboard sidebar's signal line is run; the old exact-text pin in copyBatch2NoForecast.test.mts is relaxed for this key)
 *   I4  the Market Read says "all score high" only when all of them do (30 + 15 + 25 + 8 must not); the real computeMarketRead runs on a fixed clock
 *   I5  the on-chain card draws no bar, note or number for a metric that is missing (source shape)
 *   I6  a saved macro figure shows its age once it is older than 10 minutes, also on a page left open (the mount step is run; the fetch step is pinned by shape)
 * NOT unit-testable (needs a browser): I1, I5 and the age text of I6 as drawn on screen; the pinned shapes say what must be in the source, and a different but correct way to do it needs its line adjusted. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { computeMarketRead } from '../lib/marketRead.ts';
import { defaultStore, type CoinData, type MarketStore } from '../lib/marketStore.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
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
function scopeOf(stubs: Record<string, unknown>, calls?: { name: string; args: unknown[] }[]) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => {
      if (typeof k === 'symbol') return undefined;
      if (k in t) return t[k];
      if (/^set[A-Z]/.test(k)) return (...args: unknown[]) => { calls?.push({ name: k, args }); };
      return () => { throw new Error(`unexpected dependency ${k}`); };
    },
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

/* ───────────── I1 ───────────── */
test('I1. the whale totals name the minutes they cover until a full hour has been read', () => {
  const src = read('components/WhaleTradesFeed.tsx');
  const labelCalls = [...src.matchAll(/t\('(WHALE_TRADES_FEED_STAT_(?:BUYS|SELLS))'(,[^)]*)?\)/g)];
  assert.ok(labelCalls.length >= 2, 'CONTROL: the buys and sells labels were not found');
  const withVars = labelCalls.some((m) => m[2]);
  const partialKeys = [...new Set([...src.matchAll(/'(WHALE_TRADES_FEED_STAT_\w+)'/g)].map((m) => m[1]))].filter((k) => !/_(BUYS|SELLS|NET_FLOW)$/.test(k) && /(MIN|PARTIAL|SINCE|COVER)/.test(k));
  assert.ok(withVars || partialKeys.length > 0, 'the totals are always labelled "last hour" (' + EN.WHALE_TRADES_FEED_STAT_BUYS + '), also in the first minutes after the page opens');
  const keys = withVars ? ['WHALE_TRADES_FEED_STAT_BUYS', 'WHALE_TRADES_FEED_STAT_SELLS'] : partialKeys;
  assert.ok(keys.some((k) => /\{(n|min|mins|minutes)\}/.test(EN[k] ?? '')), `no label for the partial period carries the number of minutes (${keys.join(', ')})`);
});

/* ───────────── I2 ───────────── */
const UNIT: [RegExp, number][] = [[/^млн/, 1e6], [/^тыс/, 1e3], [/^万/, 1e4], [/^만/, 1e4], [/^[Mm]/, 1e6], [/^[Kk]/, 1e3]];
function amounts(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*(млн|тыс|万|만|[MmKk])?/g)) {
    const n = Number(m[1].replace(',', '.')); const unit = m[2] ? UNIT.find(([re]) => re.test(m[2]!))![1] : 1;
    out.push(n * unit);
  }
  return out.filter((v) => v >= 1e5);
}
function latestRow(key: string, locale: string): string | undefined {
  let found: string | undefined;
  for (const f of readdirSync(new URL('../supabase/migrations/', import.meta.url)).sort()) {
    if (!f.endsWith('.sql')) continue;
    const sql = read(`supabase/migrations/${f}`); const dev = sql.search(/insert into lhq_dev_labels/i); const prod = dev > 0 ? sql.slice(0, dev) : sql;
    for (const m of prod.matchAll(new RegExp(`\\('${key}','${locale}','((?:[^']|'')*)'\\)`, 'g'))) found = m[1].replace(/''/g, "'");
  }
  return found;
}
test('I2. the whales text on /alerts names the thresholds the alert route uses, in en, ko, zh and ru', () => {
  const route = read('app/api/telegram/alert/route.ts');
  const table = cut(route, /const WHALE_THRESHOLD: Record<string, number> = \{/);
  const code = new Map([...table.matchAll(/\b([a-z0-9]+):\s*(\d[\d_]*)/g)].map((m) => [m[1], Number(m[2].replace(/_/g, ''))] as [string, number]));
  assert.ok(code.size > 30 && code.get('btc') === 5_000_000, `CONTROL: the threshold table was not read (${code.size} coins)`);
  const distinct = [...new Set(code.values())].sort((a, b) => a - b);
  const texts: Record<string, string | undefined> = { en: EN.ALERTS_WHALES_DESC2, ko: latestRow('ALERTS_WHALES_DESC2', 'ko'), zh: latestRow('ALERTS_WHALES_DESC2', 'zh'), ru: latestRow('ALERTS_WHALES_DESC2', 'ru') };
  const problems: string[] = [];
  for (const [loc, text] of Object.entries(texts)) {
    if (!text) { problems.push(`${loc}: no text`); continue; }
    const said = [...new Set(amounts(text))];
    for (const v of distinct) if (!said.includes(v)) problems.push(`${loc}: the route uses ${v} but the text does not say it (${said.join(', ')})`);
    for (const v of said) if (!distinct.includes(v)) problems.push(`${loc}: the text says ${v}, which no coin uses`);
  }
  const pairs = [...EN.ALERTS_WHALES_DESC2.matchAll(/\$(\d+(?:\.\d+)?)([KM]) for ((?:[A-Z]{2,5})(?: and [A-Z]{2,5})?)/g)];
  for (const m of pairs) for (const c of m[3].split(' and ')) { const said = Number(m[1]) * (m[2] === 'M' ? 1e6 : 1e3); if (code.get(c.toLowerCase()) !== said) problems.push(`en: ${c} is ${said} in the text and ${code.get(c.toLowerCase())} in the route`); }
  assert.deepEqual(problems, []);
});

/* ───────────── I3 ───────────── */
test('I3. a falling coin with falling open interest never reads "Selling into strength"', () => {
  const src = read('components/DashboardTerminal.tsx');
  const from = src.indexOf('let sig: { text: string; col: string; title?: string } | null = null;'), to = src.indexOf('const barCol', from);
  assert.ok(from > 0 && to > from, 'CONTROL: the signal block was not found');
  const block = strip(src.slice(from, to));
  const line = (d: Record<string, unknown>) => run<{ text: string } | null>(`${block}\nreturn sig;`, scopeOf({ d, t: (k: string) => EN[k] ?? k, fmtSignedPct: (n: number) => String(n), patternWord: (_t: unknown, p: string) => p, fundingBandOf: () => 'neutral' }))?.text ?? null;
  /* PM's ruling on row 67 (25 Dec, #3614): weak_down is open interest AND price falling over 60 minutes, so it ALWAYS reads "Long exits" (OI_1H_SIGNAL_LONG_EXITS); the 24-hour change decides nothing. The old control (a coin up 3% over 24 hours keeps "Selling into strength") is turned round. */
  const EXITS = EN.OI_1H_SIGNAL_LONG_EXITS;
  assert.equal(EXITS, 'Long exits', 'CONTROL: the label is not the words the ruling names');
  assert.equal(line({ oiTrend: 'weak_down', change: 3 }), EXITS, '(a) a coin UP over 24 hours with open interest falling must read "Long exits"');
  const falling = line({ oiTrend: 'weak_down', change: -3 });
  assert.equal(falling, EXITS, `a coin down over 24 hours with open interest falling must read "Long exits" (it reads "${falling}")`);
  assert.ok(!/strength/i.test(falling ?? ''), `the line for a falling coin is "${falling}"`);
});

/* ───────────── I4 ───────────── */
const RealDate = Date;
function at<T>(iso: string, fn: () => T): T {
  const t0 = RealDate.parse(iso);
  (globalThis as { Date: unknown }).Date = class extends RealDate { constructor(...a: unknown[]) { if (a.length === 0) super(t0); else super(...(a as [number])); } static now() { return t0; } };
  try { return fn(); } finally { (globalThis as { Date: unknown }).Date = RealDate; }
}
const coin = (o: Partial<CoinData> = {}): CoinData => ({ price: 100, change: 0, high: 100, low: 100, fundingRate: null, oi: null, vol24: null, volRatio: null, longRatio: null, shortRatio: null, ...o } as CoinData);
const store = (fng: number | null, c: CoinData): MarketStore => ({ ...defaultStore, selectedCoin: 'btc', fng, coins: { btc: c } } as MarketStore);
const ALL_HIGH = 'Time of week, Fear & Greed and funding all score high.';
test('I4. "all score high" is said only when all of them do', () => {
  const GOD_TIER_SUNDAY = '2026-10-04T16:00:00Z';
  const all = at(GOD_TIER_SUNDAY, () => computeMarketRead(store(10, coin({ fundingRate: -0.0005 }))));
  assert.equal(all.score, 30 + 15 + 25 + 30, 'CONTROL: the clock or the inputs are not the ones described');
  assert.equal(all.sub, ALL_HIGH, 'CONTROL: all three high keeps the sentence');
  const lowFunding = at(GOD_TIER_SUNDAY, () => computeMarketRead(store(10, coin({ fundingRate: 0 }))));
  assert.equal(lowFunding.score, 30 + 15 + 25 + 8, 'CONTROL: 30 + 15 + 25 + 8');
  assert.notEqual(lowFunding.sub, ALL_HIGH, 'funding scored 8 of 30 and the read still says all of them score high');
});

/* ───────────── I5 ───────────── */
test('I5. the on-chain card draws no bar, note or number for a missing metric', () => {
  const src = read('components/OnChainScore.tsx');
  const problems: string[] = [];
  const bars = ['valuation_score', 'activity_score', 'capital_flow_score', 'whale_score'];
  const barFn = cut(src, /function ScoreBar\(/);
  const barSelfGuards = /value\s*(==|===)\s*null|value\s*==\s*undefined|typeof value !== 'number'|Number\.isFinite\(value\)/.test(barFn);
  for (const k of bars) { const line = src.split('\n').find((l) => l.includes(`<ScoreBar value={data.${k}}`)) ?? ''; if (!line) problems.push(`${k}: the bar line was not found`); else if (!barSelfGuards && !new RegExp(`data\\.${k}\\s*(!=|!==)\\s*null|data\\.${k} !== undefined|data\\.${k}\\s*&&`).test(line)) problems.push(`${k}: a bar is drawn when the score is null`); }
  if (!/composite_score\s*(!=|!==)\s*null|composite_score == null|composite_score === null|typeof data\.composite_score === 'number'/.test(src)) problems.push('composite_score: no guard for a missing composite (it draws an empty number over "/ 100")');
  if (!/exchange_flow\s*(!=|!==)\s*null|exchange_flow &&|data\.exchange_flow\)|exchange_flow == null/.test(src)) problems.push('exchange_flow: the flow line and its note are drawn when the flow is missing');
  for (const k of bars) if (!new RegExp(`${k}:\\s*number\\s*\\|\\s*null`).test(src)) problems.push(`${k}: the type says number, the server sends null`);
  assert.deepEqual(problems, []);
});

/* ───────────── I6 ───────────── */
test('I6a. a saved macro figure kept in the browser carries its age, however recent it is', () => {
  const src = read('components/GlobalMacroContext.tsx');
  const eff = cut(src, /useEffect\(\(\) => \{(?=\n    \/\* Gated on user)/);
  const body = strip(`function mount() {${eff.slice(eff.indexOf('{') + 1, -1)}}`);
  const now = Date.now(); const ts = now - 30 * 60_000;
  const calls: { name: string; args: unknown[] }[] = [];
  const stubs = { authLoading: false, user: { id: 'u1' }, entitlementsLoading: false, entitlementStatus: 'entitled', planWasPro: () => true, startedForRef: { current: null }, locale: 'en', readCache: () => ({ ts, data: { signal: 'x' } }), CACHE_TTL: 2 * 3600_000, PARTIAL_CACHE_TTL: 15 * 60_000, isComplete: () => true, fetchData() {} };
  run<() => void>(`${body}\nreturn mount;`, scopeOf(stubs, calls))();
  const kept = calls.filter((c) => c.name !== 'setState' && c.args.includes(ts));
  assert.ok(calls.some((c) => c.name === 'setState'), 'CONTROL: the saved copy was not put on screen');
  assert.ok(kept.length > 0, `a copy saved 30 minutes ago is shown with no age (calls: ${calls.map((c) => `${c.name}(${String(c.args[0]).slice(0, 12)})`).join(', ')})`);
});
test('I6b. a figure just read stays dated, so the age appears when the page is left open', () => {
  const src = read('components/GlobalMacroContext.tsx');
  const from = src.indexOf('setState(data);', src.indexOf('goldOilRatio: json.goldOilRatio')), to = src.indexOf('} catch {', from);
  assert.ok(from > 0 && to > from, 'CONTROL: the success step of the read was not found');
  assert.match(src, /const now = useNow\(60_000\);/, 'CONTROL: the page clock ticks every minute');
  assert.match(src, /now - staleTs > SHOW_AGE_AFTER_MS/, 'CONTROL: the age is shown once it is older than the limit');
  assert.match(src.slice(from, to), /set(?!State\b)[A-Z]\w*\((?:Date\.now\(\)|ts|now)\)/, 'after a successful read the age marker is cleared (setStaleTs(null)) instead of dated, so it never appears on a page left open');
});
