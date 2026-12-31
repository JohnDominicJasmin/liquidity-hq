/* QA (31 Dec): the chart pictures CC1-CC7 again (#3766 new head), in PARTS of about a minute: one test per scene and width. Real exchange candles (public data) answered to the chart's own requests (Binance and Bybit spellings of an
 * interval), the exchange streams answered with the dataset's last close, the header price and the VWAP from the same candles (the VWAP the page shows is read from 121 Bybit 15m candles: those are DERIVED from the scene's own candles,
 * each candle cut into equal 15 minute steps, so the level is the scene's, not a stand-in), the page clock set per scene. A PRO test account on the runner's local database.
 * Per scene it prints (and pictures):
 *   the chart's OWN DRAWING read from the canvas calls (every fillText with its position and size): the marks (Buy/Sell), the box words (Entry, Stop, Target, R:R), the line names (EMA n, MA n), the level labels and S/R tags;
 *   EVERY PAIR of those that overlaps by more than 1 px (both axes), every word past the right edge of the chart, every expected label that is missing. Pass mark: zero pairs between a mark or a box word and any other label.
 * BTC 4h extras: the line names with the EMA ribbon ON and OFF (exactly four expected), on 1h with the ribbon back (no reload), and the frame times of a 5 second drag of the chart. TAG is the only difference between before and after. */
