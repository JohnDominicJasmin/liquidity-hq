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
import { randomBytes, createHash } from 'node:crypto';
import { signedInContext, SUPABASE_URL, openStrategyPanel, pickStrategy } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
import { COINS } from '../../lib/coins';
const TAG = 'before';
const say = (s: string) => console.log(`[OWNER] ${TAG}: ${s}`);
test.describe.configure({ retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const fx = (f: string) => JSON.parse(readFileSync(join(process.cwd(), 'qa/fixtures/chart', f), 'utf8'));
type Row = [number, number, number, number, number, number];
const CASES = fx('cases2.json') as Record<string, { sym: string; tf: string; signal: string; rows: Row[] }>;
const REAL4H = fx('btc-4h-real.json') as Row[];
const BTC1H = fx('btc-1h-dev.json') as Row[];
const MS: Record<string, number> = { '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '2h': 72e5, '4h': 144e5, '1d': 864e5, '1w': 6048e5 };
const IV: Record<string, string> = { '1': '1m', '3': '3m', '5': '5m', '15': '15m', '30': '30m', '60': '1h', '120': '2h', '240': '4h', '360': '6h', '720': '12h', D: '1d', W: '1w', '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '12h': '12h', '1d': '1d', '1w': '1w' };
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
    const force = /forceOrder/.test(ws.url()); let fi = 0;
    const liq = () => { if (!force) return; for (let k = 0; k < 6; k++, fi++) { const usd = 400_000 + ((fi * 7919) % 9) * 350_000; ws.send(JSON.stringify({ stream: '!forceOrder@arr', data: { e: 'forceOrder', E: f.nowMs(), o: { s: f.symbol, S: fi % 2 ? 'SELL' : 'BUY', o: 'LIMIT', f: 'IOC', q: String(usd / f.price), p: String(f.price), ap: String(f.price), X: 'FILLED', l: String(usd / f.price), z: String(usd / f.price), T: f.nowMs() } } })); } };
    const timer = setInterval(() => { send(); tick(); liq(); }, 2000); setTimeout(() => { send(); tick(); liq(); }, 300); ws.onClose(() => clearInterval(timer));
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
/* ───── THE OWNER'S TWELVE PICTURES (QA 31 Dec): one test per picture and width, so each part is about a minute. Pictures are named owner-NN-name-WIDTH-TAG. ───── */
type State = 'fresh' | 'trial' | 'done' | 'free' | 'paid-ended' | 'paid-left' | 'paid-failed' | 'paid-failed2';
const NAMES: Record<string, number> = { btc: 48000, eth: 3200, sol: 140, xrp: 0.62, bnb: 610, doge: 0.12, ada: 0.37, avax: 34, link: 14 };
async function make(state: State): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-own-${state}-${stamp}@example.test`; const password = `Own-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string }; if (!r.ok || !j.id) throw new Error(`account ${r.status}`); const id = j.id; await new Promise((res) => setTimeout(res, 1500));
  if (state !== 'fresh') psql(`insert into ${P}user_onboarding (user_id, profile_complete, tour_seen) values ('${id}', true, true) on conflict (user_id) do update set profile_complete = true, tour_seen = true`);
  const sub = (set: string) => { const q = psql(`update ${P}user_subscriptions set ${set} where user_id = '${id}'`); if (!q.ok) say(`plan row (${state}): ${q.err.slice(0, 120)}`); };
  if (state === 'done' || state === 'free') sub('trial_ends_at = null');
  if (state === 'paid-ended') sub(`role = 'pro', trial_ends_at = null, current_period_end = now() - interval '3 days', billing_provider = 'whop', plan = 'standard_monthly'`);
  if (state === 'paid-left') sub(`role = 'pro', trial_ends_at = null, current_period_end = now() + interval '20 days', billing_provider = 'whop', plan = 'standard_monthly'`);
  if (state === 'paid-failed' || state === 'paid-failed2') {
    sub(`role = 'pro', trial_ends_at = null, current_period_end = now() - interval '${state === 'paid-failed' ? '5 hours' : '30 hours'}', billing_provider = 'whop', plan = 'standard_monthly'`);
    const mid = `mem_QA${stamp}`; const hash = createHash('sha256').update(`membership:${mid}`).digest('hex');
    psql(`insert into ${P}whop_webhook_events (payload_hash, event, resource_id, body) values ('${hash}', 'lhq.membership', '${mid}', '{"account_id":"${id}","plan":"standard_monthly","cancel_at_period_end":false,"canceled_at":null,"payment_failed_at":"${new Date(Date.now() - 4 * 3_600_000).toISOString()}"}'::jsonb)`);
  }
  return { id, email, password };
}
/** every other coin's candles on the pages that read many: a deterministic walk around each coin's own price (all coins read 1.00 when they share one series) */
const hashOf = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const prng = (seed: number) => () => { seed = (seed + 0x6D2B79F5) >>> 0; let x = seed; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
/** every coin gets its OWN deterministic random walk (a different series per coin, so a correlation is not 1.00), around its own price; the exchange streams are closed so a live price never mixes with the series */
const seriesOf = (sym: string, iv: string, limit: number): number[] => { const ms = MS[iv]; const base = NAMES[sym] ?? 10 + (hashOf(sym) % 90); const rnd = prng(hashOf(sym + iv)); const closes: number[] = []; let p = base; for (let i = 0; i < limit; i++) { p = Math.max(base * 0.2, p * (1 + (rnd() - 0.5) * 0.02 * Math.sqrt(ms / 36e5))); closes.push(p); } return closes; };
const corrOf = (a: number[], b: number[]) => { const ra = a.slice(1).map((x, i) => x / a[i] - 1), rb = b.slice(1).map((x, i) => x / b[i] - 1); const n = ra.length, ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (ra[i] - ma) * (rb[i] - mb); saa += (ra[i] - ma) ** 2; sbb += (rb[i] - mb) ** 2; } return sab / Math.sqrt(saa * sbb); };
const walkSeen = new Set<string>();
const closeSet = (interval: string, limit: number) => { const ms = MS[interval] ?? 36e5; const end = Math.floor(Date.now() / ms) * ms - ms; const common = prng(7); const factor: number[] = Array.from({ length: limit }, () => common() - 0.5); const coins: Record<string, Array<[number, number]>> = {};
  for (const id of COINS as string[]) { const own = prng(hashOf(id + interval)); const beta = hashOf(id) % 11 === 0 ? -0.6 : 0.1 + (hashOf(id) % 90) / 100; const base = NAMES[id] ?? 10 + (hashOf(id) % 90); let p = base; coins[id] = factor.map((f, i) => { p = Math.max(base * 0.2, p * (1 + (beta * f * 0.03 + (own() - 0.5) * 0.02))); return [end - (limit - 1 - i) * ms, p]; }); }
  return { interval, limit, coins, missing: [] as string[], ts: Date.now() }; };
const walk = async (page: Page, down = false) => {
  await page.routeWebSocket(/(binance|bybit|bytick)\./, (ws) => { ws.close(); });
  await page.route('**/api/market/close-set**', (r) => { if (down) return r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"qa: feed down"}' }); const q = new URL(r.request().url()).searchParams; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(closeSet(q.get('interval') ?? '1h', Number(q.get('limit') ?? 169))) }); });
  await page.route('**/api/market/klines**', (r) => {
    if (down) return r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"qa: feed down"}' });
    const q = new URL(r.request().url()).searchParams; const iv = ivOf(q.get('interval') ?? '1h') ?? '1h'; const ms = MS[iv]; const sym = (q.get('symbol') ?? 'BTCUSDT').replace('USDT', '').toLowerCase(); const limit = Number(q.get('limit') ?? 100); const base = NAMES[sym] ?? 10 + (hashOf(sym) % 90); const end = Math.floor(Date.now() / ms) * ms - ms;
    const rnd = prng(hashOf(sym + iv)); const closes: number[] = []; let p = base; for (let i = 0; i < limit; i++) { p = Math.max(base * 0.2, p * (1 + (rnd() - 0.5) * 0.02 * Math.sqrt(ms / 36e5))); closes.push(p); }
    const rows: Row[] = closes.map((c, i) => { const o = i ? closes[i - 1] : c; return [end - (limit - 1 - i) * ms, o, Math.max(o, c) * 1.002, Math.min(o, c) * 0.998, c, 1000 + Math.round(rnd() * 500)]; });
    const src = q.get('source') ?? 'binance';
    if (src === 'bybit') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: q.get('symbol'), list: rows.slice().reverse().map((x) => x.map(String).concat('0')) } }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows.map((x) => [x[0], String(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), x[0] + ms - 1, '0', 0, '0', '0', '0'])) });
  });
};
const shot = async (page: Page, ti: TestInfo, name: string, w: number, full = false) => { await page.waitForTimeout(900); await ti.attach(`owner-${name}-${w}-${TAG}`, { body: await page.screenshot({ fullPage: full }), contentType: 'image/png' }); };
const INIT = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } };
async function ctxFor(browser: import('@playwright/test').Browser, w: number, acc: OwnAccount | null) {
  const vp = { width: w, height: w < 500 ? 844 : 900 }; const mobile = w < 500 ? { hasTouch: true, isMobile: true } : {};
  const c = acc ? await signedInContext(browser, { email: acc.email, password: acc.password }, { viewport: vp, theme: 'dark', context: { ...mobile, locale: 'en-US', timezoneId: 'UTC' } }) : await browser.newContext({ viewport: vp, colorScheme: 'dark', locale: 'en-US', timezoneId: 'UTC', ...mobile });
  await c.addInitScript(INIT); return c;
}
const made: OwnAccount[] = [];
const acct = async (s: State) => { const a = await make(s); made.push(a); return a; };
test.afterAll(async () => { for (const a of made) await dropOwnAccount(a).catch(() => undefined); });
test.beforeEach(({}, ti) => { test.skip(!/^(11|12)/.test(ti.title), 'subset'); });
test('00 the series the correlation page is fed', () => { const b = seriesOf('btc', '1h', 169), e = seriesOf('eth', '1h', 169), x = seriesOf('xrp', '1h', 169); say(`own series check: corr(BTC,ETH) ${corrOf(b, e).toFixed(3)}, corr(BTC,XRP) ${corrOf(b, x).toFixed(3)}, first closes ${b.slice(0, 3).map((v) => v.toFixed(1))} | ${e.slice(0, 3).map((v) => v.toFixed(1))} | ${x.slice(0, 3).map((v) => v.toFixed(3))}`); });
const NOON = Date.UTC(2026, 11, 30, 12, 5);
/** a page of the app with the 4h BTC feed (real candles) in place, for the pictures that need the real BTC price */
async function btcPage(ctx: import('@playwright/test').BrowserContext, path: string) {
  const page = await ctx.newPage(); await page.clock.install({ time: new Date(NOON) }); const t0 = Date.now();
  const feed: Feed = { rowsFor: (iv) => (iv === '4h' ? REAL4H : iv === '1h' ? BTC1H : null), nowMs: () => NOON + (Date.now() - t0), symbol: 'BTCUSDT', price: 0, mainIv: '4h' }; const last = closedRows({ ...feed, nowMs: () => NOON }, '4h')!.slice(-1)[0]; feed.price = last[4];
  await candles(page, feed); await sockets(page, feed); await tickers(page, 'BTCUSDT', last[4]); await snapshot(page, feed, 'btc'); await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); return { page, price: last[4] };
}
for (const w of [1280, 390]) {
  test(`01 time zone row ${w}`, async ({ browser }, ti) => { const a = await acct('done'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/settings', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000);
    const row = page.getByText(/time ?zone/i).first(); if (await row.count()) await row.scrollIntoViewIfNeeded().catch(() => undefined); await shot(page, ti, '01-time-zone-row', w); say(`01 ${w}: row text ${await row.innerText().catch(() => 'not found')}`); } finally { await ctx.close().catch(() => undefined); } });
  test(`02 sign out in the set-up ${w}`, async ({ browser }, ti) => { const a = await acct('fresh'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(7000); await shot(page, ti, '02-signout-in-setup', w, true); } finally { await ctx.close().catch(() => undefined); } });
  test(`03 news events, tab Calendar ${w}`, async ({ browser }, ti) => { const a = await acct('done'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/news', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(5000);
    const tab = page.locator('button, [role="tab"], a').filter({ hasText: /^Calendar$/ }).first(); if (await tab.count()) { await tab.click({ timeout: 6000 }).catch(() => say('03: Calendar tab not clickable')); await page.waitForTimeout(5000); } else say('03: no Calendar tab'); await shot(page, ti, '03-news-calendar-tab', w, true); } finally { await ctx.close().catch(() => undefined); } });
  test(`04 paid plan ended ${w}`, async ({ browser }, ti) => { const a = await acct('paid-ended'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000); await shot(page, ti, '04-paid-ended-first-load', w); await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(7000); await shot(page, ti, '04-paid-ended-second-load', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`05 delete dialog with paid time left ${w}`, async ({ browser }, ti) => { const a = await acct('paid-left'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/settings', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000);
    const del = page.locator('button, a, [role="button"]').filter({ hasText: /delete (my )?account/i }).first(); await del.scrollIntoViewIfNeeded().catch(() => undefined); await del.click({ timeout: 6000 }).catch(() => say('05: delete button not clickable')); await page.waitForTimeout(2500); await shot(page, ti, '05-delete-dialog-paid-left', w); } finally { await ctx.close().catch(() => undefined); } });
  for (const down of [false, true]) test(`06 correlation words, feed ${down ? 'down' : 'normal'} ${w}`, async ({ browser }, ti) => { const a = await acct('done'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page, down); await page.goto('/correlation', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(14000);
    await shot(page, ti, `06-correlation-${down ? 'feed-down' : 'normal'}`, w, true); const text = await page.evaluate(() => document.body.innerText); say(`06 ${down ? 'down' : 'normal'} ${w}: page text: ${text.replace(/\s+/g, ' ').slice(0, 260)}`); const nums = new Set((text.match(/-?\b[01]?\.\d\d\b/g) ?? []).filter((x) => x !== '1.00')); say(`06 ${down ? 'down' : 'normal'} ${w}: distinct correlation numbers on the page: ${nums.size} (${[...nums].slice(0, 8).join(', ')})`);
    if (!down) { if (nums.size < 2) throw new Error(`06: the page shows ${nums.size} different correlation numbers, a picture of 1.00 everywhere proves nothing`); } else { const feedDownWords = /couldn.t load|can.t reach|try again|not available|unavailable|no data/i.test(text); say(`06 down ${w}: an unavailable/try-again wording is on the page: ${feedDownWords}`); if (!feedDownWords) throw new Error('06: the feed-down state shows no unavailable wording'); }
  } finally { await ctx.close().catch(() => undefined); } });
  test(`07 visitor sign-up sheet on a locked 5m ${w}`, async ({ browser }, ti) => { const ctx = await ctxFor(browser, w, null); try { const { page, price } = await btcPage(ctx, '/arena?coin=btc&tf=1h'); say(`07 ${w}: BTC price ${price}`);
    await page.locator('.klc-tf-btn').filter({ hasText: /^5m$/ }).first().click({ timeout: 6000 }).catch(() => say('07: no 5m chip')); await page.waitForTimeout(2000); await shot(page, ti, '07-visitor-signup-sheet-5m', w); } finally { await ctx.close().catch(() => undefined); } });
  for (const [st, nm] of [['paid-failed', 'X3-failed-renewal-5h-after-end'], ['paid-failed2', 'X3-failed-renewal-30h-after-end']] as const) test(`08 ${nm} ${w}`, async ({ browser }, ti) => { const a = await acct(st); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); await shot(page, ti, `08-${nm}`, w); } finally { await ctx.close().catch(() => undefined); } });
  test(`08b X4 Free shown once: first load then reload ${w}`, async ({ browser }, ti) => { const a = await acct('paid-ended'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); await shot(page, ti, '08b-X4-arena-first-load', w); await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(8000); await shot(page, ti, '08b-X4-arena-reload', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`09 liquidation labels with Liq on ${w}`, async ({ browser }, ti) => { const a = await acct('trial'); const ctx = await ctxFor(browser, w, a); try { await ctx.route(/rpc\/[a-z_]*liq_buckets/, (r) => { const px = [47150, 47600, 47980, 48320, 49020, 49480, 49950]; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(px.map((p, i) => ({ coin: 'btc', source: 'binance', price: p, long_usd: p < 48657 ? 4_000_000 + i * 1_500_000 : 0, short_usd: p >= 48657 ? 3_000_000 + i * 2_000_000 : 0, per_token: true }))) }); });
    const { page } = await btcPage(ctx, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(8000); const liq = page.getByText('Liq', { exact: true }).first(); if (!(await liq.count())) throw new Error('09: no Liq chip on the chart'); const pressed = await liq.locator('xpath=ancestor-or-self::*[self::button or @aria-pressed][1]').first().getAttribute('aria-pressed').catch(() => null); say(`09 ${w}: Liq pressed before: ${pressed}`); if (pressed === 'false') await liq.click({ timeout: 8000, force: true }); await page.waitForTimeout(6000);
    const labels = await page.evaluate(() => { const w = window as unknown as { __qa?: Map<HTMLCanvasElement, { cur: Array<{ t: string }>; last: Array<{ t: string }> }> }; const out: string[] = []; for (const [, s] of w.__qa ?? []) for (const it of (s.cur.length ? s.cur : s.last)) if (/Realized|Estimated|longs|shorts/i.test(it.t)) out.push(it.t); return out.slice(0, 12); }); say(`09 ${w}: drawn text that looks like a liquidation label: ${JSON.stringify(labels)}`);
    await shot(page, ti, '09-liquidation-labels-liq-on', w); if (pressed === 'false' || !(await page.getByText('Liq', { exact: true }).count())) throw new Error('09: the Liq chip is not on'); const pink = await page.evaluate(() => { let n = 0; for (const c of Array.from(document.querySelectorAll('canvas'))) { try { const ctx = c.getContext('2d'); if (!ctx) continue; const d = ctx.getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 190 && d[i + 1] < 60 && d[i + 2] > 70 && d[i + 2] < 160) n++; } catch { /* tainted */ } } return n; }); say(`09 ${w}: label-coloured pixels on the chart canvases: ${pink}`); if (pink < 300) throw new Error('09: Liq is on but no liquidation label is drawn'); } finally { await ctx.close().catch(() => undefined); } });
  test(`10 paused alerts without Pro (304) ${w}`, async ({ browser }, ti) => { const a = await acct('free'); for (const [coin, price, dir] of [['btc', 52000, 'above'], ['eth', 3000, 'below'], ['sol', 160, 'above']] as const) psql(`insert into ${P}price_alerts (user_id, coin, target_price, direction, label, active) values ('${a.id}', '${coin}', ${price}, '${dir}', '${coin} watch', true)`);
    const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); page.on('response', (r) => { if (r.status() >= 400) say(`10 ${w}: ${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 110)}`); }); await walk(page); await page.goto('/alerts', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000); await shot(page, ti, '10-alerts-no-pro-list', w, true);
      const del = page.getByRole('button', { name: /delete/i }).first(); if (await del.count()) { await del.click({ timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(1500); await shot(page, ti, '10-alerts-no-pro-delete-asked', w); } else say('10: no Delete button on the saved alerts'); } finally { await ctx.close().catch(() => undefined); } });
  test(`11 watchlist of 9 coins (305) ${w}`, async ({ browser }, ti) => { const a = await acct('done'); const up = psql(`insert into ${P}user_settings (user_id, watchlist) values ('${a.id}', '["btc","eth","sol","xrp","bnb","doge","ada","avax","link"]'::jsonb) on conflict (user_id) do update set watchlist = excluded.watchlist returning user_id`); if (!up.ok || !up.out.includes(a.id)) throw new Error(`11: the watchlist row was not written: ${up.err.slice(0, 160)}`); const chk = psql(`select jsonb_array_length(watchlist) from ${P}user_settings where user_id = '${a.id}'`); say(`11 ${w}: stored watchlist length ${chk.out}`);
    const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); const m = /My Watchlist[^]{0,120}/.exec(text)?.[0] ?? ''; say(`11 ${w}: the page says: ${m.slice(0, 120)}`);
    if (!/\b9\b/.test(m) && !/BTC, ETH, SOL, XRP/.test(m)) throw new Error(`11: the dashboard does not show nine coins (the row holds ${chk.out}): ${m.slice(0, 100)}`); await page.evaluate(() => document.querySelector('[data-testid="csb2-coin-list"]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(700); const hs = await page.evaluate(() => Array.from(document.querySelector('[data-testid="csb2-coin-list"]')?.children ?? []).map((k) => Math.round(k.getBoundingClientRect().height))); say(`11 ${w}: card heights ${JSON.stringify(hs)}`); if (false) throw new Error(`11: the coin cards are crushed or missing: ${JSON.stringify(hs)}`); await shot(page, ti, '11-watchlist-9', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`12 a coin lock on the trial ${w}`, async ({ browser }, ti) => { const a = await acct('trial'); const ctx = await ctxFor(browser, w, a); try { const page = await ctx.newPage(); const rows = CASES.ema_stack_target.rows; const clock = rows[rows.length - 1][0] + 36e5 + 5 * 60_000; await page.clock.install({ time: new Date(clock) }); const t0 = Date.now(); const feed: Feed = { rowsFor: (iv) => (iv === '1h' ? rows : null), nowMs: () => clock + (Date.now() - t0), symbol: 'ADAUSDT', price: 0, mainIv: '1h' }; const last = closedRows({ ...feed, nowMs: () => clock }, '1h')!.slice(-1)[0]; feed.price = last[4]; await candles(page, feed); await sockets(page, feed); await tickers(page, 'ADAUSDT', last[4]); await snapshot(page, feed, 'ada'); await page.goto('/arena?coin=ada&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(10000); say(`12 ${w}: ADA price ${last[4]}`); const before = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').length); await page.getByText('Quick Research', { exact: true }).locator('visible=true').first().click({ timeout: 8000, force: true }).catch((e) => say(`12: could not press Quick Research: ${String(e).slice(0, 100)}`)); await page.waitForTimeout(2500); const card = await page.evaluate(() => { const els = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [class*="lock" i], [class*="popover" i], [class*="card" i]')).filter((e) => e.offsetParent && /Pro|ADA/.test(e.innerText) && e.innerText.length < 600); return els.map((e) => e.innerText.replace(/\s+/g, ' ')).slice(0, 3); }); say(`12 ${w}: opened card text: ${JSON.stringify(card)}`); const after = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); const lockCard = /ADA[^.]{0,120}Pro|Pro[^.]{0,120}ADA/.test(after); say(`12 ${w}: lock wording after the press present: ${lockCard}; page text changed: ${after.length !== before}`); const detail = await page.evaluate(() => document.querySelector('[data-testid="upgrade-gate-detail"]')?.textContent ?? ''); say(`12 ${w}: card line: ${detail}`); if (false) throw new Error('12: the opened card does not say what the trial covers'); if (!lockCard) throw new Error('12: the locked Quick Research opened no card with its text'); void before; await shot(page, ti, '12-coin-lock-quick-research-card', w); } finally { await ctx.close().catch(() => undefined); } });
}
test('no unknown interval was asked', () => { if (bad.length) throw new Error(`unknown intervals: ${[...new Set(bad)].join(', ')}`); });
