/* THE PHONE MARKET LINE ON A DEPLOYED SITE (#3571, #3591, #3624; PM 26 Dec). READ-ONLY, signed out, one page at 390 x 844 (GETs only: the Arena page and what it loads), run after a release:
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-phone-line-live -f base_url=https://liquidity-hq.com -f project=desktop
 * PRINTS [PHONELINE] the small line's text (does it carry a real open-interest value, not "Unavailable" or "N/A"), its height (17 = one row, 35 = two), and the layout-shift sum over the load with each entry's value and
 * source elements, once for a first visit and once for a second page of the same context. Nothing is asserted: a person reads one row and no jump (shift well under 0.1). */
import { test } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });

test('PHONELINE 390 x 844 signed out: the small line, first and second visit', async ({ browser }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'sets its own viewport');
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    const w = window as unknown as { __ls: unknown[] }; w.__ls = [];
    const d = (n: Element | null) => (n ? `${n.nodeName.toLowerCase()}${typeof (n as HTMLElement).className === 'string' && (n as HTMLElement).className ? '.' + (n as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${n.getAttribute('data-arena-part') ? '[part=' + n.getAttribute('data-arena-part') + ']' : ''}` : 'removed');
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources: Array<{ node: Element | null }> }>) if (!e.hadRecentInput) w.__ls.push({ t: Math.round(e.startTime), v: Number(e.value.toFixed(4)), src: (e.sources || []).slice(0, 3).map((s) => d(s.node)) }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
  });
  try {
    for (const visit of [1, 2]) {
      const page = await ctx.newPage();
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(12_000);
      const m = await page.evaluate(() => { const s = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; const ls = (window as unknown as { __ls: Array<{ v: number }> }).__ls; return { h: s ? Math.round(s.getBoundingClientRect().height) : -1, text: s ? s.innerText.replace(/\s+/g, ' ').trim().slice(0, 120) : 'no market strip on this page', cw: (document.querySelector('[data-testid="market-strip"]') as HTMLElement | null)?.clientWidth ?? -1, sum: Number(ls.reduce((a, b) => a + b.v, 0).toFixed(3)), ls }; });
      console.log(`[PHONELINE] visit ${visit}: height ${m.h} (17 = one row, 35 = two), clientWidth ${m.cw}, layout-shift sum ${m.sum}; text "${m.text}"`);
      console.log(`[PHONELINE] visit ${visit}: shift entries ${JSON.stringify(m.ls).slice(0, 900)}`);
      await page.close();
    }
  } finally { await ctx.close().catch(() => {}); }
});
