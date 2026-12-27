/* #3659 S/R flip at 390 with the processor slowed 4 times (see late-marks-3659 header in the PR; prints "[LM3659] ..." lines, no figure about signals). Dispatch-only; local stack. */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openStrategyPanel, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { session, say, REC, TFMS, PUMP_K } from './_late3659';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_500_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const periodStart = (tfMs: number) => Math.floor(Date.now() / tfMs) * tfMs;
test('FZ: S/R flip at 390 with the processor slowed 4 times: the longest freeze while the past marks are worked out', async ({ browser }) => {
  const s = await session(browser, 390, 844, { throttle: 4 });
  try {
    await s.load('btc', '15m', 999, null); await s.page.waitForTimeout(4000);
    await s.page.evaluate(() => { const w = window as unknown as { __mark: boolean; __maxGap: number; __lt: number }; w.__maxGap = 0; w.__lt = 0; w.__mark = true; });
    await openStrategyPanel(s.page); await pickStrategy(s.page, 'sr_flip');
    const t0 = Date.now(); let moved = 0; let noChart = 0; let tries = 0;
    const rangeOf = () => s.page.evaluate(() => { const c = (window as unknown as { __uChart?: () => { getVisibleRange?: () => { from: number; to: number } } | null }).__uChart?.(); const v = c?.getVisibleRange?.(); return v ? { from: v.from, to: v.to } : null; });
    while (Date.now() - t0 < 25_000) {
      const a = await rangeOf(); if (!a) { noChart++; await s.page.waitForTimeout(300); continue; }
      /* a real drag on the chart (what a finger does), not the chart's own scroll call */
      const box = await s.page.locator('.klc-canvas').first().boundingBox();
      if (box) { await s.page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4); await s.page.mouse.down(); await s.page.mouse.move(box.x + box.width * 0.5 + 90, box.y + box.height * 0.4, { steps: 6 }); await s.page.mouse.up(); }
      await s.page.waitForTimeout(250); const b = await rangeOf(); tries++; if (b && (b.from !== a.from || b.to !== a.to)) moved++;
      await s.page.waitForTimeout(300);
    }
    const res = await s.page.evaluate(() => { const w = window as unknown as { __maxGap: number; __lt: number; __mark: boolean }; w.__mark = false; return { gap: Math.round(w.__maxGap), lt: Math.round(w.__lt) }; });
    say(`freeze at 4x slowdown, 390: longest gap between two frames ${res.gap} ms; longest main-thread block ${res.lt} ms; the chart answered a drag ${moved > 0 ? 'yes' : 'NO'} while the marks were worked out (chart instance missing at ${noChart ? 'some' : 'no'} samples, drags tried ${tries ? 'yes' : 'none'})`);
    expect(moved > 0, 'the chart scrolled while the past marks were worked out').toBe(true);
    expect(res.gap, 'a gap of over 2 s between two frames while the marks were worked out (the work does not hand the page back)').toBeLessThan(2000);
  } finally { await s.close(); }
});

