/* #3101 render check (QA): the News tab "Top stories" in en / ko / zh / ru at 390 and 1280, on the runner's build of the PR head. The label rows are in no database yet, so the test supplies them (read from the PR's own SQL) to /api/labels. Prints [A] lines. */
import { test, type Browser } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe.configure({ timeout: 600_000, retries: 0 });
const log = (t: string) => console.log(`[A] ${t}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const sql = readFileSync('supabase/migrations/20261211e_labels_news_top_stories.sql', 'utf8').split('-- ===================== DEV')[0];
const ROWS: Record<string, Record<string, string>> = {};
for (const line of sql.split('\n')) {
  const m = /^\('([A-Z0-9_]+)','(\w+)','(.*)'\)[,;]?\s*$/.exec(line.trim());
  if (m) (ROWS[m[2]] ??= {})[m[1]] = m[3].replace(/''/g, "'");
}
async function open(browser: Browser, width: number, lang: string) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); } catch { /* private */ } }, lang);
  await ctx.route(/\/api\/labels/, async (route) => {
    const loc = new URL(route.request().url()).searchParams.get('locale') ?? lang;
    const res = await route.fetch(); const body = await res.json().catch(() => null);
    if (body && ROWS[loc]) { const m = body.labels ?? body; Object.assign(m, ROWS[loc]); }
    await route.fulfill({ response: res, json: body });
  });
  await ctx.route(/\/(ingest|monitoring)(\/|\?|$)/, (route) => route.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
  return { ctx, page };
}
test('rows read', async () => { log(`locales ${JSON.stringify(Object.keys(ROWS).map((l) => `${l}:${Object.keys(ROWS[l]).join('+')}`))}`); });
for (const width of [390, 1280]) {
  for (const lang of ['en', 'ko', 'zh', 'ru'] as const) {
    test(`${lang} ${width}`, async ({ browser }) => {
      const { ctx, page } = await open(browser, width, lang);
      await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(9_000);
      const tabs = await page.locator('main button:visible, main [role="tab"]:visible').allInnerTexts();
      const want = ROWS[lang]?.NEWS_TAB_TOP;
      const body = clean(await page.locator('main').innerText().catch(() => ''));
      const dims = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth, lang: document.documentElement.lang }));
      log(`${lang} ${width}: tab row ${JSON.stringify(tabs.map(clean).slice(0, 8))}; "Top stories" row shown ${want ? tabs.map(clean).includes(want) : 'n/a'}; "For You" left ${/For You|为你推荐|맞춤|Для вас/i.test(body)}; page ${dims.scroll}/${dims.inner} (${dims.lang})`);
      await page.screenshot({ path: `qa/.shots/a3101-${lang}-${width}.png`, timeout: 20_000 });
      await ctx.close();
    });
  }
}
