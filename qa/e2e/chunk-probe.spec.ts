import { test, type Page } from '@playwright/test';

/* CHUNK PROBE (QA, 1 Jan, PM's proof for speed-first-load): for /about, /faq and / at 390 px, cold, slow 3G and the runner network: every script the page requests, by file, size, start and end against the load event, and what it CONTAINS (gchat-fab, gchat-quick-row, posthog). No assertion: it only measures. */
const PAGES = ['/about', '/faq', '/'] as const;
async function slow(page: Page) { const c = await page.context().newCDPSession(page); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: Math.round((400 * 1024) / 8), uploadThroughput: Math.round((200 * 1024) / 8) }); }
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
for (const path of PAGES) for (const net of ['slow', 'normal'] as const) test(`PROBE:${path}:${net}`, async ({ browser }) => {
  test.setTimeout(net === 'slow' ? 300_000 : 120_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage(); if (net === 'slow') await slow(page);
  try {
    await page.goto(path, { waitUntil: 'load', timeout: 240_000 }).catch(() => {}); await page.waitForTimeout(net === 'slow' ? 25_000 : 8_000);
    const r = await page.evaluate(async () => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined; const loadAt = Math.round(nav?.loadEventStart || nav?.loadEventEnd || 0);
      const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[]; const kb = (x: PerformanceResourceTiming) => (x.transferSize || x.encodedBodySize || 0) / 1024;
      const scripts: Array<{ file: string; kb: number; startAt: number; doneAt: number; beforeLoad: boolean; has: string[] }> = [];
      for (const x of res.filter((y) => /\.js(\?|$)/.test(y.name))) { let text = ''; try { text = await (await fetch(x.name, { cache: 'force-cache' })).text(); } catch { /* evicted */ } const has: string[] = []; for (const m of ['gchat-fab', 'gchat-quick-row', 'gchat-', 'posthog.init', 'PostHogPersistence']) if (text.includes(m)) has.push(m); scripts.push({ file: (x.name.split('/').pop() || '').split('?')[0], kb: Math.round(kb(x) * 10) / 10, startAt: Math.round(x.startTime), doneAt: Math.round(x.responseEnd), beforeLoad: x.responseEnd <= loadAt + 5, has }); }
      const before = res.filter((x) => x.responseEnd <= loadAt + 5);
      return { loadAt, firstLoadKB: Math.round(before.reduce((a, x) => a + kb(x), 0)), firstLoadRequests: before.length, scripts: scripts.filter((s) => s.has.length > 0) };
    });
    console.log(`[PROBE] ${JSON.stringify({ path, net, ...r })}`);
  } finally { await ctx.close(); }
});
