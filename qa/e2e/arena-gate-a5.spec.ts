/* ARENA GATE ROW A5 (issue 1413, PM 26 Dec): THE NUMBERS ON THE ARENA MATCH THE SOURCE, on the LIVE site, READ ONLY: signed out, no AI read, no account, nothing written. For five coins the Arena is opened and the numbers it shows (price, open-interest change, funding, VWAP) are compared with Bybit's PUBLIC market data read from the runner in the SAME minute (the ticker for price / funding / open interest, the 15-minute candles of the UTC day for the VWAP).
 *   P price within 0.3 %     F funding: the page's figure equals the exchange's to the 4 decimals the page shows     V VWAP (typical price x volume over the UTC day's 15-minute candles) within 0.3 %     O the open interest the page shows (a change in percent over its window) has the SIGN of the exchange's own change over the same window, when both are outside the noise
 * Each coin prints its texts and both sides' numbers ("[A5] ..."); a number the page does not show for a coin is printed as NOT SHOWN (not a pass). Dispatch against production: -f base_url=https://liquidity-hq.com -f spec=arena-gate-a5. */
import { test, expect, type Page } from '@playwright/test';

test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[A5] ${s}`);
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT'], ['xrp', 'XRPUSDT'], ['doge', 'DOGEUSDT']];
const num = (s: string | undefined | null) => { const m = /-?\d[\d,]*(?:\.\d+)?/.exec(String(s ?? '')); return m ? Number(m[0].replace(/,/g, '')) : NaN; };
const bad: string[] = []; const check = (cell: string, ok: boolean | null, what: string) => { say(`${cell}: ${ok === null ? 'NOT SHOWN' : ok ? 'PASS' : 'FAIL'} ${what}`); if (ok === false) bad.push(`${cell}: ${what}`); };

async function bybit(page: Page, path: string) { const r = await page.request.get(`https://api.bybit.com${path}`, { timeout: 20_000 }); expect(r.ok(), `Bybit ${path} answered ${r.status()}`).toBe(true); const j = await r.json() as { retCode: number; result: Record<string, unknown> }; expect(j.retCode, `Bybit retCode for ${path}`).toBe(0); return j.result; }

for (const [coin, sym] of COINS) {
  test(`${coin.toUpperCase()}: price, funding, VWAP and open interest against Bybit, same minute`, async ({ page }) => {
    bad.length = 0;
    await page.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    await page.goto(`/arena?coin=${coin}&tf=15m`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await expect(page.locator('[data-arena-part="market-strip"]').first(), 'the market strip did not render').toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(12_000);
    const seen = await page.evaluate(() => { const strip = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; const items = strip ? [...strip.querySelectorAll('.cms-strip-item')].map((i) => (i as HTMLElement).innerText.replace(/\s+/g, ' ').trim()) : []; const snap = (document.querySelector('[data-arena-part="market-snapshot"]') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? ''; const pick = (document.querySelector('[data-arena-part="coin-picker"]') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? ''; return { items, snap, pick, title: document.title }; });
    const t0 = Date.now(); const tick = (await bybit(page, `/v5/market/tickers?category=linear&symbol=${sym}`) as { list: Array<Record<string, string>> }).list[0];
    const dayStart = Math.floor(Date.now() / 86_400_000) * 86_400_000; const kl = (await bybit(page, `/v5/market/kline?category=linear&symbol=${sym}&interval=15&start=${dayStart}&limit=200`) as { list: string[][] }).list.slice().reverse();
    let pv = 0, vv = 0; for (const k of kl) { const hi = +k[2], lo = +k[3], cl = +k[4], v = +k[5]; pv += ((hi + lo + cl) / 3) * v; vv += v; } const vwap = vv > 0 ? pv / vv : NaN;
    say(`${coin.toUpperCase()} page: strip ${JSON.stringify(seen.items)}; snapshot ${JSON.stringify(seen.snap.slice(0, 220))}; coin bar ${JSON.stringify(seen.pick.slice(0, 120))}`);
    say(`${coin.toUpperCase()} Bybit (${Date.now() - t0} ms after the page read): last ${tick.lastPrice}, funding ${tick.fundingRate}, open interest ${tick.openInterest} contracts, ${kl.length} 15m candles today, VWAP ${Number.isFinite(vwap) ? vwap.toFixed(6) : 'n/a'}`);
    const find = (re: RegExp) => seen.items.find((x) => re.test(x));
    const priceText = /\$?\s?(\d[\d,]*(?:\.\d+)?)/.exec(seen.pick)?.[1]; const price = num(priceText), last = +tick.lastPrice;
    check(`${coin} P price`, Number.isFinite(price) ? Math.abs(price - last) / last <= 0.003 : null, `page ${priceText ?? 'n/a'} vs Bybit ${last} (${Number.isFinite(price) ? ((price - last) / last * 100).toFixed(3) : '?'} %)`);
    const fText = find(/^Funding/i); const f = num(fText?.replace(/^Funding/i, '')); const fx = +tick.fundingRate * 100;
    check(`${coin} F funding`, Number.isFinite(f) ? Math.abs(f - fx) <= 0.00051 : null, `page ${fText ?? 'n/a'} vs Bybit ${fx.toFixed(4)} %`);
    const vText = find(/^VWAP/i); const v = num(vText?.replace(/^VWAP/i, ''));
    check(`${coin} V VWAP`, Number.isFinite(v) && Number.isFinite(vwap) ? Math.abs(v - vwap) / vwap <= 0.003 : null, `page ${vText ?? 'n/a'} vs UTC-day VWAP ${Number.isFinite(vwap) ? vwap.toFixed(6) : 'n/a'}`);
    const oText = find(/^OI/i); const o = num(oText?.replace(/^OI\s*\([^)]*\)/i, ''));
    if (Number.isFinite(o) && Math.abs(o) >= 0.05) { const hist = (await bybit(page, `/v5/market/open-interest?category=linear&symbol=${sym}&intervalTime=15min&limit=3`) as { list: Array<{ openInterest: string }> }).list; const chg = hist.length >= 2 ? (+hist[0].openInterest - +hist[1].openInterest) / +hist[1].openInterest * 100 : NaN;
      check(`${coin} O open interest`, Number.isFinite(chg) && Math.abs(chg) >= 0.05 ? Math.sign(chg) === Math.sign(o) : null, `page ${oText} vs Bybit 15-minute change ${Number.isFinite(chg) ? chg.toFixed(3) : 'n/a'} % (the sign is compared outside the noise)`); } else check(`${coin} O open interest`, null, `page ${oText ?? 'n/a'}`);
    expect(bad, `${coin}: a number differs from the source`).toEqual([]);
  });
}
