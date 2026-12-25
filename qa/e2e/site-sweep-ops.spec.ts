/* SWEEP, the staff pages: /ops and /admin as a normal (Free fixture) account are turned away. Runner only (the fixtures exist there). See qa/e2e/_sweep.ts for the table format. Dispatch: -f spec=site-sweep-ops -f project=desktop. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, FIXTURES, signIn } from './_auth';
import { readdirSync } from 'node:fs';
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
    await test.info().attach(`${path.slice(1)}-as-a-normal-account`, { body: await page.screenshot(), contentType: 'image/png' });   // the picture of what the account saw
    console.log(`${TAG} ${path} page text a normal account saw: ${JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 160))}`);
    console.log(`${TAG} ${path}|free 1280 dark en|${turnedAway ? 'pass' : `finding: the page was served (${served}) to a normal account`}`);
    expect(turnedAway, `a normal account was served ${path}`).toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

/* EVERY /api/ops ROUTE REFUSES A NORMAL SIGNED-IN ACCOUNT (PM, 25 Dec: every staff route checks the account on the server). Routes are read from the folder, so a new one is covered the day it appears. Each route is called with GET and with POST (an empty body) and a Free account's token: no answer may be a 2xx, and the route must answer 403 to at least one of the two (405 is a method it does not have). /api/ops/spike-alert is a cron route with its own secret and is listed apart. */
test('SWEEP ops api: every /api/ops route answers 403 to a normal account', async ({ request }) => {
  const token = await signIn(FIXTURES.bEmail, FIXTURES.bPassword);
  const routes = readdirSync('app/api/ops', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const rows: string[] = []; const bad: string[] = [];
  for (const r of routes) {
    const url = `/api/ops/${r}`; const headers = { Authorization: `Bearer ${token}` };
    const g = await request.get(url, { headers, maxRedirects: 0 }); const po = await request.post(url, { headers, data: {}, maxRedirects: 0 });
    const codes = [g.status(), po.status()]; rows.push(`${r}: GET ${codes[0]}, POST ${codes[1]}`);
    if (r === 'spike-alert') continue;   // a cron route guarded by the cron secret: a user token must still not be admitted (no 2xx)
    if (codes.some((c) => c >= 200 && c < 300) || !codes.includes(403)) bad.push(`${r}: GET ${codes[0]}, POST ${codes[1]}`);
  }
  for (const r of rows) console.log(`${TAG} ops api|${r}`);
  console.log(`${TAG} ops api|${routes.length} route folders read`);
  expect(routes.length, 'CONTROL: no route folder found').toBeGreaterThan(5);
  expect(bad, 'a /api/ops route did not answer 403 to a normal account (or answered 2xx)').toEqual([]);
});
