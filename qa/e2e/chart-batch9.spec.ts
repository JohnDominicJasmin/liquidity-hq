/* BATCH 9, THE MAIN CHART: the browser cells (PM list T1, T3, T4, T6, T8). Runner, local database, Pro fixture A, the QA chart seam (window.__LHQ_QA_CHART__), AI and the alert routes STOOD IN (nothing billed, nothing stored). The cut-out cells for the same
 * bugs are in __tests__/chartBatch9Stubs.test.mts and __tests__/chartBatch9T3.test.mts (they run on every machine and print what the code does).
 * Dispatch: -f spec=chart-batch9 -f project=desktop (no env needed). Red on dev, green when the batch is fixed. One [B9] line per fact.
 *   T1  draw a horizontal line, pick H-Line again, draw a second: both are there, also after a reload; the same for the trend line
 *   T3  PEPE and SATS: the lines a read draws (stubbed read, levels in the price the chart shows) all lie inside the chart's range
 *   T4  the kline socket drops in the middle of a candle: after the reconnect that candle has the final high, low and close, and no candle is missing or doubled (fake venue: a candle's path is a function of the clock)
 *   T6  PEPE: a price typed at the chart's price is stored per token, the line is drawn at the chart's height, and a drag and back leaves it where it was
 *   T8  Clear all leaves the ribbon, the support and resistance lines and the alert lines (and removes the drawing)
 * WHAT IT CANNOT PROVE: how any of it looks. T3 here covers the drawing side only: the server's own levels are in the cut-out cell. */
import { test, expect, type Page, type Browser, type BrowserContext } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Ov = { id: string; name: string; groupId: string | null; points: Array<{ timestamp?: number; value?: number }>; pixels: Array<{ x: number | null; y: number | null }> };
type Snap = { coin: string; tf: string; candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number }>; overlays: Ov[] };
const snapOf = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Snap | null>;
const need = async (page: Page): Promise<Snap> => { const s = await snapOf(page); expect(s, 'the QA chart seam returned nothing (this build has no seam)').not.toBeNull(); return s!; };
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const say = (c: string) => console.log(`[B9] ${c}`);

async function open(browser: Browser, coin: string, tf: string, o: { socket?: boolean; w?: number; h?: number } = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: o.w ?? 1280, height: o.h ?? 1000 }, theme: 'dark' }); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); if (o.socket !== false) await installSyntheticSocket(page);
  return { ctx, page };
}
async function ready(page: Page, coin: string, tf: string) { await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(9000); await expect(page.locator('.klc-draw-btn').first(), 'no chart toolbar').toBeVisible({ timeout: 30_000 }); }
const canvasBox = async (page: Page) => (await page.locator('.klc-canvas').first().boundingBox())!;

/* ═════════════ T1 ═════════════ */
const userLines = async (page: Page, name: string) => (await need(page)).overlays.filter((o) => o.groupId === 'user_drawing' && o.name === name);
async function pickTool(page: Page, label: RegExp) { await page.locator('.klc-draw-btn').first().click(); await page.locator('.klc-draw-item', { hasText: label }).first().click(); await page.waitForTimeout(300); }
for (const [name, label, clicks] of [['horizontalStraightLine', /H-Line/i, 1], ['straightLine', /Trend/i, 2]] as const) test(`T1 ${name}: pick the tool again, draw a second: both are there, also after a reload`, async ({ browser }) => {
  const { ctx, page } = await open(browser, 'btc', '15m');
  try {
    await ready(page, 'btc', '15m');
    const b = await canvasBox(page);
    const draw = async (fy: number) => { for (let i = 0; i < clicks; i++) { await page.mouse.move(b.x + b.width * (0.35 + 0.15 * i), b.y + b.height * (fy + 0.06 * i)); await page.mouse.click(b.x + b.width * (0.35 + 0.15 * i), b.y + b.height * (fy + 0.06 * i)); await page.waitForTimeout(700);   /* klinecharts keeps a 500 ms double-click window: a second click inside it at another spot is swallowed and the line stays unfinished (PM, 26 Dec; run 51854323071 was red for this) */ await page.waitForTimeout(300); } await page.waitForTimeout(500); };
    await pickTool(page, label); await draw(0.30);
    const first = (await userLines(page, name)).length; say(`T1 ${name}: after the first one: ${first}`); expect(first, 'CONTROL: the first line was drawn').toBe(1);
    await pickTool(page, label);                       // the same tool again
    const afterPick = (await userLines(page, name)).length; say(`T1 ${name}: right after picking it again: ${afterPick} drawn`);
    await draw(0.55);
    const second = (await userLines(page, name)).length; say(`T1 ${name}: after the second: ${second}`);
    expect(second, `picking ${name} again and drawing a second should leave two lines; the chart holds ${second}`).toBe(2);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000);
    const reloaded = (await userLines(page, name)).length; say(`T1 ${name}: after a reload: ${reloaded}`);
    expect(reloaded, `after a reload both lines should be back; the chart holds ${reloaded}`).toBe(2);
  } finally { await ctx.close().catch(() => {}); }
});

