/* #2902 item 16 (QA): priority pages, phone and laptop, before = production, after = the qa site. Same method as the #115 report: three first visits each, median.
 * Phone = 390 px, slow 4G, CPU four times slower. Laptop = 1350 px, 40 ms, 10 Mbps. Signed out; writes answered by the test. Dispatch with base_url = the qa site. */
import { test } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site');
test.describe.configure({ timeout: 600_000, retries: 0 });
const OLD = 'https://liquidity-hq-staging.onrender.com'; /* the released code, on a server like qa's */
const PAGES = ['/', '/dashboard', '/arena', '/markets', '/liq', '/funding', '/briefing', '/econ-calendar'];
const PROFILES = [
  { name: 'phone', context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, net: { latency: 150, down: 200_000, up: 95_000 }, cpu: 4 },
  { name: 'laptop', context: { viewport: { width: 1350, height: 900 } }, net: { latency: 40, down: 1_250_000, up: 625_000 }, cpu: 1 },
] as const;
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

for (const profile of PROFILES) for (const path of PAGES) for (const side of ['before', 'after'] as const) {
  test(`speed ${profile.name} ${path} ${side}`, async ({ browser }) => {
    const ttfb: number[] = []; const lcp: number[] = []; const cls: number[] = []; const tbt: number[] = []; const js: number[] = [];
    for (let load = 0; load < 5; load++) {
      const ctx = await browser.newContext({ ...profile.context, serviceWorkers: 'block', ...(side === 'before' ? { baseURL: OLD, httpCredentials: { username: 'team', password: process.env.SITE_GATE_PASSWORD ?? '', origin: OLD, send: 'always' as const } } : {}) });
      await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
      await ctx.addInitScript(() => {
        const w = window as unknown as { __m: { lcp: number; cls: number; tbt: number } }; w.__m = { lcp: 0, cls: 0, tbt: 0 };
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__m.tbt += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
      });
      const page = await ctx.newPage(); await installPaidAiFence(page);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      const scripts = new Set<string>(); let bytes = 0;
      cdp.on('Network.responseReceived', (e) => { if (e.type === 'Script') scripts.add(e.requestId); });
      cdp.on('Network.loadingFinished', (e) => { if (scripts.has(e.requestId)) bytes += e.encodedDataLength; });
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: profile.net.latency, downloadThroughput: profile.net.down, uploadThroughput: profile.net.up });
      if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
      await page.goto(path, { waitUntil: 'load', timeout: 150_000 }).catch(() => {});
      await page.waitForTimeout(12_000);
      const m = await page.evaluate(() => (window as unknown as { __m: { lcp: number; cls: number; tbt: number } }).__m);
      ttfb.push(await page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).responseStart)); lcp.push(m.lcp / 1000); cls.push(m.cls); tbt.push(m.tbt); js.push(bytes / 1024);
      await ctx.close();
    }
    console.log(`[SP] ${profile.name} ${path} ${side}: server answered ${Math.round(median(ttfb))} ms, LCP ${median(lcp).toFixed(1)} s, CLS ${median(cls).toFixed(2)}, TBT ${Math.round(median(tbt))} ms, script ${Math.round(median(js))} KB`);
  });
}
