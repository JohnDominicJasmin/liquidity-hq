/* #2888 (QA): the consent bar is painted with the page. Branch build, signed out. "Before the scripts" = every script file is refused, so only the server HTML and the
 * inline head script run. Then with scripts: the buttons, no flash on reload, and hydration warnings. Prints [CB] lines. */
import { test, expect, type Browser } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 200_000, retries: 0 });

async function open(browser: Browser, store: Record<string, string>, o: { noScripts?: boolean; jsOff?: boolean } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', javaScriptEnabled: !o.jsOff });
  await ctx.addInitScript((s) => { try { for (const [k, v] of Object.entries(s)) if (!sessionStorage.getItem('seeded')) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } catch { /* private */ } }, store);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  if (o.noScripts) await ctx.route(/\.js(\?|$)/, (route) => route.abort());
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
const bar = () => { const els = Array.from(document.querySelectorAll<HTMLElement>('.consent-bar')); const shown = els.filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0); return { inPage: els.length, shown: shown.length, text: shown[0]?.querySelector('.consent-text')?.textContent?.slice(0, 40) ?? '', height: shown[0] ? Math.round(shown[0].getBoundingClientRect().height) : 0 }; };

for (const path of ['/about', '/news', '/', '/ru', '/ko', '/zh'] as const) {
  test(`CB first visit before the scripts ${path}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, {}, { noScripts: true });
    try {
      await page.goto(path, { waitUntil: 'load', timeout: 90_000 });
      const early = await page.evaluate(bar);
      console.log(`[CB] before scripts ${path}: ${JSON.stringify(early)}`);
      expect.soft(early.shown).toBe(1);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [name, store, opts] of [['answered: declined', { lhq_analytics_consent_v1: 'denied' }, { noScripts: true }], ['answered: accepted', { lhq_analytics_consent_v1: 'granted' }, { noScripts: true }], ['stored Korean, app page', { lhq_lang_v1: 'ko' }, { noScripts: true }], ['scripts switched off', {}, { jsOff: true }]] as const) {
  test(`CB hidden: ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, { ...store }, { ...opts });
    try {
      await page.goto('/about', { waitUntil: 'load', timeout: 90_000 });
      const found = await page.evaluate(bar);
      console.log(`[CB] ${name}: ${JSON.stringify(found)}`);
      expect.soft(found.shown).toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [path, store] of [['/about', {}], ['/news', {}], ['/ru', {}], ['/about', { lhq_lang_v1: 'ko' }]] as const) {
  test(`CB with scripts ${path} ${JSON.stringify(store)}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, { ...store });
    const errors: string[] = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 140)); }); page.on('pageerror', (e) => errors.push(e.message.slice(0, 140)));
    await ctx.addInitScript(() => {
      const w = window as unknown as { __seen: string[] }; w.__seen = [];
      const tick = () => { for (const e of Array.from(document.querySelectorAll<HTMLElement>('.consent-bar'))) if (getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0) { const s = `${Math.round(e.getBoundingClientRect().height)}px ${e.textContent?.slice(0, 20)}`; if (w.__seen[w.__seen.length - 1] !== s) w.__seen.push(s); } if (performance.now() < 15_000) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    try {
      await page.goto(path, { waitUntil: 'load', timeout: 90_000 }); await page.waitForTimeout(10_000);
      const first = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
      const now = await page.evaluate(bar);
      await page.locator('.consent-bar button').first().click(); await page.waitForTimeout(1_000);
      const gone = await page.evaluate(bar);
      const choice = await page.evaluate(() => localStorage.getItem('lhq_analytics_consent_v1'));
      await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(6_000);
      const again = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
      const hydration = errors.filter((e) => /hydrat|did not match|server rendered/i.test(e));
      console.log(`[CB] ${path} ${JSON.stringify(store)}: drawn as ${JSON.stringify(first)}; after a button shown ${gone.shown}, stored ${choice}; drawn after reload ${JSON.stringify(again)}; hydration ${JSON.stringify(hydration.slice(0, 3))}`);
      expect.soft(now.shown).toBe(1); expect.soft(gone.shown).toBe(0); expect.soft(again).toEqual([]); expect.soft(hydration).toEqual([]);
      expect.soft(first.length, 'the bar changed size or words after it was first drawn').toBe(1);
    } finally { await ctx.close().catch(() => {}); }
  });
}