/* T1u: THE UNFINISHED CASE. After one finished trend line, pick the tool again, click ONCE (the new line is unfinished), pick the tool again: only that unfinished line is cancelled, the earlier one stays. */
test('T1u straightLine: picking the tool again while a line is still being drawn cancels only that line and keeps the earlier one', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'btc', '15m');
  try {
    await ready(page, 'btc', '15m'); const b = await canvasBox(page); const at = (fx: number, fy: number) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy });
    await pickTool(page, /Trend/i); const p1 = at(0.35, 0.30), p2 = at(0.50, 0.36); await page.mouse.move(p1.x, p1.y); await page.mouse.click(p1.x, p1.y); await page.waitForTimeout(700); await page.mouse.move(p2.x, p2.y); await page.mouse.click(p2.x, p2.y); await page.waitForTimeout(700);
    const first = (await userLines(page, 'straightLine')).length; say(`T1u: after the first finished line: ${first}`); expect(first, 'CONTROL: the first line was drawn').toBe(1);
    await pickTool(page, /Trend/i); const p3 = at(0.35, 0.55); await page.mouse.move(p3.x, p3.y); await page.mouse.click(p3.x, p3.y); await page.waitForTimeout(700);   // ONE click: the second line is unfinished
    const started = (await userLines(page, 'straightLine')).length; say(`T1u: after one click of a second line: ${started}`); expect(started, 'CONTROL: the second line was started').toBe(2);
    await pickTool(page, /Trend/i); const kept = (await userLines(page, 'straightLine')).length; say(`T1u: after picking the tool again: ${kept}`);
    expect(kept, 'picking the tool while a line was unfinished must cancel only that line and keep the finished one').toBe(1);
  } finally { await ctx.close().catch(() => {}); }
});

