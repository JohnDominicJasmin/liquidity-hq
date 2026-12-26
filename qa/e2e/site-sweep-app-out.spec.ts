/* SWEEP, the app pages signed out. See qa/e2e/_sweep.ts for the checks and the table format. Dispatch: -f spec=site-sweep-app-out -f project=desktop. */
import { test } from '@playwright/test';
import { SWEEP_ON, SWEEP_SKIP_REASON, setOrigin, cellsToRun, runGroup, visitor, APP } from './_sweep';

test.skip(!SWEEP_ON, SWEEP_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

for (const [w, h, theme] of cellsToRun()) test(`SWEEP app-out ${w} ${theme}`, async ({ browser, request, baseURL }) => {
  test.setTimeout(40 * 60_000); setOrigin(baseURL);
  await runGroup(`app-out ${w} ${theme}`, () => visitor(browser, { w, h, theme }), APP, request, { who: 'out', w, theme, lang: 'en' });
});
