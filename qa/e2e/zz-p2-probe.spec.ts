/* THROWAWAY probe: what appears above the chart (193 -> 241 px) when the 3rd strategy is picked on a phone as Pro, light theme. Not for merge. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.skip(!process.env.QA_SWEEP, 'dispatch-only');
test('P2 probe', async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'light' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.locator('[data-arena-part="chart"]').first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(6000);
    const snap = () => page.evaluate(() => { const parts = Array.from(document.querySelectorAll('[data-arena-part]')).map((e) => { const r = e.getBoundingClientRect(); return `${e.getAttribute('data-arena-part')}:${Math.round(r.top + scrollY)}+${Math.round(r.height)}`; }); const c = document.querySelector('[data-arena-part="chart"]') as HTMLElement | null; const above = Array.from(document.querySelectorAll('main *')).filter((e) => { const r = e.getBoundingClientRect(); return c && r.bottom <= c.getBoundingClientRect().top + 2 && r.height >= 30 && r.height <= 120 && e.children.length < 6 && r.width > 200; }).map((e) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 30)}[${e.getAttribute('data-arena-part') ?? e.getAttribute('data-testid') ?? ''}] ${Math.round(e.getBoundingClientRect().height)}px "${((e as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 50)}"`).slice(-8); return { parts: parts.slice(0, 14), above }; });
    const names = await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy')));
    console.log(`[P2PROBE] strategies ${JSON.stringify(names.slice(0, 6))}`);
    console.log(`[P2PROBE] start ${JSON.stringify(await snap())}`);
    for (let i = 0; i < 4; i++) { await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').nth(i).evaluate((e) => (e as HTMLElement).click()); await page.waitForTimeout(900); console.log(`[P2PROBE] after strategy ${i + 1} (${names[i]}) ${JSON.stringify(await snap())}`); }
  } finally { await ctx.close().catch(() => {}); }
});
