/* v2026.12.08.2 on production (QA), from #2943's How to test. Signed out, nothing typed; page writes are answered by the test and paid AI is fenced. Prints [P2] lines. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 900_000, retries: 0 });
const HANGUL = /[가-힣]/;

async function open(browser: Browser, lang: string) {
  const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
const text = (page: Page) => page.evaluate(() => ((document.querySelector('main') as HTMLElement | null) ?? document.body).innerText.replace(/\s+/g, ' '));

test('P1 version, wording 304, footer, changelog', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'en');
  await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 150_000 });
  const version = await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).text());
  console.log(`[P2] version ${version}`); expect.soft(version).toContain('ec79ae8');
  for (const l of ['en', 'ko', 'ru', 'zh']) {
    const r = await page.evaluate(async (loc) => {
      const a = await fetch(`/api/labels?locale=${loc}`, { cache: 'no-store' }); const tag = a.headers.get('etag'); const bytes = (await a.text()).length;
      const b = await fetch(`/api/labels?locale=${loc}`, { cache: 'no-store', headers: tag ? { 'if-none-match': tag } : {} });
      return { first: a.status, tag: !!tag, bytes, second: b.status, secondBytes: (await b.text()).length };
    }, l);
    console.log(`[P2] labels ${l}: ${JSON.stringify(r)}`); expect.soft(r.second, l).toBe(304);
  }
  await page.goto('/changelog', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(5_000);
  const first = await page.evaluate(() => (document.querySelector('main ul, main ol')?.querySelector('li') as HTMLElement | null)?.innerText ?? '');
  console.log(`[P2] changelog first entry: ${JSON.stringify(first.split('\n').map((x) => x.trim()).filter(Boolean))}`);
  await ctx.close();
});

test('P2 funding fills', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'en');
  for (let i = 0; i < 3; i++) {
    const start = Date.now();
    await page.goto('/funding', { waitUntil: 'commit', timeout: 150_000 });
    const ok = await page.waitForFunction(() => document.querySelectorAll('.frh-row').length > 5 && /%/.test(document.querySelector('.frh-table')?.textContent ?? ''), undefined, { timeout: 60_000, polling: 100 }).then(() => true, () => false);
    console.log(`[P2] /funding load ${i + 1}: rows with figures ${ok ? ((Date.now() - start) / 1000).toFixed(1) + ' s' : 'NEVER (60 s)'}`); expect.soft(ok).toBe(true);
  }
  await ctx.close();
});

test('P3 Korean calendar names and Learn; footer legal notes English', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'ko');
  for (const path of ['/econ-calendar', '/learn']) {
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(12_000);
    const t = await text(page);
    const english = (t.match(/FOMC Rate Decision|Consumer Price Index|Non-Farm Payrolls|Producer Price Index|Retail Sales|Gross Domestic Product|Open Interest is the|A funding rate is/g) ?? []);
    const words = t.split(' '); const share = words.filter((w) => HANGUL.test(w)).length / Math.max(1, words.length);
    console.log(`[P2] ${path} ko: Korean share ${(share * 100).toFixed(0)}% of ${words.length} words, English samples left ${JSON.stringify(english.slice(0, 5))} | ${t.slice(0, 260)}`);
    expect.soft(share, path).toBeGreaterThan(0.3);
    const footer = await page.evaluate(() => (document.querySelector('footer') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(-200) ?? '');
    console.log(`[P2] ${path} footer tail: ${footer}`);
  }
  await ctx.close();
});

test('P4 normal browsing: no too-many-requests, no page errors, upgrade button', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'en');
  const bad: string[] = []; const errors: string[] = []; let api = 0;
  page.on('response', (r) => { const u = new URL(r.url()); if (u.origin !== PROD) return; if (u.pathname.startsWith('/api/')) api++; if (r.status() === 429 || r.status() >= 500) bad.push(`${r.status()} ${u.pathname}`); });
  page.on('pageerror', (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 120)}`));
  for (let round = 0; round < 2; round++) for (const path of ['/dashboard', '/arena', '/markets', '/news', '/funding', '/liq', '/correlations', '/hours', '/briefing', '/learn', '/econ-calendar', '/pricing']) {
    const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(4_000);
    if (round === 0) console.log(`[P2] ${path}: ${res?.status()} ${(await text(page)).length} chars`);
  }
  console.log(`[P2] browsing: ${api} api answers, 429/5xx ${JSON.stringify(bad.slice(0, 8))}, page errors ${JSON.stringify(errors.slice(0, 4))}`);
  expect.soft(bad.filter((b) => b.startsWith('429'))).toEqual([]); expect.soft(errors).toEqual([]);
  await page.goto('/pricing', { waitUntil: 'load' }); await page.waitForTimeout(5_000);
  const cta = await page.evaluate(() => Array.from(document.querySelectorAll('main a, main button')).filter((e) => /upgrade|pro|subscribe|get|start/i.test(e.textContent ?? '')).slice(0, 5).map((e) => `${(e.textContent ?? '').trim().slice(0, 30)} -> ${(e as HTMLAnchorElement).getAttribute('href') ?? 'button'}`));
  console.log(`[P2] pricing buttons signed out (not pressed): ${JSON.stringify(cta)}`);
  await ctx.close();
});
