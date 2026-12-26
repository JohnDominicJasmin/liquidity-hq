/* QA PROBE (PM + Dev, 26 Dec, #3571): what moves on the phone Arena at 390 x 844, Pro fixture A, dark. Run on several builds (the same file, so the numbers compare). Dispatch-only (QA_SWEEP), project desktop. Nothing is asserted: it PRINTS.
 *   [PROBE] visit 1 / visit 2 (a second page of the same browser context = a returning visit):
 *     tf         the timeframe the chart opened on (the address and the selected button)
 *     toolbar    every child of [data-arena-part="chart-controls"]: class, first 30 characters, offsetTop, width, display
 *     blocks     the tops and heights of the chart part, the toolbar, the verdict row and every element between the chart and the tab strip (previous siblings of the strip, three levels up)
 *     tabsTop    the top of the tab strip
 *     shifts     every layout-shift entry (time, value, hadRecentInput) with its sources (element, rect before, rect after)
 *   A picture of each visit is attached (probe-<build>-v1.png / -v2.png). */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

test('PROBE 390 x 844 dark Pro: first visit and returning visit', async ({ browser }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'sets its own viewport');
  test.setTimeout(240_000);
  const build = (process.env.GITHUB_REF_NAME || 'build').replace(/^test\/zz-probe-/, '');
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.addInitScript(() => {
    const w = window as unknown as { __ls: unknown[] }; w.__ls = [];
    const d = (n: Element | null) => (n ? `${n.nodeName.toLowerCase()}${n.id ? '#' + n.id : ''}${(n as HTMLElement).className && typeof (n as HTMLElement).className === 'string' ? '.' + (n as HTMLElement).className.trim().split(/\s+/).slice(0, 3).join('.') : ''}${n.getAttribute('data-arena-part') ? '[part=' + n.getAttribute('data-arena-part') + ']' : ''}${n.getAttribute('data-testid') ? '[testid=' + n.getAttribute('data-testid') + ']' : ''}` : 'removed');
    const r = (x: DOMRectReadOnly) => `${Math.round(x.x)},${Math.round(x.y)} ${Math.round(x.width)}x${Math.round(x.height)}`;
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources: Array<{ node: Element | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) {
          w.__ls.push({ t: Math.round(e.startTime), v: Number(e.value.toFixed(4)), input: e.hadRecentInput, src: (e.sources || []).slice(0, 4).map((s) => `${d(s.node)} ${r(s.previousRect)} -> ${r(s.currentRect)}`) });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch { /* old engine */ }
  });
  for (const visit of [1, 2]) {
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
    await page.locator('[data-arena-part="verdict-row"]').first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => console.log(`[PROBE] ${build} visit ${visit}: no verdict row`));
    await page.waitForTimeout(8000);
    const m = await page.evaluate(() => {
      const top = (e: Element | null) => (e ? Math.round(e.getBoundingClientRect().top + scrollY) : null);
      const h = (e: Element | null) => (e ? Math.round(e.getBoundingClientRect().height) : null);
      const bar = document.querySelector('[data-arena-part="chart-controls"]');
      const toolbar = bar ? ([...bar.children] as HTMLElement[]).map((e) => ({ c: String(e.className).slice(0, 40), t: e.innerText.trim().slice(0, 30), top: e.offsetTop, h: Math.round(e.getBoundingClientRect().height), w: Math.round(e.getBoundingClientRect().width), shown: getComputedStyle(e).display })) : null;
      const tabs = document.querySelector('[data-testid="arena-tabs"]');
      const between: Array<{ at: string; top: number | null; h: number | null; t: string }> = [];
      let n: Element | null = tabs;
      for (let lvl = 0; lvl < 3 && n; lvl++) { let s = n.previousElementSibling; while (s) { between.push({ at: `${lvl}:${s.nodeName.toLowerCase()}${(s as HTMLElement).className ? '.' + String((s as HTMLElement).className).trim().split(/\s+/).slice(0, 2).join('.') : ''}${s.getAttribute('data-arena-part') ? '[' + s.getAttribute('data-arena-part') + ']' : ''}`, top: top(s), h: h(s), t: (s as HTMLElement).innerText?.trim().replace(/\s+/g, ' ').slice(0, 40) ?? '' }); s = s.previousElementSibling; } n = n.parentElement; }
      const parts = [...document.querySelectorAll('[data-arena-part]')].map((e) => ({ p: e.getAttribute('data-arena-part'), top: top(e), h: h(e) }));
      return { tfUrl: new URL(location.href).searchParams.get('tf'), tfOn: (document.querySelector('.klc-tf-btn.on') as HTMLElement | null)?.innerText ?? null, toolbar, barTop: top(bar), barH: h(bar), barCss: bar ? (() => { const s = getComputedStyle(bar); return `pad ${s.paddingTop}/${s.paddingBottom} border ${s.borderTopWidth}/${s.borderBottomWidth} gap ${s.rowGap} display ${s.display} wrap ${s.flexWrap}`; })() : null, tabsTop: top(tabs), between: between.reverse(), parts, shifts: (window as unknown as { __ls: unknown[] }).__ls };
    });
    console.log(`[PROBE] ${build} visit ${visit}: tf url=${m.tfUrl} selected=${m.tfOn}; tabsTop=${m.tabsTop}; toolbar top=${m.barTop} h=${m.barH} css: ${m.barCss}`);
    console.log(`[PROBE] ${build} visit ${visit} toolbar children ${JSON.stringify(m.toolbar)}`);
    console.log(`[PROBE] ${build} visit ${visit} parts ${JSON.stringify(m.parts)}`);
    console.log(`[PROBE] ${build} visit ${visit} before the tab strip ${JSON.stringify(m.between)}`);
    const total = (m.shifts as Array<{ v: number; input: boolean }>).filter((s) => !s.input).reduce((a, s) => a + s.v, 0);
    console.log(`[PROBE] ${build} visit ${visit} layout shifts (sum without recent input ${total.toFixed(3)}): ${JSON.stringify(m.shifts)}`);
    await ti.attach(`probe-${build}-v${visit}.png`, { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
    await page.close();
  }
  await ctx.close().catch(() => {});
});
