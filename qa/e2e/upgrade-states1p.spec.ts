/* OPEN CHECK 1 (box c8064682436): /upgrade in every state at 390, 768 and 1280, dark and light. Runner build, fixture accounts, nothing paid (states come from the URL and the account row; the Whop embed cannot load on the runner and shows its own fallback).
 *   default     Free account B: the offer and the buy button
 *   signedout   no account: the offer and the sign-up line
 *   trial       trial account T: the trial-days line that says the rest of the trial is added when paying
 *   pro         Pro account A: /upgrade sends it to /arena; with ?purchase=whop it shows the purchase banner (upgrade-purchase-banner)
 *   waiting     B with ?status=succeeded&payment=pay_QA...: upgrade-return-banner data-status=succeeded ("payment waiting")
 *   failed      B with ?status=failed: upgrade-return-banner data-status=failed with the contact link (upgrade-return-contact)
 *   checkout    B presses the buy button: checkout-method-panel, its close button, the notes
 * Per cell: no sideways scroll, no cut text, the expected element visible, a picture. Prints "[UP1] ..." lines. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[UP1] ${s}`);
type State = { id: string; who: 'a' | 'b' | 't' | 'out'; path: string; expect: string | null; expectUrl?: RegExp; press?: boolean; want?: RegExp };
const STATES: State[] = [
  { id: 'default', who: 'b', path: '/upgrade', expect: 'upgrade-buy' },
  { id: 'signedout', who: 'out', path: '/upgrade', expect: 'upgrade-buy' },
  { id: 'trial', who: 't', path: '/upgrade', expect: 'upgrade-buy', want: /rest of your trial (is )?added/i },
  { id: 'pro-redirect', who: 'a', path: '/upgrade', expect: null, expectUrl: /\/arena/ },
  { id: 'pro-purchase', who: 'a', path: '/upgrade?purchase=whop', expect: 'upgrade-purchase-banner' },
  { id: 'waiting', who: 'b', path: '/upgrade?status=succeeded&payment=pay_QAfixture0001', expect: 'upgrade-return-banner' },
  { id: 'failed', who: 'b', path: '/upgrade?status=failed', expect: 'upgrade-return-banner' },
  { id: 'checkout', who: 'b', path: '/upgrade', expect: 'checkout-method-panel', press: true },
];
const measure = (page: Page) => page.evaluate(() => {
  const cut: string[] = [];
  for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
    if (cut.length >= 8 || e.children.length > 3 || e.closest('.sr-only, .nav-drawer')) continue;
    const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis')) cut.push(`${e.tagName.toLowerCase()} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 40)}"`);
  }
  return { cut, docW: document.documentElement.scrollWidth, vw: window.innerWidth };
});

for (const s of STATES) for (const theme of ['dark', 'light'] as const) for (const w of [390, 768, 1280]) test(`U ${s.id} ${w} ${theme}`, async ({ browser }) => {
  const viewport = { width: w, height: w < 500 ? 844 : w < 900 ? 1024 : 900 };
  const ctx = s.who === 'out' ? await browser.newContext({ viewport, colorScheme: theme }) : await signedInContext(browser, s.who, { viewport, theme });
  await ctx.addInitScript(([t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, [theme]);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    if (s.who === 'out') { await page.goto(s.path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000); } else { await gotoSignedIn(page, s.path); await page.waitForTimeout(5000); }
    if (s.press) { await page.getByTestId('upgrade-buy').click(); await page.waitForTimeout(5000); }
    const url = new URL(page.url()); const m = await measure(page);
    const shown = s.expect ? await page.getByTestId(s.expect).first().isVisible().catch(() => false) : null;
    const text = s.expect ? ((await page.getByTestId(s.expect).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 160) : '';
    const body = ((await page.locator('main').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
    const status = s.expect?.includes('banner') ? await page.getByTestId(s.expect).first().getAttribute('data-status').catch(() => null) : null;
    say(`${s.id} ${w} ${theme}: url ${url.pathname}${url.search}; ${s.expect ?? 'redirect'} visible ${shown}; data-status ${status}; text "${text}"; cut ${JSON.stringify(m.cut)}; page ${m.docW} in ${m.vw}; wanted word ${s.want ? s.want.test(body) : 'n/a'}; trial line ${s.want ? JSON.stringify((body.match(/[^.]*trial[^.]*\./i) ?? [''])[0].trim().slice(0, 200)) : 'n/a'}`);
    await page.screenshot({ path: `${DIR}/up1-${s.id}-${w}-${theme}.png`, fullPage: true }).catch(() => undefined);
    const shot = await page.screenshot({ fullPage: true }).catch(() => null); if (shot) await test.info().attach(`up1-${s.id}-${w}-${theme}`, { body: shot, contentType: 'image/png' });
    if (s.expectUrl) expect(url.pathname, 'the Pro account is sent to /arena').toMatch(s.expectUrl);
    if (s.expect) expect(shown, `${s.expect} is visible`).toBe(true);
    if (s.want) expect(s.want.test(body), 'the trial wording shows').toBe(true);
    expect(m.docW, 'no sideways scroll').toBeLessThanOrEqual(m.vw + 1); expect(m.cut, 'no cut text').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
