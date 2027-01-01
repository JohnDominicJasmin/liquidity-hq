/* ROW 370 / #3798 (PM, 1 Jan 2027): THE COIN RULE COVERS THE PICKED STRATEGY. A trial account (fixture T; the Free fixture B when T is not there, the ladder is the same) on AERO 15m with the EMA stack picked: the call box shows the plan's lock line and "Pro", the top row says "Pro", the chart draws no Buy or Sell mark and no trade box. The same account on BTC 15m: not locked (control).
 * Desktop 1440 px. Prints "[CR3798] ..." lines. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, FIXTURES, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[CR3798] ${s}`);
type Ov = { name: string; extendData?: { past?: boolean; forming?: boolean } };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<{ overlays: Ov[]; coin: string; tf: string } | null>;
const cell = (page: Page, id: string) => page.locator(`[data-arena-part="verdict-row"] [data-verdict="${id}"] .arena-verdict-text`).first();

test('a trial account on AERO 15m: the lock line in the call box, "Pro" in the top row, no mark and no trade box; BTC is not locked', async ({ browser }) => {
  const who = FIXTURES.tEmail && FIXTURES.tPassword ? 't' : 'b'; say(`account: ${who === 't' ? 'trial (T)' : 'Free (B), T is not in this environment'}`);
  const ctx = await signedInContext(browser, who, { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page); const problems: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=aero&tf=15m'); await page.waitForTimeout(6000); await pickStrategy(page, 'auto'); await page.waitForTimeout(1500); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(8000);
    const lock = page.locator('[data-testid="strategy-call-locked"]').first(); const lockText = ((await lock.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const verdictText = ((await page.locator('[data-testid="strategy-call-verdict"]').first().innerText().catch(() => '')) || '').trim(); const rowText = ((await cell(page, 'strategy').innerText().catch(() => '')) || '').trim();
    const s = await snap(page); const marks = (s?.overlays ?? []).filter((o) => o.name === 'strategyMarker').length; const box = (s?.overlays ?? []).some((o) => o.name === 'positionBox');
    say(`AERO 15m: lock line "${lockText}"; box verdict "${verdictText}"; top row strategy cell "${rowText}"; strategy marks ${marks}; trade box ${box}; chart on ${s?.coin} ${s?.tf}`);
    if (!lockText) problems.push('AERO: no lock line in the call box'); else if (!/AERO/i.test(lockText) && who === 't') problems.push(`AERO: the lock line does not name the coin: "${lockText}"`);
    if (!/pro/i.test(verdictText)) problems.push(`AERO: the box's verdict line does not say Pro ("${verdictText}")`); if (!/pro/i.test(rowText)) problems.push(`AERO: the top row does not say Pro ("${rowText}")`);
    if (marks > 0) problems.push(`AERO: ${marks} strategy marks on a locked coin`); if (box) problems.push('AERO: a trade box on a locked coin');
    /* the lock is a link to the plan: pressing it opens the plan's sheet, not nothing */
    if (await lock.count()) { await lock.click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(1500); const sheet = await page.locator('[role="dialog"], [data-testid*="upgrade"], [data-testid*="lock"]').count(); say(`pressing the lock line opened ${sheet} dialog element(s)`); if (!sheet) problems.push('AERO: the lock line opens nothing'); await page.keyboard.press('Escape').catch(() => undefined); }
    /* control: the same account on BTC */
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(6000); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(6000);
    const btcLock = await page.locator('[data-testid="strategy-call-locked"]').count(); const btcVerdict = ((await page.locator('[data-testid="strategy-call-verdict"]').first().innerText().catch(() => '')) || '').trim(); say(`BTC 15m: lock line ${btcLock}; box verdict "${btcVerdict}"`);
    if (btcLock) problems.push('BTC: the lock line shows on BTC, a coin every plan sees'); if (/^pro$/i.test(btcVerdict)) problems.push('BTC: the box says Pro on BTC');
    await page.screenshot({ path: 'qa/pictures/coinrule3798-btc.png', fullPage: false }).catch(() => undefined);
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});
