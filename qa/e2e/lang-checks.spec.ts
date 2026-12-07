/* QA: (A) time to the first translated word on /dashboard, released code (staging) against new code (qa), same server class, alternating loads; (B) does the language carry
 * from /ko, /zh, /ru into the app (item 141), on production and qa. Signed out, read only. Dispatch with base_url = the qa site. */
import { test, type Browser } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed test site');
test.describe.configure({ timeout: 900_000, retries: 0 });
const STAGING = 'https://liquidity-hq-staging.onrender.com';
const OWN = { ko: '[가-힣]', zh: '[\\u4e00-\\u9fff]', ru: '[\\u0400-\\u04ff]' } as const;
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function open(browser: Browser, base: string | undefined, stored?: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...(base ? { baseURL: base } : {}), ...(base === STAGING ? { httpCredentials: { username: 'team', password: process.env.SITE_GATE_PASSWORD ?? '', origin: STAGING, send: 'always' as const } } : {}) });
  await ctx.addInitScript((l) => { try { if (l && !sessionStorage.getItem('qa-set')) { localStorage.setItem('lhq_lang_v1', l); sessionStorage.setItem('qa-set', '1'); } localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, stored ?? '');
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  return { ctx, page: await ctx.newPage() };
}

test('A. first translated word on /dashboard: staging (old) against qa (new)', async ({ browser }) => {
  for (const base of [STAGING, undefined]) { const { ctx, page } = await open(browser, base, 'ko'); await page.goto('/dashboard', { timeout: 150_000 }); await page.waitForTimeout(5_000); await ctx.close(); } // warm both
  for (const lang of ['ko', 'ru'] as const) {
    const got: Record<string, { word: number[]; wording: number[]; server: number[] }> = { old: { word: [], wording: [], server: [] }, new: { word: [], wording: [], server: [] } };
    for (let i = 0; i < 5; i++) for (const side of (i % 2 ? ['new', 'old'] : ['old', 'new'])) {
      const { ctx, page } = await open(browser, side === 'old' ? STAGING : undefined, lang);
      const start = Date.now(); let wording = -1;
      page.on('requestfinished', (r) => { if (new URL(r.url()).pathname === '/api/labels' && wording < 0) wording = (Date.now() - start) / 1000; });
      await page.goto('/dashboard', { waitUntil: 'commit', timeout: 150_000 });
      const server = (Date.now() - start) / 1000;
      await page.waitForFunction((re) => new RegExp(re).test((document.querySelector('footer') as HTMLElement | null)?.innerText ?? ''), OWN[lang], { timeout: 60_000, polling: 200 }).catch(() => {});
      got[side].word.push((Date.now() - start) / 1000); got[side].wording.push(wording); got[side].server.push(server);
      await ctx.close();
    }
    for (const side of ['old', 'new']) console.log(`[A] ${lang} ${side === 'old' ? 'staging (old code)' : 'qa (new code)'}: first word median ${median(got[side].word).toFixed(1)} s (${got[side].word.map((v) => v.toFixed(1)).join(', ')}), wording request done ${median(got[side].wording).toFixed(1)} s, server answered ${median(got[side].server).toFixed(1)} s`);
  }
});

for (const [name, base] of [['production', 'https://liquidity-hq.com'], ['qa', undefined]] as const) {
  test(`B. language carries from the localized home into the app: ${name}`, async ({ browser }) => {
    for (const lang of ['ko', 'zh', 'ru'] as const) for (const target of ['/login', '/learn']) {
      const { ctx, page } = await open(browser, base);
      await page.goto(`/${lang}`, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(6_000);
      const link = page.locator(`a[href^="${target}"]:visible`).first();
      if (!(await link.count())) { console.log(`[B] ${name} /${lang}: no visible link to ${target}`); await ctx.close(); continue; }
      const words = (await link.innerText()).replace(/\s+/g, ' ').slice(0, 30);
      await link.click({ timeout: 30_000 }); await page.waitForURL(`**${target}**`, { timeout: 90_000 }); await page.waitForTimeout(15_000);
      const m = await page.evaluate((re) => ({ translated: new RegExp(re).test((document.querySelector('main') as HTMLElement | null)?.innerText ?? document.body.innerText), stored: localStorage.getItem('lhq_lang_v1'), htmlLang: document.documentElement.lang, first: ((document.querySelector('main') as HTMLElement | null) ?? document.body).innerText.replace(/\s+/g, ' ').slice(0, 90) }), OWN[lang]);
      console.log(`[B] ${name} /${lang} then "${words}" to ${target}: page in ${lang}: ${m.translated}, stored language ${m.stored}, html lang ${m.htmlLang} | ${m.first}`);
      await ctx.close();
    }
  });
}
