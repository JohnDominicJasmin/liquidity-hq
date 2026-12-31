/* QA (31 Dec): the chart pictures CC1-CC7 again (#3766 new head), in PARTS of about a minute: one test per scene and width. Real exchange candles (public data) answered to the chart's own requests (Binance and Bybit spellings of an
 * interval), the exchange streams answered with the dataset's last close, the header price and the VWAP from the same candles (the VWAP the page shows is read from 121 Bybit 15m candles: those are DERIVED from the scene's own candles,
 * each candle cut into equal 15 minute steps, so the level is the scene's, not a stand-in), the page clock set per scene. A PRO test account on the runner's local database.
 * Per scene it prints (and pictures):
 *   the chart's OWN DRAWING read from the canvas calls (every fillText with its position and size): the marks (Buy/Sell), the box words (Entry, Stop, Target, R:R), the line names (EMA n, MA n), the level labels and S/R tags;
 *   EVERY PAIR of those that overlaps by more than 1 px (both axes), every word past the right edge of the chart, every expected label that is missing. Pass mark: zero pairs between a mark or a box word and any other label.
 * BTC 4h extras: the line names with the EMA ribbon ON and OFF (exactly four expected), on 1h with the ribbon back (no reload), and the frame times of a 5 second drag of the chart. TAG is the only difference between before and after. */
