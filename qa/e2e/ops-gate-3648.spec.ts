/* #3648 row 143: the /ops gate. Any failed access check used to tell the person "You are signed in as ..., which is not an admin account." Now only a 403 does; a 401, a server error, a timeout or a request that threw shows "Could not check your access" with Try again and Sign out & switch account.
 * PICTURES FOR THE OWNER: the SAME stubbed answer of /api/ops/me (500) on dev (before) and on the PR head (after), at 1280 and 390, dark. Also: the 403 answer (unchanged: "Access denied"), a 502, and Try again after a 500 (the second answer is 200: the console opens).
 * The account is the A fixture of the throwaway local database; /api/ops/me is answered by a page route, nothing is read from or written to any ops endpoint. Prints "[OPS3648] ..." lines and attaches the picture of the page. Local stack only; dispatch-only. */
import { test, expect } from '@playwright/test';
import { signedInContext, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[OPS3648] ${s}`);

for (const [label, status] of [['500', 500], ['401', 401], ['502', 502], ['403', 403]] as const) for (const [W, H] of [[1280, 800], [390, 844]] as const) {
  test(`ops gate with /api/ops/me answering ${label} at ${W} x ${H}`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme: 'dark' } as never);
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    await page.route(/\/api\/ops\/me(\?|$)/, (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: 'stub' }) }));
    await page.route(/\/api\/ops\/labels(\?|$)/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    try {
      await page.goto('/ops', { waitUntil: 'domcontentloaded' });   /* not gotoSignedIn: its sanity check wants four controls, and an error screen has two */ await page.waitForTimeout(6_000);
      const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      const notAdmin = /not an admin account/i.test(text), couldNot = /Could not check your access/i.test(text), denied = /Access denied/i.test(text);
      say(`${label} ${W}x${H}: "Could not check your access": ${couldNot}; "Access denied": ${denied}; "not an admin account": ${notAdmin}; buttons: ${JSON.stringify(await page.getByRole('button').allInnerTexts())}`);
      say(`${label} ${W}x${H}: page text: ${text.slice(0, 300)}`);
      const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`ops-gate-${label}-${W}x${H}`, { body: shot, contentType: 'image/png' });
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('ops gate: Try again after a 500 re-runs the check and a 200 lands on the console (1280 x 800)', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 800 }, theme: 'dark' } as never);
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); let calls = 0;
  await page.route(/\/api\/ops\/me(\?|$)/, (r) => { calls++; return calls === 1 ? r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'owner', email: 'qa@example.test' }) }); });
  try {
    await page.goto('/ops', { waitUntil: 'domcontentloaded' });   /* not gotoSignedIn: its sanity check wants four controls, and an error screen has two */ await page.waitForTimeout(5_000);
    const first = /Could not check your access/i.test(await page.locator('body').innerText()); say(`Try again: first answer 500: "Could not check your access" shown: ${first}`);
    const btn = page.getByRole('button', { name: /try again/i }).first(); const there = await btn.count(); say(`Try again: the button is ${there ? 'there' : 'NOT there (dev has none)'}`);
    if (there) { await btn.click(); await page.waitForTimeout(5_000); }
    const after = /Could not check your access/i.test(await page.locator('body').innerText()); say(`Try again: after the second answer (200) the error screen is ${after ? 'still shown' : 'gone'}; calls to /api/ops/me: ${calls}`);
    expect(first || !there, 'the 500 did not show the could-not-check screen on a build that has it').toBeTruthy();
  } finally { await ctx.close().catch(() => {}); }
});
