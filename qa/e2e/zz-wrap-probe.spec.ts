/* THROWAWAY probe (QA, 2026-12-22): which element is wider than .arena-term-wrap at 360 on each tab. Removed before any PR. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only');
for (const [who, w] of [['a', 360], ['b', 360]] as const) test(`zz ${who} ${w}`, async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: 780 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    for (const id of ['ai-read', 'strategy', 'ribbon', 'signals', 'times', 'market', 'history']) {
      await page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${id}"]`).first().click(); await page.waitForTimeout(700);
      const r = await page.evaluate(() => {
        const wrap = document.querySelector('.arena-term-wrap') as HTMLElement; const wr = wrap.getBoundingClientRect();
        const wide = Array.from(wrap.querySelectorAll('*')).map((e) => ({ e: e as HTMLElement, r: (e as HTMLElement).getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.right > wr.right + 1 && !x.e.closest('.arena-strat-row, [data-testid="arena-strategy-row"], [data-testid="arena-tabs"]')).slice(0, 8).map((x) => `${x.e.tagName.toLowerCase()}.${String(x.e.className).slice(0, 36)}[${x.e.getAttribute('data-arena-part') ?? x.e.getAttribute('data-testid') ?? ''}] right ${Math.round(x.r.right)} w ${Math.round(x.r.width)} "${(x.e.innerText ?? '').trim().slice(0, 30).replace(/\n/g, ' ')}"`);
        return { sw: wrap.scrollWidth, cw: wrap.clientWidth, wide };
      });
      console.log(`[ZZPROBE] ${who} ${w} ${id} ${JSON.stringify(r)}`);
    }
  } finally { await ctx.close().catch(() => {}); }
});
