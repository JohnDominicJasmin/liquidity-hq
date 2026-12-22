/* THROWAWAY probe (QA): which block above the chart grows by 18 px at 360 early in the load. Removed before any PR. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only');
for (const [who, w] of [['a', 360], ['b', 360], ['a', 390]] as const) test(`zz ${who} ${w}`, async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: 780 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* */ }
    const win = window as unknown as { __rows: string[] }; win.__rows = []; let last = '';
    const t0 = performance.now();
    const tick = () => {
      const wrap = document.querySelector('.arena-term-wrap'); if (wrap) {
        const chart = document.querySelector('[data-arena-part="chart-controls"]') as HTMLElement | null;
        const parts: string[] = [];
        for (const sel of ['.arena-head', '[data-arena-part="verdict-row"]', '[data-testid="market-strip"]', '[data-arena-part="chart-controls"]']) { const e = document.querySelector(sel) as HTMLElement | null; parts.push(sel.replace(/\[data-(arena-part|testid)="([^"]+)"\]/, '$2') + ' ' + (e ? `${Math.round(e.getBoundingClientRect().top)}+${Math.round(e.getBoundingClientRect().height)}` : '-')); }
        const strip = document.querySelector('[data-testid="market-strip"]') as HTMLElement | null; if (strip) parts.push('stripItems ' + Array.from(strip.children).map((c) => `${(c.textContent ?? '').trim().slice(0, 14)}@${Math.round(c.getBoundingClientRect().top)}`).join('|'));
        void chart; const s = parts.join(' ; '); if (s !== last) { last = s; win.__rows.push(`t${Math.round(performance.now() - t0)} ${s}`); }
      }
      if (performance.now() - t0 < 6000) setTimeout(tick, 40);
    };
    setTimeout(tick, 0);
  });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
    const rows = await page.evaluate(() => (window as unknown as { __rows: string[] }).__rows);
    console.log(`[ZZCLS] ${who} ${w} ${JSON.stringify(rows.slice(0, 14))}`);
  } finally { await ctx.close().catch(() => {}); }
});
