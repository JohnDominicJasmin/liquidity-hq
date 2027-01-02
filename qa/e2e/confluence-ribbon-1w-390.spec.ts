/* ARENA LIST #1413, OPEN CHECK 10 (S5, Dev's prep): THE CONFLUENCE SCORE HAS NO "EMA RIBBON STRATEGY" ROW ON 1W AND 1M (#3781), at 390 px. The score's factor rows come from components/ConfluenceScore.tsx; the row is left out when the ribbon is not read (above the analysis ceiling). The label is read from lib/labelDefaults.en.json (CONFLUENCE_SCORE_FACTOR_EMA_RIBBON), not typed here. The same words also head the ribbon panel, so the row is counted as the DIFFERENCE between 1h (row present) and 1w / 1m:
 *   C1 the score is on the page in all three timeframes (CONTROL)   C2 the number of "EMA Ribbon Strategy" texts on the page is one less on 1w and on 1M than on 1h   C3 the ribbon panel itself is still on the page on 1w and 1M (it is not removed with the row)
 * "Everything else as live" (Dev's words) is NOT compared here: that needs the live site; printed counts only. Signed in (fixture A), BTC, 390 px, Pro. Dispatch-only. */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window (390 px)'); });
const LABELS = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const RIBBON = LABELS.CONFLUENCE_SCORE_FACTOR_EMA_RIBBON;

test('confluence score at 390 px: the EMA Ribbon Strategy row is on 1h and gone on 1W and 1M, the ribbon panel stays', async ({ browser }) => {
  expect(RIBBON, 'CONTROL: the label exists in the defaults').toBeTruthy();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page); const n: Record<string, { label: number; scale: number; panel: number }> = {};
  try {
    for (const tf of ['1h', '1w', '1M']) {
      await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(11_000);
      n[tf] = { label: await page.getByText(RIBBON, { exact: true }).count(), scale: await page.locator('[data-testid="confluence-scale"]').count(), panel: await page.locator('[data-arena-part="ema-ribbon"]').count() };
      console.log(`[S5] ${tf} at 390: "${RIBBON}" texts ${n[tf].label}, confluence scale ${n[tf].scale}, ribbon panel ${n[tf].panel}`);
    }
  } finally { await ctx.close(); }
  for (const tf of ['1h', '1w', '1M']) expect(n[tf].scale, `C1 CONTROL: the confluence score is on the page on ${tf}`).toBeGreaterThan(0);
  expect(n['1h'].label, 'C2 CONTROL: the row (and the ribbon panel heading) are there on 1h').toBeGreaterThanOrEqual(1);
  for (const tf of ['1w', '1M']) { expect(n[tf].label, `C2: on ${tf} the page has ONE "${RIBBON}" text fewer than on 1h (the score's row is gone)`).toBe(n['1h'].label - 1); expect(n[tf].panel, `C3: the ribbon panel is still on the page on ${tf}`).toBeGreaterThan(0); }
});
