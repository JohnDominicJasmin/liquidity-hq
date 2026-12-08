/* v2026.12.08.3 on production (QA), from #2952's How to test. Signed out, nothing typed except the funding search; page writes are answered by the test, paid AI is fenced
 * and error reports are not sent. base_url = the staging site (same tree as the release), used only to compare style sheets. Prints [P3] lines. */
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
const STAGING = process.env.E2E_BASE_URL ?? '';
test.skip(!STAGING, 'dispatch-only: -f base_url=<staging site>');
test.describe.configure({ timeout: 900_000, retries: 0 });
const PAGES = ['/', '/dashboard', '/arena', '/news', '/markets', '/scanner', '/liq', '/briefing', '/funding'];
const SCRIPT: Record<string, RegExp> = { ko: /[가-힣]/, zh: /[一-鿿]/, ru: /[а-яё]/i };

async function open(browser: Browser, o: { width?: number; theme?: 'light' | 'dark'; lang?: string | null; base?: string } = {}) {
  const { width = 1280, theme = 'dark', lang = 'en', base = PROD } = o;
  const ctx: BrowserContext = await browser.newContext({ baseURL: base, viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block', ...(base === PROD ? {} : { httpCredentials: { username: 'team', password: process.env.SITE_GATE_PASSWORD ?? '', origin: base, send: 'always' as const } }) });
  await ctx.addInitScript(([t, l]) => { try { localStorage.setItem('theme', t as string); if (l) localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, [theme, lang] as const);
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  await ctx.route(/sentry/i, (route) => (new URL(route.request().url()).hostname.includes('sentry') ? route.abort() : route.fallback()));
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
const text = (page: Page) => page.evaluate(() => ((document.querySelector('main') as HTMLElement | null) ?? document.body).innerText.replace(/\s+/g, ' '));

test('A version, changelog, funding no match, tour words', async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await page.goto('/changelog', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(6_000);
  const version = await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).text());
  console.log(`[P3] version ${version}`); expect.soft(version).toContain('e0b8321');
  const log = await text(page); const at = log.indexOf('2026.12.08.3');
  console.log(`[P3] changelog: v2026.12.08.3 ${at >= 0 ? 'present' : 'tag text not shown'} | ${log.slice(0, 600)}`);
  const words = await page.evaluate(async () => { const out: Record<string, unknown> = {}; for (const l of ['en', 'ko', 'ru', 'zh', 'ar']) { const j = await (await fetch(`/api/labels?locale=${l}`, { cache: 'no-store' })).json(); const m = j.labels ?? j; out[l] = ['SPOTLIGHT_TOUR_ALERT_FIRED', 'SPOTLIGHT_TOUR_CARD3_SUB', 'SPOTLIGHT_TOUR_TELEGRAM_BODY', 'FUNDING_NO_MATCH'].map((k) => m[k] ?? '(no row)'); } return out; });
  console.log(`[P3] served words (tour x3, funding): ${JSON.stringify(words)}`);
  await page.goto('/funding', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('.frh-row').length > 5, undefined, { timeout: 90_000 });
  const box = page.locator('main input').first(); await box.fill('zzz'); await page.waitForTimeout(2_000);
  const after = await text(page);
  console.log(`[P3] funding zzz: ${after.match(/No coin matches[^.]{0,20}/)?.[0] ?? 'NOT SHOWN'}; rows left ${await page.locator('.frh-row').count()}`);
  expect.soft(after).toContain('No coin matches "zzz"');
  await box.fill('BTC'); await page.waitForTimeout(2_000);
  console.log(`[P3] funding BTC (control): rows ${await page.locator('.frh-row').count()}, no-match line ${/No coin matches/.test(await text(page))}`);
  await ctx.close();
});

test('B /ko /zh /ru keep their language into the app', async ({ browser }) => {
  for (const lang of ['ko', 'zh', 'ru', 'en']) for (const href of ['/briefing', '/login?signup=1']) {
    const { ctx, page } = await open(browser, { lang: null });
    await page.goto(lang === 'en' ? '/' : `/${lang}`, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(3_000);
    const link = page.locator(`a[href="${href}"]:visible`).first();
    if (!(await link.count())) { console.log(`[P3] ${lang} -> ${href}: no visible link`); await ctx.close(); continue; }
    await link.click(); await page.waitForURL((u) => u.pathname === href.split('?')[0], { timeout: 60_000 }); await page.waitForTimeout(9_000);
    const t = await text(page); const w = t.split(' '); const share = lang === 'en' ? 0 : w.filter((x) => SCRIPT[lang].test(x)).length / Math.max(1, w.length);
    const stored = await page.evaluate(() => `${localStorage.getItem('lhq_lang_v1')} / html ${document.documentElement.lang}`);
    console.log(`[P3] /${lang} -> ${href}: stored ${stored}, own-script words ${(share * 100).toFixed(0)}% of ${w.length} | ${t.slice(0, 110)}`);
    if (lang !== 'en') expect.soft(share, `${lang} ${href}`).toBeGreaterThan(0.25);
    await ctx.close();
  }
});

test('C pages at 390 and 1280, light and dark: pictures, sideways scroll, page errors', async ({ browser }) => {
  for (const width of [390, 1280]) for (const theme of ['light', 'dark'] as const) {
    const { ctx, page } = await open(browser, { width, theme });
    const errors: string[] = []; const bad: string[] = [];
    page.on('pageerror', (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 120)}`));
    page.on('response', (r) => { const u = new URL(r.url()); if (u.origin === PROD && (r.status() === 429 || r.status() >= 500)) bad.push(`${r.status()} ${u.pathname}`); });
    const rows: string[] = [];
    for (const path of PAGES) {
      const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(8_000);
      const side = await page.evaluate((w) => document.documentElement.scrollWidth - w, width);
      const failed = await page.locator('[role="alert"] button').count();
      rows.push(`${path} ${res?.status()} side ${side} chars ${(await text(page)).length}${failed ? ' ALERT-WITH-BUTTON' : ''}`);
      expect.soft(side, `${path} ${width} ${theme} sideways`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `qa/.shots/prod-${path === '/' ? 'home' : path.slice(1)}-${width}-${theme}.png` });
    }
    console.log(`[P3] ${width} ${theme}: ${rows.join('; ')}`);
    console.log(`[P3] ${width} ${theme}: 429/5xx ${JSON.stringify(bad.slice(0, 6))}, page errors ${JSON.stringify(errors.slice(0, 4))}`);
    expect.soft(errors).toEqual([]);
    await ctx.close();
  }
});

test('D style sheets served by production equal the approved build on staging', async ({ browser }) => {
  const sides: Record<string, Set<string>> = {};
  for (const [name, base] of [['prod', PROD], ['staging', STAGING]] as const) {
    const { ctx, page } = await open(browser, { base }); const seen = new Set<string>();
    for (const path of PAGES) {
      await page.goto(path, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(3_000);
      const sheets = await page.evaluate(async () => Promise.all(Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).filter((l) => new URL(l.href).origin === location.origin).map(async (l) => (await fetch(l.href)).text())));
      sheets.forEach((s) => seen.add(s.replace(/\/\*# sourceMappingURL=[^*]*\*\//g, '')));
    }
    sides[name] = seen; await ctx.close();
  }
  const only = (a: Set<string>, b: Set<string>) => [...a].filter((x) => !b.has(x));
  const p = only(sides.prod, sides.staging), s = only(sides.staging, sides.prod);
  console.log(`[P3] style sheets: prod ${sides.prod.size} (${[...sides.prod].join('').length} chars), staging ${sides.staging.size} (${[...sides.staging].join('').length} chars), only prod ${p.length}, only staging ${s.length}`);
  expect.soft(sides.prod.size).toBeGreaterThan(0); expect.soft(p.length + s.length).toBe(0);
});

test('E a page that fails shows its error screen with Try again, and Try again recovers', async ({ browser }) => {
  let shown = 0;
  for (const path of ['/news', '/markets', '/scanner', '/liq']) for (const method of ['toLocaleTimeString', 'toLocaleDateString', 'toFixed'] as const) {
    if (shown >= 2) return;
    const { ctx, page } = await open(browser);
    await page.goto('/learn', { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(4_000);
    const link = page.locator(`a[href="${path}"]:visible`).first();
    if (!(await link.count())) { console.log(`[P3] error screen ${path}: no nav link on /learn`); await ctx.close(); break; }
    await page.evaluate((m) => {
      const proto = (m === 'toFixed' ? Number.prototype : Date.prototype) as unknown as Record<string, (...a: unknown[]) => unknown>;
      const real = proto[m]; (window as unknown as { qaBreak: boolean }).qaBreak = true;
      proto[m] = function (this: unknown, ...a: unknown[]) { if ((window as unknown as { qaBreak: boolean }).qaBreak) throw new Error('qa forced failure'); return real.apply(this, a); };
    }, method);
    await link.click(); await page.waitForTimeout(12_000);
    const own = page.locator('[role="alert"]:has(button)').filter({ hasText: 'Try again' });
    if (await own.count()) {
      const words = (await own.first().innerText()).replace(/\s+/g, ' '); const header = await page.locator('header, nav').count();
      await page.screenshot({ path: `qa/.shots/prod-error-${path.slice(1)}.png` });
      await page.evaluate(() => { (window as unknown as { qaBreak: boolean }).qaBreak = false; });
      await own.first().getByRole('button', { name: 'Try again' }).click(); await page.waitForTimeout(8_000);
      const gone = (await own.count()) === 0;
      console.log(`[P3] error screen ${path} (${method} broken in the browser): "${words}", header still there ${header > 0}, after Try again the page is back ${gone} (${(await text(page)).length} chars)`);
      expect.soft(gone).toBe(true); shown++; await ctx.close(); break;
    }
    const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
    console.log(`[P3] error screen ${path}/${method}: no page error screen (${/Something went wrong/.test(body) ? 'site-wide screen' : 'page did not fail'})`);
    await ctx.close();
  }
  expect.soft(shown, 'no page could be made to fail').toBeGreaterThan(0);
});