/* ═════════════ T3 (the drawing side) ═════════════ */
for (const coin of ['pepe', 'sats'] as const) test(`T3 ${coin}: the lines a read draws lie inside the chart's range`, async ({ browser }) => {
  const { ctx, page } = await open(browser, coin, '15m');
  let price = 0;
  const usage = { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 };
  await page.route('**/api/grok**', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 0, quick_limit: 50, deep_used: 0, deep_limit: 20 } }) });
    const p = price || 1; const lv = (m: number, type: string, label: string) => ({ price: p * m, type, label });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage, result: { signal: 'BULLISH', confidence: 60, entryLow: null, entryHigh: null, tp: null, sl: null, levels: [lv(0.985, 'support', 'S1'), lv(0.97, 'support', 'S2'), lv(1.015, 'resistance', 'R1'), lv(1.03, 'resistance', 'R2')], fixedLevels: { below: p * 0.99, above: p * 1.01 }, chartAnalysis: 'fixture', patterns: [], reasoning: 'fixture', catalysts: [], waitFor: 'fixture', bias: 'NEUTRAL', raidSetup: null, raidTarget: `${(p * 1.02).toPrecision(4)} - ${(p * 1.03).toPrecision(4)}`, raidTrigger: null, analyzedAt: Date.now(), tf: '15m', session: 'fixture', priceAtAnalysis: p } }) });
  });
  try {
    await ready(page, coin, '15m');
    const s0 = await need(page); expect(s0.candles.length, 'CONTROL: the chart holds candles').toBeGreaterThan(30);
    price = s0.candles[s0.candles.length - 1].close;
    await page.getByRole('button', { name: /quick/i }).first().click(); await page.waitForTimeout(6000);
    const s = await need(page); const lines = s.overlays.filter((o) => o.groupId === 'read_overlay');
    const lo = Math.min(...s.candles.map((c) => c.low)), hi = Math.max(...s.candles.map((c) => c.high));
    say(`T3 ${coin}: chart range ${lo.toPrecision(5)} to ${hi.toPrecision(5)}, last close ${price.toPrecision(5)}; ${lines.length} read overlay(s)`);
    expect(lines.length, 'CONTROL: the stubbed read drew lines').toBeGreaterThan(0);
    const out = lines.flatMap((o) => o.points.map((p) => p.value ?? NaN)).filter((v) => !(v >= lo * 0.9 && v <= hi * 1.1));
    say(`T3 ${coin}: values outside the chart's range (with 10 % room): ${out.map((v) => v.toPrecision(5)).join(', ') || 'none'}`);
    expect(out, `read lines outside the chart's range ${lo.toPrecision(5)} to ${hi.toPrecision(5)}`).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

/* ═════════════ T4 ═════════════ */
const IV = 60_000;
const venuePath = (t: number) => 60_000 + 40 * Math.sin(t / 7_000);
/** the candle that opens at `start` as the venue has it at `upTo` (its path sampled every second) */
function venueCandle(start: number, upTo: number) {
  const end = Math.min(upTo, start + IV); const xs: number[] = []; for (let t = start; t <= end; t += 1000) xs.push(venuePath(t));
  return { open: xs[0], close: xs[xs.length - 1], high: Math.max(...xs), low: Math.min(...xs) };
}
test('T4 the kline socket drops in the middle of a candle: after the reconnect that candle is final and no candle is missing or doubled', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'btc', '1m', { socket: false });
  let outageUntil = 0; let connects = 0; let reconnectedAt = 0; const sockets: Array<{ close: (o?: { code?: number }) => Promise<void> | void }> = [];
  const topicOf = (m: string) => m.match(/"(kline\.[^"]+)"/)?.[1];
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {
    ws.onMessage((m) => {
      const text = typeof m === 'string' ? m : m.toString();
      if (/"op":"ping"/.test(text)) { try { ws.send(JSON.stringify({ op: 'pong' })); } catch { /* closed */ } return; }
      const topic = topicOf(text); if (!/"op":"subscribe"/.test(text) || !topic) return;
      if (Date.now() < outageUntil) { try { void ws.close({ code: 1000 }); } catch { /* gone */ } return; }
      connects++; if (connects > 1 && !reconnectedAt) reconnectedAt = Date.now(); sockets.push(ws);
      try { ws.send(JSON.stringify({ op: 'subscribe', success: true })); } catch { /* closed */ }
      const emit = () => { const start = Math.floor(Date.now() / IV) * IV; const c = venueCandle(start, Date.now()); try { ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{ start, end: start + IV - 1, interval: '1', open: String(c.open), close: String(c.close), high: String(c.high), low: String(c.low), volume: '10', turnover: '600000', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    });
  });
  await page.route('**/api/market/klines**', async (r) => {
    const u = new URL(r.request().url()); const iv = u.searchParams.get('interval') ?? '1'; const limit = Math.min(Number(u.searchParams.get('limit') ?? 300), 1000);
    const ms = /^\d+$/.test(iv) ? Number(iv) * 60_000 : iv === 'D' ? 86_400_000 : /m$/.test(iv) ? parseInt(iv, 10) * 60_000 : /h$/.test(iv) ? parseInt(iv, 10) * 3_600_000 : 60_000;
    const now = Date.now(); const cur = Math.floor(now / ms) * ms; const rows: string[][] = [];
    for (let k = 0; k < limit; k++) { const start = cur - k * ms; const c = venueCandle(start, Math.min(now, start + ms)); rows.push([String(start), String(c.open), String(c.high), String(c.low), String(c.close), '10', '600000']); }
    const closedOnly = u.searchParams.get('closed') === '1'; const list = closedOnly ? rows.slice(1) : rows;
    if (u.searchParams.get('source') === 'bybit') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, result: { list } }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([...list].reverse().map((x) => [Number(x[0]), x[1], x[2], x[3], x[4], x[5], Number(x[0]) + ms - 1, '0', 0, '0', '0', '0'])) });
  });
  try {
    /* start about 4 s into a minute, so the cut is in the middle of a candle and the outage runs across the next boundary */
    const wait = (IV - (Date.now() % IV) + 4_000) % IV; await page.waitForTimeout(wait);
    await ready(page, 'btc', '1m');
    expect(connects, 'CONTROL: the chart opened a kline socket through the fake venue').toBeGreaterThan(0);
    await page.waitForTimeout(3_000);
    { const at = Date.now() % IV; if (at > 35_000 || at < 6_000) await page.waitForTimeout(((IV - at) % IV) + 6_000); }   // the cut must fall well inside a candle
    const cutAt = Date.now(); const candleStart = Math.floor(cutAt / IV) * IV;
    outageUntil = candleStart + IV + 12_000;                                        // no feed for the rest of this candle and 12 s of the next one
    for (const s of sockets.splice(0)) { try { await s.close({ code: 1000 }); } catch { /* gone */ } }   // the venue drops the kline socket in the middle of the candle
    await expect.poll(() => reconnectedAt, { timeout: 120_000, intervals: [1000], message: 'the chart did not reconnect after the outage' }).toBeGreaterThan(0);
    await page.waitForTimeout(15_000);
    const s = await need(page); const final = venueCandle(candleStart, candleStart + IV);
    const bar = s.candles.find((c) => c.timestamp === candleStart);
    say(`T4 the candle cut at ${new Date(cutAt).toISOString().slice(14, 19)}: chart high ${bar?.high.toFixed(2)} low ${bar?.low.toFixed(2)} close ${bar?.close.toFixed(2)}; the venue's final high ${final.high.toFixed(2)} low ${final.low.toFixed(2)} close ${final.close.toFixed(2)}`);
    expect(bar, 'the candle that was cut is not on the chart').toBeTruthy();
    const near = (a: number, b: number) => Math.abs(a - b) <= 0.01;
    expect([near(bar!.high, final.high), near(bar!.low, final.low), near(bar!.close, final.close)], `the cut candle must have the final high, low and close (chart ${bar!.high.toFixed(2)} / ${bar!.low.toFixed(2)} / ${bar!.close.toFixed(2)}, final ${final.high.toFixed(2)} / ${final.low.toFixed(2)} / ${final.close.toFixed(2)})`).toEqual([true, true, true]);
    const ts = s.candles.map((c) => c.timestamp).slice(-30); const dup = ts.filter((t, i) => ts.indexOf(t) !== i); const gaps = ts.slice(1).map((t, i) => t - ts[i]).filter((d) => d !== IV);
    say(`T4 last 30 candles: ${dup.length} doubled, ${gaps.length} gap(s)`);
    expect(dup, 'a candle is doubled').toEqual([]); expect(gaps, 'a candle is missing (a step other than one minute)').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

/* ═════════════ T6 and T8 share the alert stand-in ═════════════ */
type Stored = { id: string; coin: string; target_price: number; direction: 'above' | 'below'; label: string };
async function alertRoutes(page: Page, initial: Stored[]) {
  const stored = [...initial]; const posts: Array<Record<string, unknown>> = []; const patches: Array<{ id: string; body: Record<string, unknown> }> = [];
  await page.route('**/api/price-alerts**', async (r) => {
    const req = r.request(); const u = new URL(req.url());
    if (req.method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: stored }) });
    if (req.method() === 'POST') { const b = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>; posts.push(b); const a: Stored = { id: `qa-alert-${posts.length}`, coin: String(b.coin), target_price: Number(b.target_price), direction: b.direction as 'above' | 'below', label: String(b.label ?? '') }; stored.push(a); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alert: a }) }); }
    if (req.method() === 'PATCH') { const b = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>; const id = u.searchParams.get('id') ?? ''; patches.push({ id, body: b }); const a = stored.find((x) => x.id === id); if (a) a.target_price = Number(b.target_price); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { stored, posts, patches };
}
test('T6 PEPE: a price typed at the chart\'s price is stored per token, drawn at the chart\'s height, and unchanged after a drag and back', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'pepe', '15m');
  const al = await alertRoutes(page, []);
  try {
    await ready(page, 'pepe', '15m');
    const s0 = await need(page); const chartPrice = Number(s0.candles[s0.candles.length - 1].close.toPrecision(4));
    await page.locator('button.arena-ask-grok-btn', { has: page.locator('.arena-btn-txt', { hasText: /alert/i }) }).first().click(); await page.waitForTimeout(800);
    const form = page.locator('[data-arena-part="price-alert-form"]'); await expect(form, 'the alert form did not open for PEPE').toBeVisible({ timeout: 15_000 });
    await form.locator('input[type="number"]').first().fill(String(chartPrice));
    await form.locator('button', { hasText: /PEPE/i }).first().click(); await page.waitForTimeout(2500);
    expect(al.posts.length, 'CONTROL: the alert was sent').toBe(1);
    const stored = Number(al.posts[0].target_price); say(`T6 typed ${chartPrice} (the chart's price) -> sent as ${stored}`);
    expect(Math.abs(stored * 1000 - chartPrice) / chartPrice, `the typed chart price ${chartPrice} must be stored per token (${chartPrice / 1000}), it was sent as ${stored}`).toBeLessThan(1e-6);
    const line = async () => (await need(page)).overlays.find((o) => o.groupId === 'price_alerts');
    const l0 = await line(); expect(l0, 'the alert line is not on the chart').toBeTruthy();
    const drawn = l0!.points[0].value!; say(`T6 the line is drawn at ${drawn}; the chart's price was ${chartPrice}`);
    expect(Math.abs(drawn - chartPrice) / chartPrice, `the line must be drawn at the chart's height (${chartPrice}), it is at ${drawn}`).toBeLessThan(0.002);
    /* a drag down and back */
    const b = await canvasBox(page); const y0 = b.y + (l0!.pixels[0].y ?? 0); const x = b.x + b.width * 0.5;
    await page.mouse.move(x, y0); await page.mouse.down(); await page.mouse.move(x, y0 + 40, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1500);
    const l1 = await line(); say(`T6 after the drag down: line at ${l1?.points[0].value}; sent ${al.patches.map((p) => p.body.target_price).join(', ')}`);
    const y1 = b.y + ((l1?.pixels[0].y) ?? y0 + 40);
    await page.mouse.move(x, y1); await page.mouse.down(); await page.mouse.move(x, y0, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1500);
    const l2 = await line(); const last = al.patches.length ? Number(al.patches[al.patches.length - 1].body.target_price) : NaN;
    say(`T6 after dragging back: line at ${l2?.points[0].value}; last sent ${last}`);
    expect(al.patches.length, 'CONTROL: the drags were sent').toBeGreaterThanOrEqual(2);
    expect(Math.abs(last * 1000 - chartPrice) / chartPrice, `after a drag and back the alert must be where it started (${chartPrice / 1000} per token); the last update sent ${last}`).toBeLessThan(0.01);
    expect(Math.abs((l2?.points[0].value ?? NaN) - chartPrice) / chartPrice, 'after a drag and back the line is not where it started').toBeLessThan(0.01);
  } finally { await ctx.close().catch(() => {}); }
});

