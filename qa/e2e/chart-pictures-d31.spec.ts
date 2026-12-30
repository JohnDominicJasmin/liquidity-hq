/* QA (31 Dec): the owner's chart pictures for CC1-CC7 (#3766), English, dark, 1280 and 390, with REAL exchange candles (public data) answered to the chart's and the page's candle requests, and the browser's clock set just after the last candle shown,
 * so timeframe borders and "last signal" times are right. Run once on the live version (main = before) and once on #3766's head (after); TAG below is the only difference. No signal is made up: the cases are the stored ones Dev named.
 *   CC7  BTC 4h on the real 4h candles (the strategy: EMA stack): name, lines, marks, box; then the same strategy on 1h (candles of Dec 2025): nothing changes there; 1h -> 4h -> 1h switched without a reload, a picture each time
 *   CC1-CC6  the stored cases: EMA stack with a target (ADA 1h) and without (BNB 15m), liquidity sweep (ADA 1h), NY open (ETH 15m), supply/demand (BTC 15m), Bollinger (ADA 15m), VWAP reclaim (ADA 1h), RSI divergence (ADA 1h); each at 12 candles after its signal;
 *        the EMA stack ADA case again 40 candles after (a finished box)
 * Prints what the strategy panel says (name, last signal) next to each picture. A fresh trial account on the runner's local database; no assert. */
