/* #3002 (QA), runner build, DEV-project fixtures A and B in ONE browser. Server writes are answered by the test (the token refresh is let through, the sign-out call is not, so no other
 * session of the fixtures is ended); the AI answer is a stand-in, nothing is billed. Prints [ACC] lines. */
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

test.describe.configure({ timeout: 600_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const NAMES = ['lhq_theses', 'lhq_trading_rules', 'grok-chat-history-v1'];

async function sessionOf(browser: Browser, who: 'a' | 'b'): Promise<[string, string]> {
  const ctx = await signedInContext(browser, who); const page = await ctx.newPage();
  await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 150_000 });
  const s = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x))!; return [k, localStorage.getItem(k)!] as [string, string]; });
  await ctx.close(); return s;
}
async function world(browser: Browser): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (m === 'POST' && u.pathname === '/api/grok-chat') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: 'QA-MARK reply' }) });
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? route.fulfill({ status: 503, body: '{}' }) : route.fallback();
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(20_000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 100)));
  return { ctx, page, errors };
}
const go = async (page: Page, path: string) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(6_000); };
const signInAs = async (page: Page, s: [string, string]) => { await go(page, '/about'); await page.evaluate(([k, v]) => localStorage.setItem(k, v), s); await go(page, '/journal'); };
const signOut = async (page: Page) => { await go(page, '/settings'); await page.getByRole('button', { name: /^sign out$/i }).first().click(); await page.waitForTimeout(4_000); };
const keys = (page: Page) => page.evaluate((names) => Object.keys(localStorage).filter((k) => names.some((n) => k === n || k.startsWith(`${n}:`))).sort()
  .map((k) => `${k.replace(/:[0-9a-f-]{36}$/, (m) => `:${m.slice(1, 5)}`)}=${(localStorage.getItem(k) ?? '').includes('QA-MARK') ? 'MARK' : 'other'}`), NAMES);

async function onScreen(page: Page, label: string) {
  await go(page, '/journal');
  await page.locator('button.tj-tab').filter({ hasText: EN.TRADE_JOURNAL_TAB_RULES }).first().click(); await page.waitForTimeout(800);
  const rule = (await page.getByText('QA-MARK rule').count()) > 0;
  await page.locator('button.tj-tab').filter({ hasText: EN.TRADE_JOURNAL_TAB_THESIS }).first().click(); await page.waitForTimeout(800);
  const thesis = (await page.getByText('QA-MARK thesis').count()) > 0;
  await page.locator('[data-testid="grok-launcher"]').first().click(); await page.waitForTimeout(1_200);
  await page.locator('[data-testid="grok-panel"]').getByRole('button', { name: EN.CHAT_HISTORY, exact: true }).first().click().catch((e: Error) => console.log(`[ACC] history button: ${e.message.slice(0, 90)}`)); await page.waitForTimeout(1_200);
  const chat = (await page.locator('[data-testid="grok-panel"]').getByText('QA-MARK', { exact: false }).count()) > 0;
  console.log(`[ACC] ${label}: rule ${rule}, thesis ${thesis}, chat in history ${chat} | storage ${JSON.stringify(await keys(page))}`);
  return { rule, thesis, chat };
}

