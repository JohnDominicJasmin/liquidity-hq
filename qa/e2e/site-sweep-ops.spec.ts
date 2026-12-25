/* SWEEP, the staff pages: /ops and /admin as a normal (Free fixture) account are turned away. Runner only (the fixtures exist there). See qa/e2e/_sweep.ts for the table format. Dispatch: -f spec=site-sweep-ops -f project=desktop. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, FIXTURES, signIn } from './_auth';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
    await test.info().attach(`${path.slice(1)}-as-a-normal-account`, { body: await page.screenshot({ mask: [page.getByText(FIXTURES.bEmail)] }), contentType: 'image/png' });   // the picture of what the account saw
    console.log(`${TAG} ${path} page text a normal account saw: ${JSON.stringify(text.replace(/\s+/g, ' ').split(FIXTURES.bEmail).join('[fixture email]').slice(0, 160))}`);
    console.log(`${TAG} ${path}|free 1280 dark en|${turnedAway ? 'pass' : `finding: the page was served (${served}) to a normal account`}`);
    expect(turnedAway, `a normal account was served ${path}`).toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

/* EVERY STAFF ROUTE REFUSES A NORMAL SIGNED-IN ACCOUNT, METHOD BY METHOD (PM, 25 Dec: every staff route checks the account on the server). The route.ts files under app/api/ops are read (a new file is covered the day it appears) and EXACTLY the methods each file exports are called with a Free account's token; [id] routes get a made-up id (runner only, nothing exists behind it). Wanted: 403 from each; /api/ops/spike-alert (a cron route with its own secret) 401; no 2xx anywhere. A bad ops route file or a method that is not read from the file would show as a missing row in the printed list. */
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : d.name === 'route.ts' ? [join(dir, d.name)] : []));
test('SWEEP ops api: every method of every /api/ops route answers 403 to a normal account', async ({ request }) => {
  const token = await signIn(FIXTURES.bEmail, FIXTURES.bPassword); const headers = { Authorization: `Bearer ${token}` };
  const files = walk('app/api/ops').map((f) => f.split('\\').join('/')).sort(); const rows: string[] = []; const bad: string[] = []; let calls = 0;
  for (const f of files) {
    const methods = [...readFileSync(f, 'utf8').matchAll(/export\s+(?:async\s+function|const)\s+(GET|POST|PATCH|PUT|DELETE)\b/g)].map((m) => m[1]);
    const url = '/' + f.replace(/^app\//, '').replace(/\/route\.ts$/, '').replace(/\[id\]/g, '00000000-0000-4000-8000-0000000000aa');
    for (const m of methods) {
      const res = await request.fetch(url, { method: m, headers, data: m === 'GET' || m === 'DELETE' ? undefined : {}, maxRedirects: 0 }); calls++;
      const want = url === '/api/ops/spike-alert' ? 401 : 403; rows.push(`${m} ${url}: ${res.status()} (wanted ${want})`);
      if (res.status() !== want || (res.status() >= 200 && res.status() < 300)) bad.push(`${m} ${url}: ${res.status()} (wanted ${want})`);
    }
  }
  for (const r of rows) console.log(`${TAG} ops api|${r}`);
  console.log(`${TAG} ops api|${files.length} route files read, ${calls} calls`);
  expect(calls, 'CONTROL: fewer calls than the 22 methods the 18 files export').toBeGreaterThanOrEqual(22);
  expect(bad, 'a staff route did not answer as wanted to a normal account').toEqual([]);
});
