/* PROD, READ-ONLY, SIGNED OUT (QA, 2026-12-07): after the production database change (new label rows; the public key reads only labels, news, calendar, market and
 * liquidation tables). Per page: every database request and its status, every other failed request, console errors, the data status pill, failure wording and how much
 * content drew. Then the new wording. GETs only: every other request from the page is answered by the test. Prints [DB] lines. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 240_000, retries: 0 });

async function open(browser: Browser, width: number, lang: string) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, lang);
  if (lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: process.env.E2E_BASE_URL! }]);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page: Page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}

for (const path of ['/dashboard', '/arena', '/news', '/liq', '/scanner', '/live-tracking'] as const) for (const width of [390, 1280] as const) {
  test(`DB ${path} ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, 'en');
    const db: Record<string, string> = {}; const bad: string[] = []; const errors: string[] = [];
    page.on('response', (r) => {
      const u = new URL(r.url()); const table = u.pathname.match(/\/rest\/v1\/(.+)$/)?.[1];
      if (table) db[table] = Array.from(new Set([...(db[table]?.split(',') ?? []), String(r.status())])).join(',');
      else if (r.status() >= 400) bad.push(`${r.status()} ${u.host}${u.pathname.slice(0, 60)}`);
    });
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 140))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 140)); });
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(30_000);
      const seen = await page.evaluate(() => {
        const text = (document.querySelector('main') as HTMLElement | null)?.innerText ?? document.body.innerText;
        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        return { url: location.pathname, pill: lines.filter((l) => /(as of \d|backup feed|delayed)/i.test(l)).slice(0, 2), failing: lines.filter((l) => /(unavailable|couldn.?t|could not|failed|error|permission|denied|try again|NaN|undefined)/i.test(l) && l.length < 140).slice(0, 5), loading: lines.filter((l) => /(loading|scanning|connecting)/i.test(l) && l.length < 80).slice(0, 3), chars: text.length, start: lines.slice(0, 14).join(' | ').slice(0, 300) };
      });
      console.log(`[DB] ${path} ${width}: ${JSON.stringify({ ...seen, db, bad: Array.from(new Set(bad)).slice(0, 6), errors: Array.from(new Set(errors)).slice(0, 5) })}`);
      expect.soft(Object.entries(db).filter(([, s]) => /[45]\d\d/.test(s)), 'a database request was refused or failed').toEqual([]);
      expect.soft(seen.chars).toBeGreaterThan(100);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [path, lang, want, gone] of [
  ['/upgrade', 'en', 'Up to 50 active price alerts', 'Unlimited price alerts'],
  ['/privacy', 'en', 'Last updated: November 2026', 'Last updated: August 2026'],
  ['/about', 'en', '65+', '70+'],
  ['/arena', 'ko', '', ''],
  ['/upgrade', 'ko', '', '무제한 가격 알림'],
] as const) {
  test(`DB wording ${path} ${lang}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 1280, lang);
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(12_000);
      const text = await page.evaluate(() => document.body.innerText);
      let wanted: string = want;
      if (!wanted) { const labels = await (await page.request.get(`/api/labels?locale=${lang}`)).json() as Record<string, string>; wanted = path === '/arena' ? labels.ARENA_PAGE_SUBTITLE : labels.UPGRADE_PRO_FEATURE_UNLIMITED_ALERTS; }
      const head = text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 24).join(' | ').slice(0, 300);
      console.log(`[DB] wording ${path} ${lang}: ${JSON.stringify({ wanted, shown: text.includes(wanted), oldShown: gone ? text.includes(gone) : false, head: lang === 'en' ? undefined : head })}`);
      if (path !== '/arena') expect.soft(text).toContain(wanted);
      if (gone) expect.soft(text).not.toContain(gone);
    } finally { await ctx.close().catch(() => {}); }
  });
}
