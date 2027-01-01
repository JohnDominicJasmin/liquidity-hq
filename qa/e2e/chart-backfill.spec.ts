import { test, expect, type Page } from '@playwright/test';
import { gotoGuarded } from './_shared';

/* Does the chart BACKFILL the candles it missed after its kline socket drops and reconnects? (#313, dev's #358; #2132)
 *
 * REWRITTEN 2 Jan 2027 (PM, full check 53184190013: "kline subscriptions=0"). Since rows 346 and 366 the chart's FIRST feed is Binance futures:
 * wss://fstream.binance.com/market/ws/<symbol>@kline_<interval>, frames { e: 'kline', k: { t, T, s, i, o, c, h, l, v, x } }, and the gap read after a reconnect
 * is /api/market/klines?source=binance-futures&symbol=..&interval=..&limit=500. The old spec only routed the Bybit stream, so the chart never opened it.
 *
 * WHAT IS OBSERVABLE (as before): the ROUTE HANDLER runs once per socket the page opens, so it is the record of connect and reconnect; the backfill is an HTTP
 * request the page makes, seen by page.on('request'). THE ROUTED SERVER IS FAKE, so nothing depends on an exchange being reachable: it answers the chart's
 * kline socket with one frame a second (the chart sets lastBarTsRef from a frame, and backfillGap returns at once while that is unset), then the test CLOSES
 * the socket. Any close is a dead feed (#1572): the chart reconnects with backoff, and the second open fires the backfill.
 *   B1  BINANCE FUTURES: a dropped kline socket: a new subscription, then a gap read with source=binance-futures and limit=500
 *   B2  CONTROL: no drop, no backfill (a build that refetched history on a timer would satisfy B1 while doing nothing about outages)
 *   B3  BYBIT BRANCH: with the Binance futures history refused (the chart's history then comes from Bybit), the same for the Bybit stream and the Bybit gap read
 * Prints "[backfill] ..." lines. */

const GAP_BINANCE = /\/api\/market\/klines\?[^"]*source=binance-futures[^"]*limit=500/;
const GAP_BYBIT = /\/api\/market\/klines\?[^"]*source=bybit[^"]*limit=500/;
const ivMs = (iv: string) => {
  if (/^\d+$/.test(iv)) return parseInt(iv, 10) * 60_000;
  const m = /^(\d+)([mhdwM])$/.exec(iv); if (m) return Number(m[1]) * ({ m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000, M: 2_592_000_000 } as Record<string, number>)[m[2]];
  return ({ D: 86_400_000, W: 604_800_000 } as Record<string, number>)[iv] ?? 60_000;
};

type Connect = { t: number; url: string; topic: string };

/** A fake Binance futures server for the chart's kline socket: streams one frame a second in the exchange's own shape. */
async function routeBinance(page: Page, onKline: (c: Connect, close: () => void) => void) {
  await page.routeWebSocket(/fstream\.binance\.com\/market\/ws\/[a-z0-9]+@kline_/, (ws) => {
    const url = ws.url(); const m = /\/ws\/([a-z0-9]+)@kline_([0-9a-zA-Z]+)/.exec(url); const sym = (m?.[1] ?? 'btcusdt').toUpperCase(), iv = m?.[2] ?? '1h';
    const emit = () => {
      const start = Math.floor(Date.now() / ivMs(iv)) * ivMs(iv);
      try { ws.send(JSON.stringify({ e: 'kline', E: Date.now(), s: sym, k: { t: start, T: start + ivMs(iv) - 1, s: sym, i: iv, o: '60000', c: '60010', h: '60020', l: '59990', v: '10', n: 1, x: false } })); } catch { /* closed */ }
    };
    emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    onKline({ t: Date.now(), url, topic: `${sym}@kline_${iv}` }, () => { try { void ws.close({ code: 1000 }); } catch { /* gone */ } });
  });
}

