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

for (const width of [390, 1280]) {
  test(`returns ${width}`, async ({ browser }) => {
    for (const q of ['status=succeeded&payment=pay_QAstandin1', 'status=failed', 'status=canceled', 'status=pending', 'purchase=whop', 'status=succeeded']) {
      const { ctx, page, boxes } = await open(browser, width);
      await go(page, `/upgrade?${q}`, 8_000);
      const said = (await page.locator('[role="status"]:visible, [role="alert"]:visible').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4);
      const first = (await mainText(page)).slice(0, 140);
      log('returns', width, `${q} -> path ${new URL(page.url()).pathname}${new URL(page.url()).search ? '?…' : ''} | said ${JSON.stringify(said)} | top "${first}" | buttons ${JSON.stringify((await actions(page)).slice(0, 7))}${boxes.length ? ` | BOX ${boxes}` : ''}`);
      await shot(page, 'returns', width);
      if (q.startsWith('status=succeeded&')) { await page.waitForTimeout(25_000); log('returns', width, `succeeded, 25 s later: ${JSON.stringify((await page.locator('[role="status"]:visible, [role="alert"]:visible').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 3))}`); }
      await ctx.close();
    }
  });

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
      if (step === 1) { await page.locator('#obw-acct-label ~ * button, [aria-labelledby="obw-acct-label"] button').first().click().catch(() => {}); }
      else await page.locator('.obw-root [role="group"] button, .obw-root .obw-row').first().click().catch(() => {});
      await page.waitForTimeout(600);
      if (step === 2) { await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9_000); const k = (await page.locator('.obw-root .k').first().innerText().catch(() => '?')).replace(/\s+/g, ' '); log('onboarding', width, `reload during step 2: now shows "${k}"`); await page.locator('.obw-root [role="group"] button, .obw-root .obw-row').first().click().catch(() => {}); await page.locator('[aria-labelledby="obw-acct-label"] button').first().click().catch(() => {}); }
      const forward = page.locator('.obw-root button:visible').filter({ hasText: /continue|next|finish|enter|start|done/i }).last();
      if (!(await forward.count()) || (await forward.isDisabled())) { log('onboarding', width, `step ${step}: cannot go forward (disabled or absent)`); break; }
      await forward.click(); await page.waitForTimeout(1_500);
    }
    const skip = page.locator('.obw-root button:visible').filter({ hasText: /skip/i });
    log('onboarding', width, `skip buttons now ${await skip.count()}${boxes.length ? ` | BOX ${boxes}` : ''}`);
    await ctx.close();
  });

  test(`cookies ${width}`, async ({ browser }) => {
    for (const choice of ['decline', 'accept'] as const) {
      const { ctx, page } = await open(browser, width, { consent: false });
      await go(page, '/dashboard');
      const bar = page.locator('.consent-bar:visible');
      log('cookies', width, `banner ${(await bar.count()) ? `"${(await bar.innerText()).replace(/\s+/g, ' ').slice(0, 160)}"` : 'NOT SHOWN'}`);
      if (!(await bar.count())) { await ctx.close(); continue; }
      await shot(page, 'cookies', width);
      await page.locator(`.consent-${choice}`).click(); await page.waitForTimeout(800);
      await go(page, '/markets', 4_000);
      log('cookies', width, `${choice}: banner back on the next page ${(await page.locator('.consent-bar:visible').count()) > 0}`);
      for (const path of ['/privacy', '/settings']) {
        await go(page, path, 5_000);
        const ctl = await page.locator('button:visible, [role="switch"]:visible, a:visible').evaluateAll((els) => els.map((e) => (e.textContent || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter((t) => /cookie|analytics|consent|tracking|session recording/i.test(t)).slice(0, 4));
        log('cookies', width, `change the choice later on ${path}${new URL(page.url()).pathname !== path ? ` (landed ${new URL(page.url()).pathname})` : ''}: ${ctl.length ? JSON.stringify(ctl) : 'no control'}`);
        await shot(page, 'cookies', width);
      }
      await ctx.close();
    }
  });

  test(`language ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    for (const path of ['/dashboard', '/arena', '/markets', '/news', '/briefing', '/alerts', '/journal', '/funding', '/upgrade', '/settings', '/learn', '/privacy', '/login', '/']) {
      await page.addInitScript(() => { try { if (!sessionStorage.getItem('qa-lang-reset')) { localStorage.removeItem('lhq_lang_v1'); } } catch { /* private */ } });
      await go(page, path, 5_000);
      const landed = new URL(page.url()).pathname;
      let control = page.locator('[aria-label="Change language"]:visible').first(); let via = 'header';
      if (!(await control.count())) { const menu = page.locator('[aria-label="Open navigation menu"]:visible, [aria-label="Account menu"]:visible').first(); if (await menu.count()) { await menu.click().catch(() => {}); await page.waitForTimeout(800); control = page.locator('[aria-label="Change language"]:visible, select:visible').first(); via = 'menu'; } }
      if (!(await control.count())) { log('language', width, `${path}: no language control reachable`); await shot(page, 'language', width); continue; }
      try {
        await control.click(); await page.waitForTimeout(500);
        await page.getByRole('option', { name: /한국어/ }).or(page.getByRole('menuitem', { name: /한국어/ })).or(page.getByRole('button', { name: /한국어/ })).or(page.getByRole('link', { name: /한국어/ })).or(page.getByText('한국어', { exact: true })).first().click();
        await page.waitForTimeout(3_500);
        const t = await mainText(page); const hangul = (t.match(/[가-힣]/g) ?? []).length;
        log('language', width, `${path}${landed !== path ? ` (landed ${landed})` : ''} via ${via}: now at ${new URL(page.url()).pathname}, Korean letters ${hangul}`);
        await page.evaluate(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
      } catch (e) { log('language', width, `${path} via ${via}: could not switch (${(e as Error).message.replace(/\s+/g, ' ').slice(0, 100)})`); await shot(page, 'language', width); }
    }
    await ctx.close();
  });

  test(`offline ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, { sw: 'allow' });
    await go(page, '/offline', 4_000);
    log('offline', width, `/offline: "${(await mainText(page)).slice(0, 140)}" actions ${JSON.stringify(await actions(page))}`);
    await shot(page, 'offline', width);
    await go(page, '/dashboard', 9_000);
    await ctx.setOffline(true); await page.waitForTimeout(6_000);
    const banner = (await page.locator('[role="status"]:visible, [role="alert"]:visible').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4);
    log('offline', width, `connection lost on the dashboard: says ${JSON.stringify(banner)}`);
    await shot(page, 'offline', width);
    const link = page.locator('a[href="/markets"]:visible').first();
    if (await link.count()) { await link.click().catch(() => {}); await page.waitForTimeout(8_000); log('offline', width, `then pressing Markets: path ${new URL(page.url()).pathname} "${(await mainText(page).catch(() => '(browser error page)')).slice(0, 140)}"`); await shot(page, 'offline', width); }
    await ctx.setOffline(false); await page.waitForTimeout(15_000);
    log('offline', width, `connection back, 15 s, nothing pressed: path ${new URL(page.url()).pathname} "${(await mainText(page).catch(() => '(browser error page)')).slice(0, 120)}"`);
    await ctx.close();
  });

  test(`not found ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    for (const path of ['/no-such-page-qa', '/ko/no-such-page-qa', '/learn/no-such-term-qa']) {
      await go(page, path, 4_000);
      log('notfound', width, `${path}: "${(await mainText(page)).slice(0, 130)}" actions ${JSON.stringify((await actions(page, 'body')).slice(0, 8))}`);
      await shot(page, 'notfound', width);
    }
    await ctx.close();
  });
}
