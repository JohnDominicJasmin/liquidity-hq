/* SWEEP, the app pages as the Free fixture account (B). See qa/e2e/_sweep.ts for the checks and the table format. Runner only (the fixtures exist there). Dispatch: -f spec=site-sweep-app-free -f project=desktop. */
import { test } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { SWEEP_ON, SWEEP_SKIP_REASON, setOrigin, cellsToRun, runGroup, signedIn, APP } from './_sweep';

test.skip(!SWEEP_ON, SWEEP_SKIP_REASON);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

for (const [w, h, theme] of cellsToRun()) test(`SWEEP app-free ${w} ${theme}`, async ({ browser, request, baseURL }) => {
  test.setTimeout(40 * 60_000); setOrigin(baseURL);
  await runGroup(`app-free ${w} ${theme}`, () => signedIn(browser, 'b', { w, h, theme }), APP, request, { who: 'free', w, theme, lang: 'en' });
});
