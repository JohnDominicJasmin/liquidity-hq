/* Funding per 8 hours on a runner build: the app's own routes compared with the raw Bybit tickers it proxies. Throwaway (QA). */
import { test } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
const Q = (s: string) => console.log('[F] ' + s);
const SIDE: string = 'before';
test.describe.configure({ timeout: 300_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
test(`funding ${SIDE}`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('/funding', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
  const get = async (p: string) => { const r = await page.request.get(p); return { status: r.status(), body: await r.json().catch(() => null) as unknown }; };
  const tick = await get('/api/proxy?type=bybit-tickers'); Q(`bybit-tickers status ${tick.status}`);
  const list = ((tick.body as { result?: { list?: Array<{ symbol: string; fundingRate: string; fundingIntervalHour?: string }> } } | null)?.result?.list) ?? [];
  const fund = await get('/api/funding'); Q(`/api/funding status ${fund.status}`);
  const rows = ((fund.body as { data?: Array<{ coin: string; binance: number | null; bybit: number | null; binanceHours?: number | null }> } | null)?.data) ?? [];
  const sym: Record<string, string> = { bonk: '1000BONKUSDT', wif: 'WIFUSDT', tia: 'TIAUSDT', btc: 'BTCUSDT', eth: 'ETHUSDT', gmt: 'GMTUSDT', fet: 'FETUSDT' };
  for (const [coin, s] of Object.entries(sym)) {
    const raw = list.find((x) => x.symbol === s); const row = rows.find((r) => r.coin === coin);
    Q(`${coin}: raw bybit ${raw ? raw.fundingRate : 'n/a'} interval ${raw?.fundingIntervalHour ?? 'n/a'} | /api/funding bybit ${row?.bybit ?? 'n/a'} binance ${row?.binance ?? 'n/a'} binanceHours ${row?.binanceHours ?? 'n/a'} | ratio ${raw && row?.bybit != null && Number(raw.fundingRate) !== 0 ? (row.bybit / Number(raw.fundingRate)).toFixed(3) : 'n/a'}`);
  }
  Q(`rows ${rows.length}, with a Bybit rate ${rows.filter((r) => r.bybit != null).length}, with a Binance rate ${rows.filter((r) => r.binance != null).length}`);
  const txt = await page.locator('main, body').first().innerText().catch(() => ''); const m = txt.replace(/\s+/g, ' ').match(/(BONK|WIF|TIA)[^A-Za-z]{0,80}/g) ?? []; Q('funding page rows: ' + m.slice(0, 6).join(' || '));
  await page.screenshot({ path: `qa/.shots/funding-${SIDE}-1280.png`, timeout: 20_000 }).catch(() => {});
  await page.goto('/arena?coin=bonk&tf=1h', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(12_000);
  const at = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' '); const i = at.search(/Funding/i); Q('arena funding text: ' + (i >= 0 ? at.slice(i, i + 220) : 'not found'));
  await page.screenshot({ path: `qa/.shots/funding-arena-${SIDE}-1280.png`, timeout: 20_000 }).catch(() => {});
  await ctx.close();
});
