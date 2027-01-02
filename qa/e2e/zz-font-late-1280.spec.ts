/* REHEARSAL ONLY, never merged (Dev's proof for PM, 3 Jan 2027). The Arena header signed out at 1280 with the web font files held back 3 s, six fresh loads:
 * the layout shift of each load must stay at or under 0.1. Without the "shape is kept" rule the verdict row goes on its own line with the fallback font and moves
 * up into the title line when the font arrives; with it, nothing moves. QA writes the real cell. */
import { test, expect } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';
import { gotoGuarded } from './_shared';

test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'dispatch-only: runs in the local-database workflow');
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one viewport is set by the cell'); });

const OBSERVER = () => {
  const w = window as unknown as { __cls: unknown[] }; w.__cls = [];
  const d = (n: Node | null) => { const el = n && n.nodeType === 1 ? (n as HTMLElement) : (n && n.parentElement) || null; return el ? `${el.tagName.toLowerCase()}.${(typeof el.className === 'string' ? el.className : '').split(/\s+/)[0]} "${(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24)}"` : '(gone)'; };
  const r = (x: DOMRectReadOnly) => [Math.round(x.x), Math.round(x.y), Math.round(x.width), Math.round(x.height)].join(',');
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; startTime: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) if (!e.hadRecentInput) (w.__cls as unknown[]).push({ value: +e.value.toFixed(4), t: Math.round(e.startTime), src: (e.sources || []).slice(0, 3).map((s) => `${d(s.node)} [${r(s.previousRect)}]->[${r(s.currentRect)}]`).join(' | ') }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* unsupported */ }
};

test('FONT-LATE. signed out at 1280, the web font held back 3 s: no load moves the header (layout shift at most 0.1)', async ({ browser }) => {
  test.setTimeout(600_000);
  const totals: number[] = []; const detail: string[] = []; let held = 0;
  for (let i = 0; i < 6; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript(OBSERVER);
    await ctx.route(/\.(woff2?|ttf|otf)(\?|$)/, async (route) => { held++; await new Promise((res) => setTimeout(res, 3000)); await route.fallback(); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await gotoGuarded(page, '/arena'); await page.waitForTimeout(9000);
      const e = await page.evaluate(() => (window as unknown as { __cls: Array<{ value: number; t: number; src: string }> }).__cls);
      const sum = +e.reduce((a, x) => a + x.value, 0).toFixed(4); totals.push(sum);
      const mode = await page.evaluate(() => document.querySelector('.arena-head')?.getAttribute('data-hfit') ?? null);
      console.log(`[FONTLATE] load ${i + 1}: ${sum}, header mode at the end ${mode}; ${e.filter((x) => x.value >= 0.01).map((x) => `+${x.value} at ${x.t}ms: ${x.src}`).join(' || ')}`);
      if (sum > 0.1) detail.push(`load ${i + 1}: ${sum}: ${e.map((x) => `+${x.value}@${x.t}`).join(', ')}`);
    } finally { await ctx.close(); }
  }
  console.log(`[FONTLATE] SUMMARY loads=${JSON.stringify(totals)} fontRequestsHeld=${held}`);
  expect(held, 'CONTROL: no font file was held back (the route did not match the page fonts)').toBeGreaterThan(0);
  expect(detail, detail.join('\n')).toEqual([]);
});
