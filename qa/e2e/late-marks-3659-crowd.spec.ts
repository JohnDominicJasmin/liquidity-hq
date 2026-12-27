/* #3659 crowding zoomed out at 390 and 1280 (see late-marks-3659 header in the PR; prints "[LM3659] ..." lines, no figure about signals). Dispatch-only; local stack. */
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
test('CR: crowding, zoomed out, at 390 and 1280', async ({ browser }) => {
  for (const [w, h] of [[1280, 900], [390, 844]] as const) {
    const s = await session(browser, w, h);
    try {
      for (const id of ['sr_flip', 'fvg', 'ema_stack']) {
        await s.load('btc', '15m', 999, id); await s.settle(45_000); const z = await s.zoomOut(); const m = (await s.marks()).filter((x) => x.x != null).sort((a, b) => (a.x as number) - (b.x as number));
        let min = Infinity; for (let i = 1; i < m.length; i++) min = Math.min(min, (m[i].x as number) - (m[i - 1].x as number));
        say(`crowding ${w} ${id}: candles in view ${z.span}; closest two marks ${Number.isFinite(min) ? Math.round(min * 10) / 10 : 'n/a'} px apart`); await s.shot(`crowd-${id}-${w}`);
      }
    } finally { await s.close(); }
  }
});
