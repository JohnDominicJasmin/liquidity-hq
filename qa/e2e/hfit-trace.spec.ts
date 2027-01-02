/* THE HEADER-FIT TRACE FOR DEV (PM, 2 Jan 2027): the signed-in Arena at 1280 shifts by 0.39 to 0.76 on the qa site (cls-arena-gate, run 53259250824): the page's header block moves 110 -> 138 px and the verdict row jumps between the header's right side and a full-width row. This spec loads the Arena signed in (account A) at 1280, TWICE: once with NO strategy saved (Let the read choose) and once with a strategy saved (EMA 9/20/50/100 + MA 200), and prints, from the page's own start, (1) the [hfit] lines of Dev's observer: time, data-hfit, data-hfit-live, the header's width, the title's width, the link's width, the coin block's width, the sum of the ghost cells; (2) every layout-shift entry with its time and value ([ls] lines). Reads only (the strategy is saved in account A as the gate does). Dispatch: ci.yml e2e=true base_url=<deployed site> spec=qa/e2e/hfit-trace.spec.ts project=desktop. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const INIT = () => {
  const start = () => {
    new MutationObserver(() => { const h = document.querySelector('.arena-head'); if (!h) return; const w = (s: string) => { const e = h.querySelector(s); return e ? Math.round(e.getBoundingClientRect().width) : -1; }; console.log('[hfit]', Math.round(performance.now()), h.getAttribute('data-hfit'), h.getAttribute('data-hfit-live'), Math.round((h as HTMLElement).clientWidth), w('[data-arena-part="title-howto"] > div > div:first-child'), w('[data-arena-part="title-howto"] > div > span'), w('[data-testid="scanner-trigger"]'), [...document.querySelectorAll('.arena-vghost-cell')].reduce((a, c) => a + c.getBoundingClientRect().width, 0) | 0); }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-hfit', 'data-hfit-live'] });
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ hadRecentInput: boolean; value: number; startTime: number }>) if (!e.hadRecentInput) console.log('[ls]', Math.round(e.startTime), e.value.toFixed(4)); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* unsupported */ }
  };
  start();
};
test('HFIT. signed in at 1280: no strategy saved, then a strategy saved: the header-fit trace and the layout shifts', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); let tag = 'setup'; page.on('console', (m) => { const t = m.text(); if (/^\[(hfit|ls)\]/.test(t)) console.log(`[HFIT] ${tag} ${t}`); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000); await pickStrategy(page, 'auto'); await page.waitForTimeout(2500);
    tag = 'NO-STRATEGY'; console.log('[HFIT] ---- load 1: no strategy saved'); await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(14_000);
    tag = 'setup2'; await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(3000);
    tag = 'STRATEGY-SAVED'; console.log('[HFIT] ---- load 2: a strategy saved'); await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(14_000);
    tag = 'cleanup'; await pickStrategy(page, 'auto'); await page.waitForTimeout(2000);
  } finally { await ctx.close().catch(() => undefined); }
});
