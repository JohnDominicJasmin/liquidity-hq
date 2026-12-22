/* THROWAWAY probe (QA, 2026-12-22): which element is wider than .arena-term-wrap at 360, and why two timeframes look selected on Free. Removed before any PR. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only');
for (const [who, w] of [['a', 360], ['a', 390], ['b', 360], ['b', 390]] as const) test(`zz ${who} ${w}`, async ({ browser }) => {
  test.setTimeout(200_000);
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: 780 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    const r = await page.evaluate(() => {
      const wrap = document.querySelector('.arena-term-wrap') as HTMLElement; const wr = wrap.getBoundingClientRect(); const cs = getComputedStyle(wrap);
      const wide = Array.from(wrap.querySelectorAll('*')).map((e) => ({ e: e as HTMLElement, r: (e as HTMLElement).getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.right > wr.right + 1).slice(0, 12).map((x) => `${x.e.tagName.toLowerCase()}.${String(x.e.className).slice(0, 40)}[${x.e.getAttribute('data-arena-part') ?? x.e.getAttribute('data-testid') ?? ''}] right ${Math.round(x.r.right)} w ${Math.round(x.r.width)} "${(x.e.innerText ?? '').trim().slice(0, 30).replace(/\n/g, ' ')}"`);
      const bar = document.querySelector('[data-arena-part="chart-controls"]') as HTMLElement | null;
      const btns = bar ? Array.from(bar.querySelectorAll('.klc-tool-btn')).filter((b) => (b as HTMLElement).offsetWidth > 0).map((b) => `${(b.textContent ?? '').trim().slice(0, 12)}|on=${b.classList.contains('on')}|pressed=${b.getAttribute('aria-pressed')}|cur=${b.getAttribute('aria-current')}`) : [];
      return { wrap: { w: Math.round(wr.width), left: Math.round(wr.left), right: Math.round(wr.right), sw: wrap.scrollWidth, cw: wrap.clientWidth, ox: cs.overflowX }, vw: innerWidth, wide, url: location.search, btns };
    });
    console.log(`[ZZPROBE] ${who} ${w} ${JSON.stringify(r)}`);
  } finally { await ctx.close().catch(() => {}); }
});
