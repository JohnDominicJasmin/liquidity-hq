/* #3417 (Dashboard full width), #3434 and #3436 (44 px hit areas): the Dashboard at 1280, 1600 and 1920, light and dark, signed in as the Pro fixture (A); and its controls at 390.
 * W1..W3 (desktop widths; every number is a RELATION, not a literal width, so a later change to a column width does not need this spec re-measured):
 *   W1 no sideways scroll; from 1500 up the grid and the rail end 20 px from the page edge (like the Arena), the rail is 360 wide; at 1280 the rail still ends 80 px from the edge (unchanged by #3417)
 *   W2 every coin row of the rail runs to the rail edge with at least 70 px of right padding from 1500 up (the highlight and hairline reach the edge, the text stays clear of the Ask AI circle)
 *   W3 no text in the rail reaches the Ask AI circle: its right edge is at least 8 px left of the circle's left edge (the circle is fixed, so this holds at every scroll position); at 1280 the circle is outside the rail
 * T1 at 390 the small controls #3434 / #3436 enlarge answer a tap 21 px away from the centre of their drawn box, in every direction that is on screen (the info icon: up and down only, never past its own sides, #3438)
 * The measurements print as [DASHGATE] lines. Static half of the hit-area rules: __tests__/openPanelHitAreas3436.test.mts. */
import { test, expect, devices } from '@playwright/test';
import { signedInContext, gotoSignedIn } from './_auth';
import { settleForShot } from './_settle';

const { defaultBrowserType: _drop, viewport: _vp, ...IPHONE } = devices['iPhone 13'];
const WIDTHS = [1280, 1600, 1920];

