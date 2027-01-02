/* A5 EXPLORATION (one look): Pro, Arena BTC 1h on a deployed test site: which /api requests the page makes, the text of the market strip and of the parts that carry the price, open interest, funding, VWAP and the liquidation levels, and whether the runner can reach the exchanges. Read only. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY } from './_auth';
test.skip(!AUTH_READY || !process.env.E2E_BASE_URL, 'a deployed test site with fixtures');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[A5X] ${s}`);
test('explore', async ({ browser }) => {
  for (const u of ['https://fapi.binance.com/fapi/v1/premiumIndex?symbol=BTCUSDT', 'https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT', 'https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', 'https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT', 'https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT-SWAP']) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(10_000) }); const t = await r.text(); say(`runner -> ${u.replace(/\?.*/, '')}: HTTP ${r.status} ${t.slice(0, 160).replace(/\s+/g, ' ')}`); } catch (e) { say(`runner -> ${u.replace(/\?.*/, '')}: ${String(e).slice(0, 80)}`); }
  }
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); const page = await ctx.newPage(); const reqs = new Map<string, number>();
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) { const k = u.pathname + (u.searchParams.get('type') ? `?type=${u.searchParams.get('type')}` : ''); reqs.set(k, (reqs.get(k) ?? 0) + 1); } });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(25_000);
    say('API requests: ' + JSON.stringify([...reqs.entries()]));
    const txt = await page.evaluate(() => { const pick = (sel: string) => Array.from(document.querySelectorAll(sel)).slice(0, 3).map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 700)); return { strip: pick('.arena-mkt-strip'), head: pick('.arena-head-price'), age: Array.from(document.querySelectorAll('*')).filter((e) => /(Delayed as of|as of|ago|updated)/i.test((e as HTMLElement).innerText ?? '') && e.children.length === 0).slice(0, 8).map((e) => (e as HTMLElement).innerText.slice(0, 80)), liq: pick('[class*="liq" i]'), body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 2500) }; });
    say('strip: ' + JSON.stringify(txt.strip)); say('head price: ' + JSON.stringify(txt.head)); say('age lines: ' + JSON.stringify(txt.age)); say('liq: ' + JSON.stringify(txt.liq.map((x) => x.slice(0, 300)))); say('body: ' + txt.body);
  } finally { await ctx.close().catch(() => undefined); }
});
