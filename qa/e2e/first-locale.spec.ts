/* QA follow-up to run 47939442003: on a FIRST visit in ko/ru/zh, when does the language appear, and what does the wording request answer? qa (new build) against staging
 * (the released code) and production. Signed out, read only. Dispatch with base_url = the qa site. */
import { test } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed test site');
test.describe.configure({ timeout: 900_000, retries: 0 });
const STAGING = 'https://liquidity-hq-staging.onrender.com';
const SITES = [
  { name: 'qa (new)', base: undefined },
  { name: 'staging (released code)', base: STAGING },
  { name: 'production', base: 'https://liquidity-hq.com' },
] as const;
const OWN = { ko: '[가-힣]', zh: '[\\u4e00-\\u9fff]', ru: '[\\u0400-\\u04ff]' } as const;

for (const site of SITES) {
  test(`first visit ${site.name}`, async ({ browser }) => {
    for (const lang of ['ko', 'ru', 'zh'] as const) for (const path of ['/dashboard', '/news']) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...(site.base ? { baseURL: site.base } : {}), ...(site.base === STAGING ? { httpCredentials: { username: 'team', password: process.env.SITE_GATE_PASSWORD ?? '', origin: STAGING, send: 'always' as const } } : {}) });
      await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
      await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
      const page = await ctx.newPage();
      const seen: string[] = []; const start = Date.now();
      page.on('requestfinished', async (r) => { const u = new URL(r.url()); if (u.pathname !== '/api/labels') return; const res = await r.response(); const body = await res?.body().catch(() => null); seen.push(`${u.search} ${res?.status()} ${body ? body.length : '?'}B at ${((Date.now() - start) / 1000).toFixed(1)}s`); });
      page.on('requestfailed', (r) => { if (new URL(r.url()).pathname === '/api/labels') seen.push(`${new URL(r.url()).search} FAILED ${r.failure()?.errorText}`); });
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 });
      let appeared: number | null = null;
      for (let i = 0; i < 40 && appeared === null; i++) {
        if (await page.evaluate((re) => new RegExp(re).test((document.querySelector('footer') as HTMLElement | null)?.innerText ?? ''), OWN[lang]).catch(() => false)) appeared = (Date.now() - start) / 1000;
        else await page.waitForTimeout(1_000);
      }
      console.log(`[FV] ${site.name} ${lang} ${path}: footer in the language after ${appeared === null ? 'NEVER (40 s)' : appeared.toFixed(1) + ' s'} | wording: ${seen.join(' ; ') || 'no request'}`);
      await ctx.close();
    }
  });
}
