import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { gotoGuarded } from './_shared';

/* ROW 10: THE STRATEGY PANEL'S "INDICATORS" SECTION DOES NOT MOVE WHILE THE ARENA LOADS. Measured by its label (.strat-lbl "Indicators"), which exists from the first paint. (a) a RETURNING visitor (second load in the same browser, settings cached): must move 2 px or less. (b) the FIRST visit of a browser with no stored settings: printed (compared between the release and live by PM). Runner build, dispatch-only. */
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
async function indicatorsTops(page: Page, ms: number): Promise<number[]> {
  const tops: number[] = []; const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await page.evaluate(() => { const e = Array.from(document.querySelectorAll('.strat-lbl')).find((x) => /indicators/i.test(x.textContent ?? '')); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }).catch(() => null); if (t != null) tops.push(t); await new Promise((r) => setTimeout(r, 100)); }
  return tops;
}
for (const w of [981, 1280, 1440]) test(`row 10 ${w}: the Indicators section while the Arena loads: first visit printed, a returning visitor must not move`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    const goA = gotoSignedIn(page, '/arena?coin=btc&tf=1h'); const first = await indicatorsTops(page, 20_000); await goA.catch(() => {});
    const fm = first.length ? Math.max(...first) - Math.min(...first) : -1;
    console.log(`[HAND] row 10b ${w}x900: FIRST VISIT (new browser, no stored settings), signed in: Indicators label top ${first.length ? `${Math.min(...first)}..${Math.max(...first)}` : 'no reading'}, moved ${fm} px (${first.length} readings, first reading ${first[0]})`);
    const goB = gotoGuarded(page, '/arena?coin=btc&tf=1h'); const second = await indicatorsTops(page, 20_000); await goB.catch(() => {});
    const moved = second.length ? Math.max(...second) - Math.min(...second) : -1;
    console.log(`[HAND] row 10a ${w}x900: ${second.length > 10 && moved <= 2 ? 'PASS' : 'FAIL'} RETURNING visitor (second load, same browser): Indicators label top ${second.length ? `${Math.min(...second)}..${Math.max(...second)}` : 'no reading'}, moved ${moved} px (${second.length} readings, first ${second[0]})`);
    expect(second.length, 'CONTROL: the Indicators label was never found').toBeGreaterThan(10); expect(moved, 'row 10: the Indicators section moved for a returning visitor').toBeLessThanOrEqual(2);
  } finally { await ctx.close().catch(() => {}); }
});
