/* #2942 (QA): the same spec on the base and on the change, each on its runner build, network slowed so the order of requests decides the time. When does the wording request
 * start, how many are there, when are the words on screen; and with the first request blocked, do they still arrive. Signed out. */
import { test, type Browser } from '@playwright/test';

test.describe.configure({ timeout: 900_000, retries: 0 });
const OWN = { ko: '[가-힣]', zh: '[\\u4e00-\\u9fff]', ru: '[\\u0400-\\u04ff]', en: 'informational purposes' } as const;
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function load(browser: Browser, lang: keyof typeof OWN, path: string, blockFirst = false) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
  let asked = 0;
  await ctx.route(/\/api\/labels/, (route) => { asked++; return blockFirst && asked === 1 ? route.abort() : route.fallback(); });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 95_000 });
  const start = Date.now(); const starts: number[] = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/labels') starts.push((Date.now() - start) / 1000); });
  await page.goto(path, { waitUntil: 'commit', timeout: 150_000 });
  const shown = await page.waitForFunction((re) => new RegExp(re).test((document.querySelector('footer') as HTMLElement | null)?.innerText ?? ''), OWN[lang], { timeout: 60_000, polling: 100 }).then(() => (Date.now() - start) / 1000, () => -1);
  await page.waitForTimeout(4_000);
  await ctx.close();
  return { shown, starts };
}

for (const lang of ['ko', 'ru', 'zh', 'en'] as const) for (const path of ['/dashboard', '/news']) {
  test(`words ${lang} ${path}`, async ({ browser }) => {
    await load(browser, lang, path); // warm the server
    const shown: number[] = []; const first: number[] = []; const counts: number[] = [];
    for (let i = 0; i < 5; i++) { const r = await load(browser, lang, path); shown.push(r.shown); first.push(r.starts[0] ?? -1); counts.push(r.starts.length); }
    console.log(`[E] ${lang} ${path}: words on screen ${median(shown).toFixed(1)} s (${shown.map((v) => v.toFixed(1)).join(', ')}), request starts at ${median(first).toFixed(1)} s, requests per load ${counts.join(',')}`);
  });
}

test('the first wording request blocked: the words still arrive', async ({ browser }) => {
  for (const lang of ['ko', 'ru'] as const) {
    const r = await load(browser, lang, '/dashboard', true);
    console.log(`[E] ${lang} first request blocked: words ${r.shown < 0 ? 'NEVER' : r.shown.toFixed(1) + ' s'}, ${r.starts.length} requests`);
  }
});
