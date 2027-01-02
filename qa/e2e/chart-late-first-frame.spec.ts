/* THE LIVE CANDLE AND A SLOW FIRST FRAME (review finding d; Dev's branch fix/chart-live-candle-returns-to-its-own-market 8756f5ca4 + 74b8f5aa5; PM 2 Jan 2027, corrected by PM the same day). Written rule of the fix: an errored or unopened stream hands over to the stand-in as before; an OPEN but SILENT stream stays, the stand-in runs BESIDE it, and Binance's first frame ends the stand-in.
 * THE STAND-IN DEPENDS ON THE COIN (KLineProChart.tsx: `if (bybitSym) startBybit(...) else startServerFeed()`): a coin WITH a Bybit pair (BTC) is stood in by the BYBIT STREAM (wss://stream.bybit.com/v5/public/linear or its bytick.com mirror); only a coin WITHOUT a Bybit pair uses our server's 1-minute candles (/api/market/klines ... interval=1m&limit=2).
 *   L0 CONTROL   frames from the start: one kline socket, the stand-in is never used
 *   L1 BTC: the Binance kline socket is open but silent for 12 s, then sends frames at 47,123.45; the Bybit stand-in sends its own price 46,000.00 meanwhile. (a) the page does NOT close the silent Binance socket, (b) a Bybit kline socket for BTC is opened while Binance is silent, (c) the page closes that Bybit socket soon after Binance's first frame, (d) exactly one Binance kline socket, (e) the candle ends at Binance's price, not Bybit's
 *   L2 BTC: the Binance socket stays silent and the Bybit stand-in runs; the coin is switched to ETH: EVERY BTC socket (Binance and Bybit) is closed within 8 s and no socket for BTC is opened after the switch (the old version counted requests that never happen for BTC)
 *   L3 a coin WITHOUT a Bybit pair (copper): the stand-in is our server's 1-minute candles: requests while silent, none after the first frame, one Binance socket, the candle ends at Binance's price
 * RED on 4305493e5: in L1 the page closes the silent socket at about 10 s (a), the Bybit stand-in stays for the whole visit (c) and the candle ends at Bybit's price (e). Local build on the runner, dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 400_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[LATE] ${s}`);
const PRICE = '47123.45', BYBIT_PRICE = '46000.00';
const kline = (sym: string) => { const now = Date.now(); const t = Math.floor(now / 900_000) * 900_000; return JSON.stringify({ e: 'kline', E: now, s: sym, k: { t, T: t + 899_999, s: sym, i: '15m', o: PRICE, c: PRICE, h: PRICE, l: PRICE, v: '10', n: 5, x: false, q: '1', V: '5', Q: '1', B: '0' } }); };
type Sock = { venue: 'binance' | 'bybit'; at: number; closedByPage: number | null; url: string; topic: string | null };
const secs = (t0: number) => Math.round((Date.now() - t0) / 1000);
async function visit(browser: import('@playwright/test').Browser, o: { mode: 'frames' | 'late' | 'silent'; coin: string; sym: string }, after?: (page: Page, socks: Sock[], feed: Array<{ at: number; sym: string }>, t0: number) => Promise<number | void>) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const t0 = Date.now(); const socks: Sock[] = []; const feed: Array<{ at: number; sym: string }> = [];
  page.on('request', (r) => { const m = /\/api\/market\/klines\?[^#]*source=binance-futures[^#]*symbol=([A-Z0-9]+)[^#]*interval=1m[^#]*limit=2/.exec(r.url()) ?? /\/api\/market\/klines\?[^#]*symbol=([A-Z0-9]+)[^#]*source=binance-futures[^#]*interval=1m[^#]*limit=2/.exec(r.url()); if (m) feed.push({ at: secs(t0), sym: m[1] }); });
  if (o.mode === 'frames') await installSyntheticSocket(page, { everyMs: 1000 });
  /* the BYBIT stream (both hosts): records the subscription, answers it, and sends kline frames at ITS OWN price (46,000.00) so a candle that follows Bybit can be told from one that follows Binance */
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {
    const rec: Sock = { venue: 'bybit', at: secs(t0), closedByPage: null, url: ws.url().slice(0, 100), topic: null }; socks.push(rec); let tm: ReturnType<typeof setInterval> | null = null;
    ws.onClose(() => { if (rec.closedByPage === null) rec.closedByPage = secs(t0); if (tm) clearInterval(tm); });
    ws.onMessage((m) => { try { const msg = JSON.parse(String(m)) as { op?: string; args?: string[] }; if (msg.op === 'ping') { ws.send(JSON.stringify({ op: 'pong' })); return; } if (msg.op !== 'subscribe' || !msg.args?.[0]) return; rec.topic = msg.args[0]; ws.send(JSON.stringify({ op: 'subscribe', success: true }));
      const iv = Number(/^kline\.(\d+)\./.exec(rec.topic)?.[1] ?? 15); const step = iv * 60_000; const send = () => { try { const now = Date.now(), start = Math.floor(now / step) * step; ws.send(JSON.stringify({ topic: rec.topic, type: 'snapshot', ts: now, data: [{ start, end: start + step - 1, interval: String(iv), open: BYBIT_PRICE, close: BYBIT_PRICE, high: BYBIT_PRICE, low: BYBIT_PRICE, volume: '10', turnover: '1', confirm: false, timestamp: now }] })); } catch { /* gone */ } }; send(); tm = setInterval(send, 1000); } catch { /* not ours */ } });
  });
  /* mode 'frames': the synthetic socket helper answers the Binance sockets; here they are only counted (a handler of ours registered after it would silence it) */
  if (o.mode === 'frames') page.on('websocket', (ws) => { const u = ws.url(); if (/binance\.com/.test(u) && /kline_/.test(u)) socks.push({ venue: 'binance', at: secs(t0), closedByPage: null, url: u.slice(0, 100), topic: (/([a-z0-9]+)@kline/.exec(u)?.[1] ?? '').toUpperCase() || null }); });
  else await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com/, (ws) => {
    const url = ws.url(); const isKline = /kline_/.test(url); const rec: Sock = { venue: 'binance', at: secs(t0), closedByPage: null, url: url.slice(0, 100), topic: (/([a-z0-9]+)@kline/.exec(url)?.[1] ?? '').toUpperCase() || null }; if (isKline) socks.push(rec); ws.onClose(() => { if (rec.closedByPage === null) rec.closedByPage = secs(t0); });
    if (!isKline) { const tick = () => { try { ws.send(JSON.stringify({ stream: `${o.sym.toLowerCase()}@ticker`, data: { e: '24hrTicker', s: o.sym, c: PRICE, P: '0', p: '0', h: PRICE, l: PRICE, v: '1', q: '1' } })); } catch { /* gone */ } }; tick(); const tm = setInterval(tick, 1000); ws.onClose(() => clearInterval(tm)); return; }
    if (o.mode === 'late') { setTimeout(() => { const sym = (/([a-z0-9]+)@kline/.exec(url)?.[1] ?? o.sym.toLowerCase()).toUpperCase(); const send = () => { try { ws.send(kline(sym)); } catch { /* gone */ } }; send(); const tm = setInterval(send, 1000); ws.onClose(() => clearInterval(tm)); }, 12_000); }
    /* mode 'silent': nothing is ever sent; mode 'frames': the synthetic socket helper handles the others */
  });
  try { await gotoSignedIn(page, `/arena?coin=${o.coin}&tf=15m`); let tSwitch: number | null = null; if (after) { const v = await after(page, socks, feed, t0); if (typeof v === 'number') tSwitch = v; } else await page.waitForTimeout(50_000);
    const candle = await page.evaluate(() => { const c = ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ close: number }> } } }).__LHQ_QA_CHART__?.get().candles ?? []); return c.length ? c[c.length - 1].close : null; }); return { socks, feed, candle, tSwitch }; }
  finally { await ctx.close().catch(() => undefined); }
}
test('L0. CONTROL: frames from the start: one kline socket, the stand-in is not used', async ({ browser }) => { const r = await visit(browser, { mode: 'frames', coin: 'btc', sym: 'BTCUSDT' }); say(`control: sockets ${JSON.stringify(r.socks)}; server-feed requests ${r.feed.length}`); /* the synthetic socket helper replaces the page's WebSocket, so no real Binance socket is seen here: the proof that frames arrived is the candle */ expect(r.candle, 'the synthetic frames moved a candle').not.toBeNull(); expect(r.socks.filter((s) => s.venue === 'bybit' && /^kline\./.test(s.topic ?? '')).length, 'the Bybit kline stand-in is not used (the app\'s own Bybit liquidation stream is another socket)').toBe(0); expect(r.feed.length, 'the server feed is not used').toBe(0); });
test('L1. BTC, a first frame after 12 s: the silent Binance socket stays, the Bybit stand-in runs beside it and is closed after the first frame, the candle follows Binance', async ({ browser }) => {
  const r = await visit(browser, { mode: 'late', coin: 'btc', sym: 'BTCUSDT' }); const bn = r.socks.filter((s) => s.venue === 'binance'); const by = r.socks.filter((s) => s.venue === 'bybit' && /BTCUSDT/.test(s.topic ?? '')); const first = bn[0];
  say(`late first frame (BTC): sockets ${JSON.stringify(r.socks)}; server-feed requests ${JSON.stringify(r.feed.map((f) => f.at))}; the newest candle closes at ${r.candle}`); const bad: string[] = [];
  if (!first) bad.push('no Binance kline socket was opened'); const frameAt = (first?.at ?? 0) + 12;
  if (first && first.closedByPage !== null && first.closedByPage <= frameAt + 1) bad.push(`(a) the page closed the silent Binance socket at second ${first.closedByPage} (opened at ${first.at}), before its first frame at about ${frameAt}`);
  if (!by.length) bad.push('(b) no Bybit kline socket for BTC was opened while Binance was silent'); else if (by[0].at > frameAt + 1) bad.push(`(b) the Bybit stand-in was opened at second ${by[0].at}, after the first frame at about ${frameAt}`);
  if (by.length && by.every((s) => s.closedByPage === null || s.closedByPage > frameAt + 8)) bad.push(`(c) the Bybit stand-in was not closed within 8 s after Binance's first frame at about ${frameAt} (closed at ${by.map((s) => s.closedByPage ?? 'never').join(', ')})`);
  if (bn.length !== 1) bad.push(`(d) ${bn.length} Binance kline sockets were opened, wanted exactly one`); if (r.candle === null || Math.abs(r.candle - Number(PRICE)) > 1) bad.push(`(e) the newest candle closes at ${r.candle}, wanted Binance's ${PRICE} (Bybit's stand-in sent ${BYBIT_PRICE})`);
  expect(bad, bad.join('\n')).toEqual([]);
});
test('L2. BTC, Binance silent for ever, the Bybit stand-in runs; the coin is switched in the app: every BTC socket is closed and none is opened for BTC after the switch', async ({ browser }) => {
  const r = await visit(browser, { mode: 'silent', coin: 'btc', sym: 'BTCUSDT' }, async (page, socks, _feed, t0) => {
    await page.waitForTimeout(14_000); say(`before the switch: sockets ${JSON.stringify(socks)}`); const tSwitch = secs(t0);
    const trig = page.locator('[data-testid="scanner-trigger"]').first(); await trig.click({ timeout: 10_000 }).catch(() => say('the coin picker could not be opened')); await page.waitForTimeout(1500);
    await page.getByRole('button', { name: /^ETH\b/ }).or(page.getByText(/^ETH$/)).first().click({ timeout: 8000 }).catch(() => say('ETH could not be picked')); await page.waitForTimeout(500); await page.waitForTimeout(20_000); return tSwitch;
  });
  const sw = r.tSwitch ?? 14; const btc = r.socks.filter((s) => /BTCUSDT/.test(s.topic ?? '')); say(`after the switch (at second ${sw}): sockets ${JSON.stringify(r.socks)}`);
  const bad: string[] = []; if (!btc.some((s) => s.venue === 'binance')) bad.push('CONTROL: no BTC Binance kline socket was seen'); if (!btc.some((s) => s.venue === 'bybit')) bad.push('CONTROL: the Bybit stand-in for BTC was never opened, so the cell cannot judge it');
  for (const k of btc) if (k.closedByPage === null || k.closedByPage > sw + 8) bad.push(`a BTC ${k.venue} socket (${k.url.slice(0, 60)}) was not closed within 8 s of the switch (closed at ${k.closedByPage ?? 'never'})`);
  const later = btc.filter((s) => s.at > sw + 2); if (later.length) bad.push(`${later.length} BTC socket(s) were opened after the switch (seconds ${JSON.stringify(later.map((s) => s.at))})`);
  expect(bad, bad.join('\n')).toEqual([]);
});
test('L3. a coin WITHOUT a Bybit pair (copper): the stand-in is our server\'s 1-minute candles: asked while silent, not after the first frame, one Binance socket, the candle follows Binance', async ({ browser }) => {
  const r = await visit(browser, { mode: 'late', coin: 'copper', sym: 'COPPERUSDT' }); const bn = r.socks.filter((s) => s.venue === 'binance'); const first = bn[0]; const silentUntil = (first?.at ?? 0) + 12;
  say(`late first frame (copper): sockets ${JSON.stringify(r.socks)}; server-feed requests at seconds ${JSON.stringify(r.feed.map((f) => f.at))}; the newest candle closes at ${r.candle}`); const bad: string[] = [];
  if (!first) bad.push('no Binance kline socket was opened'); else if (first.closedByPage !== null && first.closedByPage <= silentUntil + 1) bad.push(`(a) the page closed the silent socket at second ${first.closedByPage} (opened at ${first.at}), before the first frame`);
  if (!r.feed.some((f) => f.at <= silentUntil + 3)) bad.push('(b) the server feed made no request while the socket was silent'); const late = r.feed.filter((f) => f.at > silentUntil + 16); if (late.length) bad.push(`(c) the server feed still asked ${late.length} times after the first frame (seconds ${JSON.stringify(late.map((f) => f.at))})`);
  if (bn.length !== 1) bad.push(`(d) ${bn.length} Binance kline sockets were opened, wanted exactly one`); if (r.socks.some((s) => s.venue === 'bybit' && /^kline\./.test(s.topic ?? ''))) bad.push('a Bybit kline socket was opened for a coin without a Bybit pair'); if (r.candle === null || Math.abs(r.candle - Number(PRICE)) > 1) bad.push(`(e) the newest candle closes at ${r.candle}, wanted ${PRICE}`);
  expect(bad, bad.join('\n')).toEqual([]);
});
