import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

/* NAVIGATION CASES V1 to V12 (the owner's navigation test; plan: PM's navigation-plan-2026-12-25.md). The rule for every page: what a person picked, typed or opened stays until they change it; Back undoes one step, and only that step;
 * closing a window changes nothing behind it. Each case prints `[NAV] <case> <width>: PASS|FAIL <what happened>` and probes (`[NAV-PROBE]`) list what a page offers so a selector can be fixed from the log. Runner build, signed in as Pro (A) or Free (B),
 * paid-AI fence installed, nothing is written to the server except what a case names. Expectations are the plan's "Should" lines, NOT the page's output. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.describe.configure({ retries: 0, timeout: 240_000 });

const WIDTHS: Array<[number, number]> = [[390, 844], [1280, 900]];
const say = (c: string, w: number, ok: boolean, what: string) => console.log(`[NAV] ${c} ${w}: ${ok ? 'PASS' : 'FAIL'} ${what}`);
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

async function open(browser: Browser, who: 'out' | 'a' | 'b', w: number, h: number): Promise<{ ctx: Awaited<ReturnType<Browser['newContext']>>; page: Page }> {
  const touch = w < 700;
  const ctx = who === 'out'
    ? await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch })
    : await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark', context: touch ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
async function go(page: Page, who: 'out' | 'a' | 'b', path: string) {
  if (who === 'out') await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await gotoSignedIn(page, path);
  await page.waitForTimeout(2500);
}
/** the first internal link on the page body that is not `not` (a real click: client-side navigation) */
async function internalLink(page: Page, not: RegExp) {
  const links = page.locator('main a[href^="/"], a[href^="/"]');
  const n = await links.count();
  for (let i = 0; i < n; i++) {
    const a = links.nth(i); const href = (await a.getAttribute('href').catch(() => null)) ?? '';
    if (!href || href === '#' || not.test(href) || /^\/(api|logout|login)/.test(href)) continue;
    if (await a.isVisible().catch(() => false)) return { a, href };
  }
  return null;
}
async function probe(page: Page, name: string) {
  const items = await page.evaluate(() => {
    const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const lab = (e: Element) => ((e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('placeholder') || e.getAttribute('data-testid') || '').trim().replace(/\s+/g, ' ')).slice(0, 36);
    return [...document.querySelectorAll('button, [role=tab], input, textarea, select, a[href]')].filter(vis).slice(0, 60).map((e) => `${e.tagName.toLowerCase()}${(e as HTMLAnchorElement).getAttribute('href') ? '[' + (e as HTMLAnchorElement).getAttribute('href') + ']' : ''}:${lab(e)}`);
  });
  console.log(`[NAV-PROBE] ${name}: ${items.join(' | ')}`);
}

for (const [w, h] of WIDTHS) {
  /* V1 Help: a typed problem report survives a link and Back (signed out too); after a SENT report the fields are empty (not sent here: nothing is written). */
  test(`V1 ${w}: /help report text and email are still there after a link and Back (signed out)`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, h);
    try {
      await go(page, 'out', '/help'); await probe(page, `help ${w}`);
      const box = page.locator('[data-testid="report-problem"] textarea').first(); const mail = page.locator('[data-testid="report-problem"] input[type="email"]').first();
      await expect(box, 'the report box is not on /help').toBeVisible({ timeout: 30_000 });
      await box.fill('The chart is blank on ETH'); await mail.fill('qa@example.test');
      const link = await internalLink(page, /^\/help/); expect(link, 'no internal link on /help to click').not.toBeNull();
      await link!.a.click(); await page.waitForTimeout(2500);
      const left = new URL(page.url()).pathname;
      await page.goBack(); await page.waitForTimeout(2500);
      const back = new URL(page.url()).pathname;
      const t = await box.inputValue().catch(() => '(no box)'); const m = await mail.inputValue().catch(() => '(no box)');
      const ok = back === '/help' && t === 'The chart is blank on ETH' && m === 'qa@example.test';
      say('V1', w, ok, `went to ${left}, Back landed on ${back}; report="${t}" email="${m}"`);
      expect(ok, `V1 failed: Back landed on ${back}, report "${t}", email "${m}"`).toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });

  /* V4 Arena: tapping Arena in the menu while on Arena changes nothing and adds no Back step; ETH 1h opens after Markets and Back. */
  test(`V4 ${w}: Arena on ETH 1h, tap Arena in the menu, open Markets, Back: ETH 1h opens, no extra Back step`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'a', w, h);
    try {
      await go(page, 'a', '/arena?coin=eth&tf=1h'); await page.waitForTimeout(4000);
      await expect(page.locator('[data-arena-part="chart-controls"]').first()).toBeVisible({ timeout: 60_000 });
      const before = await page.evaluate(() => history.length);
      const arenaLink = page.locator('nav a[href^="/arena"]').first();
      if (await arenaLink.isVisible().catch(() => false)) await arenaLink.click(); else { await probe(page, `arena ${w}`); }
      await page.waitForTimeout(1500);
      const afterTap = await page.evaluate(() => history.length);
      const urlAfterTap = new URL(page.url());
      const stepAdded = afterTap - before;
      const mk = page.locator('nav a[href^="/markets"], a[href^="/markets"]').first();
      expect(await mk.isVisible().catch(() => false), 'no Markets link to open').toBe(true);
      await mk.click(); await page.waitForTimeout(2500);
      await page.goBack(); await page.waitForTimeout(4000);
      const u = new URL(page.url()); const coin = u.searchParams.get('coin'), tf = u.searchParams.get('tf');
      const ok = u.pathname.startsWith('/arena') && coin === 'eth' && tf === '1h' && stepAdded === 0;
      say('V4', w, ok, `tap added ${stepAdded} history step(s); after Markets and Back: ${u.pathname}${u.search}`);
      expect(stepAdded, 'tapping Arena while on Arena added a Back step').toBe(0);
      expect(`${coin}/${tf}`, `after Markets and Back the Arena opened on ${coin}/${tf}, not eth/1h (${urlAfterTap.search})`).toBe('eth/1h');
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* probes for the pages the other V cases need (selectors learned from the log, then the cases are added) */
for (const [path, who] of [['/upgrade', 'b'], ['/alerts', 'a'], ['/news', 'out'], ['/liq', 'out'], ['/learn', 'out'], ['/playbook', 'out'], ['/correlation', 'out'], ['/login', 'out'], ['/faq', 'out'], ['/settings', 'a']] as const) {
  test(`PROBE ${path} 390: what the page offers`, async ({ browser }) => {
    test.skip(who !== 'out' && !AUTH_READY, AUTH_SKIP_REASON);
    const { ctx, page } = await open(browser, who, 390, 844);
    try { await go(page, who, path); await probe(page, `${path} 390`); } finally { await ctx.close().catch(() => {}); }
  });
}
