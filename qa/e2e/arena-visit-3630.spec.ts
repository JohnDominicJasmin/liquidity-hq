/* #3630 (row 203): opened from the menu, the Arena comes back to the coin and timeframe of this visit. On the runner's LOCAL stack (nothing is sent to a real service); the coin and timeframe the chart really holds are read through the QA seam (window.__LHQ_QA_CHART__.get().coin / .tf).
 *   B1 SAME VISIT: the Pro fixture picks ETH 4h (a link), opens News from the menu, opens the Arena from the menu: ETH 4h      B2 NEW VISIT: another tab of the same account gives the saved defaults
 *   B3 A LINK WINS: /arena?coin=sol&tf=1h gives SOL 1h whatever the visit holds     B4 ANOTHER ACCOUNT ON THE SAME TAB: an entry written by the Pro account is not used by the Free account (its own defaults); an entry of its own is used (control)
 *   B5 A FREE ACCOUNT NEVER LANDS ON A LOCKED COIN: the Free fixture opens XRP (locked for it), goes to News and back from the menu: not XRP; the Pro account's XRP comes back once its plan has loaded
 * Prints "[VISIT3630] ..." lines. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[VISIT3630] ${s}`);
const bad: string[] = []; const check = (cell: string, ok: boolean, what: string) => { say(`${cell}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${cell}: ${what}`); };
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const held = (page: Page) => page.evaluate(() => { const s = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { coin?: string; tf?: string } | null } }).__LHQ_QA_CHART__?.get(); return s ? `${s.coin}|${s.tf}` : 'no chart'; });
const settle = async (page: Page) => { await page.waitForTimeout(9000); };
const menu = async (page: Page, href: string) => { const link = page.locator(`header a[href="${href}"], nav a[href="${href}"]`).filter({ visible: true } as never).first(); await link.click({ timeout: 15_000 }); await page.waitForTimeout(7000); };
const defaultsOf = async (who: 'a' | 'b') => { const uid = (await tokenOf(who)).user.id; const r = await (await rest(`${P}user_settings?user_id=eq.${uid}&select=default_coin,default_tf`)).json() as Array<{ default_coin: string; default_tf: string }>; return { uid, coin: r[0]?.default_coin ?? 'btc', tf: r[0]?.default_tf ?? '15m' }; };

test('B1-B3 the Pro account: the visit comes back from the menu, a new tab gets the defaults, a link wins', async ({ browser }) => {
  const A = await defaultsOf('a'); say(`the Pro fixture's saved defaults: ${A.coin} ${A.tf}`); check('CONTROL defaults differ from the pick', !(A.coin === 'eth' && A.tf === '4h'), `the pick (eth 4h) must not equal the defaults (${A.coin} ${A.tf})`);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); await settle(page); check('B1 CONTROL the link opened ETH 4h', (await held(page)) === 'eth|4h', `chart holds ${await held(page)}`);
    await menu(page, '/news'); check('B1 CONTROL on News', /\/news/.test(page.url()), page.url()); await menu(page, '/arena'); await settle(page);
    check('B1 same visit', (await held(page)) === 'eth|4h', `opened from the menu the Arena holds ${await held(page)} (url ${new URL(page.url()).pathname + new URL(page.url()).search})`);
    const p2 = await ctx.newPage(); await installPaidAiFence(p2); await installSyntheticSocket(p2); await gotoSignedIn(p2, '/arena'); await settle(p2);
    check('B2 new visit', (await held(p2)) === `${A.coin}|${A.tf}`, `a new tab holds ${await held(p2)}, the saved defaults are ${A.coin}|${A.tf}`); await p2.close();
    await gotoSignedIn(page, '/arena?coin=sol&tf=1h'); await settle(page); check('B3 a link wins', (await held(page)) === 'sol|1h', `the link named SOL 1h and the chart holds ${await held(page)}`);
  } finally { await ctx.close().catch(() => {}); }
  expect(bad, 'the visit').toEqual([]);
});

test('B4 another account on the same tab', async ({ browser }) => {
  const A = await defaultsOf('a'), Bd = await defaultsOf('b'); say(`the Free fixture's saved defaults: ${Bd.coin} ${Bd.tf}`);
  const mkctx = async (entry: Record<string, unknown>) => { const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init); await ctx.addInitScript((e) => { try { sessionStorage.setItem('lhq-arena-visit', JSON.stringify(e)); } catch { /* private */ } }, entry); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); return { ctx, page }; };
  { const { ctx, page } = await mkctx({ coin: 'eth', tf: '4h', stamp: `${A.coin}|${A.tf}`, uid: A.uid, coinLocked: false });
    try { await gotoSignedIn(page, '/arena'); await settle(page); { const got = await held(page); const [gc, gt] = got.split('|'); /* a Free account cannot use 15m: the page clamps its saved timeframe to 30m (the same on dev and on the head); what must hold is that the Pro account's ETH 4h is NOT used */ check('B4 another account', got !== 'eth|4h' && gc === Bd.coin && (gt === Bd.tf || gt === '30m'), `the Free account holds ${got} with the Pro account's ETH 4h entry in the tab; its own defaults are ${Bd.coin}|${Bd.tf} (15m is clamped to 30m for a Free account)`); } } finally { await ctx.close().catch(() => {}); } }
  { const { ctx, page } = await mkctx({ coin: 'sol', tf: '1h', stamp: `${Bd.coin}|${Bd.tf}`, uid: Bd.uid, coinLocked: false });
    try { await gotoSignedIn(page, '/arena'); await settle(page); check('B4 CONTROL its own entry', (await held(page)) === 'sol|1h', `the Free account's own entry (SOL 1h, a Free coin) is used: ${await held(page)}`); } finally { await ctx.close().catch(() => {}); } }
  expect(bad, 'another account on the same tab').toEqual([]);
});

test('B5 a Free account never lands on a locked coin; the Pro account gets its coin back once the plan has loaded', async ({ browser }) => {
  { const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); const Bd = await defaultsOf('b');
    try { await gotoSignedIn(page, '/arena?coin=xrp&tf=1h'); await settle(page); say(`the Free account opened XRP: the chart holds ${await held(page)}`); await menu(page, '/news'); await menu(page, '/arena'); await settle(page);
      const got = await held(page); check('B5 Free never on XRP', !/^xrp\|/.test(got), `from the menu the Free account holds ${got} (saved defaults ${Bd.coin}|${Bd.tf})`); } finally { await ctx.close().catch(() => {}); } }
  { const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try { await gotoSignedIn(page, '/arena?coin=xrp&tf=1h'); await settle(page); await page.waitForTimeout(6000); await menu(page, '/news'); await menu(page, '/arena'); await settle(page);
      const got = await held(page); check('B5 Pro keeps XRP', /^xrp\|/.test(got), `from the menu the Pro account holds ${got}`); } finally { await ctx.close().catch(() => {}); } }
  expect(bad, 'the plan lock').toEqual([]);
});
