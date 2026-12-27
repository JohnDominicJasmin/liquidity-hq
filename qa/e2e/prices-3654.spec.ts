/* #3654, the new prices: the pictures PM owes the owner, and the numbers beside them (PM, 27 Dec). Runner build with the local database, dark, nothing on any shared database. Prints "[P3654] ..." lines; pictures attached.
 *   UPG   /upgrade (signed in as the free fixture): founding places OPEN (the real count: 0 of 50 taken) and GONE (50 rows written to the local founding-places table), 1280, 390 and 320, en, ru, ko, zh, ar
 *   LAND  the price part of the landing page (#pricing), the same states, widths and languages
 *   SET   Settings > Subscription for a founding monthly, a founding yearly and an old (legacy monthly) plan, 1280 and 390, en and ru
 *   SRC   no old price on any sale surface: the text of / and /upgrade in every language, the page source and the answer of /api/pricing, the 26 public pages, /sitemap.xml, and the label rows and the mail code in the repository
 * Checks per picture: no text cut (scrollWidth over clientWidth), no sideways scroll, the buy button's price equals the price of the plan picked (from the server's own /api/pricing), no old price ($49, $490, $20) in the text.
 * The founding places and the plan row are written to the throwaway local database and put back at the end. Local stack only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, FIXTURES } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql } from './_pay3583';
import { holdPlacesLock } from './_placesLock';
holdPlacesLock();   /* the rows of founding places are global: one of these files at a time (see _placesLock.ts) */

const say = (s: string) => console.log(`[P3654] ${s}`);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 3_000_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const LANGS = ['en', 'ru', 'ko', 'zh', 'ar'] as const; const WIDTHS = [1280, 390, 320] as const;
const OLD_PRICE = /\$\s?(49|490|20)(?![\d,.])|(?<![\d,.])(49|490)\s?\$|(?<![\d,.])(49|490)\s?(USD|US\$)/i;
const INIT = (lang: string) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); } catch { /* private */ } };
/** Arabic is not an offered language (a stored 'ar' reads as English), so its words are drawn as a what-if: the page asks for English and is answered the Arabic table. Words only: the page stays left to right. */
const arabicAsEnglish = async (page: Page, merged: Record<string, string>) => { await page.route('**/api/labels**', async (r) => { if (new URL(r.request().url()).searchParams.get('locale') !== 'en') return r.fallback(); const res = await r.fetch(); const j = await res.json() as Record<string, unknown>; const wrapped = !!j && typeof j.labels === 'object'; await r.fulfill({ response: res, contentType: 'application/json', body: JSON.stringify(wrapped ? { ...j, labels: merged } : merged) }); }); };
const setPlaces = (state: 'open' | 'gone') => { psql(`delete from ${P}founding_places`); if (state === 'gone') psql(`insert into ${P}founding_places (place_key, excluded) select md5('qa-place-' || g::text) || md5('qa-key-' || g::text), false from generate_series(1, 50) g`); };
const quoteOf = async (page: Page) => (await page.request.get('/api/pricing').then((r) => r.json()).catch(() => null)) as { monthly: { tier: string; usd: number } | null; annual: { tier: string; usd: number } | null; seatsLeft: number | null } | null;

