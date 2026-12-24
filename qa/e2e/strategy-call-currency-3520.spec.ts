/* QA: A HONG KONG COIN'S STRATEGY CALL PRINTS HK$, A DOLLAR COIN'S STAYS "$" (#3520, PM 2026-12-23). The strategy call box printed "Watching: Swing low $360.38" on HK0700, the wrong currency.
 *
 *   C1 HK0700, a strategy that WATCHES (funding_oi_squeeze, then cvd_absorption): the "Watching" line carries HK$ and no bare "$ <digits>"; the same strategy on BTC keeps its "$".
 *   C2 HK0700, a FIRED call (fixed candles on which ema_cross has a live Buy, verified with the real detectEmaCross in arena-pick-stall.spec.ts): the "Wrong if" line (strategy-call-invalidation) carries HK$; on a dollar stock (NVDA)
 *      with the same call it carries "$" and no "HK$".
 *   C3 a CLOSED MARKET (the page's clock fixed to a Saturday): the market-closed note (strategy-call-market-closed) carries HK$ on HK0700 and "$" on NVDA.
 *   C4 PM's strict rule over every tab of HK0700 (desktop wide tabs, the folded checklist unfolded): no "$" directly before a price anywhere (the only "$" allowed are notional amounts with a magnitude suffix: $1.2B, $350M);
 *      the header price (.arena-head-price) is "HK$...".
 * The Hong Kong coins are hk0625, hk0700, hk0992 and hk1810; C1 also runs on hk0992 for the Watching line. Dollar coins must not change (NVDA and BTC are the controls).
 * Dispatch-only (QA_SWEEP), project desktop. Red on the build before #3520, green on a13a7b66c. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy, activeStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

const bodyText = (page: Page) => page.evaluate(() => document.body.innerText);
/** A "$" directly before a price, not preceded by "HK", not a notional with a magnitude suffix ($1.2B, $350M). */
const bareDollars = (text: string) => [...text.matchAll(/(?<!HK)\$\s?\d[\d,]*(?:\.\d+)?(?:\s?[KMBT]\b)?/g)].filter((m) => !/[KMBT]$/.test(m[0])).map((m) => text.slice(Math.max(0, (m.index ?? 0) - 30), (m.index ?? 0) + m[0].length + 4).replace(/\s+/g, ' '));

