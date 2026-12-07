/* #2916 / #2919 (QA): the wording is sent in two files. No page may show a key name; the legal, help and about pages carry their text with scripts off. Runner build only,
 * signed out; every write is answered by the test. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 400_000, retries: 0 });
const KEYS = () => (document.body.innerText.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){1,}\b/g) ?? []).slice(0, 6);

async function open(browser: Browser, javaScriptEnabled: boolean) {
  const ctx = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' });
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  if (javaScriptEnabled) await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
const read = async (page: Page) => ({ keys: await page.evaluate(KEYS), chars: await page.evaluate(() => document.body.innerText.length) });

test('scripts off: the legal, help and about pages carry their text', async ({ browser }) => {
  for (const path of ['/terms', '/privacy', '/about', '/help', '/faq', '/learn', '/changelog', '/contact']) {
    const { ctx, page } = await open(browser, false);
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 });
    const got = await read(page); console.log(`[LB] noscript ${path}: ${got.chars} characters, key names ${JSON.stringify(got.keys)}`);
    expect.soft(got.keys, `${path} shows key names with scripts off`).toEqual([]);
    expect.soft(got.chars, `${path} has no text with scripts off`).toBeGreaterThan(path === '/contact' ? 100 : 600); /* the contact page is short on production too */
    await ctx.close();
  }
});

test('first visit with scripts on: no key names', async ({ browser }) => {
  for (const path of ['/', '/login', '/dashboard', '/news', '/markets', '/liq', '/scanner', '/calc', '/about', '/terms', '/privacy', '/help']) {
    const { ctx, page } = await open(browser, true);
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(7_000);
    const got = await read(page); console.log(`[LB] ${path}: ${got.chars} characters, key names ${JSON.stringify(got.keys)}`);
    expect.soft(got.keys, `${path} shows key names`).toEqual([]);
    expect.soft(got.chars, `${path} is empty`).toBeGreaterThan(200);
    await ctx.close();
  }
});

test('from the landing to terms and about by the footer links: no key names', async ({ browser }) => {
  for (const path of ['/terms', '/about']) {
    const { ctx, page } = await open(browser, true);
    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(5_000);
    const links = page.locator(`a[href="${path}"]:visible`); console.log(`[LB] visible links to ${path} on the landing: ${await links.count()}`);
    await links.last().click({ timeout: 30_000 });
    await page.waitForURL(`**${path}`, { timeout: 60_000 }); await page.waitForTimeout(5_000);
    const got = await read(page); console.log(`[LB] footer link to ${path}: ${got.chars} characters, key names ${JSON.stringify(got.keys)}`);
    expect.soft(got.keys, `${path} reached by link shows key names`).toEqual([]);
    expect.soft(got.chars).toBeGreaterThan(600);
    await ctx.close();
  }
});
