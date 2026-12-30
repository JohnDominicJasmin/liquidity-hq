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
const TAG = 'after';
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
const NOON = Date.UTC(2026, 11, 30, 12, 5);
/** a page of the app with the 4h BTC feed (real candles) in place, for the pictures that need the real BTC price */
async function btcPage(ctx: import('@playwright/test').BrowserContext, path: string) {
  const page = await ctx.newPage(); await page.clock.install({ time: new Date(NOON) }); const t0 = Date.now();
  const feed: Feed = { rowsFor: (iv) => (iv === '4h' ? REAL4H : iv === '1h' ? BTC1H : null), nowMs: () => NOON + (Date.now() - t0), symbol: 'BTCUSDT', price: 0, mainIv: '4h' }; const last = closedRows({ ...feed, nowMs: () => NOON }, '4h')!.slice(-1)[0]; feed.price = last[4];
  await candles(page, feed); await sockets(page, feed); await tickers(page, 'BTCUSDT', last[4]); await snapshot(page, feed, 'btc'); await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); return { page, price: last[4] };
}
/* ───── CELLS FOR #3772 (QA 1 Jan): the Dashboard coin list at 8, 9 and 20 coins, and the card a locked coin opens in the Arena ───── */
const IDS = COINS as string[];
const setWatch = (a: OwnAccount, list: string[]) => { const r = psql(`insert into ${P}user_settings (user_id, watchlist) values ('${a.id}', '${JSON.stringify(list)}'::jsonb) on conflict (user_id) do update set watchlist = excluded.watchlist returning user_id`); if (!r.ok || !r.out.includes(a.id)) throw new Error(`the watchlist row was not written: ${r.err.slice(0, 160)}`); };
type Snap = { n: number; listClient: number; listScroll: number; maxH: string; hs: number[]; cut: string[]; firstTop: number; eighthBottom: number };
const snapList = (page: Page): Promise<Snap | null> => page.evaluate(() => {
  const list = document.querySelector<HTMLElement>('[data-testid="csb2-coin-list"]'); if (!list) return null; const kids = Array.from(list.children) as HTMLElement[]; const r = (e: Element) => e.getBoundingClientRect();
  const cut: string[] = []; kids.forEach((k, i) => { const kr = r(k); if (k.scrollHeight > k.clientHeight + 1) cut.push(`card ${i + 1} scrollHeight ${k.scrollHeight} > ${k.clientHeight}`); for (const d of Array.from(k.querySelectorAll<HTMLElement>('*'))) { if (!d.children.length && (d.textContent ?? '').trim() && d.offsetParent) { const dr = r(d); if (dr.height > 0 && (dr.bottom > kr.bottom + 1 || dr.top < kr.top - 1)) { cut.push(`card ${i + 1} text "${(d.textContent ?? '').trim().slice(0, 18)}" ${Math.round(dr.top - kr.top)}..${Math.round(dr.bottom - kr.top)} of ${Math.round(kr.height)}`); break; } } } });
  return { n: kids.length, listClient: list.clientHeight, listScroll: list.scrollHeight, maxH: getComputedStyle(list).maxHeight, hs: kids.map((k) => Math.round(r(k).height)), cut, firstTop: kids[0] ? r(kids[0]).top : 0, eighthBottom: kids[7] ? r(kids[7]).bottom : 0 };
});
const listVisible = (page: Page, i: number) => page.evaluate((idx) => { const list = document.querySelector<HTMLElement>('[data-testid="csb2-coin-list"]')!; const k = list.children[idx] as HTMLElement; k.scrollIntoView({ block: 'nearest' }); const lr = list.getBoundingClientRect(), kr = k.getBoundingClientRect(); return { inside: kr.top >= lr.top - 1 && kr.bottom <= lr.bottom + 1, kr: `${Math.round(kr.top - lr.top)}..${Math.round(kr.bottom - lr.top)} of ${Math.round(lr.height)}` }; }, i);
const coinPage = async (browser: import('@playwright/test').Browser, w: number, a: OwnAccount) => { const ctx = await ctxFor(browser, w, a); const page = await ctx.newPage(); await walk(page); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); await page.evaluate(() => document.querySelector('[data-testid="csb2-coin-list"]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(500); return { ctx, page }; };
const baseline: Record<number, number> = {};
for (const w of [1280, 390]) {
  for (const n of [8, 9, 20]) test(`coin list with ${n} coins ${w}`, async ({ browser }, ti) => {
    const a = await acct('done'); setWatch(a, IDS.slice(0, n)); const { ctx, page } = await coinPage(browser, w, a);
    try { const s0 = await snapList(page); if (!s0) throw new Error('no coin list on the Dashboard'); say(`${n} coins ${w}: cards ${s0.n}, heights ${JSON.stringify(s0.hs)}, list ${s0.listClient}px of ${s0.listScroll}px, max-height ${s0.maxH}`);
      const fails: string[] = []; const want = Math.max(8, n); if (s0.n !== want) fails.push(`${s0.n} cards, expected ${want}`);
      if (n === 8) baseline[w] = s0.hs.slice().sort((x, y) => x - y)[Math.floor(s0.hs.length / 2)]; const base = baseline[w] ?? 60;
      const low = s0.hs.map((h, i) => [h, i] as const).filter(([h]) => h < Math.max(60, base * 0.8)); if (low.length) fails.push(`cards under ${Math.max(60, Math.round(base * 0.8))} px: ${low.map(([h, i]) => `#${i + 1}=${h}`).join(', ')} (normal list median ${base})`);
      if (s0.cut.length) fails.push(`text cut: ${s0.cut.slice(0, 3).join(' | ')}`);
      if (n > 8) { if (!(s0.listScroll > s0.listClient + 1)) fails.push('more than eight coins but the list does not scroll'); const eight = s0.eighthBottom - s0.firstTop; if (Math.abs(s0.listClient - eight) > 4) fails.push(`the list is ${s0.listClient} px high, eight cards are ${Math.round(eight)} px`); const nine = await listVisible(page, 8); say(`${n} coins ${w}: ninth card after the scroll: ${nine.kr}`); if (!nine.inside) fails.push(`the ninth coin is not fully visible after scrolling (${nine.kr})`); const lastV = await listVisible(page, s0.n - 1); if (!lastV.inside) fails.push(`the last coin is not fully visible after scrolling (${lastV.kr})`); } else if (s0.listScroll > s0.listClient + 1) fails.push('eight coins and the list scrolls');
      await page.waitForTimeout(3000); const s3 = await snapList(page); if (!s3) throw new Error('the coin list is gone after 3 s'); say(`${n} coins ${w}: after 3 s: list ${s3.listClient}px, heights ${JSON.stringify(s3.hs)}`); if (Math.abs(s3.listClient - s0.listClient) > 1 || s3.hs.some((h, i) => Math.abs(h - (s0.hs[i] ?? h)) > 1) || s3.n !== s0.n) fails.push(`heights changed within 3 s: list ${s0.listClient} -> ${s3.listClient}`);
      await page.evaluate(() => { const l = document.querySelector<HTMLElement>('[data-testid="csb2-coin-list"]'); if (l) l.scrollTop = 0; document.querySelector('[data-testid="csb2-coin-list"]')?.scrollIntoView({ block: 'center' }); }); await shot(page, ti, `cell-coin-list-${n}`, w);
      if (fails.length) throw new Error(`coin list ${n} coins at ${w}: ${fails.join('; ')}`); } finally { await ctx.close().catch(() => undefined); } });
  test(`coin list: nine back to three ${w}`, async ({ browser }) => {
    const a = await acct('done'); setWatch(a, IDS.slice(0, 9)); let { ctx, page } = await coinPage(browser, w, a);
    try { const s9 = await snapList(page); if (!s9 || !(s9.listScroll > s9.listClient + 1)) throw new Error(`nine coins: the list does not scroll (${JSON.stringify(s9)})`); setWatch(a, IDS.slice(0, 3)); await ctx.close(); ({ ctx, page } = await coinPage(browser, w, a)); const s3 = await snapList(page); say(`back to 3 ${w}: cards ${s3?.n}, list ${s3?.listClient}px of ${s3?.listScroll}px, max-height ${s3?.maxH}, heights ${JSON.stringify(s3?.hs)}`);
      if (!s3) throw new Error('no list'); const f: string[] = []; if (s3.n !== 8) f.push(`${s3.n} cards, expected 8`); if (s3.listScroll > s3.listClient + 1) f.push('three coins and the list still scrolls'); if (/px/.test(s3.maxH)) f.push(`a max-height of ${s3.maxH} is left on the list`); if (s3.hs.some((h) => h < 60)) f.push(`cards under 60 px: ${JSON.stringify(s3.hs)}`); if (f.length) throw new Error(f.join('; ')); } finally { await ctx.close().catch(() => undefined); } });
  test(`coin list: one card grows later, nine coins ${w}`, async ({ browser }) => {
    const a = await acct('done'); setWatch(a, IDS.slice(0, 9)); const { ctx, page } = await coinPage(browser, w, a);
    try { const s0 = await snapList(page); if (!s0) throw new Error('no list'); await page.evaluate(() => { const l = document.querySelector<HTMLElement>('[data-testid="csb2-coin-list"]')!; (l.children[3] as HTMLElement).style.minHeight = '140px'; }); await page.waitForTimeout(2500); const s1 = await snapList(page)!; if (!s1) throw new Error('no list'); say(`card grows ${w}: list ${s0.listClient} -> ${s1.listClient}px; heights ${JSON.stringify(s1.hs)}`);
      const f: string[] = []; const eight = s1.eighthBottom - s1.firstTop; if (Math.abs(s1.listClient - eight) > 4) f.push(`after a card grew the list is ${s1.listClient} px high, eight cards are ${Math.round(eight)} px`); if (s1.listClient <= s0.listClient + 40) f.push(`the list did not grow with the card (${s0.listClient} -> ${s1.listClient})`); if (s1.hs.some((h, i) => i !== 3 && h < 60)) f.push(`cards under 60 px: ${JSON.stringify(s1.hs)}`); const nine = await listVisible(page, 8); if (!nine.inside) f.push(`the ninth coin is not fully visible (${nine.kr})`); await page.waitForTimeout(3000); const s3 = await snapList(page); if (!s3 || Math.abs(s3.listClient - s1.listClient) > 1) f.push(`heights changed after 3 s: ${s1.listClient} -> ${s3?.listClient}`); if (f.length) throw new Error(f.join('; ')); } finally { await ctx.close().catch(() => undefined); } });
  test(`coin list: other coins with the same count ${w}`, async ({ browser }, ti) => {
    const a = await acct('done'); setWatch(a, IDS.slice(0, 9)); const { ctx, page } = await coinPage(browser, w, a);
    try { const html = await page.evaluate(() => document.querySelector('[data-testid="csb2-watchlist-edit"]')?.outerHTML.slice(0, 600) ?? 'none'); say(`picker block ${w}: ${html}`); const names0 = await page.evaluate(() => Array.from(document.querySelector('[data-testid="csb2-coin-list"]')!.children).map((k) => (k as HTMLElement).innerText.split('\n')[0]).join(','));
      const trigger = page.getByTestId('csb2-watchlist-edit').locator('button, [role="combobox"]').first(); await trigger.click({ timeout: 8000 }); await page.waitForTimeout(800); const opts = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('[role="option"], [role="menuitemcheckbox"], [role="checkbox"], label, [data-testid*="coin-option"]')).filter((e) => e.offsetParent).map((e) => `${e.tagName}:${(e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 14)}`).slice(0, 40)); say(`picker options ${w}: ${JSON.stringify(opts)}`);
      const pick = async (re: RegExp) => { const o = page.locator('[role="option"], [role="menuitemcheckbox"], [role="checkbox"], label').filter({ hasText: re }).locator('visible=true').first(); await o.click({ timeout: 6000, force: true }); await page.waitForTimeout(700); };
      await pick(new RegExp(`^\\s*${IDS[2].toUpperCase()}\\b`)); await pick(new RegExp(`^\\s*${IDS[9].toUpperCase()}\\b`)); await page.keyboard.press('Escape'); await page.mouse.click(5, 5); await page.waitForTimeout(2500);
      const stored = psql(`select watchlist from ${P}user_settings where user_id = '${a.id}'`); say(`picker ${w}: stored now ${stored.out}`); await page.evaluate(() => document.querySelector('[data-testid="csb2-coin-list"]')?.scrollIntoView({ block: 'center' })); const s = await snapList(page); const names1 = await page.evaluate(() => Array.from(document.querySelector('[data-testid="csb2-coin-list"]')!.children).map((k) => (k as HTMLElement).innerText.split('\n')[0]).join(','));
      say(`picker ${w}: before ${names0} | after ${names1}`); await shot(page, ti, 'cell-coin-list-changed', w); const f: string[] = []; if (!s) throw new Error('no list'); await page.evaluate(() => { const l = document.querySelector<HTMLElement>('[data-testid="csb2-coin-list"]')!; (l.children[7] as HTMLElement).style.minHeight = '140px'; }); await page.waitForTimeout(2500); const g = await snapList(page); say(`picker ${w}: card 8 of the changed list grew: list ${s.listClient} -> ${g?.listClient}px, eight cards ${g ? Math.round(g.eighthBottom - g.firstTop) : '?'}px, heights ${JSON.stringify(g?.hs)}`); if (!g || g.listClient <= s.listClient + 40 || Math.abs(g.listClient - (g.eighthBottom - g.firstTop)) > 4) f.push(`a card of the changed list grew and the list did not follow (${s.listClient} -> ${g?.listClient}, eight cards ${g ? Math.round(g.eighthBottom - g.firstTop) : '?'})`); if (names0 === names1) f.push('the coins did not change, the cell did not do what it says'); if (s.hs.some((h) => h < 60)) f.push(`cards under 60 px: ${JSON.stringify(s.hs)}`); const eight = s.eighthBottom - s.firstTop; if (Math.abs(s.listClient - eight) > 4) f.push(`list ${s.listClient} px, eight cards ${Math.round(eight)} px`); const nine = await listVisible(page, 8); if (!nine.inside) f.push(`the ninth coin is not fully visible (${nine.kr})`); if (f.length) throw new Error(f.join('; ')); } finally { await ctx.close().catch(() => undefined); } });
}
const LOCK_FREE = 'Buy/Sell signals, Quick Research and Deep Research for ADA are available in Pro. Free includes BTC, ETH and SOL.';
const LOCK_TRIAL = 'Buy/Sell signals, Quick Research and Deep Research for ADA come with paid Pro. Your trial includes BTC, ETH and SOL.';
const GATE_BODY = 'Pro adds the faster timeframes, signals on every coin, the full signal set and the deeper AI tools. One subscription.';
const adaPage = async (ctx: import('@playwright/test').BrowserContext) => { const page = await ctx.newPage(); const rows = CASES.ema_stack_target.rows; const clock = rows[rows.length - 1][0] + 36e5 + 5 * 60_000; await page.clock.install({ time: new Date(clock) }); const t0 = Date.now(); const feed: Feed = { rowsFor: (iv) => (iv === '1h' ? rows : null), nowMs: () => clock + (Date.now() - t0), symbol: 'ADAUSDT', price: 0, mainIv: '1h' }; const last = closedRows({ ...feed, nowMs: () => clock }, '1h')!.slice(-1)[0]; feed.price = last[4]; await candles(page, feed); await sockets(page, feed); await tickers(page, 'ADAUSDT', last[4]); await snapshot(page, feed, 'ada'); await page.goto('/arena?coin=ada&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(10000); return page; };
const gateText = (page: Page) => page.evaluate(() => { const d = document.querySelector('[data-testid="upgrade-gate-detail"]'); const dlg = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).find((x) => /part of Pro/i.test(x.innerText)) ?? null; return { detail: d ? (d.textContent ?? '').trim() : null, dialog: dlg ? dlg.innerText.replace(/\s+/g, ' ') : null }; });
const press = async (page: Page, label: string) => { await page.getByText(label, { exact: true }).locator('visible=true').first().click({ timeout: 8000, force: true }); await page.waitForTimeout(1800); };
const closeGate = async (page: Page) => { await page.locator('[role="dialog"]').filter({ hasText: /part of Pro/i }).getByText('Not now', { exact: true }).first().click({ timeout: 6000, force: true }).catch(() => page.keyboard.press('Escape')); await page.waitForTimeout(1200); };
for (const w of [1280, 390]) {
  for (const [state, line] of [['trial', LOCK_TRIAL], ['free', LOCK_FREE]] as const) test(`lock card on ADA, ${state} ${w}`, async ({ browser }, ti) => {
    const a = await acct(state); const ctx = await ctxFor(browser, w, a);
    try { const page = await adaPage(ctx); const f: string[] = [];
      for (const label of ['Quick Research', 'Deep Research']) { await press(page, label); const g = await gateText(page); say(`lock ${state} ${w} ${label}: detail ${JSON.stringify(g.detail)}`); if (g.detail !== line) f.push(`${label}: the card says ${JSON.stringify(g.detail)}, expected ${JSON.stringify(line)}`); if (label === 'Quick Research') await shot(page, ti, `cell-lock-card-${state}`, w); await closeGate(page); const gone = await gateText(page); if (gone.dialog) f.push(`${label}: the card did not close`); }
      if (state === 'free') { await page.locator('.klc-tf-btn').filter({ hasText: /^5m$/ }).first().click({ timeout: 8000, force: true }); await page.waitForTimeout(1800); const g = await gateText(page); say(`timeframe gate after the coin card was closed ${w}: detail ${JSON.stringify(g.detail)}; dialog ${JSON.stringify((g.dialog ?? '').slice(0, 160))}`); if (g.detail !== null) f.push(`a locked timeframe shows the coin line again: ${JSON.stringify(g.detail)}`); if (!g.dialog || !g.dialog.includes(GATE_BODY)) f.push(`a locked timeframe does not show its general text (${JSON.stringify((g.dialog ?? 'no card').slice(0, 120))})`); await shot(page, ti, 'cell-timeframe-gate-after-coin-card', w); }
      if (f.length) throw new Error(f.join('; ')); } finally { await ctx.close().catch(() => undefined); } });
}
test('no unknown interval was asked', () => { if (bad.length) throw new Error(`unknown intervals: ${[...new Set(bad)].join(', ')}`); });
