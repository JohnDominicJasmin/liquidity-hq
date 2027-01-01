import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* ROW 348 follow-up (PM, 1 Jan): the landscape load of a Free account (fixture B, a notice row) at 844 x 390 had a layout shift of 0.49. Three numbers with the three largest shifts by element (the layout-shift entries' sources: element, old box, new box, time):
 *   L1 the first landscape load (no key remembered for 844), L2 the second landscape load (the key for 844 is there). Run on the dev build and on the release build (the baseline for the shift itself: no hold there).
 * Measures only, asserts nothing but that the page loaded. Dispatch-only. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const OBSERVER = () => {
  const w = window as unknown as { __shifts: Array<{ value: number; t: number; sources: Array<{ node: string; prev: number[]; cur: number[] }> }> };
  w.__shifts = [];
  const name = (n: Node | null): string => { const e = n && (n.nodeType === 1 ? (n as Element) : n.parentElement); if (!e) return '(none)'; const cls = (typeof e.className === 'string' ? e.className : '').split(/\s+/).filter(Boolean).slice(0, 2).join('.'); const part = e.getAttribute('data-arena-part') || e.getAttribute('data-testid') || ''; return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${cls ? '.' + cls : ''}${part ? '[' + part + ']' : ''}`; };
  const r = (b: DOMRectReadOnly) => [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; startTime: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) if (!e.hadRecentInput) w.__shifts.push({ value: e.value, t: Math.round(e.startTime), sources: (e.sources ?? []).map((s) => ({ node: name(s.node), prev: r(s.previousRect), cur: r(s.currentRect) })) }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no support */ }
};
test('L1-L2 (348): layout shift of a Free account at 844 x 390, with its largest shifts by element', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'b', { viewport: { width: 844, height: 390 }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.addInitScript(OBSERVER);
  try {
    for (const label of ['L1 first load', 'L2 second load']) {
      const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
      await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9500);
      const r = await page.evaluate(() => ({ shifts: (window as unknown as { __shifts: Array<{ value: number; t: number; sources: Array<{ node: string; prev: number[]; cur: number[] }> }> }).__shifts, key: localStorage.getItem('lhq_notice_hold'), hold: document.documentElement.hasAttribute('data-notice-hold'), iw: window.innerWidth }));
      const total = r.shifts.reduce((a, s) => a + s.value, 0);
      const top = r.shifts.slice().sort((a, b) => b.value - a.value).slice(0, 3);
      console.log(`[CLS] ${label}: total ${total.toFixed(3)} over ${r.shifts.length} entries (window ${r.iw} wide, key ${r.key}, hold attribute at the end ${r.hold})`);
      top.forEach((s, i) => console.log(`[CLS] ${label} largest ${i + 1}: ${s.value.toFixed(3)} at ${s.t} ms: ${s.sources.slice(0, 4).map((x) => `${x.node} [${x.prev.join(',')}] -> [${x.cur.join(',')}]`).join(' ; ') || '(no sources)'}`));
      await page.screenshot({ path: `qa/pictures/cls-${label.slice(0, 2)}.png` }).catch(() => undefined); await page.close();
    }
  } finally { await ctx.close(); }
  expect(true).toBe(true);
});
