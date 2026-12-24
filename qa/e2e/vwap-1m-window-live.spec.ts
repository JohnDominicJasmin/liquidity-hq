/* LIVE CHECK OF #3545: THE 1-MINUTE VWAP READS BACK TO 00:00 UTC (fix release v2026.12.24.2). The line of VWAP reclaim at 1m is the session VWAP from 00:00 UTC; the fixed 1000 candles stopped 16 h 40 min back, so from 16:40 UTC
 * it was only the last 1000 minutes. The fix asks for as many candles as reach midnight: up to 1442 at 1m (Binance answers 1500 a call: one request), and where a venue serves at most 1000 a call (Bybit) ONE more FIXED window
 * from 00:00 UTC (start = today's midnight, limit 500, an end that does not move with the clock), the same request all evening.
 * READ-ONLY, signed out, nothing written: loads /arena at 1m for a coin listed on Binance and one that is not, picks the VWAP reclaim strategy in the page (a local choice), and records every candle request the page makes.
 *   [VWAP1M] <coin>: {utcNow, minutesSinceMidnight, wantedAtLeast, requests: [<kline url, shortened, with limit/start/end>]}
 * ASSERTS (the browser reader's own requests, which is what the page can show; the server's alert pass is not seen from here):
 *   W1  some 1m candle request asks for at least as many candles as reach 00:00 UTC (the number the fix computes: minutes since midnight + 2, rounded up to 100, at least 1000); Binance 1500 passes at any hour
 *   W2  where a Bybit day window is asked for (from 16:40 UTC, a Bybit-only coin): start is TODAY'S 00:00 UTC in ms, limit 500, end = start + 500 minutes - 1 ms, and a second load a minute later asks for the byte-identical window
 *   Before 16:40 UTC the first page of a venue that serves 1000 reaches midnight on its own: W2 is then only printed.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=vwap-1m-window-live -f base_url=https://liquidity-hq.com -f project=desktop */
import { test, expect, type Page } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: measures a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });

const DAY = 86_400_000, MIN = 60_000;
const COINS = ['btc', 'hype'];

const diag: string[] = [];
async function load(page: Page, coin: string): Promise<string[]> {
  const urls: string[] = [];
  page.on('request', (r) => { const u = decodeURIComponent(r.url()); if (/kline|candlestick|candles/i.test(u) && /(interval=1(m)?\b|interval=1&|1m)/i.test(u)) urls.push(u); });
  await page.goto(`/arena?coin=${coin}&tf=1m`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.locator('.arena-ws, .arena-term-wrap').first().waitFor({ state: 'attached', timeout: 60_000 });
  await page.waitForTimeout(4000);
  const pick = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="vwap_reclaim"]').first();
  const vis = await pick.isVisible().catch(() => false); let clickErr = ''; if (vis) { await pick.click({ timeout: 8000 }).catch((e: Error) => { clickErr = String(e.message).slice(0, 80); }); }
  await page.waitForTimeout(9000);
  diag.push(JSON.stringify({ coin, pickerCells: await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').count().catch(() => -1), vwapVisible: vis, clickErr, pressed: await pick.getAttribute('aria-pressed').catch(() => null), chartStrategy: await page.locator('[data-arena-part="chart"]').first().getAttribute('data-strategy').catch(() => null), allKlineRequests: urls.length }));
  return urls;
}
const param = (u: string, k: string) => new URL(u, 'https://x').searchParams.get(k);

for (const coin of COINS) {
  test(`1m VWAP reads back to 00:00 UTC: ${coin}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(240_000);
    const now = Date.now(), midnight = Math.floor(now / DAY) * DAY, since = Math.ceil((now - midnight) / MIN) + 2;
    const wanted = Math.max(1000, Math.ceil(since / 100) * 100);
    const run = async () => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
      await ctx.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
      const page = await ctx.newPage();
      try { return await load(page, coin); } finally { await ctx.close().catch(() => {}); }
    };
    const first = await run();
    const short = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/&(symbol|category)=[^&]*/g, '').slice(0, 150);
    console.log(`[VWAP1M] ${coin}: ${JSON.stringify({ utcNow: new Date(now).toISOString(), minutesSinceMidnight: since - 2, wantedAtLeast: wanted, requests: [...new Set(first.map(short))].slice(0, 14) })}`);
    console.log(`[VWAP1M] ${coin} diagnosis: ${diag.join(' | ')}`);
    expect(first.length, `no 1m candle request was seen for ${coin}`).toBeGreaterThan(0);
    const limits = first.map((u) => Number(param(u, 'limit') ?? '0'));
    const reaches = first.some((u) => Number(param(u, 'limit') ?? '0') >= wanted) || first.some((u) => param(u, 'start') === String(midnight));
    expect(reaches, `no 1m candle request reaches 00:00 UTC (wanted at least ${wanted} candles or a start of ${midnight}; limits seen: ${[...new Set(limits)].join(', ')})`).toBe(true);
    const dayWin = first.filter((u) => /bybit/i.test(u) && param(u, 'start') !== null);
    if (dayWin.length) {
      const u = dayWin[0];
      expect(param(u, 'start'), 'the Bybit window does not start at today\'s 00:00 UTC').toBe(String(midnight));
      expect(param(u, 'limit')).toBe('500'); expect(param(u, 'end'), 'the window end moves with the clock or is wrong').toBe(String(midnight + 500 * MIN - 1));
      await new Promise((r) => setTimeout(r, 62_000));
      const second = (await run()).filter((x) => /bybit/i.test(x) && param(x, 'start') !== null);
      expect(second.length ? second[0] : null, 'a minute later the second page is not the byte-identical request').toBe(u);
    } else console.log(`[VWAP1M] ${coin}: no Bybit day window asked (a Binance 1500-candle read reaches midnight on its own, or it is before 16:40 UTC)`);
  });
}