import { test, expect, type Page, type TestInfo } from '@playwright/test';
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
const NOON = Date.UTC(2026, 11, 30, 12, 5);
/** a page of the app with the 4h BTC feed (real candles) in place, for the pictures that need the real BTC price */
async function btcPage(ctx: import('@playwright/test').BrowserContext, path: string) {
  const page = await ctx.newPage(); await page.clock.install({ time: new Date(NOON) }); const t0 = Date.now();
  const feed: Feed = { rowsFor: (iv) => (iv === '4h' ? REAL4H : iv === '1h' ? BTC1H : null), nowMs: () => NOON + (Date.now() - t0), symbol: 'BTCUSDT', price: 0, mainIv: '4h' }; const last = closedRows({ ...feed, nowMs: () => NOON }, '4h')!.slice(-1)[0]; feed.price = last[4];
  await candles(page, feed); await sockets(page, feed); await tickers(page, 'BTCUSDT', last[4]); await snapshot(page, feed, 'btc'); await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); return { page, price: last[4] };
}
/* ───── THE OWNER'S PICTURES FOR THE NEXT RELEASE (QA, 1 Jan): #3778. Before = the live build (main), after = the PR head. 390 and 1440, dark. Pictures named owner-nN-what-WIDTH-TAG. Every scene checks its subject before it counts (checked on the AFTER build only). ───── */
const AFTER = (TAG as string) === 'after';
test.beforeEach(({}, ti) => { test.skip(!/^n2c/.test(ti.title), 'only n2c'); });
const must = (ok: boolean, msg: string) => { if (AFTER && !ok) throw new Error(msg); else if (!ok) say(`(before build) ${msg}`); };
const SIZES: Array<[number, number]> = [[390, 844], [1440, 864]];
async function ctx2(browser: import('@playwright/test').Browser, w: number, h: number, acc: OwnAccount | null, lang: 'en' | 'ko' | 'zh' | 'ru' = 'en') {
  const mobile = w < 500 ? { hasTouch: true, isMobile: true } : {}; const loc = lang === 'ko' ? 'ko-KR' : lang === 'zh' ? 'zh-CN' : lang === 'ru' ? 'ru-RU' : 'en-US';
  const c = acc ? await signedInContext(browser, { email: acc.email, password: acc.password }, { viewport: { width: w, height: h }, theme: 'dark', context: { ...mobile, locale: loc, timezoneId: 'UTC' } }) : await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark', locale: loc, timezoneId: 'UTC', ...mobile });
  await c.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, lang);
  return c;
}
const textOf = (page: Page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
for (const [w, h] of SIZES) {
  test(`n1 set-up step ${w}`, async ({ browser }, ti) => { const a = await acct('fresh'); const ctx = await ctx2(browser, w, h, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); const t = await textOf(page); say(`n1 ${w}: ${t.slice(0, 260)}`); must(/Optional/i.test(t), 'n1: the set-up step does not say Optional'); await shot(page, ti, 'n1-setup-step', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`n2 upgrade signed out ${w}`, async ({ browser }, ti) => { const ctx = await ctx2(browser, w, h, null); try { const page = await ctx.newPage(); await walk(page); await page.goto('/upgrade', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); const t = await textOf(page); const n = await page.getByTestId('upgrade-new-account-trial').count(); say(`n2 ${w}: trial line testid count ${n}; words ${/14 days of Pro free/.test(t)}`); must(n === 1 && /Your first account comes with 14 days of Pro free, no card required\./.test(t), 'n2: the trial line is not under the prices exactly once'); await shot(page, ti, 'n2a-upgrade-prices', w); await page.getByTestId('upgrade-new-account-trial').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.evaluate(() => window.scrollBy(0, 200)).catch(() => undefined); await shot(page, ti, 'n2b-upgrade-trial-line-and-texts', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`n2c upgrade demo chart ${w}`, async ({ browser }, ti) => { const ctx = await ctx2(browser, w, h, null); try { const page = await ctx.newPage(); await walk(page); await page.goto('/upgrade', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(5000); const demo = page.getByTestId('upgrade-demo'); const n = await demo.count(); const box0 = n ? await demo.first().boundingBox() : null; await demo.first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(9000); const info = n ? await demo.first().evaluate((e) => { const c = e.querySelectorAll('canvas').length, i = e.querySelectorAll('img,svg,video').length; const r = e.getBoundingClientRect(); return { canvases: c, media: i, h: Math.round(r.height), w: Math.round(r.width), text: (e as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 80) }; }) : null; say(`n2c ${w}: demo count ${n}, box before scroll ${JSON.stringify(box0)}, after 9 s ${JSON.stringify(info)}`); await shot(page, ti, 'n2c-upgrade-demo-chart', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`n4 upgrade trial days left ${w}`, async ({ browser }, ti) => { const a = await acct('trial'); const ctx = await ctx2(browser, w, h, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/upgrade', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); const t = await textOf(page); const m = /([^.]{0,60}days? left[^.]{0,80})/i.exec(t)?.[1] ?? ''; say(`n4 upgrade ${w}: "${m}"; notice rows on the page: ${await page.locator('.notice-row').count()}`); must(/\b\d+ days? (left|of your trial)/i.test(t) || /trial/i.test(m), 'n4: no trial days left on /upgrade'); await shot(page, ti, 'n4a-upgrade-top', w); await page.getByTestId('upgrade-trial-line').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.evaluate(() => window.scrollBy(0, 120)).catch(() => undefined); await shot(page, ti, 'n4b2-upgrade-trial-days-line', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`n4b settings trial days added ${w}`, async ({ browser }, ti) => { const a = await acct('paid-left'); const up = psql(`update ${P}user_subscriptions set trial_added_seconds = ${9 * 86400} where user_id = '${a.id}'`); say(`n4b: trial_added_seconds written: ${up.ok} ${up.err.slice(0, 80)}`); const ctx = await ctx2(browser, w, h, a); try { const page = await ctx.newPage(); await walk(page); await page.goto('/settings', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); const n = await page.getByTestId('sub-trial-days-added').count(); say(`n4b ${w}: sub-trial-days-added ${n}: ${n ? await page.getByTestId('sub-trial-days-added').first().innerText({ timeout: 3000 }).catch(() => '-') : '-'}`); must(n === 1, 'n4b: Settings does not show the trial days added'); await (n ? page.getByTestId('sub-trial-days-added').first() : page.getByText(/Manage or cancel|Subscription/i).first()).scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined); await shot(page, ti, 'n4b-settings-trial-days-added', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`n5 arena with a notice row ${w}`, async ({ browser }, ti) => { const a = await acct('done'); const ctx = await ctx2(browser, w, h, a); try { const { page } = await btcPage(ctx, '/arena?coin=btc&tf=4h'); const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.notice-row')).map((e) => ({ id: e.getAttribute('data-testid'), h: Math.round(e.getBoundingClientRect().height) }))); const ends = await page.evaluate(() => { const b = (id: string) => { const e = document.getElementById(id) ?? document.querySelector(`[data-arena-part="${id}"]`); return e ? Math.round(e.getBoundingClientRect().bottom) : null; }; return { chart: b('chart'), strategy: b('arena-panel-strategy'), vh: innerHeight, noticeH: getComputedStyle(document.documentElement).getPropertyValue('--notice-h') }; }); say(`n5 ${w}: notice rows ${JSON.stringify(rows)}; bottoms ${JSON.stringify(ends)}`); must(rows.length >= 1, 'n5: no notice row on the Arena'); if (w >= 1440) must((ends.strategy ?? 0) <= ends.vh, `n5: the strategy panel ends at ${ends.strategy}, below the ${ends.vh} px window`); await shot(page, ti, 'n5-arena-notice-row', w); } finally { await ctx.close().catch(() => undefined); } });
  test(`n6 withdrawal texts ${w}`, async ({ browser }, ti) => { const ctx = await ctx2(browser, w, h, null); try { const page = await ctx.newPage(); await page.goto('/refund', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(5000); const t = await textOf(page); say(`n6 ${w}: withdraw words ${/withdraw from your subscription within 14 days/i.test(t)}`); must(/withdraw from your subscription within 14 days/i.test(t), 'n6: the Refund page does not carry the withdrawal text'); await shot(page, ti, 'n6-refund-withdrawal', w, true); } finally { await ctx.close().catch(() => undefined); } });
}
for (const lang of ['en', 'ko', 'zh', 'ru'] as const) test(`n3 no-trial line ${lang} 390`, async ({ browser }, ti) => {
  const a = await acct('done'); expect(psql(`update ${P}user_settings set language = '${lang}' where user_id = '${a.id}'`).ok).toBe(true); const ctx = await ctx2(browser, 390, 844, a, lang);
  try { const page = await ctx.newPage(); await walk(page); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(10_000); const row = page.getByTestId('no-trial-notice'); must((await row.count()) === 1, `n3 ${lang}: no no-trial notice`);
    const m = await row.evaluate((el) => { const tx = el.querySelector('.notice-row-text') as HTMLElement | null; return { text: tx?.innerText ?? '', clientH: tx?.clientHeight ?? 0, scrollH: tx?.scrollHeight ?? 0, rowH: Math.round(el.getBoundingClientRect().height) }; }).catch(() => ({ text: '', clientH: 0, scrollH: 0, rowH: 0 })); say(`n3 ${lang}: "${m.text}" row ${m.rowH}px, text box ${m.clientH}px of ${m.scrollH}px: ${m.scrollH > m.clientH + 1 ? 'CUT' : 'FITS'}`); must(m.text.length > 0 && m.scrollH <= m.clientH + 1, `n3 ${lang}: the notice text is cut`);
    await ti.attach(`owner-n3-no-trial-line-${lang}-390-${TAG}`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 300 } }), contentType: 'image/png' }); } finally { await ctx.close().catch(() => undefined); }
});
test('no unknown interval was asked', () => { if (bad.length) throw new Error(`unknown intervals: ${[...new Set(bad)].join(', ')}`); });
