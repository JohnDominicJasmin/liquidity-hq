/* THE ARENA SAYS THE CALENDAR IS OUT OF DATE ONLY AFTER ITS FIRST READ HAS ENDED (Dev's fix/calendar-not-called-stale-while-it-loads 52524d2ca; PM 2 Jan 2027). The Confluence card's reason "Macro risk excludes the event calendar, which is out of date." and the Arena's "Calendar unavailable (stale)" line used to show for the first seconds, while the calendar was still being read.
 * The calendar's snapshot is read from the database table econ_snapshot (components/NewsProvider.tsx hydrateEcon); the cell answers that one read itself, so each case is exact:
 *   E1  the read is HELD for 12 s, then answers a FRESH snapshot: at 3, 6 and 9 s after the page opened NO stale line is shown; after the answer still none
 *   E2  the read answers an OLD snapshot (written 3 days ago): the stale line IS shown once the read has ended
 *   E3  the read FAILS (HTTP 500): the stale line IS shown once the read has ended
 *   E0  CONTROL in E2 and E3: the line is found by the same check that found nothing in E1 (a page that never shows the line would pass E1 for nothing)
 * RED before the fix: E1 shows the line while the read is held. Hosted run on a test site (ci.yml base_url), dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 200_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[CAL] ${s}`);
const problems: string[] = [];
const STALE = /event calendar, which is out of date|Calendar unavailable \(stale\)/i;
const has = async (page: Page) => STALE.test(await page.evaluate(() => document.body.innerText).catch(() => ''));
const SNAP = /\/rest\/v1\/[a-z_]*econ_snapshot/;
async function open(browser: import('@playwright/test').Browser, answer: (r: import('@playwright/test').Route) => Promise<void>) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); let reads = 0; await page.route(SNAP, async (r) => { if (r.request().method() !== 'GET') { await r.continue(); return; } reads++; await answer(r); });
  const t0 = Date.now(); await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => undefined); return { ctx, page, t0, reads: () => reads };
}
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const snapshot = (ageMs: number) => ({ events: [], updated_at: new Date(Date.now() - ageMs).toISOString() });

test('E1. the read is held for 12 s: no stale line while it runs, none after a fresh answer', async ({ browser }) => {
  const { ctx, page, t0, reads } = await open(browser, async (r) => { await new Promise((res) => setTimeout(res, 12_000)); await r.fulfill(json(snapshot(60_000))); });
  try {
    for (const sec of [3, 6, 9]) { await page.waitForTimeout(Math.max(0, t0 + sec * 1000 - Date.now())); const shown = await has(page); say(`E1 ${sec} s after opening (read held, ${reads()} read(s) started): stale line ${shown ? 'SHOWN' : 'not shown'}`); if (shown) problems.push(`E1: the stale calendar line is shown ${sec} s after opening, while the calendar's first read is still running`); }
    await page.waitForTimeout(Math.max(0, t0 + 20_000 - Date.now())); const after = await has(page); say(`E1 20 s after opening, fresh answer in: stale line ${after ? 'SHOWN' : 'not shown'}`); if (after) problems.push('E1: the stale line is shown after a FRESH snapshot answered');
    if (!reads()) problems.push('E1: CONTROL: the page never read the calendar snapshot, so the held read was not tested');
  } finally { await ctx.close().catch(() => undefined); }
});
test('E2. an OLD snapshot (3 days): the stale line is shown once the read has ended', async ({ browser }) => {
  const { ctx, page, t0, reads } = await open(browser, async (r) => { await r.fulfill(json(snapshot(3 * 86_400_000))); });
  try { await page.waitForTimeout(Math.max(0, t0 + 15_000 - Date.now())); const shown = await has(page); say(`E2 15 s after opening, old answer (${reads()} read(s)): stale line ${shown ? 'shown' : 'NOT shown'}`); if (!shown) problems.push('E2/E0: an old snapshot ended the read and the stale line is not shown (or the check cannot see the line)'); } finally { await ctx.close().catch(() => undefined); }
});
test('E3. the read FAILS (HTTP 500): the stale line is shown once the read has ended', async ({ browser }) => {
  const { ctx, page, t0, reads } = await open(browser, async (r) => { await r.fulfill(json({ code: 'XX000', message: 'down' }, 500)); });
  try { await page.waitForTimeout(Math.max(0, t0 + 15_000 - Date.now())); const shown = await has(page); say(`E3 15 s after opening, failed read (${reads()} read(s)): stale line ${shown ? 'shown' : 'NOT shown'}`); if (!shown) problems.push('E3/E0: a failed read ended and the stale line is not shown (or the check cannot see the line)'); } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