import { test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { signedInContext, SUPABASE_URL, openStrategyPanel, pickStrategy } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
const TAG = 'before' as string;
const say = (s: string) => console.log(`[CCLOOK] ${TAG}: ${s}`);
test.describe.configure({ retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const fx = (f: string) => JSON.parse(readFileSync(join(process.cwd(), 'qa/fixtures/chart', f), 'utf8'));
type Row = [number, number, number, number, number, number];
const CASES = fx('cases2.json') as Record<string, { sym: string; tf: string; signal: string; rows: Row[] }>;
const REAL4H = fx('btc-4h-real.json') as Row[];
const BTC1H = fx('btc-1h-dev.json') as Row[];
const MS: Record<string, number> = { '1M': 2592e6, '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '2h': 72e5, '4h': 144e5, '1d': 864e5, '1w': 6048e5 };
const IV: Record<string, string> = { M: '1M', '1M': '1M', '1': '1m', '3': '3m', '5': '5m', '15': '15m', '30': '30m', '60': '1h', '120': '2h', '240': '4h', '360': '6h', '720': '12h', D: '1d', W: '1w', '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '12h': '12h', '1d': '1d', '1w': '1w' };
const bad: string[] = [];
const ivOf = (raw: string): string | null => { const v = IV[raw]; if (!v || !MS[v]) { bad.push(raw); say(`UNKNOWN interval "${raw}"`); return null; } return v; };
type Feed = { rowsFor: (iv: string) => Row[] | null; nowMs: () => number; symbol: string; price: number; mainIv: string };
/** 15 minute candles cut out of a coarser candle set (equal steps open -> close, the parent's high and low on the middle steps), for the page's VWAP read */
function derive15(rows: Row[], ms: number): Row[] { const n = Math.max(1, Math.round(ms / 9e5)); const out: Row[] = []; for (const r of rows) for (let i = 0; i < n; i++) { const o = r[1] + (r[4] - r[1]) * i / n, c = r[1] + (r[4] - r[1]) * (i + 1) / n; out.push([r[0] + i * 9e5, o, i === Math.floor(n / 2) ? Math.max(r[2], o, c) : Math.max(o, c), i === Math.ceil(n / 2) ? Math.min(r[3], o, c) : Math.min(o, c), c, r[5] / n]); } return out; }
const closedRows = (f: Feed, iv: string): Row[] | null => { const r = f.rowsFor(iv) ?? (iv === '15m' && f.rowsFor(f.mainIv) ? derive15(f.rowsFor(f.mainIv)!, MS[f.mainIv]) : null); return r ? r.filter((x) => x[0] + MS[iv] <= f.nowMs()) : null; };
const seen = new Set<string>();
async function candles(page: Page, f: Feed) {
  await page.route('**/api/market/klines**', (r) => {
    const q = new URL(r.request().url()).searchParams; const raw = q.get('interval') ?? ''; const source = q.get('source') ?? 'binance'; const symbol = q.get('symbol') ?? 'BTCUSDT'; const limit = Number(q.get('limit') ?? 500);
    const iv = ivOf(raw); if (!iv) return r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"qa: unknown interval"}' });
    const rows0 = symbol === f.symbol ? closedRows(f, iv) : null; const key = `${source}/${symbol}/${raw}`;
    if (!rows0) { if (!seen.has(key)) { seen.add(key); say(`klines ${key}: no dataset, left to the runner stand-in`); } return r.fallback(); }
    const start = Number(q.get('startTime') ?? q.get('start') ?? 0), end = Number(q.get('endTime') ?? q.get('end') ?? 0); const rows = rows0.filter((x) => (!start || x[0] >= start) && (!end || x[0] <= end)).slice(-limit); const ms = MS[iv];
    if (!seen.has(key)) { seen.add(key); say(`klines ${key} limit ${limit}: ${rows.length} rows, last ${rows.length ? new Date(rows[rows.length - 1][0]).toISOString() : 'none'}`); }
    if (source === 'bybit') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: rows.slice().reverse().map((x) => [String(x[0]), String(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), '0']) } }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows.map((x) => [x[0], String(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), x[0] + ms - 1, '0', 0, '0', '0', '0'])) });
  });
}
async function sockets(page: Page, f: Feed) {
  await page.routeWebSocket(/(binance|bybit|bytick)\./, (ws) => {
    const topics: Array<{ sym: string; raw: string; kind: 'bn' | 'by' }> = []; const m = /\/ws\/([a-z0-9]+)@kline_(\w+)/.exec(ws.url()); if (m) topics.push({ sym: m[1].toUpperCase(), raw: m[2], kind: 'bn' });
    ws.onMessage((msg) => { try { const j = JSON.parse(String(msg)) as { op?: string; args?: string[] }; if (j.op === 'subscribe') for (const a of j.args ?? []) { const mm = /^kline\.(\w+)\.(\w+)$/.exec(a); if (mm) topics.push({ sym: mm[2], raw: mm[1], kind: 'by' }); } if (j.op === 'ping') ws.send(JSON.stringify({ op: 'pong' })); } catch { /* not json */ } });
    const send = () => { for (const t of topics) { const iv = IV[t.raw]; if (!iv) continue; const last = closedRows(f, iv)?.slice(-1)[0]; if (!last) continue; const now = f.nowMs(), ms = MS[iv]; const [o, h, l, c, v] = last.slice(1).map(String);
      ws.send(JSON.stringify(t.kind === 'bn' ? { e: 'kline', E: now, s: t.sym, k: { t: last[0], T: last[0] + ms - 1, s: t.sym, i: t.raw, f: 0, L: 0, o, c, h, l, v, n: 1, x: true, q: '0', V: '0', Q: '0', B: '0' } } : { topic: `kline.${t.raw}.${t.sym}`, type: 'snapshot', ts: now, data: [{ start: last[0], end: last[0] + ms - 1, interval: t.raw, open: o, close: c, high: h, low: l, volume: v, turnover: '0', confirm: true, timestamp: now }] })); } };
    const market = /\/stream\?streams=/.test(ws.url()) && !/forceOrder/.test(ws.url()); const p = String(f.price);
    const tick = () => { if (market) ws.send(JSON.stringify({ stream: `${f.symbol.toLowerCase()}@ticker`, data: { e: '24hrTicker', s: f.symbol, c: p, P: '0', h: String(f.price * 1.01), l: String(f.price * 0.99), o: p, v: '1', q: '1' } })); };
    const timer = setInterval(() => { send(); tick(); }, 2000); setTimeout(() => { send(); tick(); }, 300); ws.onClose(() => clearInterval(timer));
  });
}
async function tickers(page: Page, symbol: string, price: number) {
  const dir = join(process.cwd(), 'qa/fixtures/proxy');
  await page.route(/\/api\/proxy\?type=binance-24hr/, (r) => { const j = JSON.parse(readFileSync(join(dir, 'proxy-binance-24hr.json'), 'utf8')) as { body: Array<Record<string, string>> }; const rows = j.body.map((x) => (x.symbol === symbol ? { ...x, lastPrice: String(price), openPrice: String(price), prevClosePrice: String(price), highPrice: String(price * 1.01), lowPrice: String(price * 0.99), weightedAvgPrice: String(price), priceChange: '0', priceChangePercent: '0' } : x)); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
  await page.route(/\/api\/proxy\?type=bybit-tickers/, (r) => { const j = JSON.parse(readFileSync(join(dir, 'proxy-bybit-tickers.json'), 'utf8')) as { body: { result: { list: Array<Record<string, string>> } } }; const list = j.body.result.list.map((x) => (x.symbol === symbol ? { ...x, lastPrice: String(price), markPrice: String(price), indexPrice: String(price), prevPrice24h: String(price), prevPrice1h: String(price), price24hPcnt: '0', highPrice24h: String(price * 1.01), lowPrice24h: String(price * 0.99) } : x)); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...j.body, result: { ...j.body.result, list } }) }); });
}
/** the page's first VWAP, RSI and prices come from ONE server read (/api/market/snapshot), which on the runner holds recorded figures of another year: the scene's coin gets its VWAP worked out from the scene's own candles (the newest 100 derived 15 minute candles, the page's own formula) and its price */
async function snapshot(page: Page, f: Feed, coin: string) {
  await page.route(/\/api\/market\/snapshot/, async (r) => {
    const resp = await r.fetch(); let j: { ticker?: Record<string, Record<string, number>>; klines?: Record<string, Record<string, unknown>> };
    try { j = await resp.json(); } catch { return r.fulfill({ response: resp }); }
    const rows = closedRows(f, '15m')?.slice(-100);
    if (rows && rows.length > 20) { const tp = rows.map((x) => (x[2] + x[3] + x[4]) / 3), vol = rows.reduce((a, x) => a + x[5], 0), vw = rows.reduce((a, x, i) => a + tp[i] * x[5], 0) / (vol || 1); if (j.klines) j.klines[coin] = { ...(j.klines[coin] ?? {}), vwap: vw }; if (j.ticker) j.ticker[coin] = { ...(j.ticker[coin] ?? { vol24: 1e9 }), price: f.price, change: 0, high: f.price * 1.01, low: f.price * 0.99 }; say('snapshot patched for ' + coin + ': vwap ' + vw.toFixed(2) + ', price ' + f.price); }
    return r.fulfill({ response: resp, json: j });
  });
}
async function account(): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-look-${stamp}@example.test`; const password = `Look-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string }; if (!r.ok || !j.id) throw new Error(`account ${r.status}`);
  await new Promise((res) => setTimeout(res, 1500)); psql(`insert into ${P}user_onboarding (user_id, profile_complete, tour_seen) values ('${j.id}', true, true) on conflict (user_id) do update set profile_complete = true, tour_seen = true`);
  psql(`update ${P}user_subscriptions set role = 'pro', trial_ends_at = null, current_period_end = now() + interval '365 days', billing_provider = 'whop' where user_id = '${j.id}'`);
  return { id: j.id, email, password };
}
/** records every fillText of every canvas (position, size) so the chart's own drawing can be read; a full clearRect starts a new frame */
const CAPTURE = () => {
  const w = window as unknown as { __qa: Map<HTMLCanvasElement, { cur: unknown[]; last: unknown[] }> }; w.__qa = new Map();
  const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const st = (c: CanvasRenderingContext2D) => { let s = w.__qa.get(c.canvas); if (!s) { s = { cur: [], last: [] }; w.__qa.set(c.canvas, s); } return s; };
  const oc = proto.clearRect; proto.clearRect = function (this: CanvasRenderingContext2D, ...a: unknown[]) { const s = st(this); if ((a[2] as number) >= this.canvas.width * 0.9 && (a[3] as number) >= this.canvas.height * 0.9) { if (s.cur.length) s.last = s.cur; s.cur = []; } return oc.apply(this, a); };
  for (const fn of ['fillText', 'strokeText']) { const o = proto[fn]; proto[fn] = function (this: CanvasRenderingContext2D, ...a: unknown[]) { try { const s = st(this); const m = this.measureText(String(a[0])); const t = this.getTransform(); const fs = parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? '12'); s.cur.push({ t: String(a[0]), x: t.a * (a[1] as number) + t.e, y: t.d * (a[2] as number) + t.f, w: m.width * t.a, h: fs * t.d, al: this.textAlign, bl: this.textBaseline, cw: this.canvas.width / (t.a || 1), cls: this.canvas.className }); } catch { /* never break the page */ } return o.apply(this, a); }; }
};
type Txt = { t: string; x: number; y: number; w: number; h: number; al: string; bl: string; cw: number };
const readDrawing = (page: Page) => page.evaluate(() => { const w = window as unknown as { __qa?: Map<HTMLCanvasElement, { cur: unknown[]; last: unknown[] }> }; const out: Array<{ canvas: number; cssW: number; items: unknown[] }> = []; let i = 0; for (const [c, s] of w.__qa ?? []) { const items = s.cur.length ? s.cur : s.last; out.push({ canvas: i++, cssW: c.getBoundingClientRect().width, items }); } return out; });
const box = (a: Txt) => { const x0 = a.al === 'right' || a.al === 'end' ? a.x - a.w : a.al === 'center' ? a.x - a.w / 2 : a.x; const y0 = a.bl === 'middle' ? a.y - a.h / 2 : a.bl === 'top' || a.bl === 'hanging' ? a.y : a.bl === 'bottom' ? a.y - a.h : a.y - a.h * 0.8; return { x0, x1: x0 + a.w, y0, y1: y0 + a.h }; };
const kind = (t: string) => (/^(Buy|Sell)$/.test(t) ? 'mark' : /^(Entry|Stop|Target|R:R)/.test(t) ? 'box' : /^(EMA|MA) ?\d+/.test(t) ? 'name' : /^[RS] \$?[\d.,]+$/.test(t) ? 'sr' : /^(Wrong if|Break level|Swept low|Swept high|Supply|Demand|Zone)/.test(t) ? 'level' : 'other');
async function analyse(page: Page, name: string, w: number, expect: string[]) {
  const drawing = await readDrawing(page); const all: Array<Txt & { k: string }> = []; const widths: number[] = [];
  for (const c of drawing) for (const it of c.items as Txt[]) { if (kind(it.t) !== 'other' || /\$|%/.test(it.t)) all.push({ ...it, k: kind(it.t) }); widths.push(c.cssW); }
  const items = all.filter((a, i) => all.findIndex((b) => b.t === a.t && Math.abs(b.x - a.x) < 0.5 && Math.abs(b.y - a.y) < 0.5) === i);
  const pairs: string[] = []; const strong = (k: string) => k === 'mark' || k === 'box';
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const a = box(items[i]), b = box(items[j]); const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (ox > 1 && oy > 1) pairs.push(`${items[i].k}:"${items[i].t}" x ${items[j].k}:"${items[j].t}" (${ox.toFixed(0)}x${oy.toFixed(0)} px)`); }
  const paneW = Math.max(0, ...drawing.map((c) => c.cssW)); const past = items.filter((a) => box(a).x1 > paneW + 1 || box(a).x0 < -1).map((a) => `"${a.t}" to ${box(a).x1.toFixed(0)} of ${paneW.toFixed(0)}`);
  const texts = items.map((a) => a.t); const missing = expect.filter((e) => !texts.some((t) => t.startsWith(e)));
  const strongPairs = pairs.filter((p) => /^(mark|box):/.test(p) || / x (mark|box):/.test(p));
  say(`${name} ${w}: drawn ${items.length} labels (${['mark', 'box', 'name', 'sr', 'level'].map((k) => `${k} ${items.filter((a) => a.k === k).length}`).join(', ')}); PAIRS over 1 px: ${pairs.length} (mark/box with anything: ${strongPairs.length}) ${JSON.stringify(pairs)}; PAST THE RIGHT EDGE: ${JSON.stringify(past)}; MISSING: ${JSON.stringify(missing)}`);
  return { names: items.filter((a) => a.k === 'name').map((a) => a.t).sort() };
}
const pic = async (page: Page, ti: TestInfo, name: string, w: number) => { await page.waitForTimeout(900); await ti.attach(`look-${name}-${w}-${TAG}`, { body: await page.screenshot(), contentType: 'image/png' }); };
async function open(browser: import('@playwright/test').Browser, acc: OwnAccount, w: number, theme: 'dark' | 'light', o: { coin: string; tf: string; strategy: string; rowsFor: (iv: string) => Row[] | null; clock: number }) {
  const ctx = await signedInContext(browser, { email: acc.email, password: acc.password }, { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme, context: { ...(w < 500 ? { hasTouch: true, isMobile: true } : {}), locale: 'en-US', timezoneId: 'UTC' } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }); await ctx.addInitScript(CAPTURE);
  seen.clear(); const page = await ctx.newPage(); await page.clock.install({ time: new Date(o.clock) });
  const t0 = Date.now(); const symbol = `${o.coin.toUpperCase()}USDT`; const base: Feed = { rowsFor: o.rowsFor, nowMs: () => o.clock + (Date.now() - t0), symbol, price: 0, mainIv: o.tf };
  const last = closedRows({ ...base, nowMs: () => o.clock }, o.tf)?.slice(-1)[0]; if (!last) throw new Error('no closed candle at the clock'); const feed: Feed = { ...base, price: last[4] };
  await candles(page, feed); await sockets(page, feed); await tickers(page, symbol, last[4]); await snapshot(page, feed, o.coin);
  say(`clock ${new Date(o.clock).toISOString()}, newest closed candle ${new Date(last[0]).toISOString()}, close ${last[4]}`);
  await page.goto(`/arena?coin=${o.coin}&tf=${o.tf}`, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000);
  await openStrategyPanel(page).catch(() => say('panel did not open')); await pickStrategy(page, o.strategy).catch((e) => say(`strategy ${o.strategy} not picked: ${String(e).slice(0, 80)}`)); await page.waitForTimeout(4000);
  return { ctx, page, feed };
}
const vwapText = (page: Page) => page.evaluate(() => (document.body.innerText.match(/VWAP[^\n]{0,60}/) ?? [''])[0].replace(/\s+/g, ' '));
const EXPECT_BOX = ['Entry', 'Stop', 'Target', 'R:R']; const EXPECT_BOX_NO_TARGET = ['Entry', 'Stop'];
const accounts: OwnAccount[] = []; let acc!: OwnAccount;
test.beforeAll(async () => { acc = await account(); accounts.push(acc); });
test.afterAll(async () => { for (const a of accounts) await dropOwnAccount(a).catch(() => undefined); });

