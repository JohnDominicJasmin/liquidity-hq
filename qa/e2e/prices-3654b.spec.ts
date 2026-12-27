/* #3654 round 2 (PM, 27 Dec), on the head that fixes the Russian plan rows and the 320 table. Runner build, local database, dark, nothing written to any shared database. Prints "[P3654B] ...".
 *   ROWS   /upgrade, plan rows: at 390 and 320, ru against en: the row's inner width, the name and the amount (width, text width), the free space between them; no text cut; no sideways scroll; one pass of all five languages at 320
 *   YEARLY the Yearly plan clicked once: the button's price equals the yearly price ($190 places open, $290 gone) in all five languages at 1280 and 390
 *   PIXELS English /upgrade at 1280, 390 and 320: pictures of the offer with the clock chip and the chart picture hidden, for a pixel comparison between two heads (done outside, on the attached files)
 *   PRO    the landing page's Pro card at 390 and 320 in the five languages, places open and gone: the picture is of the Pro card itself */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql } from './_pay3583';
import { holdPlacesLock } from './_placesLock';
holdPlacesLock();   /* the rows of founding places are global: one of these files at a time (see _placesLock.ts) */

const say = (s: string) => console.log(`[P3654B] ${s}`);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 3_000_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const LANGS = ['en', 'ru', 'ko', 'zh', 'ar'] as const;
const INIT = (lang: string) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); localStorage.setItem('theme', 'dark'); } catch { /* private */ } };
const setPlaces = (state: 'open' | 'gone') => { psql(`delete from ${P}founding_places`); if (state === 'gone') psql(`insert into ${P}founding_places (place_key, excluded) select md5('qa-place-' || g::text) || md5('qa-key-' || g::text), false from generate_series(1, 50) g`); };
const arabicAsEnglish = async (page: Page, merged: Record<string, string>) => { await page.route('**/api/labels**', async (r) => { if (new URL(r.request().url()).searchParams.get('locale') !== 'en') return r.fallback(); const res = await r.fetch(); const j = await res.json() as Record<string, unknown>; const wrapped = !!j && typeof j.labels === 'object'; await r.fulfill({ response: res, contentType: 'application/json', body: JSON.stringify(wrapped ? { ...j, labels: merged } : merged) }); }); };
const wordsFor = async (page: Page, lang: string) => { const words = await serveShippedWords(page, lang as 'en'); if (lang === 'ar') await arabicAsEnglish(page, words); };
const openUpgrade = async (browser: import('@playwright/test').Browser, lang: string, w: number) => {
  const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark' }); await ctx.addInitScript(INIT, lang === 'ar' ? 'en' : lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); await wordsFor(page, lang); await answerAccountLanguage(page, lang === 'ar' ? 'en' : lang);
  await gotoSignedIn(page, '/upgrade'); await page.waitForSelector('[data-testid="upgrade-buy"]', { timeout: 30_000 }); await page.waitForTimeout(6_000);
  return { ctx, page };
};
/** the plan rows' numbers: the row's inner box, and in it the name and the amount, and the free space between them */
const rowMetrics = (page: Page) => page.evaluate(() => {
  const out: Record<string, unknown> = {};
  for (const p of ['annual', 'monthly']) {
    const row = document.querySelector(`[data-testid="upgrade-plan-${p}"]`) as HTMLElement | null; if (!row) { out[p] = null; continue; }
    const cs = getComputedStyle(row); const rb = row.getBoundingClientRect(); const inner = rb.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
    const name = row.querySelector('.uo-name') as HTMLElement | null; const amt = row.querySelector('.uo-amt') as HTMLElement | null; const dot = row.querySelector('.uo-dot') as HTMLElement | null;
    const nb = name?.getBoundingClientRect(); const ab = amt?.getBoundingClientRect(); const db = dot?.getBoundingClientRect();
    const lines = (e: HTMLElement | null) => e ? Math.round(e.getBoundingClientRect().height / (parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.2)) : 0;
    out[p] = { rowW: Math.round(rb.width), inner: Math.round(inner), dotW: db ? Math.round(db.width) : 0, nameW: nb ? Math.round(nb.width) : 0, nameTextW: name ? name.scrollWidth : 0, nameLines: lines(name), amtW: ab ? Math.round(ab.width) : 0, amtTextW: amt ? amt.scrollWidth : 0, amtLines: lines(amt), gapNameAmt: nb && ab ? Math.round(ab.left - nb.right) : null, rowH: Math.round(rb.height), clipped: !!(name && name.scrollWidth > name.clientWidth + 1) || !!(amt && amt.scrollWidth > amt.clientWidth + 1) };
  }
  out.sideways = document.documentElement.scrollWidth - window.innerWidth;
  return out;
});

