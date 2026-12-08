/* Third batch (QA): behaviour of #2988, #3004, #3005, #3012, #3015, each on its own head (runner build). DEV fixtures A and B; server writes are answered by the test, AI answers are
 * stand-ins, nothing is billed, the sign-out call never reaches the server. Prints [B3] lines. */
import { readFileSync } from 'node:fs';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

const ONLY: string = '3012';
test.describe.configure({ timeout: 420_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
type Stub = (path: string, method: string) => { status: number; body: unknown; headers?: Record<string, string> } | null;

async function sessionOf(browser: Browser, who: 'a' | 'b'): Promise<[string, string]> {
  const ctx = await signedInContext(browser, who); const page = await ctx.newPage();
  await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 150_000 });
  const s = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x))!; return [k, localStorage.getItem(k)!] as [string, string]; });
  await ctx.close(); return s;
}
async function world(browser: Browser, stub: Stub = () => null) {
  const a = await sessionOf(browser, 'a');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    const s = stub(u.pathname, m);
    if (s) return route.fulfill({ status: s.status, contentType: 'application/json', headers: s.headers ?? {}, body: JSON.stringify(s.body) });
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? route.fulfill({ status: 503, body: '{}' }) : route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(20_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 100)));
  await go(page, '/about'); await page.evaluate(([k, v]) => localStorage.setItem(k, v), a);
  return { ctx, page, errors };
}
const go = async (page: Page, path: string) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(6_000); };
const tab = (page: Page, key: string) => page.locator('button.tj-tab').filter({ hasText: EN[key].replace(/\s*\(.*$/, '') }).first();
const signOut = async (page: Page) => { await go(page, '/settings'); await page.getByRole('button', { name: /^sign out$/i }).first().click(); await page.waitForTimeout(4_000); };
const signInAs = async (browser: Browser, page: Page, who: 'a' | 'b') => { const s = await sessionOf(browser, who); await go(page, '/about'); await page.evaluate(([k, v]) => localStorage.setItem(k, v), s); };

type Field = { name: string; open: (p: Page) => Promise<void>; box: (p: Page) => ReturnType<Page['locator']>; value: string };
async function drafts(browser: Browser, pr: string, fields: Field[]) {
  const { ctx, page, errors } = await world(browser);
  const read = async (f: Field) => { await go(page, f.name.startsWith('hypothesis') ? '/research' : f.name.startsWith('price') ? '/alerts' : f.name.startsWith('chat') ? '/learn' : '/journal'); await f.open(page).catch(() => {}); return f.box(page).inputValue({ timeout: 8_000 }).catch(() => '(not shown)'); };
  for (const f of fields) {
    await go(page, f.name.startsWith('hypothesis') ? '/research' : f.name.startsWith('price') ? '/alerts' : f.name.startsWith('chat') ? '/learn' : '/journal');
    await f.open(page); await f.box(page).fill(f.value); await page.waitForTimeout(1_000); await go(page, '/about');
    const back = await read(f);
    console.log(`[B3] ${pr} ${f.name}: after leaving and a reload ${back === f.value ? 'KEPT' : `LOST (${back.slice(0, 30)})`}`); expect.soft(back, f.name).toBe(f.value);
  }
  await signOut(page); await signInAs(browser, page, 'b');
  for (const f of fields) { const seen = await read(f); console.log(`[B3] ${pr} ${f.name}: account B after A signed out sees ${seen === f.value ? 'A\'S TEXT' : 'nothing of A'}`); expect.soft(seen, `B ${f.name}`).not.toBe(f.value); }
  await signOut(page); await signInAs(browser, page, 'a');
  for (const f of fields) { const again = await read(f); console.log(`[B3] ${pr} ${f.name}: A again after a deliberate sign-out ${again === f.value ? 'still has it' : 'cleared'}`); }
  console.log(`[B3] ${pr} page errors ${JSON.stringify(errors.slice(0, 3))}`); expect.soft(errors).toEqual([]);
  await ctx.close();
}

if (ONLY === '3012') test('3012 unsent forms', async ({ browser }) => {
  await drafts(browser, '3012', [
    { name: 'trade stop price', open: async () => {}, box: (p) => p.locator('input[type="number"]').nth(1), value: '12345' },
    { name: 'thesis text', open: async (p) => { await tab(p, 'TRADE_JOURNAL_TAB_THESIS').click(); const box = p.getByPlaceholder(EN.TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER); if (!(await box.count())) await p.getByRole('button', { name: EN.TRADE_JOURNAL_THESIS_NEW_BUTTON }).first().click(); }, box: (p) => p.getByPlaceholder(EN.TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER), value: 'QA unsent thesis' },
    { name: 'hypothesis title', open: async (p) => { const box = p.getByPlaceholder(EN.HYPOTHESIS_TRACKER_TITLE_PLACEHOLDER ?? /title/i); if (!(await box.count())) await p.getByRole('button', { name: /New Hypothesis/i }).first().click(); }, box: (p) => p.getByPlaceholder(EN.HYPOTHESIS_TRACKER_TITLE_PLACEHOLDER ?? /title/i).first(), value: 'QA unsent hypothesis' },
  ]);
});
if (ONLY === '3015') test('3015 unsent rule, alert, question', async ({ browser }) => {
  await drafts(browser, '3015', [
    { name: 'rule name', open: async (p) => { await tab(p, 'TRADE_JOURNAL_TAB_RULES').click(); const box = p.getByPlaceholder(EN.TRADE_JOURNAL_RULES_NAME_PLACEHOLDER); if (!(await box.count())) await p.getByRole('button', { name: new RegExp(EN.TRADE_JOURNAL_RULES_CUSTOM_RULE_BUTTON, 'i') }).first().click(); }, box: (p) => p.getByPlaceholder(EN.TRADE_JOURNAL_RULES_NAME_PLACEHOLDER), value: 'QA unsent rule' },
    { name: 'price alert', open: async () => {}, box: (p) => p.locator('input[type="number"]').first(), value: '12345' },
    { name: 'chat question', open: async (p) => { await p.locator('[data-testid="grok-launcher"]').first().click(); }, box: (p) => p.locator('textarea.gchat-input'), value: 'QA unsent question' },
  ]);
});
if (ONLY === '3005') test('3005 prompt and answer kept for the session', async ({ browser }) => {
  const { ctx, page, errors } = await world(browser, (path, m) => (m === 'POST' && path === '/api/strategy-research' ? { status: 200, body: { analysis: 'THEORETICAL_EDGE:\nQA-ANSWER kept' } } : null));
  await go(page, '/backtest'); const prompt = page.locator('textarea').first(); await prompt.fill('QA-PROMPT buy dips when RSI is under thirty'); await page.getByRole('button', { name: /analy[sz]e|research|run/i }).first().click(); await page.waitForTimeout(3_000);
  const had = await page.getByText('QA-ANSWER', { exact: false }).count();
  await go(page, '/about'); await go(page, '/backtest');
  const p2 = await page.locator('textarea').first().inputValue(); const a2 = await page.getByText('QA-ANSWER', { exact: false }).count();
  console.log(`[B3] 3005 answer shown ${had > 0}; after leaving: prompt ${p2.startsWith('QA-PROMPT') ? 'KEPT' : 'LOST'}, answer ${a2 ? 'KEPT' : 'LOST'}`); expect.soft(p2).toContain('QA-PROMPT'); expect.soft(a2).toBeGreaterThan(0);
  await signOut(page); await signInAs(browser, page, 'b'); await go(page, '/backtest');
  const pb = await page.locator('textarea').first().inputValue().catch(() => ''); const ab = await page.getByText('QA-ANSWER', { exact: false }).count();
  console.log(`[B3] 3005 account B, same tab: sees A's prompt ${pb.startsWith('QA-PROMPT')}, A's answer ${ab > 0}`); expect.soft(pb).not.toContain('QA-PROMPT'); expect.soft(ab).toBe(0);
  console.log(`[B3] 3005 page errors ${JSON.stringify(errors.slice(0, 3))}`); expect.soft(errors).toEqual([]);
  await ctx.close();
});
if (ONLY === '3004') test('3004 plain sentences for failures', async ({ browser }) => {
  for (const [label, reply, key] of [
    ['limit, free daily', { status: 429, body: { error: 'RAW-SERVER-TEXT', code: 'RATE_LIMIT' }, headers: { 'x-ai-reason': 'free_daily' } }, 'AI_CAP_FREE_DAILY'],
    ['unavailable', { status: 503, body: { error: 'RAW-SERVER-TEXT' } }, 'AI_ERR_UNAVAILABLE'],
    ['incomplete, not charged', { status: 502, body: { error: 'RAW-SERVER-TEXT', code: 'AI_INCOMPLETE', refunded: true } }, 'AI_ERR_INCOMPLETE_NOT_CHARGED'],
    ['anything else', { status: 500, body: { error: 'RAW-SERVER-TEXT' } }, 'BACKTEST_SR_ANALYSIS_FAILED'],
  ] as const) {
    const { ctx, page } = await world(browser, (path, m) => (m === 'POST' && path === '/api/strategy-research' ? reply : null));
    await go(page, '/backtest'); await page.locator('textarea').first().fill('buy dips when RSI is under thirty'); await page.getByRole('button', { name: /analy[sz]e|research|run/i }).first().click(); await page.waitForTimeout(3_000);
    const raw = await page.getByText('RAW-SERVER-TEXT', { exact: false }).count(); const said = await page.getByText(EN[key].split('{')[0].slice(0, 40), { exact: false }).count();
    console.log(`[B3] 3004 ${label}: raw server text shown ${raw > 0}; plain sentence "${EN[key].slice(0, 60)}" shown ${said > 0}`); expect.soft(raw).toBe(0);
    await ctx.close();
  }
});
if (ONLY === '2988') test('2988 sign-in link on an expired session', async ({ browser }) => {
  const { ctx, page, errors } = await world(browser, (path, m) => (m === 'POST' && path === '/api/price-alerts' ? { status: 401, body: { error: 'Unauthorized' } } : null));
  await go(page, '/alerts'); const price = page.locator('input[type="number"]').first(); await price.fill('95000'); await page.getByRole('button', { name: EN.ALERTS_ADD_ALERT_BUTTON }).first().click(); await page.waitForTimeout(2_000);
  const link = page.locator('[data-testid="sign-in-again"]'); const href = (await link.count()) ? await link.first().getAttribute('href') : null;
  console.log(`[B3] 2988 alerts add answered 401: sign-in link ${href ?? 'NOT SHOWN'}`); expect.soft(href).toBe('/login?next=%2Falerts');
  console.log(`[B3] 2988 page errors ${JSON.stringify(errors.slice(0, 3))}`);
  await ctx.close();
});