/** A fake Bybit server for the chart's kline socket: answers the subscribe, then streams one frame a second. */
async function routeBybit(page: Page, onKline: (c: Connect, close: () => void) => void, otherFeeds: string[]) {
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {
    const url = ws.url();
    let subscribed = false;
    ws.onMessage((m) => {
      const text = typeof m === 'string' ? m : m.toString();
      if (/"op":"ping"/.test(text)) { try { ws.send(JSON.stringify({ op: 'pong' })); } catch { /* closed */ } return; }
      const topic = text.match(/"(kline\.[^"]+)"/)?.[1];
      if (subscribed || !/"op":"subscribe"/.test(text) || !topic) { if (!topic && !subscribed) otherFeeds.push(url); return; }
      subscribed = true;
      try { ws.send(JSON.stringify({ op: 'subscribe', success: true })); } catch { /* closed */ }
      const iv = topic.split('.')[1] ?? '1';
      const emit = () => {
        const start = Math.floor(Date.now() / ivMs(iv)) * ivMs(iv);
        try {
          ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{
            start, end: start + ivMs(iv) - 1, interval: iv, open: '60000', close: '60010', high: '60020', low: '59990',
            volume: '10', turnover: '600000', confirm: false, timestamp: Date.now() }] }));
        } catch { /* closed */ }
      };
      emit();
      const timer = setInterval(emit, 1000);
      ws.onClose(() => clearInterval(timer));
      onKline({ t: Date.now(), url, topic }, () => { try { void ws.close({ code: 1000 }); } catch { /* gone */ } });
    });
  });
}
/** the chart's history from Bybit: the Binance futures history read is refused, as when the exchange refuses the server */
const refuseBinanceHistory = (page: Page) => page.route(/\/api\/market\/klines\?[^"]*source=binance-futures/, (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"refused"}' }));

test.describe('chart backfills candles missed during an outage', () => {
  test('B1. a reconnect after a dropped Binance futures kline socket fetches the gap (source=binance-futures, limit=500)', async ({ page }) => {
    test.setTimeout(240_000);
    const backfills: Array<{ url: string; t: number }> = [];
    page.on('request', r => { if (GAP_BINANCE.test(r.url())) backfills.push({ url: r.url(), t: Date.now() }); });
    const klineConnects: Connect[] = []; const closers: Array<() => void> = [];
    await routeBinance(page, (c, close) => { klineConnects.push(c); closers.push(close); });

    await gotoGuarded(page, '/arena');
    await page.waitForTimeout(20_000);
    // eslint-disable-next-line no-console
    console.log(`[backfill] B1 kline subscriptions=${klineConnects.length} (${klineConnects.map(c => c.topic).join(', ')})`);
    expect(klineConnects.length, 'the chart never opened a Binance futures kline socket through the route, so there is no socket to drop: it is on another feed').toBeGreaterThan(0);
    const connectsBefore = klineConnects.length;

    /* 2 - the server closes the kline socket. */
    const killedAt = Date.now();
    for (const close of closers.splice(0)) close();
    /* 3 - the chart reconnects by itself (backoff). Proven from the handler: a NEW kline socket. */
    await expect.poll(() => klineConnects.filter(c => c.t > killedAt).length, {
      timeout: 60_000, intervals: [1_000],
      message: 'the chart never reopened its Binance futures kline socket after the server closed it - the close did not reach the app, or the reconnect is broken',
    }).toBeGreaterThan(0);
    /* 4 - the gap backfill follows the reconnect. */
    await expect.poll(() => backfills.filter(b => b.t > killedAt).length, {
      timeout: 45_000, intervals: [1_000],
      message: `the chart reconnected (${klineConnects.length - connectsBefore} new socket(s)) but no gap read followed. The candles closed during the outage are never requested: #313 as reported. Expected /api/market/klines?source=binance-futures with limit=500.`,
    }).toBeGreaterThan(0);
    // eslint-disable-next-line no-console
    console.log(`[backfill] B1 gap reads after the kill=${backfills.filter(b => b.t > killedAt).length} first=${backfills.find(b => b.t > killedAt)?.url.slice(0, 170)}`);
  });

  test('B2. CONTROL: no drop means no backfill', async ({ page }) => {
    test.setTimeout(180_000);
    const backfills: string[] = [];
    page.on('request', r => { if (GAP_BINANCE.test(r.url()) || GAP_BYBIT.test(r.url())) backfills.push(r.url()); });
    let connects = 0;
    await routeBinance(page, () => { connects += 1; });

    await gotoGuarded(page, '/arena');
    await page.waitForTimeout(20_000);
    const settled = backfills.length; const connectsSettled = connects;
    expect(connectsSettled, 'no kline socket opened, so this control would pass for any build').toBeGreaterThan(0);
    await page.waitForTimeout(60_000);       // same kind of elapsed time, the socket is never closed
    expect(connects, 'the chart reopened its kline socket although the server never closed it').toBe(connectsSettled);
    expect(backfills.length,
      `${backfills.length - settled} gap read(s) fired with no reconnect. The backfill is supposed to be triggered by recovery, not by a timer - re-polling history on a schedule is the waste the KLineProChart comment says it avoids.`)
      .toEqual(settled);
  });

  test('B3. BYBIT BRANCH: with the Binance futures history refused, a dropped Bybit kline socket is followed by the Bybit gap read', async ({ page }) => {
    test.setTimeout(240_000);
    await refuseBinanceHistory(page);
    const backfills: Array<{ url: string; t: number }> = [];
    page.on('request', r => { if (GAP_BYBIT.test(r.url())) backfills.push({ url: r.url(), t: Date.now() }); });
    const klineConnects: Connect[] = []; const closers: Array<() => void> = []; const otherFeeds: string[] = [];
    await routeBybit(page, (c, close) => { klineConnects.push(c); closers.push(close); }, otherFeeds);
    await routeBinance(page, () => { /* the chart may try this feed first: it is answered, but the history it goes with is Bybit's */ });

    await gotoGuarded(page, '/arena');
    await page.waitForTimeout(25_000);
    // eslint-disable-next-line no-console
    console.log(`[backfill] B3 Bybit kline subscriptions=${klineConnects.length} (${klineConnects.map(c => c.topic + '@' + c.url.replace(/^wss:\/\//, '')).join(', ')}) other bybit sockets=${otherFeeds.length}`);
    expect(klineConnects.length, 'with the Binance futures history refused the chart never subscribed to a Bybit kline topic: the Bybit branch is not reached by this cell').toBeGreaterThan(0);
    const killedAt = Date.now();
    for (const close of closers.splice(0)) close();
    await expect.poll(() => klineConnects.filter(c => c.t > killedAt).length, { timeout: 60_000, intervals: [1_000], message: 'the chart never re-subscribed to a Bybit kline topic after the server closed its socket' }).toBeGreaterThan(0);
    await expect.poll(() => backfills.filter(b => b.t > killedAt).length, { timeout: 45_000, intervals: [1_000], message: 'the chart reconnected to Bybit but no Bybit gap read followed (expected /api/market/klines?source=bybit with limit=500)' }).toBeGreaterThan(0);
  });
});
