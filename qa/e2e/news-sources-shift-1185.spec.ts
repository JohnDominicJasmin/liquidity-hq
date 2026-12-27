/* #1185 (PM, 26 Dec: measurement 3): /news at 390 px, the layout shift when the line "1 of 13 news sources are not available" appears late. A source is FORCED to fail: the page's own read of /api/news/sources is answered {total: 13, failing: 1} after a delay (the line appears late, at 0.3 s to 3.5 s), the news read answers 20 recorded-style rows. Eight fresh loads, each with its own delay; the layout shift of every load is measured (the page's own LayoutShift entries without recent input), with the node that moved.
 * Under 0.1 on every load closes the row; over, the node is named for Dev. Prints "[NEWS1185] ..." lines (delay, shift, each entry with its source nodes); fails when a load is over 0.1 AFTER printing, so the facts always arrive. Signed out, nothing is written. Local stack only; dispatch-only. */
import { test, expect } from '@playwright/test';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[NEWS1185] ${s}`);
const SOURCES = ['CoinDesk', 'The Block', 'Decrypt', 'Cointelegraph', 'Bloomberg', 'Reuters', 'CNBC', 'Bitcoin Magazine', 'Blockworks', 'Axios'];
const rows = () => Array.from({ length: 20 }, (_, i) => ({ dedup_key: `qa-1185-${i}`, headline: `${['Bitcoin ETF flows turn positive', 'Fed minutes show split on rate path', 'Exchange reserves fall to a multi-year low', 'Solana network upgrade goes live on mainnet', 'Stablecoin supply passes a new record high'][i % 5]} (${i + 1})`, source: SOURCES[i % SOURCES.length], published_at: new Date(Date.now() - (2 + i * 7) * 60_000).toISOString(), severity: i % 6 === 0 ? 'amber' : null, cat: i % 3 === 0 ? 'markets' : 'crypto', link: null, image: null }));
type Ls = { v: number; t: number; srcs: string[] };
const DELAYS = [300, 800, 1500, 2500, 3500, 600, 1200, 2000];

test('/news at 390: the sources-down line appearing late shifts the layout by less than 0.1 on every load', async ({ browser, baseURL }) => {
  const results: Array<{ delay: number; cls: number; entries: Ls[]; shown: boolean }> = [];
  for (const delay of DELAYS) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: baseURL ?? undefined });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
      const w = window as unknown as { __ls: Array<{ v: number; t: number; srcs: string[] }> }; w.__ls = [];
      const desc = (n: Node | null) => { const el = n && n.nodeType === 1 ? (n as HTMLElement) : (n && n.parentElement) || null; if (!el) return '(gone)'; const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).slice(0, 3).join('.'); return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''} "${(el.textContent ?? '').trim().slice(0, 40)}"`; };
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; startTime: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) if (!e.hadRecentInput) w.__ls.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime), srcs: (e.sources ?? []).map((s) => `${desc(s.node)} y ${Math.round(s.previousRect.y)}->${Math.round(s.currentRect.y)} h ${Math.round(s.previousRect.height)}->${Math.round(s.currentRect.height)}`) }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no layout-shift support */ }
    });
    const page = await ctx.newPage();
    await page.route((u) => u.pathname === '/api/news/recent', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: rows(), readAt: new Date().toISOString(), stale: false }) }));
    await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows()) }));
    await page.route((u) => u.pathname === '/api/news/sources', async (r) => { await new Promise((res) => setTimeout(res, delay)); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: 13, failing: 1 }) }); });
    try {
      await page.goto('/news', { waitUntil: 'commit' }); await page.waitForTimeout(7_500);
      const entries = await page.evaluate(() => (window as unknown as { __ls: Ls[] }).__ls); const shown = await page.evaluate(() => /sources are not available|news sources/i.test(document.body.innerText) || !!document.querySelector('[role="status"]'));
      const cls = +entries.reduce((a, e) => a + e.v, 0).toFixed(4); results.push({ delay, cls, entries, shown });
      say(`delay ${delay} ms: shift ${cls}; the sources line shown: ${shown}; ${entries.length} entries${entries.length ? ': ' + entries.map((e) => `${e.v}@${e.t}ms [${e.srcs.join(' ; ')}]`).join(' || ') : ''}`);
    } finally { await ctx.close().catch(() => {}); }
  }
  const worst = Math.max(...results.map((r) => r.cls)); const over = results.filter((r) => r.cls >= 0.1);
  say(`${results.length} loads: shifts ${results.map((r) => r.cls).join(', ')}; worst ${worst}; ${over.length} at or over 0.1${over.length ? ' (delays ' + over.map((o) => o.delay).join(', ') + ')' : ''}`);
  say(`the sources line was drawn on ${results.filter((r) => r.shown).length} of ${results.length} loads (#3665 removes that line: the shift check holds either way)`); expect(worst, `a load shifted the layout by ${worst}`).toBeLessThan(0.1);
});

/* CONTROL (planted fault): the detector must see a real shift. A 200 px block is put above the list 2 s after load; the same observer must read 0.1 or more. If this goes green while the test above is green, the measurement can tell a shift from none. */
test('CONTROL: a block inserted late above the list is read as a shift of 0.1 or more', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: baseURL ?? undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } const w = window as unknown as { __ls: number[] }; w.__ls = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) w.__ls.push(e.value); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
  const page = await ctx.newPage();
  await page.route((u) => u.pathname === '/api/news/recent', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: rows(), readAt: new Date().toISOString(), stale: false }) }));
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows()) }));
  try {
    await page.goto('/news', { waitUntil: 'commit' }); await page.waitForTimeout(6_000);
    const before = await page.evaluate(() => (window as unknown as { __ls: number[] }).__ls.reduce((a, b) => a + b, 0));
    await page.evaluate(() => { const d = document.createElement('div'); d.style.height = '200px'; d.style.background = '#333'; const host = document.querySelector('main') ?? document.body; host.insertBefore(d, host.firstChild); });
    await page.waitForTimeout(1_500);
    const after = await page.evaluate(() => (window as unknown as { __ls: number[] }).__ls.reduce((a, b) => a + b, 0));
    say(`CONTROL: shift before the planted block ${before.toFixed(4)}, after ${after.toFixed(4)}`); expect(after - before, 'the planted 200 px block is read as a shift').toBeGreaterThanOrEqual(0.1);
  } finally { await ctx.close().catch(() => {}); }
});
