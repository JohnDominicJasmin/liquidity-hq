/* DIAGNOSTIC ONLY (QA 2026-12-23, release #3529): prints the strategy saved on fixture account A, as the Arena shows it after loading, right before channel-box-2511 runs
   (the name sorts between arena-read-on-chart and channel-box-2511, so in one worker it runs between them). Asserts nothing. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, activeStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';

test('STATE-PROBE: the strategy saved on account A when channel-box-2511 is about to start', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.setTimeout(120_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  try { await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(8_000); console.log(`[STATEPROBE] saved/active strategy on account A: ${await activeStrategy(page)}`); }
  finally { await ctx.close(); }
});
