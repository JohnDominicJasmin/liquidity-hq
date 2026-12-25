/* SWEEP, the app pages as the Pro fixture account (A). See qa/e2e/_sweep.ts for the checks and the table format. Runner only (the fixtures exist there). Dispatch: -f spec=site-sweep-app-pro -f project=desktop. */
import { test } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { SWEEP_ON, SWEEP_SKIP_REASON, setOrigin, cellsToRun, runGroup, signedIn, APP } from './_sweep';

test.skip(!SWEEP_ON, SWEEP_SKIP_REASON);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

for (const [w, h, theme] of cellsToRun()) test(`SWEEP app-pro ${w} ${theme}`, async ({ browser, request, baseURL }) => {
  test.setTimeout(40 * 60_000); setOrigin(baseURL);
  await runGroup(`app-pro ${w} ${theme}`, () => signedIn(browser, 'a', { w, h, theme }), APP, request, { who: 'pro', w, theme, lang: 'en' });
});
