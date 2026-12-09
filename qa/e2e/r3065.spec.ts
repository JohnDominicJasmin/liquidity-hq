/* #3065 render check (QA): the Playbook in en/ko/zh/ru at 390 and 1280, on the runner's build of the PR head. The new label rows are in no database yet, so the test supplies them (read from the PR's own
 * SQL) to /api/labels. Nothing is written. Prints [A] lines. */
import { test, type Browser } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe.configure({ timeout: 600_000, retries: 0 });
const log = (t: string) => console.log(`[A] ${t}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const sql = readFileSync('supabase/migrations/20261210n_labels_playbook_plays.sql', 'utf8').split('-- ===================== DEV')[0];
const ROWS: Record<string, Record<string, string>> = {};
for (const line of sql.split('\n')) {
  const m = /^\('(PLAYBOOK_PLAY_\d+_(?:NAME|TEXT))','(\w+)','(.*)'\)[,;]?\s*$/.exec(line.trim());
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

test('rows read', async () => { log(`locales ${JSON.stringify(Object.keys(ROWS).map((l) => `${l}:${Object.keys(ROWS[l]).length}`))}`); });

for (const width of [390, 1280]) {
  for (const lang of ['en', 'ko', 'zh', 'ru'] as const) {
    test(`${lang} ${width}`, async ({ browser }) => {
      const { ctx, page } = await open(browser, width, lang);
      await page.goto('/playbook', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
      const names = await page.locator('.s-name').allInnerTexts();
      const texts = await page.locator('.s-text').allInnerTexts();
      const want1 = ROWS[lang]?.PLAYBOOK_PLAY_1_NAME;
      const dims = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth, lang: document.documentElement.lang }));
      const raw = names.filter((n) => /^PLAYBOOK_PLAY_/.test(n)).length;
      log(`${lang} ${width}: plays shown ${names.length}; first "${clean(names[0] ?? '').slice(0, 50)}" / "${clean(texts[0] ?? '').slice(0, 70)}"; play 1 row used ${want1 ? names.includes(want1) || names.map(clean).includes(clean(want1)) : 'n/a'}; raw keys shown ${raw}; page ${dims.scroll}/${dims.inner} (${dims.lang})`);
      await page.screenshot({ path: `qa/.shots/a3065-${lang}-${width}.png` });
      const box = page.locator('input[placeholder]').first();
      if (lang !== 'en' && names[0] && await box.count()) { const word = clean(names[0]).split(' ')[0]; await box.fill(word); await page.waitForTimeout(1_000); log(`${lang} ${width}: search "${word}" -> ${(await page.locator('.s-name').count())} plays`); }
      await ctx.close();
    });
  }
}
