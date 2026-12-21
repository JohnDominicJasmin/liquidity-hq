/* #3439 (owner picture: the floating "Setup 2/4" chip blinks about four times a second): the chip must hold still.
 * D1 (desktop project) signed in as the A fixture (Pro, checklist unfinished), at 1280 and at 700 (the narrowest width where the chip still floats), on each app page with no scrolling and no pointer movement: after a 2.5 s wait the chip's class is sampled every 100 ms for 6 s. A blink is about 24 changes in that time. One change is allowed (content that arrives late can move the chip over or off a control once); more than two fails.
 * CONTROLS, so a quiet result means something: the chip must have a real size (not 0 x 0) on most pages, and each page prints its [CHIPSTEADY] line (covering at the end / changes in 6 s).
 * M1 (mobile project, 390) under 641 px the floating chip is display:none by design (PM 2026-12-10; its progress is one row on the Dashboard), so it cannot blink: asserted so a change of that rule is noticed.
 * Static half: __tests__/coversControlStable3439.test.mts. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn } from './_auth';

const PAGES = ['/dashboard', '/arena', '/markets', '/liq', '/correlation', '/research', '/playbook', '/news', '/briefing', '/alerts', '/settings', '/learn', '/hours', '/econ-calendar', '/upgrade', '/help'];
const WIDTHS = [1280, 700];
const consent = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

test.describe('The Setup chip holds still (#3439)', () => {
  test.describe.configure({ timeout: 25 * 60_000 });

  for (const width of WIDTHS) {
    test(`D1 at ${width} the chip does not change class while the page is left alone`, async ({ browser }, testInfo) => {
      test.skip(testInfo.project.name === 'mobile', 'the floating chip does not exist under 641 px; see M1');
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: 800 }, theme: 'dark' });
      await ctx.addInitScript(consent);
      const page = await ctx.newPage();
      const lines: string[] = []; const bad: string[] = []; let sized = 0;
      try {
        for (const route of PAGES) {
          await gotoSignedIn(page, route);
          await page.waitForTimeout(2500);
          const r = await page.evaluate(() => new Promise<{ w: number; seq: string; changes: number; box: string; end: boolean }>((resolve) => {
            const seen: boolean[] = []; let last: boolean | null = null; let changes = 0; let n = 0; let w = 0;
            const tick = () => {
              const el = document.querySelector('.ob-checklist-mini');
              if (el) { w = Math.max(w, el.getBoundingClientRect().width); const cov = el.classList.contains('ob-checklist-covering'); if (last !== null && cov !== last) changes++; last = cov; seen.push(cov); }
              if (++n >= 60) { const b = el ? el.getBoundingClientRect() : null; resolve({ w, seq: seen.map(Number).join(''), changes, box: b ? `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)}` : '-', end: !!last }); return; }
              setTimeout(tick, 100);
            };
            tick();
          }));
          if (r.w > 0) sized++;
          const line = `[CHIPSTEADY] ${width} ${route} covering=${r.end} changes=${r.changes} box=${r.box}`;
          lines.push(line); console.log(line);
          if (r.changes > 2) bad.push(`${route}: ${r.changes} changes in 6 s: ${r.seq}`);
        }
        testInfo.attach(`chip-steady-${width}.txt`, { body: lines.join('\n'), contentType: 'text/plain' });
        expect(sized, `CONTROL: the Setup chip had a size on only ${sized} of ${PAGES.length} pages, so almost nothing was measured (is the fixture checklist finished or dismissed?)`).toBeGreaterThanOrEqual(Math.ceil(PAGES.length * 0.6));
        expect(bad, 'the Setup chip changes class while the page is left alone (it blinks)').toEqual([]);
      } finally { await ctx.close(); }
    });
  }

  test('M1 at 390 the floating chip is not shown (display: none), so it cannot blink', async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'phone project only');
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' });
    await ctx.addInitScript(consent);
    const page = await ctx.newPage();
    try {
      await gotoSignedIn(page, '/dashboard');
      await page.waitForTimeout(2500);
      const r = await page.evaluate(() => { const el = document.querySelector('.ob-checklist'); return { found: !!el, display: el ? getComputedStyle(el).display : '-', setupRow: !!document.querySelector('.setup-row') }; });
      console.log(`[CHIPSTEADY] 390 /dashboard ${JSON.stringify(r)}`);
      expect(r.found, 'CONTROL: the chip must be in the page (hidden by CSS, not absent), or this checks nothing').toBe(true);
      expect(r.display, 'the floating Setup chip is shown on a phone again (PM 2026-12-10: nothing floats over the page controls under 641 px)').toBe('none');
    } finally { await ctx.close(); }
  });
});
