/* #2941 (QA), on this ref's runner build: pressing on into the app from /ko, /zh, /ru keeps the language; opening alone changes nothing; a stored choice is never replaced.
 * Signed out; writes answered by the test. */
import { test, expect, type Browser } from '@playwright/test';

test.describe.configure({ timeout: 600_000, retries: 0 });
const OWN = { ko: /[가-힣]/, zh: /[一-鿿]/, ru: /[Ѐ-ӿ]/ } as const;

async function open(browser: Browser, stored?: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript((l) => { try { if (l && !sessionStorage.getItem('qa-set')) { localStorage.setItem('lhq_lang_v1', l); sessionStorage.setItem('qa-set', '1'); } localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, stored ?? '');
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  return { ctx, page: await ctx.newPage() };
}
type Page = Awaited<ReturnType<typeof open>>['page'];
const home = async (page: Page, path: string) => { await page.goto(path, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(3_000); };
const press = async (page: Page, target: string) => { const link = page.locator(`a[href^="${target}"]:visible`).first(); await link.click({ timeout: 30_000 }); await page.waitForURL(`**${target}**`, { timeout: 90_000 }); await page.waitForTimeout(8_000); };
const state = (page: Page) => page.evaluate(() => ({ text: ((document.querySelector('main') as HTMLElement | null) ?? document.body).innerText.replace(/\s+/g, ' ').slice(0, 120), stored: localStorage.getItem('lhq_lang_v1') }));

test('1. pressing on from a translated home keeps the language', async ({ browser }) => {
  for (const lang of ['ko', 'zh', 'ru'] as const) for (const target of ['/login', '/learn']) {
    const { ctx, page } = await open(browser);
    await home(page, `/${lang}`); await press(page, target);
    const s = await state(page);
    console.log(`[H] /${lang} to ${target}: in ${lang} ${OWN[lang].test(s.text)}, stored ${s.stored}`);
    expect.soft(OWN[lang].test(s.text), `/${lang} to ${target}`).toBe(true); expect.soft(s.stored).toBe(lang);
    await ctx.close();
  }
});

test('2. opening /ko and then typing an address changes nothing', async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await home(page, '/ko'); await page.goto('/learn', { waitUntil: 'load' }); await page.waitForTimeout(6_000);
  const s = await state(page); console.log(`[H] opened /ko, typed /learn: Korean ${OWN.ko.test(s.text)}, stored ${s.stored}`);
  expect.soft(OWN.ko.test(s.text)).toBe(false); expect.soft(s.stored).toBeNull();
  await ctx.close();
});

test('3. a stored English choice is kept', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'en');
  await home(page, '/ko'); await press(page, '/login');
  const s = await state(page); console.log(`[H] stored en, /ko to /login: Korean ${OWN.ko.test(s.text)}, stored ${s.stored}`);
  expect.soft(OWN.ko.test(s.text)).toBe(false); expect.soft(s.stored).toBe('en');
  await ctx.close();
});

test('4. pressing a link on the English home stores nothing', async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await home(page, '/'); await press(page, '/login');
  const s = await state(page); console.log(`[H] / to /login: stored ${s.stored}`);
  expect.soft(s.stored).toBeNull();
  await ctx.close();
});

test('5. /ko, then the Chinese home, then press on: Chinese', async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await home(page, '/ko'); await home(page, '/zh'); await press(page, '/login');
  const s = await state(page); console.log(`[H] /ko then /zh to /login: Chinese ${OWN.zh.test(s.text)}, stored ${s.stored}`);
  expect.soft(s.stored).toBe('zh'); expect.soft(OWN.zh.test(s.text)).toBe(true);
  await ctx.close();
});
