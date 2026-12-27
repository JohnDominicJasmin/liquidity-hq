/* #3654, the page's largest paint (PM, 27 Dec): /upgrade, signed in as the free fixture B, computer (1280 x 900) and phone (390 x 844) width, THREE fresh loads each (a new browser context every time, no cache), on the runner build. Prints "[LCP3654] ..." per load: the largest contentful paint (time, element, size), the first contentful paint and the layout shift; and a line with the three times and their middle value. Run the same file on two builds to compare. Reads only. */
import { test } from '@playwright/test';
import { signedInContext, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql } from './_pay3583';
import { holdPlacesLock } from './_placesLock';
holdPlacesLock();   /* one writer of the shared rows (founding places, account B) at a time: see _placesLock.ts */

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const say = (s: string) => console.log(`[LCP3654] ${s}`);
for (const [w, h, name] of [[1280, 900, 'computer'], [390, 844, 'phone']] as const) test(`LCP ${name} ${w}: three loads of /upgrade`, async ({ browser, baseURL }) => {
  psql(`delete from ${P}founding_places`);
  const times: number[] = [];
  for (let i = 1; i <= 3; i++) {
    const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: h }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } const x = window as unknown as { __lcp: Array<{ t: number; el: string; size: number }>; __fcp: number; __ls: number }; x.__lcp = []; x.__fcp = -1; x.__ls = 0;
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; size: number; element?: Element; url?: string }>) x.__lcp.push({ t: Math.round(e.startTime), el: `${e.element?.tagName ?? '?'}${e.url ? ' ' + e.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 60) : ''}${(e.element as HTMLElement | undefined)?.className ? ' .' + String((e.element as HTMLElement).className).split(' ')[0] : ''}`, size: e.size }); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { /* old engine */ }
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') x.__fcp = Math.round(e.startTime); }).observe({ type: 'paint', buffered: true }); } catch { /* old engine */ }
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) x.__ls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page); await serveShippedWords(page, 'en'); await answerAccountLanguage(page, 'en');
    try {
      await page.goto('/upgrade', { waitUntil: 'load' }); await page.waitForSelector('[data-testid="upgrade-buy"]', { timeout: 40_000 }); await page.waitForTimeout(9_000);
      const r = await page.evaluate(() => { const x = window as unknown as { __lcp: Array<{ t: number; el: string; size: number }>; __fcp: number; __ls: number }; const last = x.__lcp[x.__lcp.length - 1]; return { lcp: last ?? null, steps: x.__lcp.length, fcp: x.__fcp, ls: x.__ls }; });
      say(`${name} ${w} load ${i}: largest paint ${r.lcp ? `${r.lcp.t} ms (${r.lcp.el}, ${r.lcp.size} px2)` : 'none'} after ${r.steps} candidate(s); first paint ${r.fcp} ms; layout shift ${r.ls.toFixed(4)}`); if (r.lcp) times.push(r.lcp.t);
    } finally { await ctx.close().catch(() => {}); }
  }
  const sorted = [...times].sort((a, b) => a - b); say(`${name} ${w}: largest paint of the three loads ${times.join(', ')} ms; middle ${sorted[Math.floor(sorted.length / 2)] ?? 'n/a'} ms; lowest ${sorted[0] ?? 'n/a'}; highest ${sorted[sorted.length - 1] ?? 'n/a'}`);
  void baseURL;
});