const CLOCK_4H = Date.UTC(2026, 11, 29, 0, 5);
function group(rows: Row[], key: (ms: number) => number, size: number, clock: number): Row[] {
  const m = new Map<number, Row[]>();
  for (const r of rows) { const k = key(r[0]); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, g]) => [k, g[0][1], Math.max(...g.map((x) => x[2])), Math.min(...g.map((x) => x[3])), g[g.length - 1][4], g.reduce((a, x) => a + x[5], 0)] as Row).filter((r) => r[0] + size <= clock);
}
const M1 = group(REAL4H, (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }, 2592e6, Date.UTC(2026, 11, 30, 12, 5));
const NEEDS = TAG === 'after' ? ['EMA 9', 'EMA 20', 'EMA 50', 'EMA 100', 'MA 200'] : ['EMA 20', 'EMA 50', 'EMA 100'];
const pickBox = async (page: Page, w: number) => {
  const box = page.getByText(/^(Entry|Stop)\b/).first();
  const seen = await box.isVisible().catch(() => false);
  if (seen) await box.scrollIntoViewIfNeeded().catch(() => undefined);
  say(`box visible: ${seen}`); await page.waitForTimeout(900); void w;
};
/** the page's own clock and candles are left alone (the runner's stand-in candles): for the daily chart, where the real set has too few days */
async function openStandIn(browser: import('@playwright/test').Browser, a: OwnAccount, w: number, tf: string) {
  const ctx = await signedInContext(browser, { email: a.email, password: a.password }, { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark', context: { ...(w < 500 ? { hasTouch: true, isMobile: true } : {}), locale: 'en-US', timezoneId: 'UTC' } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }); await ctx.addInitScript(CAPTURE);
  const page = await ctx.newPage(); await page.goto(`/arena?coin=btc&tf=${tf}`, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000);
  await openStrategyPanel(page).catch(() => say('panel did not open')); await pickStrategy(page, 'ema_stack').catch((e) => say(`strategy not picked: ${String(e).slice(0, 80)}`)); await page.waitForTimeout(4000);
  return { ctx, page };
}
const SCENES: Array<{ name: string; w: number; tf: string; coin: string; rows: (iv: string) => Row[] | null; clock: number; box: boolean }> = [
  { name: '4h-box-1440', w: 1440, tf: '4h', coin: 'btc', rows: (iv) => (iv === '4h' ? REAL4H : iv === '1h' ? BTC1H : null), clock: CLOCK_4H, box: true },
  { name: '4h-box-390', w: 390, tf: '4h', coin: 'btc', rows: (iv) => (iv === '4h' ? REAL4H : iv === '1h' ? BTC1H : null), clock: CLOCK_4H, box: true },
  { name: '15m-box-1440', w: 1440, tf: '15m', coin: 'bnb', rows: (iv) => { const c = CASES.ema_stack_notarget; return iv === '15m' ? c.rows : null; }, clock: Date.parse(CASES.ema_stack_notarget.signal) + 9e5 + 5 * 60_000, box: true },
  { name: '1M-score-1440', w: 1440, tf: '1M', coin: 'btc', rows: (iv) => (iv === '1M' ? M1 : iv === '4h' ? REAL4H : iv === '1h' ? BTC1H : null), clock: Date.UTC(2026, 11, 30, 12, 5), box: false },
];
for (const s of SCENES) test(`ema retake ${s.name}`, async ({ browser }, ti) => {
  const a = acc;
  const { ctx, page } = await open(browser, a, s.w, 'dark', { coin: s.coin, tf: s.tf, strategy: 'ema_stack', rowsFor: s.rows, clock: s.clock });
  try {
    if (s.box) await pickBox(page, s.w);
    await analyse(page, `ema-${s.name}`, s.w, s.tf === '1M' ? [] : NEEDS); await pic(page, ti, `ema2-${s.name}`, s.w);
  } finally { await ctx.close().catch(() => undefined); }
});
test('ema retake 1d (the runner stand-in candles)', async ({ browser }, ti) => {
  const { ctx, page } = await openStandIn(browser, acc, 1440, '1d');
  try { await analyse(page, 'ema-1d', 1440, NEEDS); await pic(page, ti, 'ema2-1d', 1440); } finally { await ctx.close().catch(() => undefined); }
});
test('no unknown interval was asked', () => { if (bad.length) throw new Error(`unknown intervals asked by the page: ${[...new Set(bad)].join(', ')}`); });
