/* The two differences for the owner's picture page (QA): before = production, after = the qa site. Signed out; writes answered by the test. Pictures go to qa/.shots. */
import { test, expect } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: -f base_url=<qa site>');
test.describe.configure({ timeout: 600_000, retries: 0 });
const SIDES = [['before-prod', 'https://liquidity-hq.com'], ['after-qa', process.env.E2E_BASE_URL]] as const;
const SHOTS = [
  { name: 'hours-light-390', path: '/hours', width: 390, lang: 'en' },
  { name: 'hours-light-1280', path: '/hours', width: 1280, lang: 'en' },
  { name: 'markets-ru-390', path: '/markets', width: 390, lang: 'ru' },
] as const;

test('before and after', async ({ browser }) => {
  for (const [side, base] of SIDES) for (const s of SHOTS) {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: s.width, height: s.width < 500 ? 844 : 900 }, serviceWorkers: 'block', ...(side === 'after-qa' ? { httpCredentials: { username: 'team', password: process.env.SITE_GATE_PASSWORD ?? '', origin: base, send: 'always' as const } } : {}) });
    await ctx.addInitScript((l) => { try { localStorage.setItem('theme', 'light'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, s.lang);
    await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage();
    if (s.path === '/hours') await page.clock.setFixedTime(new Date('2026-12-08T01:00:00Z'));
    await page.goto(s.path, { waitUntil: 'domcontentloaded', timeout: 150_000 });
    await page.waitForSelector(s.path === '/hours' ? '.window-pill' : '.mkt-hdr-row', { timeout: 90_000 }); await page.waitForTimeout(9_000);
    const words = await page.evaluate((p) => ((document.querySelector(p === '/hours' ? '.window-pill' : '.mkt-hdr-row') as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' '), s.path);
    console.log(`[O] ${side} ${s.name}: ${words}`); expect.soft(words.length).toBeGreaterThan(0);
    await page.screenshot({ path: `qa/.shots/${side}-${s.name}.png` });
    await ctx.close();
  }
});
