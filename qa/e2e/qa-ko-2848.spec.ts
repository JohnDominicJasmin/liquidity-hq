/* qa 28483577 (QA): the new translations on the test site: app footer, calendar event names, /learn glossary and its search, /privacy. Korean, Chinese, Russian, signed out,
 * read only. Dispatch with base_url = the qa site. */
import { test, expect } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed test site');
test.describe.configure({ timeout: 600_000, retries: 0 });
const OWN = { ko: /[가-힣]/, zh: /[一-鿿]/, ru: /[Ѐ-ӿ]/ } as const;
const EVENTS_EN = /FOMC Rate Decision|Nonfarm Payrolls|Consumer Price Index|Producer Price Index|Personal Consumption Expenditures|Gross Domestic Product|Retail Sales|Fed Speaker/g;
const FOOTER_EN = /provides data analytics and software tools|Educational Use|Trading Risk|No Investment Advice|Data Sources|No Affiliation/g;
const GLOSSARY_EN = /A 0-100 momentum gauge|The total number of futures|A periodic payment|forced closure of a leveraged|Order Flow & Positioning|Risk & Position Sizing/g;

for (const lang of ['ko', 'zh', 'ru'] as const) {
  test(`translations ${lang}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage();
    for (const path of ['/dashboard', '/econ-calendar', '/learn', '/privacy']) {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 });
      /* wait for the wording itself: on the small test server a first visit took up to 13 s (run 47941225669) */
      const waited = Date.now(); await page.waitForFunction((re) => new RegExp(re).test((document.querySelector('footer') as HTMLElement | null)?.innerText ?? ''), OWN[lang].source, { timeout: 60_000 }).catch(() => {});
      console.log(`[K] ${lang} ${path}: language in the footer after ${((Date.now() - waited) / 1000).toFixed(1)} s`); await page.waitForTimeout(3_000);
      for (const s of await page.locator('footer summary, footer [aria-expanded="false"]').all()) await s.click({ timeout: 3_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const text = await page.evaluate(() => document.body.innerText);
      const events = [...new Set(text.match(EVENTS_EN) ?? [])]; const footer = [...new Set(text.match(FOOTER_EN) ?? [])]; const glossary = [...new Set(text.match(GLOSSARY_EN) ?? [])];
      const keys = [...new Set(text.match(/\b(PF_[A-Z_]+|ECON_EVENT_[A-Z]+|LEARN_[A-Z_]+)\b/g) ?? [])];
      console.log(`[K] ${lang} ${path}: English event names ${JSON.stringify(events)}, English footer ${JSON.stringify(footer)}, English glossary ${JSON.stringify(glossary)}, key names ${JSON.stringify(keys)}, in-language ${OWN[lang].test(text)}`);
      await page.screenshot({ path: `qa/.shots/tr-${lang}-${path.slice(1)}.png`, fullPage: true });
      expect.soft(OWN[lang].test(text), `${path}: nothing in ${lang}`).toBe(true);
      expect.soft(events, `${path}: English event names`).toEqual([]); expect.soft(footer, `${path}: English footer`).toEqual([]); expect.soft(keys).toEqual([]);
      if (path === '/learn') {
        expect.soft(glossary, 'English glossary text').toEqual([]);
        const box = page.locator('input[type="search"], input[placeholder]').first();
        const count = async (q: string) => { await box.fill(q); await page.waitForTimeout(800); return (await page.evaluate(() => (document.querySelector('main') ?? document.body).innerText.length)); };
        const all = await count(''); const rsi = await count('RSI'); const nothing = await count('zzzqqq');
        console.log(`[K] ${lang} /learn search: page text ${all} with nothing typed, ${rsi} for "RSI", ${nothing} for a word that matches nothing`);
        expect.soft(rsi, 'searching RSI finds nothing').toBeGreaterThan(nothing); expect.soft(rsi).toBeLessThan(all);
      }
    }
    await ctx.close();
  });
}
