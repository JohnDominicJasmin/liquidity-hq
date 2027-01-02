/* REHEARSAL ONLY, never merged (Dev's proof for PM, 3 Jan 2027). The chart's Binance candle socket closes before its first candle, so after 10 s the live candle
 * is handed to Bybit. Then the browser goes offline and online once:
 *   T1  Binance now sends candles: it is tried ONCE for that "online" event and takes over (the chart's newest close is Binance's price again);
 *   T2  CONTROL: Binance stays silent: one try, no more, the Bybit stand-in keeps drawing the live candle.
 * In both: no duplicate candle time and no gap in the last 24 candles. QA writes the real cell. */
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';
import { gotoGuarded } from './_shared';

test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'dispatch-only: runs in the local-database workflow');
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one viewport'); });
test.describe.configure({ timeout: 240_000, retries: 0 });

const HOUR = 3_600_000;
const BN_PRICE = 91_000, BY_PRICE = 80_000;
type Mode = 'closed' | 'candles' | 'silent' | 'silent-open';   // silent-open: new sockets open, no socket sends

async function rig(context: BrowserContext, page: Page) {
  const s = { mode: 'closed' as Mode, attempts: [] as number[], open: [] as Array<{ close: () => void }> };
  /* every other Binance socket: open and silent (the page's other feeds). Registered FIRST: the route registered last is asked first, so the candle socket's route below wins for its own URL */
  await context.routeWebSocket(/binance\.com/i, () => { /* open, silent */ });
  await context.routeWebSocket(/binance\.com(:9443)?\/(market\/)?ws\/btcusdt@kline_/i, (ws) => {
    s.attempts.push(Date.now());
    if (s.mode === 'closed') { void ws.close({ code: 1006 }); return; }
    if (s.mode === 'silent' || s.mode === 'silent-open') return;
    const entry = { close: () => { void ws.close({ code: 1006 }); } }; s.open.push(entry);
    const send = () => { if (s.mode !== 'candles') return; const t = Math.floor(Date.now() / HOUR) * HOUR; const c = (BN_PRICE + (Date.now() % 50)).toFixed(2); try { ws.send(JSON.stringify({ e: 'kline', E: Date.now(), s: 'BTCUSDT', k: { t, T: t + HOUR - 1, s: 'BTCUSDT', i: '1h', o: String(BN_PRICE), c, h: String(BN_PRICE + 100), l: String(BN_PRICE - 100), v: '5', x: false } })); } catch { /* closed */ } };
    send(); const timer = setInterval(send, 1000); ws.onClose(() => { clearInterval(timer); const at = s.open.indexOf(entry); if (at >= 0) s.open.splice(at, 1); });
  });
  /* Bybit: the chart's stand-in subscribes to kline.60.BTCUSDT and gets candles at another price; the rest stay silent */
  await context.routeWebSocket(/stream\.(bybit|bytick)\.com/i, (ws) => {
    let timer: ReturnType<typeof setInterval> | null = null;
    ws.onMessage((m) => {
      const txt = String(m); if (!/kline\./.test(txt) || timer) return;
      const send = () => { const t = Math.floor(Date.now() / HOUR) * HOUR; const c = (BY_PRICE + (Date.now() % 50)).toFixed(2); try { ws.send(JSON.stringify({ topic: 'kline.60.BTCUSDT', type: 'snapshot', ts: Date.now(), data: [{ start: t, end: t + HOUR - 1, interval: '60', open: String(BY_PRICE), close: c, high: String(BY_PRICE + 100), low: String(BY_PRICE - 100), volume: '5', turnover: '1', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      send(); timer = setInterval(send, 1000);
    });
    ws.onClose(() => { if (timer) clearInterval(timer); });
  });
  await installPaidAiFence(page);
  return s;
}
const candles = (page: Page) => page.evaluate(() => { const q = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ timestamp: number; close: number }> } } }).__LHQ_QA_CHART__; return q ? q.get().candles : null; });
function shape(c: Array<{ timestamp: number; close: number }>) {
  const last = c.slice(-24); const ts = last.map((x) => x.timestamp);
  return { dup: ts.length - new Set(ts).size, gaps: ts.slice(1).filter((t, i) => t - ts[i] !== HOUR).length, newest: c[c.length - 1]?.close ?? null };
}
async function handOver(page: Page, s: { mode: Mode; attempts: number[] }) {
  await gotoGuarded(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(16_000);
  const c = await candles(page); expect(c, 'CONTROL: the QA chart seam is on this build').not.toBeNull();
  const sh = shape(c!); console.log(`[ONLINETRY] after the handover: newest close ${sh.newest}, Binance attempts ${s.attempts.length}`);
  expect(sh.newest !== null && Math.abs(sh.newest - BY_PRICE) < 1000, 'CONTROL: the live candle is drawn from the Bybit stand-in after the handover').toBe(true);
}
async function onlineOnce(context: BrowserContext, page: Page) { await context.setOffline(true); await page.waitForTimeout(1500); await context.setOffline(false); }

test('T1. Binance sends candles after the network is back: tried once, takes over, no gap, no double candle', async ({ page, context }) => {
  const s = await rig(context, page); await handOver(page, s);
  s.mode = 'candles'; const before = s.attempts.length; await onlineOnce(context, page); await page.waitForTimeout(10_000);
  const sh = shape((await candles(page))!); const tries = s.attempts.length - before;
  console.log(`[ONLINETRY] T1 tries after one online event ${tries}; newest close ${sh.newest}; duplicates ${sh.dup}; gaps ${sh.gaps}`);
  expect(tries, 'one try for one online event').toBe(1);
  expect(sh.newest !== null && Math.abs(sh.newest - BN_PRICE) < 1000, 'Binance took the live candle back').toBe(true);
  expect(sh.dup, 'no candle time twice').toBe(0); expect(sh.gaps, 'no gap in the last 24 candles').toBe(0);
});

test('T2. CONTROL: Binance stays silent after the network is back: one try, the stand-in stays, no gap, no double candle', async ({ page, context }) => {
  const s = await rig(context, page); await handOver(page, s);
  s.mode = 'silent'; const before = s.attempts.length; await onlineOnce(context, page); await page.waitForTimeout(25_000);
  const sh = shape((await candles(page))!); const tries = s.attempts.length - before;
  console.log(`[ONLINETRY] T2 tries after one online event ${tries}; newest close ${sh.newest}; duplicates ${sh.dup}; gaps ${sh.gaps}`);
  expect(tries, 'one try for one online event, and no retry of its own').toBe(1);
  expect(sh.newest !== null && Math.abs(sh.newest - BY_PRICE) < 1000, 'the Bybit stand-in keeps the live candle').toBe(true);
  expect(sh.dup, 'no candle time twice').toBe(0); expect(sh.gaps, 'no gap in the last 24 candles').toBe(0);
});

test('T3. after Binance took over again, it is a normal stream: a dropped socket is reopened by its own retry (no online event), and a silent one is replaced by the watchdog', async ({ page, context }) => {
  test.setTimeout(300_000);
  const s = await rig(context, page); await handOver(page, s);
  s.mode = 'candles'; await onlineOnce(context, page); await page.waitForTimeout(10_000);
  expect(Math.abs((shape((await candles(page))!).newest ?? 0) - BN_PRICE) < 1000, 'CONTROL: Binance took over again').toBe(true);
  /* a: drop the Binance socket (no offline/online event): its own retry must reopen it */
  let before = s.attempts.length; for (const o of [...s.open]) o.close(); await page.waitForTimeout(15_000);
  const retried = s.attempts.length - before; const a = shape((await candles(page))!);
  console.log(`[ONLINETRY] T3a attempts after the drop ${retried}; newest close ${a.newest}; duplicates ${a.dup}; gaps ${a.gaps}`);
  expect(retried, 'the normal retry reopened Binance without an online event').toBeGreaterThan(0);
  expect(Math.abs((a.newest ?? 0) - BN_PRICE) < 1000, 'Binance still draws the live candle').toBe(true);
  /* b: Binance goes silent on an open socket: the watchdog must give up on it and open a new one */
  s.mode = 'silent-open' as Mode; before = s.attempts.length; await page.waitForTimeout(80_000);
  const replaced = s.attempts.length - before;
  console.log(`[ONLINETRY] T3b attempts within 80 s of silence ${replaced}`);
  expect(replaced, 'the watchdog replaced the silent Binance stream').toBeGreaterThan(0);
  const b = shape((await candles(page))!); expect(b.dup, 'no candle time twice').toBe(0); expect(b.gaps, 'no gap').toBe(0);
});