test('T8 Clear all removes the drawing and leaves the ribbon, the support and resistance lines and the alert lines', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'btc', '15m');
  await alertRoutes(page, [{ id: 'qa-alert-0', coin: 'btc', target_price: 70_000, direction: 'above', label: '' }]);
  try {
    await ready(page, 'btc', '15m');
    for (const btn of await page.locator('.klc-layer-btn[aria-pressed="false"]').all()) await btn.click().catch(() => {});   // every layer on
    await page.waitForTimeout(2500);
    const count = async () => { const o = (await need(page)).overlays; return { ribbon: o.filter((x) => x.name === 'emaRibbonLine').length, sr: o.filter((x) => x.groupId === 'sr_levels').length, alerts: o.filter((x) => x.groupId === 'price_alerts').length, drawn: o.filter((x) => x.groupId === 'user_drawing').length }; };
    await pickTool(page, /H-Line/i); const b = await canvasBox(page); await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.35); await page.waitForTimeout(800);
    const before = await count(); say(`T8 before Clear all: ${JSON.stringify(before)}`);
    expect([before.drawn > 0, before.ribbon > 0, before.sr > 0, before.alerts > 0], 'CONTROL: a drawing, the ribbon, support and resistance and an alert line are all on the chart before Clear all').toEqual([true, true, true, true]);
    await page.locator('.klc-draw-btn').first().click(); await page.locator('.klc-draw-clear').first().click(); await page.waitForTimeout(1500);
    const after = await count(); say(`T8 after Clear all: ${JSON.stringify(after)}`);
    expect(after.drawn, 'CONTROL: the drawing is removed').toBe(0);
    expect(after.ribbon, 'Clear all removed the EMA ribbon').toBe(before.ribbon);
    expect(after.sr, 'Clear all removed the support and resistance lines').toBe(before.sr);
    expect(after.alerts, 'Clear all removed the alert lines').toBe(before.alerts);
  } finally { await ctx.close().catch(() => {}); }
});
