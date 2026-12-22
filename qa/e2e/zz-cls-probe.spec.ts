/* THROWAWAY probe (QA): what shifts at 360 on a Free account. Removed before any PR. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only');
for (const [who, w] of [['b', 360], ['b', 390], ['a', 360]] as const) test(`zz ${who} ${w}`, async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: 780 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* */ }
    const win = window as unknown as { __shifts: string[] }; win.__shifts = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean; startTime: number; sources?: Array<{ node?: Element; previousRect: DOMRect; currentRect: DOMRect }> }>) { if (e.hadRecentInput) continue; const s = (e.sources ?? []).slice(0, 3).map((x) => `${x.node ? (x.node as Element).tagName.toLowerCase() + '.' + String((x.node as Element).className).slice(0, 30) + '[' + ((x.node as Element).getAttribute('data-arena-part') ?? (x.node as Element).getAttribute('data-testid') ?? '') + ']' : '?'} y ${Math.round(x.previousRect.y)}->${Math.round(x.currentRect.y)} h ${Math.round(x.previousRect.height)}->${Math.round(x.currentRect.height)}`).join(' ; '); win.__shifts.push(`t${Math.round(e.startTime)} v${e.value.toFixed(3)} ${s}`); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* */ }
  });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    for (const id of ['ai-read', 'strategy', 'ribbon', 'signals', 'times', 'market', 'history']) { await page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${id}"]`).first().click(); await page.waitForTimeout(700); }
    const sh = await page.evaluate(() => (window as unknown as { __shifts: string[] }).__shifts);
    console.log(`[ZZCLS] ${who} ${w} ${JSON.stringify(sh)}`);
  } finally { await ctx.close().catch(() => {}); }
});