import { test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { signedInContext, SUPABASE_URL, openStrategyPanel, pickStrategy } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
const TAG = 'before';
const say = (s: string) => console.log(`[CHARTPICS] ${TAG}: ${s}`);
test.describe.configure({ retries: 0, timeout: 2_400_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const fx = (f: string) => JSON.parse(readFileSync(join(process.cwd(), 'qa/fixtures/chart', f), 'utf8'));
type Row = [number, number, number, number, number, number];
const CASES = fx('cases.json') as Record<string, { sym: string; tf: string; signal: string; rows: Row[] }>;
const REAL4H = fx('btc-4h-real.json') as Row[];
const BTC1H = fx('btc-1h-dev.json') as Row[];   /* real BTC 1h candles that end 2 Jan 2026: the only real 1h set there is; the 1h look of the 4h case shows an OLD market (the label says so) */
const MS: Record<string, number> = { '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '2h': 72e5, '4h': 144e5, '1d': 864e5, '1w': 6048e5 };
async function account(): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-chart-${stamp}@example.test`; const password = `Chart-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string }; if (!r.ok || !j.id) throw new Error(`account ${r.status}`);
  await new Promise((res) => setTimeout(res, 1500)); psql(`insert into ${P}user_onboarding (user_id, profile_complete, tour_seen) values ('${j.id}', true, true) on conflict (user_id) do update set profile_complete = true, tour_seen = true`);
  psql(`update ${P}user_subscriptions set role = 'pro', trial_ends_at = null, current_period_end = now() + interval '365 days', billing_provider = 'whop' where user_id = '${j.id}'`);   /* a paid account: no trial bar, no locked coins or strategies */
  return { id: j.id, email, password };
}
/** answers the chart's candle requests: the dataset of the picked coin/interval, rows up to the clock only (the last row is the candle that just closed) */
const seenReq = new Set<string>();
/* Both spellings of an interval: Binance says 4h, Bybit says 240 (60, 15, D). An interval nobody maps is an ERROR (it fails the test at the end), never a default. */
const IV: Record<string, string> = { '1': '1m', '3': '3m', '5': '5m', '15': '15m', '30': '30m', '60': '1h', '120': '2h', '240': '4h', '360': '6h', '720': '12h', D: '1d', W: '1w', '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '12h': '12h', '1d': '1d', '1w': '1w' };
const badIntervals: string[] = [];
const ivOf = (raw: string): string | null => { const v = IV[raw]; if (!v || !MS[v]) { badIntervals.push(raw); say(`UNKNOWN interval "${raw}"`); return null; } return v; };
type Feed = { rowsFor: (interval: string) => Row[] | null; nowMs: () => number; symbol: string; price: number };
const closedRows = (f: Feed, iv: string) => { const r = f.rowsFor(iv); return r ? r.filter((x) => x[0] + MS[iv] <= f.nowMs()) : null; };
/** answers the chart's candle requests with the dataset of the picked coin/interval (rows up to the clock only); an interval we hold no data for goes to the runner's own stand-in (not part of any picture) */
async function candles(page: Page, f: Feed) {
  await page.route('**/api/market/klines**', (r) => {
    const q = new URL(r.request().url()).searchParams; const raw = q.get('interval') ?? ''; const source = q.get('source') ?? 'binance'; const symbol = q.get('symbol') ?? 'BTCUSDT'; const limit = Number(q.get('limit') ?? 500);
    const iv = ivOf(raw); if (!iv) return r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"qa: unknown interval"}' });
    const rows0 = closedRows(f, iv); const key = `${source}/${symbol}/${raw}=${iv}`;
    if (!rows0) { if (!seenReq.has(key)) { seenReq.add(key); say(`klines ${key}: no dataset, left to the runner stand-in`); } return r.fallback(); }
    const start = Number(q.get('startTime') ?? q.get('start') ?? 0); const end = Number(q.get('endTime') ?? q.get('end') ?? 0);
    let rows = rows0.filter((x) => (!start || x[0] >= start) && (!end || x[0] <= end)); rows = rows.slice(-limit);
    if (!seenReq.has(key)) { seenReq.add(key); say(`klines ${key} limit ${limit}: serving ${rows.length} rows, last ${rows.length ? new Date(rows[rows.length - 1][0]).toISOString() : 'none'}, clock ${new Date(f.nowMs()).toISOString()}`); }
    const ms = MS[iv];
    if (source === 'bybit') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: rows.slice().reverse().map((x) => [String(x[0]), String(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), '0']) } }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows.map((x) => [x[0], String(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), x[0] + ms - 1, '0', 0, '0', '0', '0'])) });
  });
}
/** the exchange sockets: answered here with the dataset's newest closed candle again every 2 s, so the live price is the fixture's last close and the feed stays fresh (no "Delayed", no frozen chart); other exchange sockets stay open and silent */
async function sockets(page: Page, f: Feed) {
  await page.routeWebSocket(/(binance|bybit|bytick)\./, (ws) => {
    const topics: Array<{ sym: string; raw: string; kind: 'bn' | 'by' }> = []; const m = /\/ws\/([a-z0-9]+)@kline_(\w+)/.exec(ws.url()); if (m) topics.push({ sym: m[1].toUpperCase(), raw: m[2], kind: 'bn' });
    ws.onMessage((msg) => { try { const j = JSON.parse(String(msg)) as { op?: string; args?: string[] }; if (j.op === 'subscribe') for (const a of j.args ?? []) { const mm = /^kline\.(\w+)\.(\w+)$/.exec(a); if (mm) topics.push({ sym: mm[2], raw: mm[1], kind: 'by' }); } if (j.op === 'ping') ws.send(JSON.stringify({ op: 'pong' })); } catch { /* not json */ } });
    const send = () => { for (const t of topics) { const iv = IV[t.raw]; if (!iv) continue; const last = closedRows(f, iv)?.slice(-1)[0]; if (!last) continue; const now = f.nowMs(); const ms = MS[iv]; const [o, h, l, c, v] = last.slice(1).map(String);
      ws.send(JSON.stringify(t.kind === 'bn' ? { e: 'kline', E: now, s: t.sym, k: { t: last[0], T: last[0] + ms - 1, s: t.sym, i: t.raw, f: 0, L: 0, o, c, h, l, v, n: 1, x: true, q: '0', V: '0', Q: '0', B: '0' } } : { topic: `kline.${t.raw}.${t.sym}`, type: 'snapshot', ts: now, data: [{ start: last[0], end: last[0] + ms - 1, interval: t.raw, open: o, close: c, high: h, low: l, volume: v, turnover: '0', confirm: true, timestamp: now }] })); } };
    const market = /\/stream\?streams=/.test(ws.url()) && !/forceOrder/.test(ws.url()); const p = String(f.price);
    const tick = () => { if (market) ws.send(JSON.stringify({ stream: `${f.symbol.toLowerCase()}@ticker`, data: { e: '24hrTicker', s: f.symbol, c: p, P: '0', h: String(f.price * 1.01), l: String(f.price * 0.99), o: p, v: '1', q: '1' } })); };
    const timer = setInterval(() => { send(); tick(); }, 2000); setTimeout(() => { send(); tick(); }, 300); ws.onClose(() => clearInterval(timer));
  });
}
/** the header price and the 24 h rows follow the dataset's last close (the recorded ticker rows are from another year) */
async function tickers(page: Page, symbol: string, price: number) {
  const dir = join(process.cwd(), 'qa/fixtures/proxy');
  await page.route(/\/api\/proxy\?type=binance-24hr/, (r) => { const j = JSON.parse(readFileSync(join(dir, 'proxy-binance-24hr.json'), 'utf8')) as { body: Array<Record<string, string>> }; const rows = j.body.map((x) => (x.symbol === symbol ? { ...x, lastPrice: String(price), openPrice: String(price), prevClosePrice: String(price), highPrice: String(price * 1.01), lowPrice: String(price * 0.99), weightedAvgPrice: String(price), priceChange: '0', priceChangePercent: '0' } : x)); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
  await page.route(/\/api\/proxy\?type=bybit-tickers/, (r) => { const j = JSON.parse(readFileSync(join(dir, 'proxy-bybit-tickers.json'), 'utf8')) as { body: { result: { list: Array<Record<string, string>> } } }; const list = j.body.result.list.map((x) => (x.symbol === symbol ? { ...x, lastPrice: String(price), markPrice: String(price), indexPrice: String(price), prevPrice24h: String(price), prevPrice1h: String(price), price24hPcnt: '0', highPrice24h: String(price * 1.01), lowPrice24h: String(price * 0.99) } : x)); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...j.body, result: { ...j.body.result, list } }) }); });
}
const pic = async (page: Page, ti: TestInfo, name: string, w: number) => { await page.waitForTimeout(900); await ti.attach(`chart-${name}-${w}-${TAG}`, { body: await page.screenshot(), contentType: 'image/png' }); };
const panelFacts = (page: Page) => page.evaluate(() => { const t = (s: string) => (document.querySelector(s) as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim().slice(0, 140) ?? ''; return { strat: t('.arena-strat-active, [data-arena-part="strategy-panel"] h2, [data-arena-part="strategy-panel"]'), head: t('.arena-head') }; });
async function shotCase(browser: import('@playwright/test').Browser, acc: OwnAccount, ti: TestInfo, w: number, name: string, opts: { coin: string; tf: string; strategy: string; rowsFor: (i: string) => Row[] | null; clock: number; extraTf?: string[]; history?: boolean }) {
  const ctx = await signedInContext(browser, { email: acc.email, password: acc.password }, { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark', context: { ...(w < 500 ? { hasTouch: true, isMobile: true } : {}), locale: 'en-US' } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  seenReq.clear(); const page = await ctx.newPage(); page.on('request', (rq) => { const u = rq.url(); if (/binance|bybit|\/api\/proxy|kline/i.test(u) && !/api\/market\/klines/.test(u)) { const k = u.replace(/[?&](limit|startTime|endTime)=[^&]*/g, '').slice(0, 150); if (!seenReq.has(k)) { seenReq.add(k); say(`other candle-ish request: ${k}`); } } }); await page.clock.install({ time: new Date(opts.clock) }); const t0 = Date.now(); const pageNow = () => opts.clock + (Date.now() - t0); const base: Feed = { rowsFor: opts.rowsFor, nowMs: pageNow, symbol: `${opts.coin.toUpperCase()}USDT`, price: 0 }; const last = closedRows({ ...base, nowMs: () => opts.clock }, opts.tf)?.slice(-1)[0]; if (!last) throw new Error(`${name}: no closed candle at the clock`); const feed: Feed = { ...base, price: last[4] }; await candles(page, feed); await sockets(page, feed); await tickers(page, feed.symbol, last[4]); say(`${name}: clock ${new Date(opts.clock).toISOString()}, newest closed candle ${new Date(last[0]).toISOString()}, close ${last[4]}`);
  try {
    await page.goto(`/arena?coin=${opts.coin}&tf=${opts.tf}`, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000);
    await openStrategyPanel(page).catch(() => say(`${name}: panel did not open`)); await pickStrategy(page, opts.strategy).catch((e) => say(`${name}: strategy ${opts.strategy} not picked: ${String(e).slice(0, 80)}`)); await page.waitForTimeout(4000);
    say(`${name} ${w}: ${JSON.stringify(await panelFacts(page))}`); await pic(page, ti, name, w);
    if (opts.history) { await page.locator('button, [role="tab"], a').filter({ hasText: /^History$/ }).first().click({ timeout: 6000 }).catch(() => say(`${name}: no History tab`)); await page.waitForTimeout(1500); const txt = await page.evaluate(() => (document.body.innerText.match(/(Buy|Sell)[^\n]{0,30}(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d+[^\n]{0,20}/g) ?? []).slice(0, 20)); say(`${name} ${w} history: ${JSON.stringify(txt)}`); await pic(page, ti, `${name}-history`, w); }
    for (const tf of opts.extraTf ?? []) { await page.locator('.klc-tf-btn').filter({ hasText: new RegExp(`^${tf}$`) }).first().click({ timeout: 6000 }).catch(() => say(`${name}: no ${tf} chip`)); await page.waitForTimeout(3500); say(`${name} ${w} on ${tf}: ${JSON.stringify(await panelFacts(page))}`); await pic(page, ti, `${name}-on-${tf}`, w); }
  } finally { await ctx.close().catch(() => undefined); }
}
for (const w of [1280, 390]) test(`chart pictures ${w}`, async ({ browser }, ti) => {
  const acc = await account();
  try {
    const t4 = REAL4H[REAL4H.length - 1][0] + MS['4h'] + 5 * 60_000;
    /* CC7: BTC 4h real candles, the EMA stack; then 1h (Dec 2025 candles of the stored case) and back, without a reload */
    await shotCase(browser, acc, ti, w, 'cc7-btc-4h-ema-stack', { coin: 'btc', tf: '4h', strategy: 'ema_stack', rowsFor: (i) => (i === '4h' ? REAL4H : i === '1h' ? BTC1H : null), clock: t4, extraTf: ['1h', '4h'], history: true });
    await shotCase(browser, acc, ti, w, 'cc7-btc-4h-live-right-after-buy-29dec', { coin: 'btc', tf: '4h', strategy: 'ema_stack', rowsFor: (i) => (i === '4h' ? REAL4H : null), clock: Date.UTC(2026, 11, 29, 0, 5) });
    await shotCase(browser, acc, ti, w, 'cc7-btc-4h-one-candle-later', { coin: 'btc', tf: '4h', strategy: 'ema_stack', rowsFor: (i) => (i === '4h' ? REAL4H : null), clock: Date.UTC(2026, 11, 29, 4, 5) });   /* on 1h the candles are the old real ones (end 2 Jan 2026) */
    for (const [id, c] of Object.entries(CASES)) {
      const ms = MS[c.tf]; const sig = Date.parse(c.signal); const strategy = id.startsWith('ema_stack') ? 'ema_stack' : id;
      for (const k of [1, 12]) await shotCase(browser, acc, ti, w, `case-${id}-${k}c`, { coin: c.sym.replace('USDT', '').toLowerCase(), tf: c.tf, strategy, rowsFor: (i) => (i === c.tf ? c.rows : null), clock: sig + k * ms + 5 * 60_000 });
    }
    const c = CASES.ema_stack_target; await shotCase(browser, acc, ti, w, 'case-ema_stack_target-40c', { coin: 'ada', tf: c.tf, strategy: 'ema_stack', rowsFor: (i) => (i === c.tf ? c.rows : null), clock: Date.parse(c.signal) + 40 * MS[c.tf] + 5 * 60_000 });
    if (badIntervals.length) throw new Error(`unknown intervals asked by the page: ${[...new Set(badIntervals)].join(', ')}`);
  } finally { await dropOwnAccount(acc).catch(() => undefined); }
});
