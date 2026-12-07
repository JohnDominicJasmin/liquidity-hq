/* #2940 (QA): blocking time and redraws on a RETURN visit, on this ref's runner build. Run the same spec on the base and on the change. Phone profile, CPU four times slower.
 * Signed out; writes answered by the test. */
import { test } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 600_000, retries: 0 });
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

for (const lang of ['en', 'ko']) for (const path of ['/', '/dashboard', '/markets', '/news']) {
  test(`return visit ${lang} ${path}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await ctx.addInitScript((l) => {
      try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const w = window as unknown as { __m: { tbt: number; commits: number }; __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown }; w.__m = { tbt: 0, commits: 0 };
      new PerformanceObserver((list) => { for (const e of list.getEntries()) w.__m.tbt += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
      w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE: () => {}, onScheduleFiberRoot: () => {}, onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {}, onCommitFiberRoot: () => { w.__m.commits++; } };
    }, lang);
    await ctx.route(/\/(rest\/v1|auth\/v1)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    await page.goto(path, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(10_000);
    const saved = await page.evaluate(() => Object.keys(localStorage).filter((k) => /label/i.test(k)).map((k) => `${k}:${(localStorage.getItem(k) ?? '').length}`).join(' '));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const tbt: number[] = []; const commits: number[] = [];
    for (let i = 0; i < 7; i++) {
      await page.reload({ waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(8_000);
      const m = await page.evaluate(() => (window as unknown as { __m: { tbt: number; commits: number } }).__m);
      tbt.push(m.tbt); commits.push(m.commits);
    }
    console.log(`[R] ${lang} ${path}: return-visit blocking ${Math.round(median(tbt))} ms (loads ${tbt.map(Math.round).join(',')}), redraws ${median(commits)} (${commits.join(',')}); saved wording ${saved || 'NONE'}`);
    await ctx.close();
  });
}
