/* SWEEP, the staff pages: /ops and /admin as a normal (Free fixture) account are turned away. Runner only (the fixtures exist there). See qa/e2e/_sweep.ts for the table format. Dispatch: -f spec=site-sweep-ops -f project=desktop. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { SWEEP_ON, SWEEP_SKIP_REASON, TAG, signedIn } from './_sweep';

test.skip(!SWEEP_ON, SWEEP_SKIP_REASON);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

for (const path of ['/ops', '/admin']) test(`SWEEP ops ${path}: a normal account is turned away`, async ({ browser }) => {
  const ctx = await signedIn(browser, 'b', { w: 1280, h: 800, theme: 'dark' }); const page = await ctx.newPage();
  try {
    const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(6000);
    const served = new URL(page.url()).pathname; const text = (await page.evaluate(() => document.body.innerText)).slice(0, 600);
    const turnedAway = (res?.status() ?? 0) >= 400 || !served.startsWith(path) || /not authori[sz]ed|forbidden|not available|sign in|log in|access denied|not an admin|does not have admin access/i.test(text);
    console.log(`${TAG} ${path}|free 1280 dark en|${turnedAway ? 'pass' : `finding: the page was served (${served}) to a normal account`}`);
    expect(turnedAway, `a normal account was served ${path}`).toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
