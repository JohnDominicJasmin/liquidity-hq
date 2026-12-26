/* ARENA GATE ROW A5 (issue 1413, PM 26 Dec): THE NUMBERS ON THE ARENA MATCH THE SOURCE, on the LIVE site, READ ONLY: signed out, no AI read, no account, nothing written. For five coins the Arena is opened and the numbers it shows (price, funding, VWAP, open-interest change) are compared with PUBLIC market data read from the runner in the SAME minute.
 * WHICH SOURCES, AND WHY NOT BYBIT: Bybit and Binance answer 403 to the runner's address (the first run said so), so the independent sources are Coinbase (spot: price, and the 15-minute last 100 15-minute candles for the VWAP) and OKX (perpetual funding per 8 hours; open interest, in contracts). They are other venues than the page's own, so the tolerances say so.
 *   P price within 0.3 % of Coinbase spot     V VWAP (typical price x volume over the last 100 candles of 15 minutes of Coinbase) within 0.5 % of the page's     F funding within 0.01 percentage points of OKX's (8-hour scale)     O open interest: the page's change is PRINTED next to OKX's open interest (no public source here gives the same venue's history): NOT COMPARED, said so
 * Each coin prints the page's texts and both sides' numbers ("[A5] ..."); a number the page does not show is printed as NOT SHOWN (not a pass). Dispatch against production: -f base_url=https://liquidity-hq.com -f spec=arena-gate-a5. */
import { test, expect } from '@playwright/test';

test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[A5] ${s}`);
const COINS: Array<[string, string, string]> = [['btc', 'BTC-USD', 'BTC-USDT-SWAP'], ['eth', 'ETH-USD', 'ETH-USDT-SWAP'], ['sol', 'SOL-USD', 'SOL-USDT-SWAP'], ['xrp', 'XRP-USD', 'XRP-USDT-SWAP'], ['doge', 'DOGE-USD', 'DOGE-USDT-SWAP']];
const num = (s: string | undefined | null) => { const m = /-?\d[\d,]*(?:\.\d+)?/.exec(String(s ?? '')); return m ? Number(m[0].replace(/,/g, '')) : NaN; };
const bad: string[] = []; const check = (cell: string, ok: boolean | null, what: string) => { say(`${cell}: ${ok === null ? 'NOT SHOWN / NOT COMPARED' : ok ? 'PASS' : 'FAIL'} ${what}`); if (ok === false) bad.push(`${cell}: ${what}`); };

for (const [coin, cb, okx] of COINS) {
  test(`${coin.toUpperCase()}: price, funding, VWAP and open interest against Coinbase and OKX, same minute`, async ({ page }) => {
    bad.length = 0;
    await page.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    await page.goto(`/arena?coin=${coin}&tf=15m`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await expect(page.locator('[data-arena-part="market-strip"]').first(), 'the market strip did not render').toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(12_000);
    const seen = await page.evaluate(() => { const strip = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; const items = strip ? [...strip.querySelectorAll('.cms-strip-item')].map((i) => (i as HTMLElement).innerText.replace(/\s+/g, ' ').trim()) : []; const pick = (document.querySelector('[data-arena-part="coin-picker"]') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? ''; const head = (document.querySelector('[data-arena-part="market-snapshot"]') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? ''; return { items, pick, head }; });
    const t0 = Date.now();
    const tk = await (await page.request.get(`https://api.exchange.coinbase.com/products/${cb}/ticker`, { timeout: 20_000 })).json() as { price?: string }; const last = Number(tk.price);
    const start = new Date(Date.now() - 100 * 900_000).toISOString();   /* the page's VWAP is over its last 100 candles of 15 minutes (lib/klineMetrics.ts), typical price x base volume */
    const cr = await page.request.get(`https://api.exchange.coinbase.com/products/${cb}/candles?granularity=900&start=${start}&end=${new Date().toISOString()}`, { timeout: 20_000 }); const rows = ((cr.ok() ? await cr.json() : []) as number[][]).slice().sort((a, b) => a[0] - b[0]).slice(-100);   /* [time, low, high, open, close, volume] */
    let pv = 0, vv = 0; for (const k of rows) { pv += ((k[1] + k[2] + k[4]) / 3) * k[5]; vv += k[5]; } const vwap = vv > 0 ? pv / vv : NaN;
    const fr = await (await page.request.get(`https://www.okx.com/api/v5/public/funding-rate?instId=${okx}`, { timeout: 20_000 })).json() as { data?: Array<{ fundingRate: string }> }; const oi = await (await page.request.get(`https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=${okx}`, { timeout: 20_000 })).json() as { data?: Array<{ oi: string }> };
    const fHl = fr.data?.[0] ? Number(fr.data[0].fundingRate) * 100 : NaN; const ctx = oi.data?.[0] ? { openInterest: oi.data[0].oi, markPx: 'n/a' } : undefined;
    say(`${coin.toUpperCase()} page: strip ${JSON.stringify(seen.items)}; coin bar ${JSON.stringify(seen.pick.slice(0, 110))}; snapshot ${JSON.stringify(seen.head.slice(0, 160))}`);
    say(`${coin.toUpperCase()} sources (${Date.now() - t0} ms): Coinbase last ${last}, ${rows.length} 15m candles today, VWAP ${Number.isFinite(vwap) ? vwap.toFixed(6) : 'n/a'}; OKX funding ${Number.isFinite(fHl) ? fHl.toFixed(4) : 'n/a'} % per 8 h, open interest ${ctx?.openInterest ?? 'n/a'} contracts`);
    const find = (re: RegExp) => seen.items.find((x) => re.test(x));
    const priceText = new RegExp(`^${coin}\\s+\\$?\\s?(\\d[\\d,]*(?:\\.\\d+)?)`, 'i').exec(seen.pick)?.[1]; const price = num(priceText);   /* the coin bar reads "BTC 49,310 -2.0%" */
    check(`${coin} P price`, Number.isFinite(price) && Number.isFinite(last) ? Math.abs(price - last) / last <= 0.003 : null, `page ${priceText ?? 'n/a'} vs Coinbase ${last} (${Number.isFinite(price) ? ((price - last) / last * 100).toFixed(3) : '?'} %)`);
    const vText = find(/^VWAP/i); const v = num(vText?.replace(/^VWAP/i, ''));
    check(`${coin} V VWAP`, Number.isFinite(v) && Number.isFinite(vwap) ? Math.abs(v - vwap) / vwap <= 0.005 : null, `page ${vText ?? 'n/a'} vs Coinbase 100-candle VWAP ${Number.isFinite(vwap) ? vwap.toFixed(6) : 'n/a'} (${Number.isFinite(v) && Number.isFinite(vwap) ? ((v - vwap) / vwap * 100).toFixed(3) : '?'} %)`);
    const fText = find(/^Funding/i); const f = num(fText?.replace(/^Funding/i, ''));
    /* the page's funding is its own venue's (Bybit, 403 from here): another venue's rate is within 0.01 percentage points of it on a quiet day */
    check(`${coin} F funding`, Number.isFinite(f) && Number.isFinite(fHl) ? Math.abs(f - fHl) <= 0.01 : null, `page ${fText ?? 'n/a'} vs OKX ${Number.isFinite(fHl) ? fHl.toFixed(4) : 'n/a'} % per 8 h`);
    check(`${coin} O open interest`, null, `page ${find(/^OI/i) ?? 'n/a'}; OKX open interest ${ctx?.openInterest ?? 'n/a'}: not the same venue, so no pass or fail`);
    expect(bad, `${coin}: a number differs from the source`).toEqual([]);
  });
}
