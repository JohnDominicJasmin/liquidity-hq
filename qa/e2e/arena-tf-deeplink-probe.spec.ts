/**
 * WHAT THE ARENA DOES WITH A DEEP LINK'S TIMEFRAME, AND WITH A DEVICE CLOCK THAT IS WRONG (PM, 2026-12-23).
 *
 * strategy-call-currency-3520's first NVDA cell opened /arena?coin=nvda&tf=15m and found the page on tf=30m. 15m is open to a Pro account; the page moves 1m / 5m / 15m
 * to 30m for an account whose plan reads "not entitled" (app/(main)/arena/page.tsx, GATED_TFS -> FREE_FALLBACK_TF). The cause turned out to be the spec's own page clock
 * (page.clock.setFixedTime to a Saturday three days ahead): with it, loads 2-5 of 5 moved on every coin; with the real clock 15 of 15 stayed on 15m, on the candidate and on live.
 *
 * NEXT QUESTION (PM): does a real customer whose DEVICE clock is a few days wrong get treated as Free? This opens the same link as the Pro account with the page's clock
 * SET (then running at its normal pace) to the real time plus or minus 2 hours, 1 day and 3 days, in a fresh browser context each time, and prints for each load: the
 * timeframe in the address at ~4 s and ~18 s, how far the page's clock moved in those 14 s (proof it runs, not frozen), and every address change. The first part keeps the
 * fixed-clock variant that explains the spec's miss. Asserted: the address still says tf=15m at ~18 s on every load of the 'real clock' variants; the offset variants
 * are REPORTED (a printed table and a [TFPROBE] SUMMARY line per variant), and asserted only with TFPROBE_STRICT=1, because what a wrong clock should do is a product decision.
 */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

const H = 3_600_000;
const MIN = 60_000;
/* the limit is somewhere between +0 and +2 h ahead (first run: +2 h moved 3 of 4 loads, -3 days moved none): the fine steps are there to find it */
const VARIANTS: Array<[string, number | 'fixed']> = [['real clock', 0], ['+2 min', 2 * MIN], ['+5 min', 5 * MIN], ['+15 min', 15 * MIN], ['+30 min', 30 * MIN], ['+45 min', 45 * MIN], ['+1 h', 60 * MIN], ['+1.5 h', 90 * MIN], ['+2 h', 2 * H], ['-2 h', -2 * H], ['+1 day', 24 * H], ['-1 day', -24 * H], ['+3 days', 72 * H], ['-3 days', -72 * H], ['FIXED Saturday 26 Dec', 'fixed']];

test.describe('Arena deep link timeframe (Pro account) and a wrong device clock', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
  test.describe.configure({ timeout: 300_000 });
  for (const [label, off] of VARIANTS) test(`TFPROBE btc, ${label}: /arena?coin=btc&tf=15m, four loads`, async ({ browser }) => {
    const moved: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 } });
      try {
        await ctx.addInitScript(() => {
          const w = window as unknown as { __trail?: string[] }; w.__trail = [];
          const t0 = performance.now();
          const rs = history.replaceState.bind(history); history.replaceState = (...a: Parameters<History['replaceState']>) => { w.__trail!.push(`${Math.round(performance.now() - t0)}ms ${String(a[2] ?? '')}`); return rs(...a); };
        });
        const page = await ctx.newPage(); await installPaidAiFence(page);
        /* the plan row the page itself reads (the dev fixture account's, not a customer's): role, trial end, period end */
        const tokenCalls: Record<string, number> = {}; page.on('response', (r) => { if (/\/auth\/v1\/token\?grant_type=refresh_token/.test(r.url())) tokenCalls[String(r.status())] = (tokenCalls[String(r.status())] ?? 0) + 1; });
        let planRow = '';
        page.on('response', async (r) => { if (!/\/rest\/v1\/lhq_(dev_)?user_subscriptions\?/.test(r.url()) || r.request().method() !== 'GET') return; try { const b = await r.json(); const row = Array.isArray(b) ? b[0] : b; planRow = JSON.stringify({ role: row?.role, trial_ends_at: row?.trial_ends_at, current_period_end: row?.current_period_end, cancel_at_period_end: row?.cancel_at_period_end }); } catch { /* gone */ } });
        if (off === 'fixed') await page.clock.setFixedTime(new Date('2026-12-26T15:00:00Z'));
        else if (off !== 0) await page.clock.install({ time: new Date(Date.now() + off) });
        await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
        const tfAt = () => new URL(page.url()).searchParams.get('tf');
        const clockNow = () => page.evaluate(() => Date.now());
        const at4 = tfAt(); const c1 = await clockNow(); await page.waitForTimeout(14_000); const at18 = tfAt(); const c2 = await clockNow();
        const seen = await page.evaluate(() => {
          const badge = document.querySelector('.plan-badge:not(.plan-badge-hold)') as HTMLElement | null;
          const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
          return { badge: badge ? `${badge.className.replace('plan-badge ', '').replace(/\s+/g, '+')}: "${badge.innerText.replace(/\s+/g, ' ').trim()}"` : 'none', upgradeLinks: Array.from(document.querySelectorAll('a[href="/upgrade"]')).filter(vis).length, strategyButtonsDisabled: Array.from(document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy]')).filter((e) => (e as HTMLButtonElement).disabled).length, strategyButtons: document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy]').length, lockedTf: Array.from(document.querySelectorAll('button')).filter((b) => /^(1m|5m|15m)$/.test(b.textContent?.trim() ?? '') && (b.getAttribute('aria-disabled') === 'true' || b.disabled || /lock/i.test(b.className) || !!b.querySelector('svg'))).map((b) => b.textContent?.trim()) };
        });
        const trail = await page.evaluate(() => (window as unknown as { __trail?: string[] }).__trail ?? []);
        console.log(`[TFPROBE] ${label} load ${i}: tf at ~4 s ${at4}, at ~18 s ${at18}; page clock vs real ${Math.round((c2 - Date.now()) / 60_000)} min, moved ${Math.round((c2 - c1) / 1000)} s in the 14 s wait; refresh-token calls by status ${JSON.stringify(tokenCalls)}; page sees: ${JSON.stringify(seen)}; plan row read: ${planRow || 'none seen'}; address changes ${JSON.stringify(trail)}`);
        if (at18 !== '15m') moved.push(`load ${i}: ${at4} -> ${at18}`);
      } finally { await ctx.close().catch(() => {}); }
    }
    console.log(`[TFPROBE] ${label} SUMMARY: ${moved.length} of 4 loads were moved off tf=15m ${JSON.stringify(moved)}`);
    if (off === 0 || process.env.TFPROBE_STRICT) expect(moved, `${label}: a Pro account opened with tf=15m and the page moved it`).toEqual([]);
  });
});
