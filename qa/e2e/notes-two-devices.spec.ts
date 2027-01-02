/* NOTES (saved plays, the same list the Journal theses and rules use): TWO DEVICES ON ONE ACCOUNT (PM's customer case for Dev's fix/notes-keep-another-devices-changes, 2 Jan 2027). The Playbook page is the customer's door: a star saves a play to the account (lib/useAccountNotes.ts, kind 'plays').
 *   N1  two devices, 3 stars. Device A removes one star. Device B (its page opened before, untouched, still showing 3) stars ANOTHER play. The removed one STAYS removed: a fresh third device and A after a reload show the two kept plus B's new one, and B itself shows the same.
 *   N2  B's sign-in has run out: the read of the account answers "no row" (an empty answer, HTTP 200, no error in the client) while B stars a play. B STILL SHOWS all it had (the 3 it held plus the new one) and the account is written with them: a read that found nothing must not be taken as "everything was removed elsewhere".
 * Accounts: account A on two browser contexts (two devices). The cell first empties the account's starred plays, then sets three; a hosted run on a test site; dispatch-only.
 * RED today: N1 on a build without the fix (B writes its whole old list back: the removed star returns); N2 on a fix that reads "no row" as "removed elsewhere" (B's three stars disappear). Each case prints what every device shows. */
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[NOTES] ${s}`);
const STAR = '[data-testid="playbook-star"]';
const problems: string[] = [];
async function device(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await gotoSignedIn(page, '/playbook'); await page.locator(STAR).first().waitFor({ timeout: 40_000 }); await page.waitForTimeout(4000); return { ctx, page };
}
/** the positions (in page order) of the plays that are starred: the star's title reads "Remove from saved" */
const starred = (page: Page) => page.locator(STAR).evaluateAll((els) => els.map((e, i) => ((e as HTMLElement).title === 'Remove from saved' ? i : -1)).filter((i) => i >= 0));
/** the page's own mark for "not yet saved to the account" is gone: the last write landed */
async function landed(page: Page) { for (let i = 0; i < 40; i++) { const unsent = await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lhq_notes_unsent_plays:') && localStorage.getItem(k) === '1')); if (!unsent) return true; await page.waitForTimeout(500); } return false; }
async function toggle(page: Page, i: number) { await page.locator(STAR).nth(i).click({ timeout: 10_000 }); if (!(await landed(page))) problems.push(`the write of star ${i} did not land within 20 s`); await page.waitForTimeout(700); }
async function empty(page: Page) { for (let n = 0; n < 40; n++) { const s = await starred(page); if (!s.length) return; await toggle(page, s[0]); } }
const same = (a: number[], b: number[]) => JSON.stringify([...a].sort((x, y) => x - y)) === JSON.stringify([...b].sort((x, y) => x - y));

test('N1. another device removed a star, this one (untouched) stars another play: the removed one stays removed', async ({ browser }) => {
  const a = await device(browser);
  try {
    await empty(a.page); for (const i of [0, 1, 2]) await toggle(a.page, i); say(`A set up: ${JSON.stringify(await starred(a.page))}`);
    const b = await device(browser);   // device B opens now and is then left untouched
    try {
      const b0 = await starred(b.page); say(`B opened: ${JSON.stringify(b0)}`); if (!same(b0, [0, 1, 2])) problems.push(`N1 setup: device B shows ${JSON.stringify(b0)}, wanted [0,1,2]`);
      await toggle(a.page, 1); say(`A removed star 1: A shows ${JSON.stringify(await starred(a.page))}`);
      await toggle(b.page, 5); const bAfter = await starred(b.page); say(`B (still holding the old 3) starred 5: B shows ${JSON.stringify(bAfter)}`);
      if (!same(bAfter, [0, 2, 5])) problems.push(`N1: device B shows ${JSON.stringify(bAfter)} after its save, wanted [0,2,5] (the star removed on A must stay removed)`);
      const c = await device(browser); try { const c0 = await starred(c.page); say(`a fresh device C reads the account: ${JSON.stringify(c0)}`); if (!same(c0, [0, 2, 5])) problems.push(`N1: a fresh device shows ${JSON.stringify(c0)}, wanted [0,2,5]`); } finally { await c.ctx.close().catch(() => undefined); }
      await a.page.reload(); await a.page.locator(STAR).first().waitFor({ timeout: 40_000 }); await a.page.waitForTimeout(4000); const a1 = await starred(a.page); say(`A after a reload: ${JSON.stringify(a1)}`); if (!same(a1, [0, 2, 5])) problems.push(`N1: device A shows ${JSON.stringify(a1)} after a reload, wanted [0,2,5]`);
    } finally { await b.ctx.close().catch(() => undefined); }
  } finally { await a.ctx.close().catch(() => undefined); }
});

test('N2. the read answers "no row" (sign-in run out) while this device saves: it still shows everything it had', async ({ browser }) => {
  const b = await device(browser);
  try {
    const before = await starred(b.page); say(`B holds ${JSON.stringify(before)}`); if (before.length < 3) problems.push(`N2 setup: device B holds ${JSON.stringify(before)}, wanted at least three stars (N1 sets them)`);
    let refused = 0;
    await b.page.route(/\/rest\/v1\/lhq_(dev_)?journal_notes/, (r) => { if (r.request().method() === 'GET') { refused++; void r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });   /* no row and no error: what the account read answers for an expired sign-in (the client's maybeSingle turns an empty list into data null). A 406 would be an ERROR to the client, and a save skips the merge on an error (2 Jan run 53275058962: the first version of this cell never reached the no-row path) */ } else void r.continue(); });
    const extra = [...Array(12).keys()].find((i) => !before.includes(i) && i !== 1)!; await toggle(b.page, extra); const after = await starred(b.page); say(`B starred ${extra} while the read answered no row (${refused} read(s) answered so): B shows ${JSON.stringify(after)}`);
    if (!refused) problems.push('N2: CONTROL: the page made no read of the account on its save, so the cell did not test the no-row case');
    for (const i of before) if (!after.includes(i)) problems.push(`N2: the star ${i} disappeared from device B when the read answered "no row" (B shows ${JSON.stringify(after)})`); if (!after.includes(extra)) problems.push(`N2: the new star ${extra} is not shown`);
    await b.page.unroute(/\/rest\/v1\/lhq_(dev_)?journal_notes/); const c = await device(browser); try { const c0 = await starred(c.page); say(`a fresh device reads the account: ${JSON.stringify(c0)}`); if (!same(c0, [...new Set([...before, extra])])) problems.push(`N2: the account now holds ${JSON.stringify(c0)}, wanted ${JSON.stringify([...new Set([...before, extra])])}`); } finally { await c.ctx.close().catch(() => undefined); }
  } finally { await b.ctx.close().catch(() => undefined); }
});
/* CLEAN UP (Dev's review of #3816): the fixture account's saved plays are emptied again, so the shared test database does not collect stars run after run */
test.afterAll(async ({ browser }) => { const d = await device(browser).catch(() => null); if (!d) return; try { await empty(d.page); say('afterAll: the fixture account\'s starred plays are emptied'); } catch { say('afterAll: could not empty the starred plays'); } finally { await d.ctx.close().catch(() => undefined); } });
test('RESULT', async () => { say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
