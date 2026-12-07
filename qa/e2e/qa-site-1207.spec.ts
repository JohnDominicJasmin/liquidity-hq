/* QA SITE, READ-ONLY, SIGNED OUT (QA, qa 1e13700, 2026-12-07): the on-site checks owed for #2872, #2877, #2879, #2880, #2881 and #2873. Every non-GET from a page is
 * answered by the test; no sign-in, no AI. Prints [QAS] lines. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 300_000, retries: 0 });

async function open(browser: Browser, width: number, theme = 'dark') {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme as 'dark' | 'light' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, theme);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page: Page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
const go = async (page: Page, path: string, wait = 8_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 180_000 }); await page.waitForTimeout(wait); };
const inPage = (page: Page, path: string) => page.evaluate(async (p) => { const r = await fetch(p, { cache: 'no-store' }); return { status: r.status, text: await r.text() }; }, path);

test('QAS version, health ages (#2872), error-screen words (#2879), sitemap and metadata (#2880)', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280);
  try {
    await go(page, '/about', 3_000);
    const version = (await inPage(page, '/api/version')).text;
    const health = JSON.parse((await inPage(page, '/api/health')).text) as Record<string, unknown>;
    console.log(`[QAS] version ${version}; health keys ${Object.keys(health).join(',')}; ok=${health.ok} data_age=${JSON.stringify(health.data_age)}`);
    expect.soft(version).toContain('1e13700'); expect.soft(health).toHaveProperty('data_age'); expect.soft(health).not.toHaveProperty('originAuthConfigured');
    for (const locale of ['en', 'ko', 'zh', 'ru']) {
      await inPage(page, `/api/labels?locale=${locale}`); await page.waitForTimeout(1_500);
      const value = (JSON.parse((await inPage(page, `/api/labels?locale=${locale}`)).text) as Record<string, string>).PAGE_ERROR_BODY;
      console.log(`[QAS] PAGE_ERROR_BODY ${locale}: ${value}`); expect.soft(value, locale).toBeTruthy();
    }
    const map = (await inPage(page, '/sitemap.xml')).text;
    console.log(`[QAS] sitemap lists /arena: ${/\/arena<\/loc>/.test(map)}; /dashboard: ${/\/dashboard<\/loc>/.test(map)}`);
    expect.soft(map).toMatch(/\/arena<\/loc>/);
    for (const path of ['/arena', '/arena?coin=eth&tf=1h', '/dashboard']) {
      const html = (await inPage(page, path)).text;
      const pick = (re: RegExp) => html.match(re)?.[1] ?? null;
      const meta = { robots: pick(/<meta name="robots" content="([^"]*)"/), canonical: pick(/<link rel="canonical" href="([^"]*)"/), title: pick(/<title>([^<]*)<\/title>/), description: pick(/<meta name="description" content="([^"]*)"/) };
      console.log(`[QAS] ${path}: ${JSON.stringify(meta)}`);
      if (path === '/dashboard') expect.soft(meta.robots).toContain('noindex'); else { expect.soft(meta.robots).toBe('index, follow'); expect.soft(meta.canonical).toMatch(/\/arena$/); }
    }
  } finally { await ctx.close().catch(() => {}); }
});

test('QAS footers on the translated landing pages (#2881) and news cards (#2873)', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  try {
    for (const path of ['/ko', '/zh', '/ru', '/', '/about']) {
      await go(page, path, 9_000);
      const n = await page.evaluate(() => ({ footers: document.querySelectorAll('footer').length, appFooter: document.querySelectorAll('footer.pf-footer').length }));
      console.log(`[QAS] ${path}: ${JSON.stringify(n)}`);
      expect.soft(n.footers, path).toBe(1); expect.soft(n.appFooter, path).toBe(path === '/about' ? 1 : 0);
    }
    await go(page, '/news', 12_000);
    const news = await page.evaluate(() => ({ cards: document.querySelectorAll('article.ncard-grid').length, text: (document.querySelector('main') as HTMLElement | null)?.innerText.length ?? 0 }));
    console.log(`[QAS] /news ${JSON.stringify(news)} page errors ${JSON.stringify(errors.slice(0, 3))}`);
  } finally { await ctx.close().catch(() => {}); }
});

for (const width of [390, 1280] as const) for (const theme of ['dark', 'light'] as const) {
  test(`QAS motion, widths and disabled chips (#2877) ${width} ${theme}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, theme);
    try {
      const out: Record<string, unknown> = {};
      for (const path of ['/dashboard', '/arena', '/scanner', '/funding', '/settings']) {
        await go(page, path, 9_000);
        out[path] = await page.evaluate(() => {
          const bad = new Set<string>();
          for (const e of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
            const s = getComputedStyle(e); const props = s.transitionProperty.split(',').map((x) => x.trim()); const durations = s.transitionDuration.split(',').map((x) => parseFloat(x));
            props.forEach((p, i) => { if ((p === 'all' || p === 'width' || p === 'left') && (durations[i % durations.length] || 0) > 0) bad.add(`${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}:${p}`); });
          }
          return { sideways: document.documentElement.scrollWidth - window.innerWidth, animating: Array.from(bad).slice(0, 6) };
        });
        expect.soft((out[path] as { sideways: number }).sideways, `${path} scrolls sideways`).toBe(0);
        expect.soft((out[path] as { animating: string[] }).animating, `${path} still animates all, width or left`).toEqual([]);
      }
      await go(page, '/arena', 9_000);
      const chips = page.locator('.strat-ind-chip');
      if (await chips.count()) { await chips.first().click({ timeout: 5_000 }).catch(() => {}); await page.waitForTimeout(1_500); }
      out.chips = await page.evaluate(() => { const all = Array.from(document.querySelectorAll<HTMLButtonElement>('.strat-ind-chip')); const off = all.filter((c) => c.disabled); return { chips: all.length, disabled: off.length, first: off[0] ? { cursor: getComputedStyle(off[0]).cursor, pointer: getComputedStyle(off[0]).pointerEvents } : null }; });
      const fab = page.locator('.gchat-fab').first();
      if (await fab.isVisible().catch(() => false)) {
        await fab.click(); await page.waitForTimeout(1_500);
        out.chat = await page.evaluate(() => { const p = document.querySelector('.gchat-panel'); const r = p?.getBoundingClientRect(); return r ? { left: Math.round(r.left), right: Math.round(r.right), width: window.innerWidth, sideways: document.documentElement.scrollWidth - window.innerWidth } : null; });
        await page.screenshot({ path: `qa/.shots/qas-chat-${width}-${theme}.png` });
      }
      console.log(`[QAS] motion ${width} ${theme}: ${JSON.stringify(out)}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
