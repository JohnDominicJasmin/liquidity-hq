/* THE LIVE CANDLE AND A SLOW FIRST FRAME (review finding d; Dev's branch fix/chart-live-candle-returns-to-its-own-market 8756f5ca4; PM 2 Jan 2027). Written rule of the fix: an errored or unopened stream hands over to the stand-in (the server's 1-minute feed) as before; an OPEN but SILENT stream stays, the stand-in runs BESIDE it, and Binance's first frame STOPS the stand-in so that only ONE stream moves the candle; switching the coin while the stand-in runs closes both. BTC 15m, signed in, recorded-free (the live price comes from the test's own socket frames).
 *   L0 CONTROL   frames from the start: one kline socket, the stand-in is never used
 *   L1 the kline socket is silent for 12 s then sends kline frames at price 47,123.45 every second: (a) the page does NOT close the silent socket on its own in those 12 s, (b) the stand-in's requests (our server's 1-minute candles) are made while it is silent (at least one), (c) after the first frame the stand-in makes NO further request for the rest of the visit (35 s), (d) exactly ONE kline socket was opened in all, (e) the chart's newest candle closes at 47,123.45 (the test's frame) and not at the stand-in's price
 *   L2 the kline socket stays silent for ever, the stand-in runs; the coin is switched in the app (scanner picker, ETH): the silent socket is closed by the page within 5 s and no stand-in request for BTC is made after the switch
 * RED on 4305493e5: in L1 the page closes the silent socket at about 10 s (a), opens no other (d), and the stand-in polls to the end (c). Local build on the runner, dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 400_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[LATE] ${s}`);
const PRICE = '47123.45';
const kline = (sym: string) => { const now = Date.now(); const t = Math.floor(now / 900_000) * 900_000; return JSON.stringify({ e: 'kline', E: now, s: sym, k: { t, T: t + 899_999, s: sym, i: '15m', o: PRICE, c: PRICE, h: PRICE, l: PRICE, v: '10', n: 5, x: false, q: '1', V: '5', Q: '1', B: '0' } }); };
type Sock = { at: number; closedByPage: number | null; url: string };
async function visit(browser: import('@playwright/test').Browser, mode: 'frames' | 'late' | 'silent', after?: (page: Page, socks: Sock[], feed: Array<{ at: number; sym: string }>, t0: number) => Promise<void>) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const t0 = Date.now(); const socks: Sock[] = []; const feed: Array<{ at: number; sym: string }> = [];
  page.on('request', (r) => { const m = /\/api\/market\/klines\?[^#]*source=binance-futures[^#]*symbol=([A-Z0-9]+)[^#]*interval=1m[^#]*limit=2/.exec(r.url()) ?? /\/api\/market\/klines\?[^#]*symbol=([A-Z0-9]+)[^#]*source=binance-futures[^#]*interval=1m[^#]*limit=2/.exec(r.url()); if (m) feed.push({ at: Math.round((Date.now() - t0) / 1000), sym: m[1] }); });
  if (mode === 'frames') await installSyntheticSocket(page, { everyMs: 1000 });
  await page.routeWebSocket(/stream\.bybit\.com/, (ws) => { const rec: Sock = { at: Math.round((Date.now() - t0) / 1000), closedByPage: null, url: ws.url().slice(0, 100) }; socks.push(rec); ws.onClose(() => { if (rec.closedByPage === null) rec.closedByPage = Math.round((Date.now() - t0) / 1000); }); });   /* a Bybit socket of the old coin must close too (it stays silent here) */
  await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com/, (ws) => {
    const url = ws.url(); const isKline = /kline_/.test(url); const rec: Sock = { at: Math.round((Date.now() - t0) / 1000), closedByPage: null, url: url.slice(0, 100) }; if (isKline) socks.push(rec); ws.onClose(() => { if (rec.closedByPage === null) rec.closedByPage = Math.round((Date.now() - t0) / 1000); });
    if (!isKline) { const sym = 'BTCUSDT'; const tick = () => { try { ws.send(JSON.stringify({ stream: 'btcusdt@ticker', data: { e: '24hrTicker', s: sym, c: PRICE, P: '0', p: '0', h: PRICE, l: PRICE, v: '1', q: '1' } })); } catch { /* gone */ } }; tick(); const tm = setInterval(tick, 1000); ws.onClose(() => clearInterval(tm)); return; }
    if (mode === 'late') { setTimeout(() => { const sym = (/streams=([a-z0-9]+)@kline/.exec(url)?.[1] ?? 'btcusdt').toUpperCase(); const send = () => { try { ws.send(kline(sym)); } catch { /* gone */ } }; send(); const tm = setInterval(send, 1000); ws.onClose(() => clearInterval(tm)); }, 12_000); }
    /* mode 'silent': nothing is ever sent; mode 'frames': the synthetic socket helper handles the others */
  });
  try { await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); if (after) await after(page, socks, feed, t0); else await page.waitForTimeout(50_000); const candle = await page.evaluate(() => { const c = ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ close: number }> } } }).__LHQ_QA_CHART__?.get().candles ?? []); return c.length ? c[c.length - 1].close : null; }); return { socks, feed, candle }; }
  finally { await ctx.close().catch(() => undefined); }
}
test('L0. CONTROL: frames from the start: one kline socket, the stand-in is not used', async ({ browser }) => { const r = await visit(browser, 'frames'); say(`control: kline sockets ${JSON.stringify(r.socks)}; stand-in requests ${r.feed.length}`); expect(r.socks.length, 'a kline socket was opened').toBeGreaterThanOrEqual(1); expect(r.feed.length, 'the stand-in is not used').toBe(0); });
test('L1. a first frame after 12 s: the silent socket stays, the stand-in runs beside it, the first frame stops the stand-in, one stream moves the candle', async ({ browser }) => {
  const r = await visit(browser, 'late'); const silentUntil = 12; say(`late first frame: kline sockets ${JSON.stringify(r.socks)}; stand-in requests at seconds ${JSON.stringify(r.feed.map((f) => f.at))}; the newest candle closes at ${r.candle}`);
  const kl = r.socks.filter((s) => /kline_/.test(s.url)); const first = kl[0]; const bad: string[] = [];
  if (!first) bad.push('no kline socket was opened'); else if (first.closedByPage !== null && first.closedByPage <= silentUntil + 1) bad.push(`(a) the page closed the silent socket at second ${first.closedByPage} (opened at ${first.at}), before the first frame`);
  if (!r.feed.some((f) => f.at <= silentUntil + 3)) bad.push('(b) the stand-in made no request while the socket was silent'); const late = r.feed.filter((f) => f.at > silentUntil + 16); if (late.length) bad.push(`(c) the stand-in still asked ${late.length} times after the first frame (seconds ${JSON.stringify(late.map((f) => f.at))})`);
  if (kl.length !== 1) bad.push(`(d) ${kl.length} Binance kline sockets were opened, wanted exactly one`); if (r.candle === null || Math.abs(r.candle - Number(PRICE)) > 1) bad.push(`(e) the newest candle closes at ${r.candle}, wanted ${PRICE} (the frame of the test)`);
  expect(bad, bad.join('\n')).toEqual([]);
});
test('L2. the stand-in runs beside a silent socket; the coin is switched in the app: the silent socket is closed and the stand-in stops for the old coin', async ({ browser }) => {
  const r = await visit(browser, 'silent', async (page, socks, feed, t0) => {
    await page.waitForTimeout(12_000); say(`before the switch: kline sockets ${JSON.stringify(socks)}; stand-in requests ${feed.length}`); const tSwitch = Date.now();
    const trig = page.locator('[data-testid="scanner-trigger"]').first(); await trig.click({ timeout: 10_000 }).catch(() => say('the coin picker could not be opened')); await page.waitForTimeout(1500);
    await page.getByRole('button', { name: /^ETH\b/ }).or(page.getByText(/^ETH$/)).first().click({ timeout: 8000 }).catch(() => say('ETH could not be picked')); await page.waitForTimeout(500);
    (page as unknown as { __tSwitch: number }).__tSwitch = Math.round((tSwitch - t0) / 1000); await page.waitForTimeout(20_000);
  });
  const sw = 12; const btc = r.socks.filter((s) => /btcusdt/i.test(s.url) || /bybit/i.test(s.url));   /* every Binance kline socket and every Bybit socket of the old coin */ say(`after the switch: kline sockets ${JSON.stringify(r.socks)}; stand-in requests ${JSON.stringify(r.feed)}`);
  const bad: string[] = []; if (!btc.length) bad.push('no old-coin socket was seen'); for (const k of btc) if (k.closedByPage === null || k.closedByPage > sw + 8) bad.push(`an old-coin socket (${k.url.slice(0, 60)}) was not closed within 5 s of the switch (closed at ${k.closedByPage ?? 'never'})`);
  const stale = r.feed.filter((f) => f.sym === 'BTCUSDT' && f.at > sw + 8); if (stale.length) bad.push(`the stand-in still asked for BTC ${stale.length} times after the switch`);
  expect(bad, bad.join('\n')).toEqual([]);
});