test('ROWS: the plan rows in ru against en at 390 and 320, and all five languages at 320', async ({ browser }) => {
  setPlaces('open'); const bad: string[] = [];
  for (const [lang, w] of [['en', 390], ['ru', 390], ['en', 320], ['ru', 320], ['ko', 320], ['zh', 320], ['ar', 320]] as const) {
    const { ctx, page } = await openUpgrade(browser, lang, w);
    try {
      const m = await rowMetrics(page) as Record<string, any>; say(`ROWS ${lang} ${w}: sideways ${m.sideways} px; yearly ${JSON.stringify(m.annual)}; monthly ${JSON.stringify(m.monthly)}`);
      const shot = await page.locator('[data-testid="upgrade-plan-annual"]').locator('xpath=..').screenshot().catch(() => null); if (shot) await test.info().attach(`rows-${lang}-${w}`, { body: shot, contentType: 'image/png' });
      if (m.sideways > 1) bad.push(`${lang} ${w}: sideways ${m.sideways}`); for (const p of ['annual', 'monthly']) { const r = m[p]; if (!r) bad.push(`${lang} ${w}: no ${p} row`); else { if (r.clipped) bad.push(`${lang} ${w}: ${p} row clipped`); if (r.gapNameAmt !== null && r.gapNameAmt < 4) bad.push(`${lang} ${w}: ${p} name and amount ${r.gapNameAmt} px apart`); } }
    } finally { await ctx.close().catch(() => {}); }
  }
  say(`ROWS: ${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'plan row findings').toEqual([]);
});

for (const places of ['open', 'gone'] as const) test(`YEARLY ${places}: the Yearly plan clicked once, the button price is the yearly price`, async ({ browser }) => {
  setPlaces(places); const want = places === 'open' ? 190 : 290; const bad: string[] = [];
  for (const lang of LANGS) for (const w of [1280, 390] as const) {
    const { ctx, page } = await openUpgrade(browser, lang, w);
    try {
      const q = await (await page.request.get('/api/pricing')).json() as { annual: { usd: number; tier: string } | null };
      await page.locator('[data-testid="upgrade-plan-annual"]').click(); await page.waitForTimeout(800);
      const buy = (await page.locator('[data-testid="upgrade-buy"]').innerText()).replace(/\s+/g, ' ').trim(); const ok = new RegExp(`(?<![\\d,.])${want}(?![\\d,.])`).test(buy) && q.annual?.usd === want;
      const checked = await page.locator('[data-testid="upgrade-plan-annual"] input').isChecked();
      say(`YEARLY ${places} ${lang} ${w}: server yearly ${q.annual ? `${q.annual.tier} $${q.annual.usd}` : 'none'}; yearly row selected ${checked}; button "${buy}"; price in button is $${want}: ${ok}`);
      if (w === 390 && (lang === 'en' || lang === 'ru')) { const shot = await page.screenshot().catch(() => null); if (shot) await test.info().attach(`yearly-${places}-${lang}-${w}`, { body: shot, contentType: 'image/png' }); }
      if (!ok || !checked) bad.push(`${lang} ${w}: "${buy}" (selected ${checked}, server ${q.annual?.usd})`);
    } finally { await ctx.close().catch(() => {}); }
  }
  say(`YEARLY ${places}: ${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'yearly price findings').toEqual([]);
});

test('PIXELS: English /upgrade at 1280, 390 and 320, clock chip and chart picture hidden', async ({ browser }) => {
  setPlaces('open');
  for (const w of [1280, 390, 320] as const) {
    const { ctx, page } = await openUpgrade(browser, 'en', w);
    try {
      await page.addStyleTag({ content: 'img, picture, [class*="delayed"], [data-testid*="delay"], .chip-delayed { visibility: hidden !important; } *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }' });
      await page.evaluate(() => { for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (/Delayed as of|Live|Reconnecting/.test(e.childElementCount === 0 ? (e.textContent || '') : '')) e.style.visibility = 'hidden'; } });
      await page.mouse.move(0, 0); await page.waitForTimeout(800);
      const shot = await page.screenshot({ fullPage: true }); await test.info().attach(`px-en-${w}`, { body: shot, contentType: 'image/png' });
      const m = await rowMetrics(page); say(`PIXELS en ${w}: ${JSON.stringify(m)}`);
    } finally { await ctx.close().catch(() => {}); }
  }
});

for (const places of ['open', 'gone'] as const) test(`PRO ${places}: the landing page's Pro card at 390 and 320 in five languages`, async ({ browser }) => {
  setPlaces(places);
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); await ctx.addInitScript(INIT, lang === 'ar' ? 'en' : lang);
    const page = await ctx.newPage(); await wordsFor(page, lang);
    try {
      await page.goto(lang === 'en' || lang === 'ar' ? '/' : `/${lang}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8_000);
      for (const w of [390, 320] as const) {
        await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(1_000);
        const card = page.locator('#pricing > div > div').nth(1); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
        const text = ((await card.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(); const isPro = /\bPro\b/.test(text) && /\$\s?(19|29)/.test(text); const freeCard = /\$0\b/.test(text) && !/\$\s?(19|29)/.test(text);
        const shot = await card.screenshot().catch(() => null); if (shot) await test.info().attach(`pro-${places}-${lang}-${w}`, { body: shot, contentType: 'image/png' });
        say(`PRO ${places} ${lang} ${w}: card text starts "${text.slice(0, 70)}"; it is the Pro card: ${isPro}; it is the Free card: ${freeCard}`); expect(isPro && !freeCard, `${lang} ${w}: the picture is of the Pro card`).toBe(true);
      }
    } finally { await ctx.close().catch(() => {}); }
  }
});