test('A writes, B sees none, A gets them back (one browser)', async ({ browser }) => {
  const a = await sessionOf(browser, 'a'); const b = await sessionOf(browser, 'b');
  const { ctx, page, errors } = await world(browser);
  await signInAs(page, a);
  await page.locator('button.tj-tab').filter({ hasText: EN.TRADE_JOURNAL_TAB_RULES }).first().click();
  await page.getByRole('button', { name: new RegExp(EN.TRADE_JOURNAL_RULES_CUSTOM_RULE_BUTTON, 'i') }).first().click(); await page.waitForTimeout(500);
  await page.getByPlaceholder(EN.TRADE_JOURNAL_RULES_NAME_PLACEHOLDER).fill('QA-MARK rule');
  await page.locator('select:has(option[value="direction"])').first().selectOption('direction');
  await page.locator('select:has(option[value="LONG"])').first().selectOption('LONG');
  await page.getByRole('button', { name: EN.TRADE_JOURNAL_RULES_ADD_RULE_BUTTON }).first().click(); await page.waitForTimeout(800);
  await page.locator('button.tj-tab').filter({ hasText: EN.TRADE_JOURNAL_TAB_THESIS }).first().click();
  await page.getByRole('button', { name: EN.TRADE_JOURNAL_THESIS_NEW_BUTTON }).first().click(); await page.waitForTimeout(500);
  await page.getByPlaceholder(EN.TRADE_JOURNAL_THESIS_TICKER_PLACEHOLDER).fill('BTC');
  await page.getByPlaceholder(EN.TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER).fill('QA-MARK thesis');
  await page.getByPlaceholder(EN.TRADE_JOURNAL_THESIS_ASSUMPTION_PLACEHOLDER.replace('{n}', '1')).fill('QA assumption');
  await page.getByRole('button', { name: EN.TRADE_JOURNAL_THESIS_SAVE_BUTTON }).first().click(); await page.waitForTimeout(800);
  await page.locator('[data-testid="grok-launcher"]').first().click(); await page.waitForTimeout(1_000);
  await page.locator('textarea.gchat-input').fill('QA-MARK question'); await page.locator('textarea.gchat-input').press('Enter'); await page.waitForTimeout(3_000);
  const own = await onScreen(page, 'A, just written');
  expect.soft(own).toEqual({ rule: true, thesis: true, chat: true });

  await signOut(page); console.log(`[ACC] after A signs out: storage ${JSON.stringify(await keys(page))}`);
  await signInAs(page, b);
  const other = await onScreen(page, 'B, same browser');
  expect.soft(other, 'B sees something of A').toEqual({ rule: false, thesis: false, chat: false });
  await signOut(page);
  await signInAs(page, a);
  const back = await onScreen(page, 'A, signed in again');
  expect.soft(back).toEqual({ rule: true, thesis: true, chat: true });
  console.log(`[ACC] page errors ${JSON.stringify(errors.slice(0, 3))}`); expect.soft(errors).toEqual([]);
  await ctx.close();
});

test('old copies with no account name go to the first account that signs in', async ({ browser }) => {
  const a = await sessionOf(browser, 'a'); const b = await sessionOf(browser, 'b');
  const { ctx, page, errors } = await world(browser);
  await go(page, '/about');
  await page.evaluate(() => {
    localStorage.setItem('lhq_theses', JSON.stringify([{ id: 'qa1', symbol: 'BTC', direction: 'LONG', entryDate: '2026-12-01', thesisText: 'QA-MARK thesis', assumptions: ['x'], status: 'active', createdAt: '2026-12-01T00:00:00Z' }]));
    localStorage.setItem('lhq_trading_rules', JSON.stringify([{ id: 'qa1', name: 'QA-MARK rule', field: 'leverage', operator: 'lte', value: '5', enabled: true }]));
    localStorage.setItem('grok-chat-history-v1', JSON.stringify([{ id: 'qa1', title: 'QA-MARK chat', preview: 'QA-MARK chat', coin: 'btc', ts: Date.now(), messages: [{ role: 'user', content: 'QA-MARK chat', ts: '10:00' }] }]));
  });
  await signInAs(page, a);
  const first = await onScreen(page, 'old data, A signs in first');
  expect.soft(first).toEqual({ rule: true, thesis: true, chat: true });
  const stored = await keys(page);
  expect.soft(stored.filter((k) => !k.includes(':')), 'an old name is left').toEqual([]);
  expect.soft(stored.filter((k) => k.endsWith('=MARK')).length, 'all three moved').toBe(3);
  await signOut(page); await signInAs(page, b);
  const second = await onScreen(page, 'old data, B signs in second');
  expect.soft(second).toEqual({ rule: false, thesis: false, chat: false });
  console.log(`[ACC] page errors ${JSON.stringify(errors.slice(0, 3))}`); expect.soft(errors).toEqual([]);
  await ctx.close();
});
