/* OPEN CHECK 2 (box c8065142743): /terms keeps the founding price in en, ko, zh and ru. Runner build, signed out, labels as the local database serves them (the rows production serves today), nothing written.
 *   T1 the Subscriptions section is on the page in that language and names the number 50 beside the founding price
 *   T2 it says the price is kept while the subscription runs without a break, including a monthly/annual switch, and that it ends with the subscription (printed, read by a person; asserted only by the words of the language: en by its sentence, the others by the number 50 and the script of that language)
 *   T3 390 and 1280, dark, no sideways scroll, the section is not cut
 * Prints "[TERMS2] ..." lines with the section text, attaches a picture of the section. Dispatch-only. */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 180_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[TERMS2] ${s}`);
const SCRIPT: Record<string, RegExp> = { en: /[A-Za-z]/, ko: /[가-힯]/, zh: /[一-鿿]/, ru: /[Ѐ-ӿ]/ };
for (const lang of ['en', 'ko', 'zh', 'ru']) for (const w of [1280, 390]) test(`T ${lang} ${w}: the Terms Subscriptions section names the first 50 and the founding price`, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, baseURL: baseURL!, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); } catch { /* private */ } }, [lang]);
  if (baseURL && lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: baseURL }]);
  const page = await ctx.newPage();
  try {
    await page.goto('/disclaimer', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(5000);
    const m = await page.evaluate(() => {
      const vis = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      const ps = Array.from(document.querySelectorAll('p, li, div')).filter((e) => e.children.length === 0 && vis(e) && /\b50\b|50[명位人]/.test(e.textContent ?? '') && (e.textContent ?? '').length > 80);
      const p = ps[0] as HTMLElement | undefined;
      const r = p?.getBoundingClientRect();
      return { text: (p?.textContent ?? '').replace(/\s+/g, ' ').trim(), count: ps.length, sw: p ? p.scrollWidth : 0, cw: p ? p.clientWidth : 0, right: r ? Math.round(r.right) : 0, docW: document.documentElement.scrollWidth, vw: window.innerWidth, lang: document.documentElement.lang };
    });
    say(`${lang} ${w}: html lang ${m.lang}; paragraphs naming 50: ${m.count}; text: ${m.text}`);
    const el = page.locator('p, li, div').filter({ hasText: /\b50\b|50[명位人]/ }).filter({ hasNot: page.locator('p, li, div') }).first();
    const shot = await el.screenshot().catch(() => null); if (shot) await test.info().attach(`terms-${lang}-${w}`, { body: shot, contentType: 'image/png' });
    const full = await page.screenshot({ path: `${DIR}/terms-${lang}-${w}.png` }).catch(() => null); if (full) await test.info().attach(`terms-page-${lang}-${w}`, { body: full, contentType: 'image/png' });
    expect(m.count, 'a paragraph names the number 50').toBeGreaterThan(0);
    expect(SCRIPT[lang].test(m.text), `the paragraph is in ${lang}`).toBe(true);
    if (lang !== 'en') expect(/founding|first 50/i.test(m.text), 'no English sentence in a translated page').toBe(false); else { expect(/first 50 paying members/i.test(m.text)).toBe(true); expect(/founding price/i.test(m.text)).toBe(true); expect(/without a break/i.test(m.text)).toBe(true); expect(/monthly and annual/i.test(m.text)).toBe(true); }
    expect(m.sw, 'the paragraph is not cut').toBeLessThanOrEqual(m.cw + 1); expect(m.docW, 'no sideways scroll').toBeLessThanOrEqual(m.vw + 1);
  } finally { await ctx.close().catch(() => {}); }
});