/** 641 closed 15m candles scaled so the last close is about `price`; ema_cross has a live Buy on the last one. */
function buyRows(price: number): Array<[number, number, number, number]> {
  const N = 641; const closes = Array.from({ length: N }, (_, i) => (i <= 601 ? 200 - 0.1 * i : 200 - 0.1 * 601 + 0.5 * (i - 601)) + 1.5 * Math.sin((2 * Math.PI * i) / 24));
  const k = price / closes[N - 1]; let prev = closes[0];
  return closes.map((c, i) => { const o = i === 0 ? c : prev; prev = c; return [o * k, (Math.max(o, c) + 0.3) * k, (Math.min(o, c) - 0.3) * k, c * k] as [number, number, number, number]; });
}
/** The price the Hong Kong rows get: the Arena reads them from /api/proxy?type=binance-futures-24hr (Binance-only TradFi rows, components/MarketProvider.tsx). The runner has no such feed, so the header price on HK0700 is empty there; this answers it with a fixed 361.21. */
async function stubHkTickers(page: Page) {
  await page.route('**/api/proxy**', async (r) => {
    const u = new URL(r.request().url()); if (u.searchParams.get('type') !== 'binance-futures-24hr') return r.fallback();
    const row = (symbol: string, p: number) => ({ symbol, lastPrice: String(p), priceChangePercent: '1.2', highPrice: String(p * 1.02), lowPrice: String(p * 0.98), quoteVolume: '12345678' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row('HK0700USDT', 361.21), row('HK0992USDT', 9.37), row('HK0625USDT', 7.1), row('HK1810USDT', 15.4)]) });
  });
}
const klineLog: string[] = [];   /* every candle read of this page: served from the fixture or let through (a read that is let through means the fixture did not match it) */
async function fixtureCandles(page: Page, symbolStart: string, price: number) {
  klineLog.length = 0;
  const rows = buyRows(price); const N = rows.length; const tEnd = Math.floor(Date.now() / 900_000) * 900_000 - 900_000;
  await page.route('**/api/market/klines**', async (r) => {
    const u = new URL(r.request().url()); const sym = (u.searchParams.get('symbol') ?? '').toUpperCase(); const iv = u.searchParams.get('interval'); if (!sym.startsWith(symbolStart.toUpperCase()) || (iv !== '15' && iv !== '15m')) { klineLog.push(`THROUGH ${u.searchParams.get('source')}/${sym}/${iv}`); return r.fallback(); }
    klineLog.push(`FIXTURE ${u.searchParams.get('source')}/${sym}/${iv}`);
    const lim = Number(u.searchParams.get('limit') ?? 1000);
    if (u.searchParams.get('source') === 'binance-futures') {   /* the Binance-only rows (the Hong Kong shares) read Binance-shaped rows, oldest first */
      const arr = rows.map(([o, h, l, c], i) => { const t0 = tEnd - (N - 1 - i) * 900_000; return [t0, String(o), String(h), String(l), String(c), '100', t0 + 899_999, String(100 * c), 10, '50', String(50 * c), '0']; }).slice(-lim);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(arr) });
    } const list = rows.map(([o, h, l, c], i) => [String(tEnd - (N - 1 - i) * 900_000), String(o), String(h), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: sym, category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
  });
}
async function open(browser: import('@playwright/test').Browser, coin: string, tf = '15m') {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); if (coin.startsWith('hk')) await stubHkTickers(page);
  return { ctx, page, go: async () => { await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(9000); await openStrategyPanel(page); } };
}
const callBoxText = (page: Page) => page.locator('[data-testid^="strategy-call"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-testid')}: ${(e as HTMLElement).innerText.replace(/\s+/g, ' ')}`));

test.describe('Strategy call currency (#3520)', () => {
  test.describe.configure({ timeout: 240_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const [coin, strategies] of [['hk0700', ['funding_oi_squeeze', 'cvd_absorption']], ['hk0992', ['funding_oi_squeeze']], ['btc', ['funding_oi_squeeze', 'cvd_absorption']]] as const) test(`C1 ${coin}: the Watching line carries ${coin.startsWith('hk') ? 'HK$' : '$'}`, async ({ browser }) => {
    const { ctx, page, go } = await open(browser, coin, '1h');
    try {
      await go(); const seen: string[] = [];
      for (const id of strategies) {
        await pickStrategy(page, id).catch(() => {}); await page.waitForTimeout(6000);
        const lines = await callBoxText(page); const watching = lines.filter((l) => /watching/i.test(l)); seen.push(`${id}: ${JSON.stringify(lines).slice(0, 400)}`);
        if (!watching.length) continue;
        for (const w of watching) { if (coin.startsWith('hk')) { expect(w, `${coin}/${id}: the Watching line has no HK$`).toMatch(/HK\$/); expect(bareDollars(w), `${coin}/${id}: a bare $ before a price in "${w}"`).toEqual([]); } else { expect(w, `${coin}/${id}: the dollar coin lost its $`).toMatch(/\$\s?\d/); expect(w).not.toMatch(/HK\$/); } }
      }
      console.log(`[CURRENCY] C1 ${coin}: ${seen.join(' || ')}`);
      expect(seen.some((s) => /watching/i.test(s)), `${coin}: no strategy showed a "Watching" line on these candles, so nothing was measured`).toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const [coin, price, sign] of [['hk0700', 360, 'HK$'], ['nvda', 120, '$']] as const) test(`C2/C3 ${coin}: a fired call's reason, "Wrong if" and (on a US stock) the closed-market note carry ${sign}`, async ({ browser }) => {
    const { ctx, page, go } = await open(browser, coin);
    try {
      await fixtureCandles(page, coin, price);
      await page.clock.setFixedTime(new Date('2026-12-26T15:00:00Z'));   /* a Saturday: the US cash market is closed */
      const state = async (when: string) => console.log(`[CURRENCY] ${coin} ${when}: url=${page.url().replace(/^https?:\/\/[^/]+/, '')} active=${await activeStrategy(page)}`);
      await go(); await state('after load');
      /* THE PICK IS NOT SWALLOWED (the first NVDA try failed 5 of 5 with the call reading the 30 m / daily candles: the account's saved strategy from the previous cell was still the active one, and a pick that threw was hidden by a catch). The pick is made, and the active strategy is checked before anything is read. */
      await pickStrategy(page, 'ema_cross');
      await expect.poll(() => activeStrategy(page), { timeout: 15_000, message: `${coin}: EMA cross is not the active strategy after picking it` }).toBe('ema_cross');
      await state('after pick'); await page.waitForTimeout(9000); await state('before read');
      const lines = await callBoxText(page); console.log(`[CURRENCY] C2/C3 ${coin}: ${JSON.stringify(lines).slice(0, 1000)}\n[CURRENCY] C2/C3 ${coin} candle reads: ${JSON.stringify(klineLog)}`);
      const reason = lines.find((l) => l.startsWith('strategy-call-reason')); const wrongIf = lines.find((l) => l.startsWith('strategy-call-invalidation')); const closed = lines.find((l) => l.startsWith('strategy-call-market-closed'));
      expect(reason, `${coin}: no reason line (no fired call on the fixed candles?): ${JSON.stringify(lines).slice(0, 500)}`).toBeTruthy(); expect(wrongIf, `${coin}: no "Wrong if" line`).toBeTruthy();
      /* THE MARKET-CLOSED NOTE IS FOR US STOCKS ONLY (lib/useStrategySignal.ts: coinKind === 'stock' && !usCashOpen): a Hong Kong row is kind 'asset', so it never shows "US market closed"; on a US stock it must. */
      if (sign === '$') expect(closed, `${coin}: no market-closed note on a Saturday`).toBeTruthy(); else console.log(`[CURRENCY] ${coin}: market-closed note present: ${!!closed} (a Hong Kong row is not a US stock; none is expected)`);
      for (const [name, l] of [['reason', reason!], ['Wrong if', wrongIf!], ...(closed ? [['market closed', closed] as const] : [])] as const) {
        if (sign === 'HK$') { expect(l, `${coin} ${name}: no HK$`).toMatch(/HK\$/); expect(bareDollars(l), `${coin} ${name}: a bare $ before a price in "${l}"`).toEqual([]); }
        else { expect(l, `${coin} ${name}: the dollar coin lost its $`).toMatch(/\$\s?\d/); expect(l, `${coin} ${name}: HK$ on a dollar coin`).not.toMatch(/HK\$/); }
      }
    } finally { await ctx.close().catch(() => {}); }
  });

  test('C4 hk0700: no bare "$" before a price in any tab (strict rule), and the header price is HK$', async ({ browser }) => {
    const { ctx, page, go } = await open(browser, 'hk0700', '1h');
    try {
      await go(); const bad: string[] = [];
      const scan = async (where: string) => { for (const c of bareDollars(await bodyText(page))) bad.push(`${where}: ${c}`); };
      const unfold = async () => { const tg = page.locator('button.ema-all-toggle[aria-expanded="false"]'); for (let i = 0; i < (await tg.count()); i++) await tg.nth(i).click().catch(() => {}); await page.waitForTimeout(500); };
      await scan('as opened'); await unfold(); await scan('as opened + checklist');
      const tabs = page.locator('[data-arena-tab-wide]'); for (let i = 0; i < (await tabs.count()); i++) { const t = tabs.nth(i); if (!(await t.isVisible().catch(() => false))) continue; const name = (await t.getAttribute('data-arena-tab-wide')) ?? String(i); await t.click().catch(() => {}); await page.waitForTimeout(1500); await scan(`tab ${name}`); await unfold(); await scan(`tab ${name} + checklist`); }
      const head = ((await page.locator('.arena-head-price').first().textContent().catch(() => '')) ?? '').trim(); console.log(`[CURRENCY] C4 header price ${JSON.stringify(head)}; bare $ found: ${JSON.stringify([...new Set(bad)].slice(0, 12))}`);
      expect(head, 'the header price on HK0700 is not HK$').toMatch(/HK\$/);
      expect([...new Set(bad)], 'a bare "$" before a price on HK0700').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
});
