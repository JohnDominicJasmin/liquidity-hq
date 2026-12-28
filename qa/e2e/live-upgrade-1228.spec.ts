/* THE LIVE /upgrade, SIGNED OUT (PM, 28 Dec, after v2026.12.28 went live). A runner browser against the deployed site; nothing is bought, nothing is typed into a checkout, no account. Prints "[LIVEUP] ..." lines; pictures attached.
 *   U1  /upgrade at 390 and 1280, dark and light, English: both plans picked in turn, the price on the plan and on the buy button, then the buy button pressed: what opens (the same page, a sheet, the sign-in page or a checkout address), its picture and the price text on it
 *   U2  the same page in ko, zh, ru and ar: the prices only (plan price, buy button), 390 and 1280, dark
 * Every host but the app's own and Whop's is refused, so no tracker or font host sees the run. Dispatch: local-db-e2e.yml with -f base_url=https://liquidity-hq.com -f spec=live-upgrade-1228 */
import { test, expect, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[LIVEUP] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });

const OLD = /\$\s?(49|490|20)(?![\d,.])|(?<![\d,.])(49|490|20)\s?\$/;
const INIT = ([lang, theme]: [string, string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); localStorage.setItem('theme', theme); } catch { /* private */ } };

async function ctxFor(browser: import('@playwright/test').Browser, w: number, h: number, lang: string, theme: 'dark' | 'light') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, baseURL: BASE, colorScheme: theme, ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(INIT, [lang, theme] as [string, string]);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === 'liquidity-hq.com' || /(^|\.)whop\.com$/.test(u.hostname) || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue(); return route.abort(); });
  return ctx;
}
const txt = async (page: Page, sel: string) => ((await page.locator(sel).first().textContent({ timeout: 5_000 }).catch(() => null)) ?? '').replace(/\s+/g, ' ').trim();
async function plans(page: Page, tag: string, w: number, shoot: boolean, press: boolean, lang: string, theme: string) {
  await page.goto('/upgrade', { waitUntil: 'load', timeout: 60_000 });
  await page.locator('[data-testid="upgrade-buy"]').waitFor({ state: 'visible', timeout: 30_000 });
  await expect(page.locator('[data-testid="upgrade-buy"]'), 'the buy button is ready').toBeEnabled({ timeout: 30_000 }).catch(() => say(`${tag}: the buy button stayed disabled for 30 s`));
  await page.waitForTimeout(1_500);
  const out: string[] = [];
  for (const p of ['monthly', 'annual'] as const) {
    await page.locator(`[data-testid="upgrade-plan-${p}"]`).click({ timeout: 10_000 }).catch(() => say(`${tag} ${p}: the plan could not be picked`));
    await page.waitForTimeout(600);
    const planTxt = await txt(page, `[data-testid="upgrade-plan-${p}"] .uo-amt`); const buy = await txt(page, '[data-testid="upgrade-buy"]');
    const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    const oldHit = body.match(OLD);
    say(`${tag} ${p}: plan price "${planTxt}", buy button "${buy}", old price on the page: ${oldHit ? oldHit[0] : 'none'}; sideways scroll: ${await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)}`);
    out.push(`${p}: ${planTxt} / ${buy}`);
    if (oldHit) say(`RED ${tag} ${p}: an old price on the page: "${oldHit[0]}"`);
    if (shoot) { const f = `up-${lang}-${w}-${theme}-${p}.png`; await page.screenshot({ path: test.info().outputPath(f) }); await test.info().attach(f, { path: test.info().outputPath(f), contentType: 'image/png' }); }
    if (press) {
      const before = page.url();
      await page.locator('[data-testid="upgrade-buy"]').click({ timeout: 10_000 }).catch((e) => say(`${tag} ${p}: the buy button could not be pressed: ${String(e).slice(0, 90)}`));
      await page.waitForTimeout(5_000);
      const now = new URL(page.url()); const panel = await txt(page, '[data-testid="checkout-method-panel"]');
      const frames = page.frames().map((f) => { try { const u = new URL(f.url()); return u.hostname + u.pathname; } catch { return ''; } }).filter((x) => x && !/^liquidity-hq\.com\/upgrade$/.test(x) && x !== 'about:blank');
      say(`${tag} ${p}: pressed. address now ${now.pathname}${now.search ? ' (with a query)' : ''}${page.url() === before ? ' (unchanged)' : ''}; sheet: ${panel ? `"${panel.slice(0, 220)}"` : 'none'}; frames: ${JSON.stringify(frames)}`);
      const oh = ((await page.locator('body').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').match(OLD); if (oh) say(`RED ${tag} ${p}: an old price after pressing: "${oh[0]}"`);
      const f = `up-${lang}-${w}-${theme}-${p}-opened.png`; await page.screenshot({ path: test.info().outputPath(f) }); await test.info().attach(f, { path: test.info().outputPath(f), contentType: 'image/png' });
      if (page.url() !== before) await page.goto('/upgrade', { waitUntil: 'load', timeout: 60_000 }).catch(() => undefined);
      else { await page.keyboard.press('Escape').catch(() => undefined); await page.locator('[data-testid="checkout-method-close"]').click({ timeout: 2_000 }).catch(() => undefined); }
      await page.waitForTimeout(800);
    }
  }
  return out;
}

test('U1: /upgrade signed out, English, 390 and 1280, dark and light: both plans, the buy button pressed', async ({ browser }) => {
  for (const [w, h] of [[390, 844], [1280, 900]] as const) for (const theme of ['dark', 'light'] as const) {
    const ctx = await ctxFor(browser, w, h, 'en', theme); const page = await ctx.newPage();
    try { await plans(page, `U1 en ${w} ${theme}`, w, true, true, 'en', theme); } finally { await ctx.close().catch(() => undefined); }
  }
});

test('U2: /upgrade in ko, zh, ru, ar: the prices only', async ({ browser }) => {
  for (const lang of ['ko', 'zh', 'ru', 'ar'] as const) for (const [w, h] of [[390, 844], [1280, 900]] as const) {
    const ctx = await ctxFor(browser, w, h, lang, 'dark'); const page = await ctx.newPage();
    try { await plans(page, `U2 ${lang} ${w} dark`, w, true, false, lang, 'dark'); } finally { await ctx.close().catch(() => undefined); }
  }
});
