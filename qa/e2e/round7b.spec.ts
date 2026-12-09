/* Round 7, live half (QA): checkout return pages, onboarding wizard, cookie banner, language switcher, offline, not-found. On the base_url site (staging), signed out and as DEV fixture B
 * (free), 390 and 1280. Every write is answered by the test; nothing is bought; Whop is not contacted. Prints [R7] lines. */
import { test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

const MODE = 'free' as 'out' | 'free';
const BASE = process.env.E2E_BASE_URL ?? '';
test.skip(!BASE, 'dispatch-only: -f base_url=<staging site>');
test.skip(MODE === 'free' && !AUTH_READY, 'no fixtures');
test.describe.configure({ timeout: 600_000, retries: 0 });

async function open(browser: Browser, width: number, o: { consent?: boolean; sw?: 'allow' | 'block'; onboarding?: boolean } = {}) {
  const vp = { width, height: width < 500 ? 844 : 900 };
  const ctx: BrowserContext = MODE === 'free'
    ? await signedInContext(browser, 'b', { viewport: vp })
    : await browser.newContext({ viewport: vp, serviceWorkers: o.sw ?? 'block', httpCredentials: { username: 'team', password: process.env.SITE_GATE_PASSWORD ?? '', origin: BASE, send: 'always' } });
  if (o.consent !== false) await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.route(/whop\.com/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (o.onboarding && m === 'GET' && /user_onboarding$/.test(u.pathname)) {
      const row = { profile_complete: false, tour_seen: false };
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify((route.request().headers().accept ?? '').includes('vnd.pgrst.object') ? row : [row]) });
    }
    if (u.pathname.endsWith('/auth/v1/token') || ['GET', 'HEAD', 'OPTIONS'].includes(m)) return route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(10_000); await installPaidAiFence(page);
  const boxes: string[] = []; page.on('dialog', (d) => { boxes.push(d.message().slice(0, 80)); void d.dismiss(); });
  return { ctx, page, boxes };
}
const go = async (page: Page, path: string, wait = 6_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 120_000 }); await page.waitForTimeout(wait); };
const mainText = (page: Page) => page.evaluate(() => ((document.querySelector('main') ?? document.body) as HTMLElement).innerText.replace(/\s+/g, ' '));
const actions = (page: Page, scope = 'main') => page.locator(`${scope} a:visible, ${scope} button:visible`).evaluateAll((els) => Array.from(new Set(els.map((e) => (e.textContent || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean))).slice(0, 14));
const log = (area: string, width: number, what: string) => console.log(`[R7] ${MODE} ${width} ${area} | ${what}`);
let shotN = 0;
const shot = (page: Page, area: string, width: number) => page.screenshot({ path: `qa/.shots/r7-${MODE}-${width}-${area}-${++shotN}.png` }).catch(() => {});

const pickCountryAndAccount = async (page: Page) => {
  const trigger = page.locator('.obw-root').getByText(/Select your country/i).first();
  if (await trigger.count()) { await trigger.click(); await page.waitForTimeout(500); await page.locator('.obw-menu-list > *').first().click(); await page.waitForTimeout(400); }
  await page.locator('.obw-root').getByText('$5k - $25k').first().click().catch(() => {});
};
for (const width of [390, 1280]) {
  test(`onboarding ${width}`, async ({ browser }) => {
    if (MODE !== 'free') return;
    const { ctx, page, boxes } = await open(browser, width, { onboarding: true });
    await go(page, '/dashboard', 9_000);
    for (let step = 1; step <= 6; step++) {
      if (!(await page.locator('.obw-root').count())) { log('onboarding', width, `after step ${step - 1}: wizard gone, path ${new URL(page.url()).pathname}`); break; }
      const heading = (await page.locator('.obw-root h1, .obw-root h2, .obw-root .obw-title').first().innerText().catch(() => '?')).replace(/\s+/g, ' ');
      const all = await actions(page, '.obw-root');
      const buttons = page.locator('.obw-root button:visible');
      const next = buttons.filter({ hasText: /continue|next|finish|enter|start|done/i }).last();
      const disabledBefore = (await next.count()) ? await next.isDisabled() : null;
      log('onboarding', width, `step ${step} "${heading.slice(0, 60)}" actions ${JSON.stringify(all)} | forward disabled before choosing ${disabledBefore}`);
      await shot(page, 'onboarding', width);
      if (step === 1) await pickCountryAndAccount(page);
      else await page.locator('.obw-root [role="group"] button, .obw-root .obw-row').first().click().catch(() => {});
      await page.waitForTimeout(600);
      if (step === 2) { await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9_000); const k = (await page.locator('.obw-root .k').first().innerText().catch(() => '?')).replace(/\s+/g, ' '); log('onboarding', width, `reload during step 2: now shows "${k}"`); await page.locator('.obw-root [role="group"] button, .obw-root .obw-row').first().click().catch(() => {}); await pickCountryAndAccount(page).catch(() => {}); }
      const forward = page.locator('.obw-root button:visible').filter({ hasText: /continue|next|finish|enter|start|done/i }).last();
      if (!(await forward.count()) || (await forward.isDisabled())) { log('onboarding', width, `step ${step}: cannot go forward (disabled or absent)`); break; }
      await forward.click(); await page.waitForTimeout(1_500);
    }
    const skip = page.locator('.obw-root button:visible').filter({ hasText: /skip/i });
    log('onboarding', width, `skip buttons now ${await skip.count()}${boxes.length ? ` | BOX ${boxes}` : ''}`);
    await ctx.close();
  });

  test(`phone language ${width}`, async ({ browser }) => {
    if (width !== 390) return;
    const { ctx, page } = await open(browser, width);
    for (const path of ['/dashboard', '/markets', '/briefing', '/journal']) {
      await go(page, path, 5_000);
      const more = page.locator('button.tnav-mmore:visible').first();
      if (!(await more.count())) { log('phone-language', width, `${path}: no More button`); continue; }
      await more.click(); await page.waitForTimeout(1_200);
      const inDrawer = await page.locator('button:visible, a:visible, select:visible').evaluateAll((els) => els.map((e) => (e.textContent || e.getAttribute('aria-label') || '').replace(/s+/g, ' ').trim()).filter((t) => /language|언어|한국어|English|中文|Русский|Settings/i.test(t)).slice(0, 8));
      log('phone-language', width, `${path} More drawer offers: ${JSON.stringify(inDrawer)}`); await shot(page, 'phone-language', width);
    }
    await go(page, '/settings', 6_000);
    const ko = page.getByRole('button', { name: /한국어/ }).or(page.getByText('한국어', { exact: true })).first();
    if (await ko.count()) { await ko.scrollIntoViewIfNeeded(); await ko.click(); await page.waitForTimeout(3_500); log('phone-language', width, `/settings choose Korean: Korean letters ${((await mainText(page)).match(/[가-힣]/g) ?? []).length}`); }
    else log('phone-language', width, '/settings: no Korean choice');
    await ctx.close();
  });
}
