/* #3048 render check (QA): About data line and landing "Pick your coins", 5 languages, 390 and 1280, on the runner's build of the PR head. The new label rows are not in any database yet, so the test
 * supplies them (read from the PR's own SQL) to /api/labels. Nothing is written. Prints [A] lines. */
import { test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe.configure({ timeout: 600_000, retries: 0 });
const log = (t: string) => console.log(`[A] ${t}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const LANGS = ['en', 'ko', 'zh', 'ru', 'ar'] as const;
const sql = readFileSync('supabase/migrations/20261210e_labels_about_prices_value.sql', 'utf8');
const NEW: Record<string, string> = {};
for (const m of sql.split('-- ===================== DEV')[0].matchAll(/\('ABOUT_DATA_SOURCE_PRICES_VALUE','(\w+)','((?:[^']|'')*)'\)/g)) NEW[m[1]] = m[2].replace(/''/g, "'");
const SP = /S&P|S&amp;P|标普|標普|스탠더드|S&P ?500|Эс-энд-пи|ستاندرد/i;

async function open(browser: Browser, width: number, lang: string) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); } catch { /* private */ } }, lang);
  await ctx.route(/\/api\/labels/, async (route) => {
    const loc = new URL(route.request().url()).searchParams.get('locale') ?? lang;
    const res = await route.fetch(); const body = await res.json().catch(() => null);
    if (body && NEW[loc]) { const m = body.labels ?? body; m.ABOUT_DATA_SOURCE_PRICES_VALUE = NEW[loc]; }
    await route.fulfill({ response: res, json: body });
  });
  await ctx.route(/\/(ingest|monitoring)(\/|\?|$)/, (route) => route.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
  return { ctx, page };
}
const wide = (page: Page) => page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth, dir: document.documentElement.dir, lang: document.documentElement.lang }));

test('rows read', async () => { log(`rows read from the SQL: ${JSON.stringify(Object.keys(NEW))}`); });

for (const width of [390, 1280]) {
  for (const lang of LANGS) {
    test(`${lang} ${width}`, async ({ browser }) => {
      const { ctx, page } = await open(browser, width, lang);
      await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(6_000);
      const about = clean(await page.locator('main').innerText());
      const row = about.split(/(?<=\))\s|\n/).find((s) => /Binance|바이낸스|币安|Бин|بينانس/.test(s) && /50/.test(s)) ?? '';
      const dims = await wide(page);
      log(`${lang} ${width} about: exact new row shown ${NEW[lang] ? about.includes(NEW[lang]) : 'n/a'}; row "${(about.match(/(Binance|바이낸스|币安)[^|]{0,120}50[^)）]{0,80}[)）]/) ?? ['none'])[0]}"`);
      log(`${lang} ${width} about: line "${row.slice(0, 160)}"; S&P left ${SP.test(about)}; page ${dims.scroll}/${dims.inner}, dir ${dims.dir}, lang ${dims.lang}`);
      await page.screenshot({ path: `qa/.shots/a3048-${lang}-${width}-about.png` });
      await page.goto(lang === 'en' ? '/' : `/${lang}`, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(7_000);
      const body = clean(await page.locator('body').innerText());
      const at = body.search(/Pick your coins|마켓 선택|选择市场|Выберите монеты|اختر/);
      const dims2 = await wide(page);
      log(`${lang} ${width} landing: "${at >= 0 ? body.slice(at, at + 190) : 'step not found'}"; S&P left ${SP.test(body)}; page ${dims2.scroll}/${dims2.inner}, dir ${dims2.dir}, lang ${dims2.lang}`);
      const step = page.getByText(/Pick your coins|마켓 선택|选择市场|Выберите монеты|اختر/).first();
      if (await step.count()) { await step.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(500); }
      await page.screenshot({ path: `qa/.shots/a3048-${lang}-${width}-landing.png` });
      await ctx.close();
    });
  }
}
