/**
 * WHAT THE ARENA DOES WITH A DEEP LINK'S TIMEFRAME (PM, 2026-12-23: "the NVDA control fails on its first try, every run").
 *
 * The first NVDA cell of strategy-call-currency-3520 opened /arena?coin=nvda&tf=15m and found the page on tf=30m with the strategy on "auto"; the second try (a new
 * worker, the same account) found tf=15m. Pro account A: 15m is open to it. The page moves 15m, 5m and 1m to 30m for an account whose plan reads "not entitled"
 * (components: app/(main)/arena/page.tsx, GATED_TFS -> FREE_FALLBACK_TF), and that read is the one thing in the page that can differ between two loads of the same account.
 *
 * This opens the same link FIVE times per coin as the Pro account, in a fresh browser context each time, and prints for each load: the timeframe in the address
 * at 3 s and at 18 s, every change of the address with its time, and every plan / settings read with its status. Run on the candidate and on the live build, it says
 * whether a Pro account is ever moved off a timeframe it may use, and on which read. Asserted: the address still says tf=15m at 18 s on all loads.
 */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.describe('Arena deep link timeframe (Pro account)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
  test.describe.configure({ timeout: 420_000 });
  /* `fixed` = the page's clock is fixed to a Saturday three days ahead, the way strategy-call-currency-3520 does it for the closed-market note (page.clock.setFixedTime). The first variant is a user's own clock. */
  for (const fixed of [false, true]) for (const coin of ['nvda', 'hk0700', 'btc']) test(`TFPROBE ${coin} ${fixed ? 'page clock FIXED to Sat 2026-12-26' : 'real clock'}: /arena?coin=${coin}&tf=15m, five loads`, async ({ browser }) => {
    const moved: string[] = [];
    for (let i = 1; i <= 5; i++) {
      const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 } });
      try {
        await ctx.addInitScript(() => {
          const w = window as unknown as { __trail?: string[] }; w.__trail = [];
          const t0 = performance.now();
          const rs = history.replaceState.bind(history); history.replaceState = (...a: Parameters<History['replaceState']>) => { w.__trail!.push(`${Math.round(performance.now() - t0)}ms replaceState ${String(a[2] ?? '')}`); return rs(...a); };
          const ps = history.pushState.bind(history); history.pushState = (...a: Parameters<History['pushState']>) => { w.__trail!.push(`${Math.round(performance.now() - t0)}ms pushState ${String(a[2] ?? '')}`); return ps(...a); };
        });
        const page = await ctx.newPage(); await installPaidAiFence(page);
        if (fixed) await page.clock.setFixedTime(new Date('2026-12-26T15:00:00Z'));
        const reads: string[] = []; const t0 = Date.now();
        page.on('response', async (r) => {
          const u = r.url(); if (!/entitle|subscription|user_settings|\/api\/me|\/api\/plan|profile/i.test(u)) return;
          let body = ''; try { body = (await r.text()).slice(0, 140).replace(/\s+/g, ' '); } catch { /* gone */ }
          reads.push(`${Date.now() - t0}ms ${r.status()} ${u.replace(/^https?:\/\/[^/]+/, '').slice(0, 90)} ${body}`);
        });
        await gotoSignedIn(page, `/arena?coin=${coin}&tf=15m`);
        const tfAt = () => new URL(page.url()).searchParams.get('tf');
        const at3 = tfAt(); await page.waitForTimeout(14_000); const at18 = tfAt();
        const trail = await page.evaluate(() => (window as unknown as { __trail?: string[] }).__trail ?? []);
        console.log(`[TFPROBE] ${coin} ${fixed ? 'FIXED' : 'real'} load ${i}: tf at ~4 s ${at3}, at ~18 s ${at18}\n  address changes: ${JSON.stringify(trail)}\n  plan/settings reads: ${JSON.stringify(reads.slice(0, 10))}`);
        if (at18 !== '15m') moved.push(`load ${i}: ${at3} -> ${at18}`);
      } finally { await ctx.close().catch(() => {}); }
    }
    console.log(`[TFPROBE] ${coin} ${fixed ? 'FIXED' : 'real'} SUMMARY: ${moved.length} of 5 loads were moved off tf=15m ${JSON.stringify(moved)}`);
    expect(moved, `${coin}: a Pro account opened with tf=15m and the page moved it`).toEqual([]);
  });
});