test.describe('Dashboard wide grid and hit areas (#3417, #3434, #3436)', () => {
  test.describe.configure({ timeout: 300_000 });

  for (const theme of ['dark', 'light'] as const) for (const w of WIDTHS) {
    test(`W1-W3 ${w} ${theme}: grid edge, rail rows to the edge, text clear of the Ask AI circle`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: 1000 }, theme });
      await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
      const page = await ctx.newPage();
      try {
        await gotoSignedIn(page, '/dashboard');
        await settleForShot(page, `dashgate-${w}-${theme}`).catch(() => {});
        await page.waitForTimeout(2500);
        const m = await page.evaluate(() => {
          const R = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; };
          const grid = document.querySelector('.dashboard-grid') as HTMLElement | null, rail = document.querySelector('.dash-right') as HTMLElement | null;
          const fab = document.querySelector('.gchat-fab, [data-testid=grok-launcher]') as HTMLElement | null;
          const doc = document.documentElement;
          const rows = rail ? [...rail.querySelectorAll('.csb2-card')].map((c) => ({ ...R(c), pr: parseFloat(getComputedStyle(c).paddingRight) })) : [];
          const fr = fab ? R(fab) : null;
          const clear: Array<{ t: string; right: number }> = [];
          /* the extent of the TEXT, not of its box: a block element's box runs to the edge of its container whatever it says */
          if (rail) { const walker = document.createTreeWalker(rail, NodeFilter.SHOW_TEXT); for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const t = (n.textContent ?? '').trim(); if (!t) continue; const p = n.parentElement; if (!p) continue;
            const cs = getComputedStyle(p); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
            const range = document.createRange(); range.selectNodeContents(n);
            for (const r of range.getClientRects()) { if (r.width === 0 || r.height === 0) continue; clear.push({ t: t.slice(0, 24), right: r.right }); }
          } }
          return { vw: innerWidth, sideways: Math.max(doc.scrollWidth, document.body.scrollWidth) - innerWidth, grid: grid ? R(grid) : null, rail: rail ? R(rail) : null, fab: fr, rows, clear };
        });
        console.log(`[DASHGATE] ${w} ${theme} ` + JSON.stringify({ sideways: m.sideways, grid: m.grid && [Math.round(m.grid.l), Math.round(m.grid.r)], rail: m.rail && [Math.round(m.rail.l), Math.round(m.rail.r), Math.round(m.rail.w)], fab: m.fab && [Math.round(m.fab.l), Math.round(m.fab.r)], rows: m.rows.length, rowPr: m.rows[0]?.pr, widestText: Math.round(Math.max(0, ...m.clear.map((c) => c.right))) }));
        expect(m.grid && m.rail && m.fab, 'CONTROL: the grid, the rail and the Ask AI circle must all be on the page').toBeTruthy();
        expect(m.sideways, 'sideways scroll').toBeLessThanOrEqual(1);
        expect(Math.abs(m.rail!.w - 360), 'the rail is 360 px wide').toBeLessThanOrEqual(1);
        expect(Math.abs(m.rail!.r - m.grid!.r), 'the rail ends where the grid ends').toBeLessThanOrEqual(1);
        if (w >= 1500) {
          expect(Math.abs(m.grid!.l - 20), 'the grid starts 20 px from the left edge').toBeLessThanOrEqual(1);
          expect(Math.abs(m.vw - m.grid!.r - 20), `the grid and rail end 20 px from the right edge (ends at ${Math.round(m.grid!.r)} of ${m.vw})`).toBeLessThanOrEqual(1);
          expect(m.rows.length, 'CONTROL: the rail has coin rows').toBeGreaterThan(0);
          for (const r of m.rows) { expect(Math.abs(r.r - m.rail!.r), 'a coin row stops short of the rail edge (the highlight / hairline would not reach it)').toBeLessThanOrEqual(1); expect(r.pr, 'a coin row keeps at least 70 px of right padding (56 px clearance + its own 14)').toBeGreaterThanOrEqual(70); }
          expect(m.fab!.l, 'the Ask AI circle sits inside the rail').toBeGreaterThanOrEqual(m.rail!.l);
          const worst = m.clear.reduce((a, c) => (c.right > a.right ? c : a), { t: '', right: 0 });
          expect(worst.right, `rail text "${worst.t}" reaches the Ask AI circle (text ends ${Math.round(worst.right)}, circle starts ${Math.round(m.fab!.l)})`).toBeLessThanOrEqual(m.fab!.l - 8);
        } else {
          expect(Math.abs(m.vw - m.grid!.r - 80), `at ${w} the grid still ends 80 px from the right edge (unchanged by #3417; ends at ${Math.round(m.grid!.r)})`).toBeLessThanOrEqual(1);
          expect(m.fab!.l, 'at 1280 the Ask AI circle is outside the rail, so it covers nothing in it').toBeGreaterThanOrEqual(m.rail!.r);
        }
      } finally { await ctx.close(); }
    });
  }

  test('T1 at 390: the small Dashboard controls answer taps 21 px from the centre of their drawn box', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { ...IPHONE, deviceScaleFactor: 1 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage();
    try {
      await gotoSignedIn(page, '/dashboard');
      await settleForShot(page, 'dashgate-390').catch(() => {});
      await page.waitForTimeout(2000);
      const results: string[] = [];
      for (const sel of ['.tip-icon', 'button.csb2-name']) {
        const loc = page.locator(sel).filter({ visible: true }).first();
        expect(await loc.count(), `CONTROL: ${sel} must be on the Dashboard`).toBeGreaterThan(0);
        await loc.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
        const r = await loc.evaluate((el) => {
          const b = el.getBoundingClientRect(); const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
          const ok = (x: number, y: number) => { if (x < 1 || y < 1 || x > innerWidth - 1 || y > innerHeight - 1) return true; const h = document.elementFromPoint(x, y); return !!h && (h === el || el.contains(h) || h.contains(el)); };
          /* The info icon (#3438) grows up and down only: it is 24 px wide and the words beside it must not be under it. So it is probed inside its own width sideways, and must NOT answer a tap just outside its edge. Every other control answers 21 px away in all four directions. */
          const sideways = el.classList.contains('tip-icon') ? { l: b.width / 2 - 3, outside: b.width / 2 + 6 } : { l: 21, outside: 0 };
          const outsideHit = sideways.outside ? [cx - sideways.outside, cx + sideways.outside].some((x) => { const h = document.elementFromPoint(x, cy); return !!h && (h === el || el.contains(h)); }) : false;
          return { drawn: `${Math.round(b.width)}x${Math.round(b.height)}`, left: ok(cx - sideways.l, cy), right: ok(cx + sideways.l, cy), up: ok(cx, cy - 21), down: ok(cx, cy + 21), reachesPastSide: outsideHit };
        });
        console.log(`[DASHGATE] 390 ${sel} ` + JSON.stringify(r));
        if (!(r.left && r.right && r.up && r.down) || r.reachesPastSide) results.push(`${sel} (drawn ${r.drawn}): ${JSON.stringify(r)}`);
      }
      expect(results, 'these controls lost their 44 px hit area').toEqual([]);
    } finally { await ctx.close(); }
  });
});
