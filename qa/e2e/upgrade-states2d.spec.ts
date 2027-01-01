/* OPEN CHECK 1, the four states without a test (PM 1 Jan): /upgrade at 390 and 1280, dark and light. Runner build, local database only (it writes to the runner's own database and puts it back), nothing paid.
 *   U9  renewal unpaid: account B with a paid plan that lapsed (Pro row, period ended 3 days ago) and GET /api/subscription answering paymentFailed true: upgrade-renewal-unpaid visible with its button, the button 44 px high at least, and on screen without scrolling at 390. CONTROL: the same account with paymentFailed false: no such line
 *   U10 payment came, Pro never arrives: ?status=succeeded&payment=pay_..., the plan held on Free until the page gives up (the page's clock is run 13 minutes): the late text and upgrade-return-contact show; the buy button is not pressable before and after
 *   U11 ?status=canceled: the banner says "Checkout was canceled. Pick a plan to try again."; the buy button opens the panel
 *   U12 ?status=succeeded signed out: sign-in and create-account buttons, both with next back to /upgrade?purchase=whop
 *   UW  waiting (?status=succeeded with a payment id, Free): the buy button is disabled
 * Prints "[UP2] ..." lines, attaches pictures. Dispatch-only, local stack only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[UP2] ${s}`);
const SUBS = `${P}user_subscriptions`;
const SIZES: Array<[number, number]> = [[390, 844], [1280, 900]];
const sub = (paymentFailed: boolean) => ({ role: 'pro', lsStatus: null, currentPeriodEnd: new Date(Date.now() - 3 * 86_400_000).toISOString(), hasSubscription: false, canCancel: false, canResume: false, provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null, plan: 'monthly', testMode: false, paymentFailed });

async function open(browser: import('@playwright/test').Browser, w: number, h: number, theme: 'dark' | 'light', who: 'b' | 'out', path: string, setup?: (page: Page) => Promise<void>) {
  const viewport = { width: w, height: h };
  const ctx = who === 'out' ? await browser.newContext({ viewport, colorScheme: theme }) : await signedInContext(browser, who, { viewport, theme });
  await ctx.addInitScript(([t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, [theme]);
  const page = await ctx.newPage(); await installPaidAiFence(page); if (setup) await setup(page);
  if (who === 'out') { await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000); } else { await gotoSignedIn(page, path); await page.waitForTimeout(5000); }
  return { ctx, page };
}
const attach = async (page: Page, name: string) => { const s = await page.screenshot({ fullPage: false }).catch(() => null); if (s) await test.info().attach(name, { body: s, contentType: 'image/png' }); };

test.describe('upgrade states without a test', () => {
  let userId = ''; let saved = '';
  test.beforeAll(async () => { userId = (await tokenOf('b')).user.id; saved = psql(`select coalesce(role,'') || '|' || coalesce(plan,'') || '|' || coalesce(current_period_end::text,'') from ${SUBS} where user_id = '${userId}'`).out; say(`saved subscription row "${saved}"`); });
  test.afterAll(async () => {
    const [role, plan, end] = saved.split('|');
    psql(`update ${SUBS} set role = ${role ? `'${role}'` : 'null'}, plan = ${plan ? `'${plan}'` : 'null'}, current_period_end = ${end ? `'${end}'` : 'null'} where user_id = '${userId}'`);
    say(`restored "${psql(`select coalesce(role,'') || '|' || coalesce(plan,'') || '|' || coalesce(current_period_end::text,'') from ${SUBS} where user_id = '${userId}'`).out}"`);
  });
  const free = () => expect(psql(`update ${SUBS} set role = 'free', plan = null, current_period_end = null where user_id = '${userId}'`).ok).toBe(true);
  const lapsed = () => expect(psql(`update ${SUBS} set role = 'pro', plan = 'monthly', current_period_end = now() - interval '3 days' where user_id = '${userId}'`).ok).toBe(true);

  for (const theme of ['dark', 'light'] as const) for (const [w, h] of SIZES) {
    test(`U9 ${w} ${theme}: renewal unpaid shows its line and button, whole and on screen; control without it`, async ({ browser }) => {
      lapsed();
      const a = await open(browser, w, h, theme, 'b', '/upgrade', async (p) => { await p.route('**/api/subscription', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sub(true)) }) : r.fallback())); });
      try {
        const line = a.page.getByTestId('upgrade-renewal-unpaid'); const vis = await line.isVisible().catch(() => false);
        const btn = line.locator('a').first(); const m = await line.evaluate((el) => { const r = el.getBoundingClientRect(); const b = el.querySelector('a')?.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), bh: Math.round(b?.height ?? 0), bBottom: Math.round(b?.bottom ?? 0), vh: window.innerHeight, text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) }; }).catch(() => null);
        say(`U9 ${w} ${theme}: line visible ${vis}; ${JSON.stringify(m)}`); await attach(a.page, `up2-u9-${w}-${theme}`);
        expect(vis, 'the renewal-unpaid line shows').toBe(true); expect(await btn.isVisible(), 'its button shows').toBe(true);
        expect.soft(m?.bh ?? 0, 'ROW 363: the button is at least 44 px high').toBeGreaterThanOrEqual(44); expect(m?.bBottom ?? 9999, 'the button is on screen without scrolling').toBeLessThanOrEqual(m?.vh ?? 0);
      } finally { await a.ctx.close().catch(() => {}); }
      const c = await open(browser, w, h, theme, 'b', '/upgrade', async (p) => { await p.route('**/api/subscription', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sub(false)) }) : r.fallback())); });
      try { const n = await c.page.getByTestId('upgrade-renewal-unpaid').count(); say(`U9 control ${w} ${theme}: lines with paymentFailed false: ${n}`); expect(n, 'no renewal-unpaid line without a failed payment').toBe(0); } finally { await c.ctx.close().catch(() => {}); }
    });

    test(`U10 ${w} ${theme}: the payment came and Pro never arrives: the late text and the contact link, the buy button never pressable`, async ({ browser }) => {
      free();
      const { ctx, page } = await open(browser, w, h, theme, 'b', '/upgrade?status=succeeded&payment=pay_QAfixture0010', async (p) => { await p.clock.install({ time: new Date() }); });
      try {
        const buy = page.getByTestId('upgrade-buy'); const before = await buy.isDisabled().catch(() => null);
        await page.clock.runFor(13 * 60_000); await page.waitForTimeout(2500);
        const banner = page.getByTestId('upgrade-return-banner'); const contact = page.getByTestId('upgrade-return-contact');
        const text = ((await banner.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(); const after = await buy.isDisabled().catch(() => null);
        say(`U10 ${w} ${theme}: buy disabled before ${before}, after ${after}; banner "${text.slice(0, 260)}"; contact link visible ${await contact.isVisible().catch(() => false)}`); await attach(page, `up2-u10-${w}-${theme}`);
        expect(before, 'the buy button is not pressable while waiting').toBe(true); expect(after, 'nor after the page gave up').toBe(true);
        expect(await contact.isVisible(), 'the contact link shows after the page gave up').toBe(true); const ch = Math.round((await contact.boundingBox())?.height ?? 0); say(`U10 ${w} ${theme}: contact link height ${ch}`); expect.soft(ch, 'ROW 363: the contact link is at least 44 px high').toBeGreaterThanOrEqual(44); expect(text, 'the late text replaces the waiting text').not.toMatch(/switches on by itself/i);
      } finally { await ctx.close().catch(() => {}); }
    });

    test(`U11 ${w} ${theme}: canceled shows its line and the buy button opens the panel`, async ({ browser }) => {
      free();
      const { ctx, page } = await open(browser, w, h, theme, 'b', '/upgrade?status=canceled');
      try {
        const banner = page.getByTestId('upgrade-return-banner'); const text = ((await banner.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(); const st = await banner.getAttribute('data-status').catch(() => null);
        await page.getByTestId('upgrade-buy').click(); await page.waitForTimeout(4500); const opened = await page.getByTestId('checkout-method-panel').isVisible().catch(() => false);
        say(`U11 ${w} ${theme}: data-status ${st}; banner "${text}"; panel opened ${opened}`); await attach(page, `up2-u11-${w}-${theme}`);
        expect(st).toBe('canceled'); expect(text).toContain('Checkout was canceled. Pick a plan to try again.'); expect(opened, 'the buy button opens the panel').toBe(true);
      } finally { await ctx.close().catch(() => {}); }
    });

    test(`UW ${w} ${theme}: waiting (payment id, Free): the buy button is disabled`, async ({ browser }) => {
      free();
      const { ctx, page } = await open(browser, w, h, theme, 'b', '/upgrade?status=succeeded&payment=pay_QAfixture0011');
      try { const d = await page.getByTestId('upgrade-buy').isDisabled(); say(`UW ${w} ${theme}: buy disabled ${d}`); await attach(page, `up2-uw-${w}-${theme}`); expect(d, 'the buy button is disabled while waiting').toBe(true); } finally { await ctx.close().catch(() => {}); }
    });

    test(`U12 ${w} ${theme}: paid but signed out: sign-in and create-account, both coming back to /upgrade?purchase=whop`, async ({ browser }) => {
      const { ctx, page } = await open(browser, w, h, theme, 'out', '/upgrade?status=succeeded&payment=pay_QAfixture0012');
      try {
        const si = page.getByTestId('upgrade-return-signin'), su = page.getByTestId('upgrade-return-signup');
        const hs = await si.getAttribute('href').catch(() => null), hu = await su.getAttribute('href').catch(() => null);
        say(`U12 ${w} ${theme}: sign-in ${await si.isVisible().catch(() => false)} ${hs}; create-account ${await su.isVisible().catch(() => false)} ${hu}`); await attach(page, `up2-u12-${w}-${theme}`);
        const want = encodeURIComponent('/upgrade?purchase=whop');
        expect(await si.isVisible(), 'sign-in button shows').toBe(true); expect(await su.isVisible(), 'create-account button shows').toBe(true);
        const hh = [Math.round((await si.boundingBox())?.height ?? 0), Math.round((await su.boundingBox())?.height ?? 0)]; say(`U12 ${w} ${theme}: sign-in height ${hh[0]}, create-account height ${hh[1]}`); expect.soft(hh[0], 'ROW 363: the sign-in button is at least 44 px high').toBeGreaterThanOrEqual(44); expect.soft(hh[1], 'ROW 363: the create-account button is at least 44 px high').toBeGreaterThanOrEqual(44);
        expect(hs ?? '', 'sign-in comes back to the purchase marker').toContain(`next=${want}`); expect(hu ?? '', 'create-account comes back to the purchase marker').toContain(`next=${want}`); expect(hu ?? '', 'create-account opens the sign-up form').toContain('signup=1');
      } finally { await ctx.close().catch(() => {}); }
    });
  }
});