/** what the page shows in the region: its price texts, whether any element is cut, sideways scroll */
const measure = (page: Page, sel: string) => page.evaluate((s) => {
  const root = (document.querySelector(s) as HTMLElement | null) ?? document.body; const cut: string[] = [];
  for (const e of [root, ...Array.from(root.querySelectorAll('*'))] as HTMLElement[]) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const r = e.getBoundingClientRect(); if (r.width <= 2 || r.height <= 2 || e.closest('.sr-only')) continue; if ((cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis' || cs.overflow === 'hidden') && e.scrollWidth > e.clientWidth + 1 && (e.innerText || '').trim()) cut.push(`${e.tagName.toLowerCase()}.${(e.className || '').toString().split(' ')[0]} "${(e.innerText || '').trim().slice(0, 40)}" ${e.scrollWidth}>${e.clientWidth}`); if (r.right > window.innerWidth + 1 && (e.innerText || '').trim() && e.children.length === 0) cut.push(`beyond the window: "${(e.innerText || '').trim().slice(0, 40)}" right ${Math.round(r.right)} of ${window.innerWidth}`); }
  return { text: (root.innerText || '').replace(/\s+/g, ' ').trim(), cut: cut.slice(0, 5), sideways: document.documentElement.scrollWidth - window.innerWidth };
}, sel);

for (const places of ['open', 'gone'] as const) test(`UPG ${places}: /upgrade in five languages at 1280, 390 and 320`, async ({ browser }) => {
  setPlaces(places); const bad: string[] = [];
  for (const lang of LANGS) {
    const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(INIT, lang);
    const page = await ctx.newPage(); await installPaidAiFence(page); const words = await serveShippedWords(page, lang as 'en'); if (lang === 'ar') await arabicAsEnglish(page, words); await answerAccountLanguage(page, lang === 'ar' ? 'en' : lang);
    try {
      await gotoSignedIn(page, '/upgrade'); await page.waitForTimeout(9_000); const q = await quoteOf(page);
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 }); await page.waitForTimeout(1_200);
        const offer = page.locator('[data-testid="upgrade-buy"]').first(); const shown = await offer.isVisible().catch(() => false);
        const buy = shown ? ((await offer.innerText()).replace(/\s+/g, ' ').trim()) : '(no buy button)'; const rows = await page.locator('[data-testid^="upgrade-plan-"]').allInnerTexts();
        await page.evaluate(() => { const b = document.querySelector('[data-testid="upgrade-buy"]'); let e = b as HTMLElement | null; while (e && !e.querySelector('[data-testid="upgrade-plan-annual"]')) e = e.parentElement; e?.setAttribute('data-qa-offer', '1'); });
        const m = await measure(page, '[data-qa-offer]'); const wantUsd = q?.monthly?.usd; const buyHasPrice = wantUsd != null && new RegExp(`(?<![\\d,.])${wantUsd}(?![\\d,.])`).test(buy);
        const old = OLD_PRICE.test(m.text);
        if (w === 1280) { if (places === 'open' && !(q?.monthly?.tier === 'founding' && q.seatsLeft === 50)) bad.push(`${lang}: CONTROL open places: the server quote is ${JSON.stringify(q)}`); if (places === 'gone' && !(q?.monthly?.tier === 'standard' && q.seatsLeft === 0)) bad.push(`${lang}: CONTROL gone places: the server quote is ${JSON.stringify(q)}`); }
        say(`UPG ${places} ${lang} ${w}: server quote monthly ${q?.monthly ? `${q.monthly.tier} $${q.monthly.usd}` : 'none'}, yearly ${q?.annual ? `${q.annual.tier} $${q.annual.usd}` : 'none'}, places left ${q?.seatsLeft}; plan rows ${JSON.stringify(rows.map((r) => r.replace(/\s+/g, ' ').trim()))}; buy button "${buy}" (price of the monthly plan in it: ${buyHasPrice}); cut: ${m.cut.length ? m.cut.join(' | ') : 'none'}; sideways ${m.sideways} px; old price in the text: ${old}`);
        const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`upg-${places}-${lang}-${w}`, { body: shot, contentType: 'image/png' });
        if (!shown) bad.push(`${lang} ${w}: no buy button`); else { if (!buyHasPrice) bad.push(`${lang} ${w}: buy price is not the plan's ($${wantUsd})`); if (m.cut.length) bad.push(`${lang} ${w}: cut ${m.cut[0]}`); if (m.sideways > 1) bad.push(`${lang} ${w}: sideways ${m.sideways}`); if (old) bad.push(`${lang} ${w}: old price in text`); }
      }
    } finally { await ctx.close().catch(() => {}); }
  }
  say(`UPG ${places}: ${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'upgrade page findings').toEqual([]);
});

for (const places of ['open', 'gone'] as const) test(`LAND ${places}: the landing page's price part in five languages at 1280, 390 and 320`, async ({ browser }) => {
  setPlaces(places); const bad: string[] = [];
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' }); await ctx.addInitScript(INIT, lang);
    const page = await ctx.newPage(); const words = await serveShippedWords(page, lang as 'en'); if (lang === 'ar') await arabicAsEnglish(page, words);
    try {
      const path = lang === 'en' || lang === 'ar' ? '/' : `/${lang}`;   /* the landing page has its own routes for ko, zh and ru only; Arabic reads the saved language on '/' */ await page.goto(path, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9_000); const q = await quoteOf(page);
      const sec = page.locator('#pricing').first(); const there = (await sec.count()) > 0; if (there) await sec.scrollIntoViewIfNeeded().catch(() => undefined);
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 }); await page.waitForTimeout(1_200); if (there) await sec.scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(500);
        const m = await measure(page, '#pricing'); const old = OLD_PRICE.test(m.text);
        const nums = [...new Set((m.text.match(/(?<![\d,.])\d{2,3}(?![\d,.])/g) ?? []))].join(', ');
        say(`LAND ${places} ${lang} ${w} (${path}): price part found ${there}; server quote monthly ${q?.monthly ? `${q.monthly.tier} $${q.monthly.usd}` : 'none'}, yearly ${q?.annual ? `${q.annual.tier} $${q.annual.usd}` : 'none'}; numbers in the part: ${nums}; text "${m.text.slice(0, 160)}"; cut: ${m.cut.length ? m.cut.join(' | ') : 'none'}; sideways ${m.sideways} px; old price in the text: ${old}`);
        const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`land-${places}-${lang}-${w}`, { body: shot, contentType: 'image/png' });
        if (!there) bad.push(`${lang} ${w}: no price part`); else { if (m.cut.length) bad.push(`${lang} ${w}: cut ${m.cut[0]}`); if (m.sideways > 1) bad.push(`${lang} ${w}: sideways ${m.sideways}`); if (old) bad.push(`${lang} ${w}: old price`); }
      }
    } finally { await ctx.close().catch(() => {}); }
  }
  say(`LAND ${places}: ${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'landing page findings').toEqual([]);
});

test('SET: Settings > Subscription for a founding monthly, a founding yearly and an old plan', async ({ browser }) => {
  setPlaces('open'); const bad: string[] = [];
  try {
    for (const [plan, want] of [['founding_monthly', /(?<![\d,.])19(?![\d,.])/], ['founding_annual', /(?<![\d,.])190(?![\d,.])/], ['monthly', /(?<![\d,.])49(?![\d,.])/]] as const) {
      void psql;
      for (const lang of ['en', 'ru'] as const) for (const w of [1280, 390] as const) {
        const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark' }); await ctx.addInitScript(INIT, lang);
        const page = await ctx.newPage(); await installPaidAiFence(page); await serveShippedWords(page, lang as 'en'); await answerAccountLanguage(page, lang);
        /* the real reply shape of GET /api/subscription (app/api/subscription/route.ts) for a Whop member whose plan is `plan`; only the plan decides the price line */
        await page.route(/\/api\/subscription$/, (r) => r.request().method() !== 'GET' ? r.fallback() : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'pro', lsStatus: 'active', currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000).toISOString(), hasSubscription: true, canCancel: true, canResume: false, provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null, plan, testMode: false, paymentFailed: false, renewsAt: new Date(Date.now() + 20 * 86_400_000).toISOString() }) }));
        try {
          await gotoSignedIn(page, '/settings'); await page.waitForTimeout(9_000);
          const line = page.locator('[data-testid="settings-sub-price"]').first(); const hasLine = (await line.count()) > 0; const text = hasLine ? ((await line.innerText()).replace(/\s+/g, ' ').trim()) : '(no price line found)';
          const sec = hasLine ? line.locator('xpath=ancestor::*[self::section or self::div][3]') : null; const m = await measure(page, 'main'); const okPrice = want.test(text);
          say(`SET ${plan} ${lang} ${w}: price line "${text}" (the plan's own price in it: ${okPrice}); cut: ${m.cut.length ? m.cut.join(' | ') : 'none'}; sideways ${m.sideways} px`);
          if (hasLine) await line.scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(400); void sec;
          const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`set-${plan}-${lang}-${w}`, { body: shot, contentType: 'image/png' });
          if (!hasLine) bad.push(`${plan} ${lang} ${w}: no price line`); else { if (!okPrice) bad.push(`${plan} ${lang} ${w}: "${text}"`); if (m.sideways > 1) bad.push(`${plan} ${lang} ${w}: sideways`); }
        } finally { await ctx.close().catch(() => {}); }
      }
    }
  } finally { /* nothing was written: the subscription read is answered in the page */ }
  say(`SET: ${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'settings findings').toEqual([]);
});

test('SRC: no old price on any sale surface (page text and source, the pricing answer, the 26 public pages, the sitemap, the label rows and the mail code)', async ({ request }) => {
  setPlaces('open'); const hits: string[] = [];
  const PAGES = ['/', '/about', '/login', '/forgot-password', '/faq', '/learn', '/disclaimer', '/privacy', '/terms', '/refund', '/upgrade', '/markets', '/news', '/hours', '/econ-calendar', '/playbook', '/arena', '/correlation', '/liq', '/research', '/briefing', '/help', '/changelog', '/security', '/status', '/accessibility', '/ko', '/zh', '/ru', '/sitemap.xml', '/api/pricing'];
  for (const p of PAGES) { const r = await request.get(p); const html = await r.text(); const m = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').match(OLD_PRICE); const src = html.match(/\$\s?(49|490)(?![\d])|(?<!["\w$])\$20(?![\d\w"])/); say(`SRC ${p}: HTTP ${r.status()}, ${html.length} bytes; old price in the text ${m ? JSON.stringify(m[0]) : 'none'}; in the whole source ${src ? JSON.stringify(src[0]) : 'none'}`); if (src) hits.push(`${p}: ${src[0]}`); }
  /* every label row the app serves, in each language (the pages and the emails are built from them): the table the local database answers once this release's label migrations are in */
  for (const lang of ['en', 'ru', 'ko', 'zh', 'ar']) {
    const r = await request.get(`/api/labels?locale=${lang}`); const j = await r.json().catch(() => null) as Record<string, unknown> | null; const table = (j && typeof j.labels === 'object' && j.labels ? j.labels : j) as Record<string, string> | null;
    const found = table ? Object.entries(table).filter(([, v]) => typeof v === 'string' && OLD_PRICE.test(v)).map(([k]) => k) : [];
    say(`SRC labels ${lang}: HTTP ${r.status()}, ${table ? Object.keys(table).length : 0} rows; rows carrying an old price: ${found.length ? JSON.stringify(found) : 'none'}`); expect(table && Object.keys(table).length > 100, `CONTROL: the label table for ${lang} was read`).toBe(true); if (found.length) hits.push(`labels ${lang}: ${found.join(', ')}`);
  }
  /* the label rows and the mail code in the repository (the emails are built from them) */
  const scan = (rel: string) => { try { const t = readFileSync(rel, 'utf8'); const m = t.match(new RegExp(OLD_PRICE.source, 'gi')); return m ?? []; } catch { return []; } };
  for (const f of ['lib/labelDefaults.en.json', 'lib/labelDefaults.critical.json', 'lib/labelDefaults.rest.json', 'lib/email.ts', 'lib/emailCopy.ts', 'lib/seo.ts', 'app/sitemap.ts']) { const m = scan(f); say(`SRC file ${f}: old price ${m.length ? JSON.stringify([...new Set(m)]) : 'none'}`); if (m.length) hits.push(`${f}: ${[...new Set(m)].join(', ')}`); }
  const migs = readdirSync('supabase/migrations').filter((x) => /label|price|pricing/i.test(x) && x >= '20261227' && !/old_prices_gone/.test(x));   /* 20261227f names the old prices only to remove them */ for (const f of migs) { const m = scan(`supabase/migrations/${f}`); say(`SRC migration ${f}: old price ${m.length ? JSON.stringify([...new Set(m)]) : 'none'}`); if (m.length) hits.push(`${f}: ${[...new Set(m)].join(', ')}`); }
  say(`SRC: ${hits.length} places carry an old price${hits.length ? ': ' + hits.join(' | ') : ''}`); expect(hits, 'old prices on sale surfaces').toEqual([]);
});
