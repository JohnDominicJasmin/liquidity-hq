/* #3439 (owner picture: the floating "Setup 2/4" chip blinks about four times a second): the chip must hold still.
 * Signed in as the A fixture (Pro, checklist unfinished), on each app page with no scrolling and no pointer movement, the chip's class is sampled every 100 ms for 6 s. It may settle once while the page loads (that is the 2.5 s wait before sampling); in the 6 s after that it must not change at all.
 * CONTROLS, so a quiet result means something: the chip is on most pages (otherwise nothing was measured), and each page prints its [CHIPSTEADY] line (present / covering at the end / changes in 6 s).
 * Desktop 1280 and phone 390 (the project's viewport). Static half: __tests__/coversControlStable3439.test.mts. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn } from './_auth';

const PAGES = ['/dashboard', '/arena', '/markets', '/liq', '/correlation', '/research', '/playbook', '/news', '/briefing', '/alerts', '/settings', '/learn', '/hours', '/econ-calendar', '/upgrade', '/help'];

test.describe('The Setup chip holds still (#3439)', () => {
  test.describe.configure({ timeout: 20 * 60_000 });

  test('S1 the chip does not change class while the page is left alone', async ({ browser }, testInfo) => {
    const viewport = testInfo.project.use.viewport ?? { width: 1280, height: 800 };
    const ctx = await signedInContext(browser, 'a', { viewport, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage();
    const lines: string[] = []; const bad: string[] = []; let present = 0;
    try {
      for (const route of PAGES) {
        await gotoSignedIn(page, route);
        await page.waitForTimeout(2500);
        const r = await page.evaluate(() => new Promise<{ present: boolean; seq: string; changes: number; box: string; end: boolean }>((resolve) => {
          const seen: boolean[] = []; let last: boolean | null = null; let changes = 0; let n = 0; let seenEver = false;
          const tick = () => {
            const el = document.querySelector('.ob-checklist-mini');
            if (el) seenEver = true;
            const cov = !!el && el.classList.contains('ob-checklist-covering');
            if (el) { if (last !== null && cov !== last) changes++; last = cov; seen.push(cov); }
            if (++n >= 60) { const b = el ? el.getBoundingClientRect() : null; resolve({ present: seenEver, seq: seen.map(Number).join('').slice(0, 60), changes, box: b ? `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)}` : '-', end: !!last }); return; }
            setTimeout(tick, 100);
          };
          tick();
        }));
        if (r.present) present++;
        const line = `[CHIPSTEADY] ${viewport.width} ${route} present=${r.present} covering=${r.end} changes=${r.changes} box=${r.box}`;
        lines.push(line); console.log(line);
        if (r.changes > 0) bad.push(`${route}: ${r.changes} change(s) in 6 s: ${r.seq}`);
      }
      testInfo.attach('chip-steady.txt', { body: lines.join('\n'), contentType: 'text/plain' });
      expect(present, `CONTROL: the Setup chip was found on only ${present} of ${PAGES.length} pages, so almost nothing was measured (is the fixture checklist finished or dismissed?)`).toBeGreaterThanOrEqual(Math.ceil(PAGES.length * 0.6));
      expect(bad, 'the Setup chip changes class while the page is left alone (it blinks)').toEqual([]);
    } finally { await ctx.close(); }
  });
});
