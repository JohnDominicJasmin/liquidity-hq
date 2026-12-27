import { test, expect } from '@playwright/test';
import { ROUTES, BASELINE, settle, runAxe, INTERACTIVE_SELECTOR } from './_shared';
import { installMarketFixtures } from './_fixtures';

// Accessibility. Mixed strategy on purpose:
//   - things that currently pass (alt text, duplicate ids, lang) -> hard assert
//   - things that currently fail (tap targets, names) -> ratcheting baseline
// See qa/e2e/_shared.ts for why baselines exist and how to move them.

test.describe('accessibility', () => {
  test('every image has an alt attribute', async ({ page }) => {
    const offenders: string[] = [];
    for (const route of ROUTES) {
      await settle(page, route);
      const bad = await page.$$eval('img:not([alt])', els =>
        els.map(e => (e.getAttribute('src') || '(no src)').slice(0, 80)));
      offenders.push(...bad.map(s => `${route}: ${s}`));
    }
    expect(offenders, 'images missing alt').toEqual([]);
  });

  test('no duplicate id attributes', async ({ page }) => {
    const offenders: string[] = [];
    for (const route of ROUTES) {
      await settle(page, route);
      const dupes = await page.evaluate(() => {
        const seen: Record<string, number> = {};
        for (const el of Array.from(document.querySelectorAll('[id]'))) {
          seen[el.id] = (seen[el.id] || 0) + 1;
        }
        return Object.entries(seen).filter(([, n]) => n > 1).map(([id]) => id);
      });
      offenders.push(...dupes.map(d => `${route}: #${d}`));
    }
    expect(offenders, 'duplicate ids break label-for and aria-labelledby').toEqual([]);
  });

  test('html[lang] is set on every route', async ({ page }) => {
    const missing: string[] = [];
    for (const route of ROUTES) {
      await settle(page, route);
      const lang = await page.getAttribute('html', 'lang');
      if (!lang) missing.push(route);
    }
    expect(missing).toEqual([]);
  });

  // WCAG 2.2 SC 2.5.8 Target Size (Minimum), Level AA -> 24x24 CSS px.
  // Currently 159 violations, ~85% from one shared footer component
  // (.pf-footer-bottom-link at 15px tall, .pf-footer-expand at 18px).
  test('tap targets below 24px do not increase', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch target sizing is a mobile concern');

    /* FIXED MARKET DATA, and this is the whole point of #263.
     *
     * This sweep counts CONTROLS, and how many controls render depends on how
     * much data arrives. Without fixtures the number moves with the live market,
     * so the baseline was a snapshot of one afternoon and any comparison against
     * it measures the market as much as the code.
     *
     * Measured on 2026-08-11 against two builds, minutes apart:
     *
     *     24e8c3b  (pre-release)   148
     *     ff9704d  (the release)   149
     *     BASELINE                 122
     *
     * The pre-release build failed identically, so the 26-count gap was drift
     * that nothing caught - and the 1-count difference between the builds is
     * inside the noise this fixes. A ratcheting baseline over an uncontrolled
     * input cannot distinguish "someone added a small control" from "more rows
     * rendered today", which is the only question it exists to answer.
     *
     * `contrast.spec.ts` and `layout.spec.ts` already do this for the same
     * reason. This one was missed.
     *
     * The baseline is NOT raised here. A controlled number has to be measured
     * first, and raising it in the same change would convert "we cannot measure
     * this reliably" into "this is the new normal" - the thing qa/STATUS.md
     * warns about for perf.spec. */
    await installMarketFixtures(page, 'as-recorded');

    /* CONSENT IS A THIRD UNCONTROLLED INPUT, and dev measured it before this
     * merged: a run that starts with consent already stored scores ~32 LOWER
     * than one that does not, with zero code change. `a.consent-link` is 73x14
     * and appears on EVERY route while the banner is up.
     *
     * So without pinning this, the new baseline would silently encode "the
     * cookie banner was showing", and the first run that started with consent
     * stored would read as a 32-element improvement.
     *
     * Pinned to `denied` to match `layout.spec.ts`'s ordinary sweep. The
     * first-visit state is not ignored - it has its own dedicated test over
     * there, which is where banner-covers-control belongs. Measuring it here as
     * well would count one known, accepted component (#174) 32 times and drown
     * everything else. */
    await page.addInitScript(() => {
      try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ }
    });

    const found: string[] = [];
    const unmeasured: string[] = [];
    for (const route of ROUTES) {
      await settle(page, route);

      /* A ROUTE THAT RENDERS NOTHING SCORES ZERO, and zero flatters the total.
       * Dev hit exactly this while measuring. It is the same absence-reporting-
       * as-normal defect this suite keeps finding, arriving inside the metric
       * rather than the app - and it is invisible in a green run, because fewer
       * violations always looks like good news. */
      /* 50, CALIBRATED - not the 200 I first wrote.
       *
       * 200 came from the #238 exchange-call probe, where every route measured
       * was a data-heavy dashboard. Applied here it flagged `/login` (104) and
       * `/forgot-password` (88), which are simply small pages: a login form
       * really does render about a hundred nodes once the shell is counted.
       *
       * A guard that fires on healthy pages gets deleted by the next person, so
       * the number has to sit below the smallest LEGITIMATE page and above a
       * blank one. Measured smallest real page: 88. A route that fails to render
       * produces a near-empty body - single digits to low tens.
       *
       * 50 sits between the two with room either side. If a real page ever drops
       * below it, that is worth knowing anyway. */
      const rendered = await page.evaluate(() => document.querySelectorAll('*').length);
      if (rendered < 50) { unmeasured.push(`${route} (${rendered} elements)`); continue; }

      const bad = await page.$$eval(INTERACTIVE_SELECTOR, els =>
        els.flatMap(el => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return [];
          const s = getComputedStyle(el);
          if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.1) return [];
          const w = Math.round(r.width), h = Math.round(r.height);
          if (w >= 24 && h >= 24) return [];
          /* A VISUALLY HIDDEN RADIO OR CHECKBOX IS NOT ITSELF THE TARGET: the label row that carries it is (27 Dec, #3654: the two plan rows of /upgrade hold sr-only radios; the rows are 56 px high). Only an input whose label is itself at least 24 x 24 is passed over. */
          if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) { const lab = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null); if (lab) { const lr = lab.getBoundingClientRect(); if (lr.width >= 24 && lr.height >= 24) return []; } }
          const cls = typeof el.className === 'string'
            ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
          return [`${el.tagName.toLowerCase()}${cls} ${w}x${h} "${(el.textContent || '').trim().slice(0, 24)}"`];
        }));
      found.push(...bad.map(b => `${route}  ${b}`));
    }

    testInfo.attach('tap-targets-under-24px.txt', { body: found.join('\n'), contentType: 'text/plain' });

    /* Named, and asserted BEFORE the count. A route that did not render
     * contributes 0 violations, so an unmeasured sweep always looks better than
     * a measured one - reporting the number first would hand over a flattering
     * total with the caveat underneath it. */
    expect(unmeasured,
      'these routes rendered almost nothing, so their zero violations are about the probe ' +
      'rather than the app. The count below is not comparable to the baseline until this is empty.')
      .toEqual([]);

    /* THE COUNT WITHOUT THE OFFENDERS COSTS A 522 MB DOWNLOAD TO ACT ON.
     *
     * `found` has always been preserved - the `testInfo.attach` above writes every entry - but
     * only into the Playwright report, and on 2026-11-05 `playwright-report-mobile-1` was
     * **522,465,849 bytes**. So "which controls?" meant half a gigabyte onto the owner's laptop,
     * for a list that is a few hundred characters. PM/DevOps asked me to read the 33 new ones
     * "from the cell's own found[] list, no run" - a reasonable instruction that turned out to
     * cost more than a re-run, because the data was reachable in principle and not in practice.
     *
     * So the message now carries the summary. The attachment stays - it is the complete record,
     * and this is the actionable slice of it. The grouping is by SELECTOR with a count, because
     * the historical cause has always been one shared component repeated (the comment at the top
     * of this test records ~85% from the footer), so the shape of the answer is "which component",
     * not "which 146 elements".
     *
     * Sizes are dropped from the group key on purpose: the same control renders at 15x15 on one
     * route and 15x14 on another, and splitting those hides that they are one fix. */
    const bySelector = new Map<string, number>();
    const byRoute = new Map<string, number>();
    for (const f of found) {
      const [route, rest = ''] = f.split(/\s{2,}/);
      bySelector.set(rest.replace(/\s+\d+x\d+\s+".*$/, ''), (bySelector.get(rest.replace(/\s+\d+x\d+\s+".*$/, '')) ?? 0) + 1);
      byRoute.set(route, (byRoute.get(route) ?? 0) + 1);
    }
    const rank = (m: Map<string, number>, n: number) => [...m.entries()]
      .sort((a, b) => b[1] - a[1]).slice(0, n)
      .map(([k, c]) => `    ${String(c).padStart(4)}  ${k}`).join('\n');

    /* PRINTED ON A PASS TOO (2026-12-17): the run only said pass or fail, so nobody could tell when the count had dropped and BASELINE could be lowered. */
    console.log(`[TAP24] count=${found.length} baseline=${BASELINE.tapTargetsUnder24} by route: ${[...byRoute.entries()].sort((x, y) => y[1] - x[1]).map(([k, c]) => `${k}=${c}`).join(' ')}`);
    expect(
      found.length,
      `Tap targets under 24px went ${found.length > BASELINE.tapTargetsUnder24 ? 'UP' : 'DOWN'} ` +
      `(${BASELINE.tapTargetsUnder24} -> ${found.length}). If DOWN, lower BASELINE.tapTargetsUnder24 ` +
      `in qa/e2e/_shared.ts in this same commit. If UP, you added a control that fails WCAG 2.2 AA.` +
      `\n\n  by selector (count, then selector) - ${bySelector.size} distinct:\n${rank(bySelector, 15)}` +
      `\n\n  by route - ${byRoute.size} of ${ROUTES.length} routes contribute:\n${rank(byRoute, 15)}` +
      `\n\n  Full list: the tap-targets-under-24px.txt attachment on this test.`,
    ).toBeLessThanOrEqual(BASELINE.tapTargetsUnder24);
  });

  // The conformance half of the test above. Issue #46: all 122 elements the
  // ratchet tracks are <a> inside text blocks, which SC 2.5.8 exempts, so a real
  // 16x16 button appearing would move that number 122 -> 123 and go unnoticed.
  // axe-core's target-size rule models both the spacing and the inline exception
  // properly, so a real failure here is 0 -> 1. Hard assert, not a ratchet.
  test('no WCAG 2.2 SC 2.5.8 target-size violations', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch target sizing is a mobile concern');

    const violations: string[] = [];
    for (const route of ROUTES) {
      await settle(page, route);
      const found = await runAxe(page, { runOnly: ['target-size'] });
      for (const v of found) violations.push(...v.nodes.map(n => `${route}  ${n}`));
    }

    testInfo.attach('axe-target-size.txt', { body: violations.join('\n') || '(none)', contentType: 'text/plain' });
    expect(
      violations.length,
      `axe target-size violations: ${BASELINE.axeTargetSizeViolations} -> ${violations.length}.\n` +
      `Unlike tapTargetsUnder24, these are REAL SC 2.5.8 AA failures - axe has already ` +
      `applied the spacing and inline exceptions. Do not raise the baseline; file the defect.\n` +
      violations.slice(0, 10).join('\n'),
    ).toBe(BASELINE.axeTargetSizeViolations);
  });

  // Placeholder text is not an accessible name (WCAG 4.1.2).
  // Currently: /markets, /playbook, /funding search inputs + /liq select.
  test('controls without an accessible name do not increase', async ({ page }, testInfo) => {
    const found: string[] = [];
    for (const route of ROUTES) {
      await settle(page, route);
      const bad = await page.$$eval('input:not([type=hidden]),select,textarea', els =>
        els.flatMap(el => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return [];
          const id = el.id;
          const labelled = (id && document.querySelector(`label[for="${CSS.escape(id)}"]`))
            || el.closest('label')
            || el.getAttribute('aria-label')
            || el.getAttribute('aria-labelledby')
            || el.getAttribute('title');
          if (labelled) return [];
          return [`${el.tagName.toLowerCase()} placeholder="${el.getAttribute('placeholder') ?? ''}"`];
        }));
      found.push(...bad.map(b => `${route}  ${b}`));
    }

    testInfo.attach('controls-without-name.txt', { body: found.join('\n'), contentType: 'text/plain' });
    expect(
      found.length,
      `Unnamed controls: ${BASELINE.controlsWithoutName} -> ${found.length}. ` +
      `Fix with a visually-hidden <label for> or aria-label. NOTE: never add aria-label ` +
      `alongside a visible <label> - it overrides the visible text and breaks voice ` +
      `control (docs/HANDOVER.md §14).`,
    ).toBeLessThanOrEqual(BASELINE.controlsWithoutName);
  });
});
