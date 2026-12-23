/* QA: THE SETUP CHIP (Prime Setup / Setup Forming) IN ITS TWO PLACES (#3507, PM 2026-12-23). Up to 640 px it is in the chart's top-left notes (`chart-setup-note`) and the toolbar holds no chip; from 641 px it is in the toolbar (`.klc-toolbar .sq-badge`) and the note is not shown;
 * all six timeframes stay visible at every width. Pro fixture A (the chip is hidden for Free). The inputs come from the TEST, not from the runner's feed (Dev's rule: price within 0.8% of a level with 2+ touches AND a squeeze score of 50+ with a direction):
 *   candles: 200 x 15m bars that swing between 66,900 and 68,100 every 12 bars, so 68,100 is a resistance with ~16 swing-high touches; the last close is 67,980 (0.18% under it); the chart's own price socket is forced to 67,980
 *   funding: the Bybit bulk ticker's fundingRate rewritten to +0.1% (heavy positive, 40 points); account ratio: long 0.72 (40 points): two agreeing inputs, score 80, direction LONG_LIQ at a resistance = Prime Setup
 * If the chip does not appear at any width the test says so (precondition) instead of passing. Dispatch-only (QA_SWEEP). */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { BYBIT_SYMS } from '../../lib/coins';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

const TF = 15 * 60_000;
const HIGHS = [67000, 67200, 67500, 67800, 68000, 68100, 67900, 67600, 67300, 67100, 66950, 66900];
function bars() {
  const n = 200; const end = Math.floor(Date.now() / TF) * TF; const off = ((4 - (n - 1)) % 12 + 12) % 12;   /* the LAST bar sits at pattern index 4 (high 68,000) */
  let prev = 67500; const out: Array<Array<string | number>> = [];
  for (let i = 0; i < n; i++) { const hi = HIGHS[(i + off) % 12]; const lo = hi - 60; const close = hi - 20; const open = prev; prev = close; const ts = end - (n - 1 - i) * TF; out.push([ts, String(Math.max(open, hi - 40)), String(hi), String(lo), String(close), '120', ts + TF - 1, '0', 1, '0', '0', '0']); }
  return out;
}

for (const w of [390, 640, 641, 768, 1440]) test(`CHIP ${w}: the setup chip is in the chart notes up to 640 px and in the toolbar from 641 px; all six timeframes visible`, async ({ browser }) => {
  test.setTimeout(300_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const k = bars(); const last = String(k[k.length - 1][4]);
  await installSyntheticSocket(page, { priceOverride: (sym) => (sym === 'BTCUSDT' ? last : undefined) });
  /* THE PRICE THE CHIP READS IS THE CHART'S OWN (Dev, 2026-12-23): lastClose comes from the last history bar and then from the chart's own kline sockets (wss stream.binance.com/ws/btcusdt@kline_15m, frames {k:{t,o,h,l,c,v}}; the Bybit socket as a fallback), NOT from the ticker socket or the bulk ticker. So the Bybit sockets are closed and the Binance kline socket is pinned to the last close */
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => ws.close());
  await page.routeWebSocket(/stream\.binance\.com\/ws\/btcusdt@kline_/, (ws) => { const t0 = Math.floor(Date.now() / TF) * TF; const send = () => { try { ws.send(JSON.stringify({ e: 'kline', k: { t: t0, o: String(Number(last) - 20), h: String(Number(last) + 20), l: String(Number(last) - 40), c: last, v: '10', x: false } })); } catch { /* closed */ } }; send(); const iv = setInterval(send, 1000); ws.onClose(() => clearInterval(iv)); });
  await page.route('**/api/funding**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ coin: 'btc', binance: 0.001, bybit: 0.001, nextFundingMs: Date.now() + 3600000 }] }) }));
  await page.route('**/api/market/klines**', (r) => { const u = new URL(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', body: u.searchParams.get('end') ? '[]' : JSON.stringify(k) }); });
  await page.route('**/api/market/account-ratio**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: Object.fromEntries(Object.values(BYBIT_SYMS).map((s) => [s, { longRatio: 0.72, shortRatio: 0.28 }])) }) }));
  let bulk = 'not requested';
  await page.route('**/api/proxy?type=bybit-tickers**', async (route) => { try { const res = await route.fetch(); const body = await res.json() as { result?: { list?: Array<Record<string, string>> } }; if (!Array.isArray(body.result?.list)) { bulk = 'no list'; return route.fulfill({ response: res, json: body }); } bulk = 'rewritten ' + body.result!.list!.length; body.result!.list = body.result!.list!.map((t) => ({ ...t, fundingRate: '0.001', fundingIntervalHour: '8' })); return route.fulfill({ response: res, json: body }); } catch (e) { bulk = 'failed ' + String(e).slice(0, 60); return route.abort(); } });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(16_000);
    const st = await page.evaluate(() => {
      const vis = (e: Element | null) => { if (!e) return false; const r = (e as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(e as HTMLElement); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      const note = document.querySelector('[data-testid="chart-setup-note"]'); const badge = document.querySelector('.klc-toolbar .sq-badge, .klc-toolbar > .sq-badge');
      const bar = document.querySelector('[data-arena-part="chart-controls"]') as HTMLElement | null;
      const tfs = bar ? Array.from(bar.querySelectorAll('.klc-tool-btn')).filter((b) => vis(b)).map((b) => ({ t: (b.textContent ?? '').trim(), left: Math.round(b.getBoundingClientRect().left), right: Math.round(b.getBoundingClientRect().right) })) : [];
      return { noteInDom: !!note, noteVisible: vis(note), noteText: note ? (note.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) : '', badgeInDom: !!badge, badgeVisible: vis(badge), badgeText: badge ? (badge.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) : '', tfs, vw: innerWidth };
    });
    console.log(`[CHIP] ${w} bulk=${bulk} last=${last} ${JSON.stringify({ ...st, tfs: st.tfs.map((x) => x.t) })}`);
    const placed = st.noteVisible || st.badgeVisible;
    expect(placed, `PRECONDITION NOT REACHED at ${w}: the chip is in neither place (price ${last}, funding +0.1%, long ratio 0.72, bulk ticker ${bulk}): the inputs did not produce a Prime Setup`).toBe(true);
    if (w <= 640) {
      expect(st.noteVisible, `at ${w} px the chip must be in the chart notes`).toBe(true); expect(st.badgeVisible, `at ${w} px the toolbar must hold no chip`).toBe(false);
    } else {
      expect(st.badgeVisible, `at ${w} px the chip must be in the toolbar`).toBe(true); expect(st.noteVisible, `at ${w} px the chart note must not be shown`).toBe(false);
    }
    for (const want of ['1m', '5m', '15m', '1h', '4h', '1d']) { const x = st.tfs.find((s) => s.t === want); expect(x, `${want} is not visible in the toolbar at ${w} px (visible: ${JSON.stringify(st.tfs.map((s) => s.t))})`).toBeTruthy(); expect(x!.right, `${want} ends past the right edge at ${w} px`).toBeLessThanOrEqual(st.vw); expect(x!.left).toBeGreaterThanOrEqual(0); }
  } finally { await ctx.close().catch(() => {}); }
});
