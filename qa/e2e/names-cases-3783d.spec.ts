import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { textRecorderInit } from './_textRecorder';

/* ROWS 344 AND 341, THE CUSTOMER'S CASES (PM, 1 Jan, notes names-cases-341-344.md; the series are the PM's, checked against lib/strategies/emaStack.ts of ee8b9296e):
 *   N4 (row 344) BTC 4h, the EMA stack picked, a live call on the last closed candle and an opposite mark 3 or 6 candles back, four series (mirror(series(1568)) is the case seen on live: Buy live, Sell 3 candles back), each at 390 x 844, 768 x 1024 and 1440 x 900: no line name (EMA 9, 20, 50, 100, MA 200) lies on a Buy or Sell word.
 *   N5 (row 341) series(1) cut at 750 plus 250 built candles that climb and then fall (EMA 100 and MA 200 end under the visible prices at 390 px), and its mirror (both above): at 390 x 844, 1h: the five names do not overlap AND the ORDER at the edge is right: the name nearer the price stands nearer the price (lower edge: EMA 100 above MA 200; upper edge, mirror: EMA 100 below MA 200).
 * A cell with no mark word (N4) or fewer than five names is RED as "case not reached". The chart's first view, no panning. Every cell prints its names and words with their boxes and saves a picture into qa/pictures. Dispatch-only. Run on the release build and on the draft's head: red on one and green on the other is the fix. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const WORDS = new Set([EN.CHART_EMA_MARK_BUY, EN.CHART_EMA_MARK_SELL]);
type C = { open: number; high: number; low: number; close: number; volume: number };
function series(seed: number): C[] {
  let a = seed * 2654435761 >>> 0; const rnd = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out: C[] = []; let p = 60000, left = 0, drift = 0;
  for (let i = 0; i < 1000; i++) {
    if (left <= 0) { left = 25 + Math.floor(rnd() * 36); const r = rnd(); drift = r < 0.35 ? 35 : r < 0.7 ? -35 : 0; }
    left--; const o = p, c = o + drift + (rnd() - 0.5) * 140; p = c;
    out.push({ open: o, high: Math.max(o, c) + rnd() * 40, low: Math.min(o, c) - rnd() * 40, close: c, volume: 1000 });
  }
  return out;
}
const mirror = (c: C[]): C[] => c.map((x) => ({ ...x, open: 120000 - x.open, close: 120000 - x.close, high: 120000 - x.low, low: 120000 - x.high }));
function edgeSeries(): C[] {
  const base = series(1).slice(0, 750); let p = base[base.length - 1].close; const out = [...base];
  for (let i = 0; i < 250; i++) { const open = p; const close = open + 40 + ((i * 7919) % 13 - 6) * 6; out.push({ open, close, high: Math.max(open, close) + 20, low: Math.min(open, close) - 20, volume: 1000 }); p = close; }
  return out;
}
async function install(page: Page, cs: C[], tfMs: number, intervals: string[]) {
  const n = cs.length; const lastOpen = Math.floor(Date.now() / tfMs) * tfMs - tfMs; const lastClose = String(cs[n - 1].close);
  const rows = cs.map((x, i) => [lastOpen - (n - 1 - i) * tfMs, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), lastOpen - (n - 1 - i) * tfMs + tfMs - 1] as const);
  await installSyntheticSocket(page, { priceOverride: (s) => (s === 'BTCUSDT' ? lastClose : undefined) });
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {
    let subscribed = false;
    ws.onMessage((m) => {
      const text = typeof m === 'string' ? m : m.toString();
      if (/"op":"ping"/.test(text)) { try { ws.send(JSON.stringify({ op: 'pong' })); } catch { /* closed */ } return; }
      const topic = text.match(/"(kline\.[^"]+)"/)?.[1];
      if (subscribed || !/"op":"subscribe"/.test(text) || !topic) return;
      subscribed = true; try { ws.send(JSON.stringify({ op: 'subscribe', success: true })); } catch { /* closed */ }
      const lc = Number(lastClose);
      const emit = () => { const start = Math.floor(Date.now() / tfMs) * tfMs; try { ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{ start, end: start + tfMs - 1, interval: topic.split('.')[1] ?? intervals[0], open: lastClose, close: lastClose, high: String(lc + 8), low: String(lc - 8), volume: '10', turnover: '1000', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    });
  });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !intervals.includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '1000']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
}
type Rec = { text: string; x0: number; x1: number; y0: number; y1: number };
const texts = (page: Page) => page.evaluate(() => [...((window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts?.values() ?? [])]) as Promise<Rec[]>;
const meet = (a: Rec, b: Rec) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 2;
const NAMES = ['EMA 9', 'EMA 20', 'EMA 50', 'EMA 100', 'MA 200'];
const box = (r: Rec) => `${r.text}@${Math.round(r.x0)},${Math.round(r.y0)},${Math.round(r.x1 - r.x0)}x${Math.round(r.y1 - r.y0)}`;
async function cell(browser: Parameters<typeof signedInContext>[0], w: number, h: number, cs: C[], tf: string, tfMs: number, intervals: string[], label: string, judge: (names: Rec[], words: Rec[]) => string[]) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', context: w < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage(); await installPaidAiFence(page); await install(page, cs, tfMs, intervals);
  const problems: string[] = [];
  try {
    await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(12000);
    if (!(await enabledStrategyIds(page)).includes('ema_stack')) problems.push('CASE NOT REACHED: the EMA stack is not offered on btc ' + tf);
    else {
      await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(9000);
      const rec = await texts(page);
      const names = NAMES.map((n) => rec.filter((r) => r.text === n || r.text === n + ' ↓' || r.text === n + ' ↑' || r.text.startsWith(n + ' ') && /^[^A-Za-z0-9]+$/.test(r.text.slice(n.length + 1))).slice(-1)[0]).filter(Boolean) as Rec[]   /* a name pinned at the chart's edge carries an arrow ("EMA 100 ↓"); the record keeps the text as drawn */, words = rec.filter((r) => WORDS.has(r.text));
      console.log(`[CASES] ${label} ${w}x${h}: ${names.length} names [${names.map(box).join(' | ')}]; ${words.length} mark words [${words.map(box).join(' | ')}]`);
      problems.push(...judge(names, words));
      const p = `${DIR}/cases-${label}-${w}.png`; await page.screenshot({ path: p }); console.log(`[CASES] ${label} ${w}x${h}: picture ${p}; problems: ${problems.length ? problems.join(' || ') : 'none'}`);
    }
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
}
const H4 = 14_400_000, I4 = ['240', '4h'], H1 = 3_600_000, I1 = ['60', '1h'];
const CASES_344: Array<[string, () => C[]]> = [['m1568-buy-sell3', () => mirror(series(1568))], ['s1568-sell-buy3', () => series(1568)], ['m55-buy-sell6', () => mirror(series(55))], ['s55-sell-buy6', () => series(55)]];
for (const [label, mk] of CASES_344) for (const [w, h] of [[390, 844], [768, 1024], [1440, 900]] as const) test(`N4 (344) ${label} ${w}: no line name lies on a Buy or Sell word (btc 4h)`, async ({ browser }) => {
  await cell(browser, w, h, mk(), '4h', H4, I4, label, (names, words) => {
    const bad: string[] = [];
    if (names.length < 5) bad.push(`CASE NOT REACHED: ${names.length} of 5 line names are drawn`);
    if (words.length < 1) bad.push('CASE NOT REACHED: no Buy or Sell word is drawn');
    for (const n of names) for (const m of words) if (meet(n, m)) bad.push(`name ${box(n)} lies on the mark word ${box(m)}`);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (meet(names[i], names[j])) bad.push(`name ${box(names[i])} lies on the name ${box(names[j])}`);
    return bad;
  });
});
for (const [label, mk, lower] of [['edge-low', edgeSeries, true], ['edge-high', () => mirror(edgeSeries()), false]] as Array<[string, () => C[], boolean]>) test(`N5 (341) ${label} 390 1h: the five names do not overlap and the name nearer the price is nearer the price`, async ({ browser }) => {
  await cell(browser, 390, 844, mk(), '1h', H1, I1, label, (names) => {
    const bad: string[] = [];
    if (names.length < 5) bad.push(`CASE NOT REACHED: ${names.length} of 5 line names are drawn`);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (meet(names[i], names[j])) bad.push(`name ${box(names[i])} lies on the name ${box(names[j])}`);
    const e100 = names.find((n) => n.text.startsWith('EMA 100')), m200 = names.find((n) => n.text.startsWith('MA 200'));
    if (e100 && m200) { const ok = lower ? e100.y0 < m200.y0 : e100.y0 > m200.y0; if (!ok) bad.push(`ORDER: at the ${lower ? 'lower' : 'upper'} edge EMA 100 stands ${lower ? 'below' : 'above'} MA 200 (EMA 100 y ${Math.round(e100.y0)}, MA 200 y ${Math.round(m200.y0)}): the name nearer the price is not nearer the price`); }
    return bad;
  });
});
