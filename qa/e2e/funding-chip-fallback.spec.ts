import { test, expect, type Page } from '@playwright/test';
import { gotoGuarded } from './_shared';
import { installMarketFixtures } from './_fixtures';

/* #2186 / #1651: the Arena funding chip falls back to Binance when the Bybit read FAILS.
 *
 * Three cells, in the order that makes the result readable:
 *   F0 control   Bybit answers, Binance premium index carries a sentinel rate. The chip must NOT show the
 *                sentinel: the fallback fires only on a failed read, never over a figure we hold. Without
 *                this, F1 passing could just mean "the chip always shows Binance".
 *   F1           Bybit tickers 500, premium index carries the sentinel. The chip shows the sentinel.
 *   F2           Both 500. The chip stays unknown, never a number and never 0: the loading ellipsis while the scanner retries run (30 s, then 60 s), "Unavailable" only after them, about 90 s in (RE-PINNED 2026-11-20 for #2732, PM option A "retries first, the word only after them"; it said "Unavailable" at ~12 s, and was a bare "-" before the honest-states batch).
 *
 * Fixtures serve the rest of the market deterministically; the two routes under test are registered AFTER
 * installMarketFixtures so they win over it. Nothing is billed, nothing is written. */

const SENTINEL_RATE = '0.00037000';              // 0.037% - no recorded Bybit BTC rate rounds to this
const SENTINEL_CHIP = '+0.0370%';

const isProxy = (u: URL, type: string) => u.pathname === '/api/proxy' && u.searchParams.get('type') === type;

async function arrangeBtc(page: Page, opts: { bybit: 'ok' | '500'; binance: 'sentinel' | '500' }) {
  await installMarketFixtures(page, 'as-recorded', { socket: 'synthetic' });
  const calls = { bybit: 0, binance: 0 };
  if (opts.bybit === '500') {
    await page.route(u => isProxy(u, 'bybit-tickers'), (r) => { calls.bybit++; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stubbed"}' }); });
  }
  await page.route(u => isProxy(u, 'premium-index'), (r) => {
    calls.binance++;
    if (opts.binance === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stubbed"}' });
    return r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify([{ symbol: 'BTCUSDT', lastFundingRate: SENTINEL_RATE, markPrice: '70000', nextFundingTime: Date.now() + 3_600_000 }]),
    });
  });
  /* RE-ANCHORED for the per-8-hours hotfix (#3244): the chip's Binance figure now comes from /api/funding (scaled to 8 hours by the contract's own interval), not from the raw premium index, so the cell serves the
     sentinel THERE. The premium-index route above stays (the next-funding estimate still reads it). */
  await page.route(u => u.pathname === '/api/funding', (r) => {
    calls.binance++;
    if (opts.binance === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stubbed"}' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ coin: 'btc', binance: Number(SENTINEL_RATE), bybit: null, binanceHours: 8 }] }) });
  });
  return calls;
}

/* The Arena shows one pane at a time (Phone A / Desktop B): press the market tab (wide row at 981 px and up, narrow row below) when it is there. */
async function pressMarket(page: Page) {
  for (const sel of ['[data-arena-tab-wide="market"]', '[data-arena-tab="market"]']) { const t = page.locator(sel).first(); if (await t.isVisible().catch(() => false)) { await t.click(); await page.waitForTimeout(600); return; } }
}

/** The funding card's value on /arena (CoinMarketSnapshot, in the Market pane): the card whose label mentions funding. */
const fundingValue = async (page: Page) => {
  await pressMarket(page);
  const card = page.locator('.edge-card').filter({ has: page.locator('.edge-card-label', { hasText: /funding/i }) }).first();
  await card.waitFor({ state: 'visible', timeout: 30_000 });
  return (await card.locator('.edge-card-value').first().innerText()).trim();
};

test.describe('Arena funding chip - Binance fallback (#2186)', () => {
  /* #3496: from 981 px the funding figure is in the market strip above the chart and the Market tab has no snapshot cards; the fallback logic (the data layer) is what this spec pins, and it reads the card, so it runs at 960 px (the arrangement that still draws the cards). */
  test.use({ viewport: { width: 960, height: 900 } });
  test.describe.configure({ timeout: 120_000 });

  test('F0 control: Bybit answers, so the chip does not show the Binance sentinel', async ({ page }) => {
    const calls = await arrangeBtc(page, { bybit: 'ok', binance: 'sentinel' });
    await gotoGuarded(page, '/arena');
    await page.waitForTimeout(12_000);
    const v = await fundingValue(page);
    console.log(`[funding F0] chip=${v} premiumIndexCalls=${calls.binance}`);
    expect(v, 'the chip shows the Binance sentinel although Bybit answered - the fallback fires on a healthy read').not.toBe(SENTINEL_CHIP);
  });

  test('F1: Bybit tickers 500 -> BTC funding equals Binance lastFundingRate', async ({ page }) => {
    const calls = await arrangeBtc(page, { bybit: '500', binance: 'sentinel' });
    await gotoGuarded(page, '/arena');
    await page.waitForTimeout(12_000);
    const v = await fundingValue(page);
    console.log(`[funding F1] chip=${v} bybit500Calls=${calls.bybit} premiumIndexCalls=${calls.binance}`);
    expect(calls.bybit, 'the Bybit failure was never served - the page did not request bybit-tickers').toBeGreaterThan(0);
    await expect.poll(async () => fundingValue(page), { timeout: 20_000, message: 'chip never showed the Binance rate' }).toBe(SENTINEL_CHIP);
  });

  /* RE-PINNED 2026-11-20 for #2732: F2 used to expect the word "Unavailable" at ~12 s. The Bybit tickers read that feeds the chip is a scanner-feed read, and its failure now keeps the feed PENDING (the loading ellipsis) until the two capped retries (30 s, 60 s) have run; the chip says the word only after them. At ~12 s it must show the ellipsis (not a number, not 0, not the word); the word is awaited up to ~165 s and must come after at least the two retry reads of bybit-tickers (3 reads in all). */
  test('F2: both venues 500 -> the chip stays unknown, not 0: the ellipsis while the retries run, Unavailable only after them', async ({ page }) => {
    test.setTimeout(420_000); /* 2026-12-20: was 260 s. Calm runs show the word at about 90 s (1.6 and 1.7 min whole test); in run 50425057728 (mobile) the chip was still the ellipsis at 162 s, one of the runner stalls that also took layout, M3 and LB3 to 2-3x their calm time. The retries are page timers (30 s, 60 s), so a stalled runner delays them. */
    const calls = await arrangeBtc(page, { bybit: '500', binance: '500' });
    await gotoGuarded(page, '/arena');
    await page.waitForTimeout(12_000);
    const v = await fundingValue(page);
    console.log(`[funding F2] at ~12 s chip=${v} bybit500Calls=${calls.bybit} premiumIndexCalls=${calls.binance}`);
    expect(calls.bybit, 'bybit-tickers was never requested').toBeGreaterThan(0);
    expect(v, 'with both venues failing the chip shows the loading ellipsis at ~12 s: not a number, not 0 and not the word before the retries were used').toBe('\u2026');
    /* Wait up to 300 s, and if the word still never shows, say how many reads each venue saw: 3 bybit reads means the retries ran and the page failed to settle (a product defect); fewer means the page timers never fired (a stalled runner). The old message could not tell the two apart. */
    const t0 = Date.now();
    try {
      await expect.poll(async () => fundingValue(page), { timeout: 300_000, intervals: [5_000], message: 'the chip never said Unavailable after both venues kept failing and the retries were used (about 90 s)' }).toBe('Unavailable');
    } catch (e) {
      throw new Error(`F2: no "Unavailable" ${Math.round((Date.now() - t0) / 1000) + 12} s after load; bybit-tickers reads=${calls.bybit} (3 = both retries ran), premium-index reads=${calls.binance}. ${(e as Error).message}`);
    }
    console.log(`[funding F2] when the word showed: bybit500Calls=${calls.bybit} premiumIndexCalls=${calls.binance}`);
    expect(calls.bybit, 'the word showed before the two retries (30 s and 60 s) had each re-read bybit-tickers').toBeGreaterThanOrEqual(3);
  });
});
