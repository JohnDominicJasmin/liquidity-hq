/* ARENA LIST #1413, OPEN CHECK 18 (Dev's prep, 31 Dec 2026): A STORED "ar" GETS THE ENGLISH PAGE. Arabic is not offered; a browser that still holds `lhq_lang_v1` = "ar" and the cookie `lhq_lang` = "ar" must get English on a first load, with no cached labels.
 *   S1  the SERVER's HTML for /arena and /terms with that cookie: <html lang="en"> and not dir="rtl", and no Arabic letters in the HTML
 *   S2  the page at 390 px after it has loaded (the stored values set before the first script): <html lang="en" dir="ltr">, no Arabic letters in the visible text, the page's own labels are English
 *   S3  printed, not asserted (Dev's note: visual only): html[data-lang] after load, the cookie and the stored language after the client has run
 * Signed out; nothing is written or billed. Dispatch-only. */
import { test, expect } from '@playwright/test';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window (390 px)'); });
const ARABIC = /[\u0600-\u06FF\u0750-\u077F]/;

for (const path of ['/arena', '/terms']) {
  test(`stored "ar" on ${path}: the server HTML and the page are English at 390 px`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const url = new URL(path, baseURL ?? 'http://localhost:3000');
      await ctx.addCookies([{ name: 'lhq_lang', value: 'ar', url: url.origin }, { name: 'lhq_analytics_consent_v1', value: 'denied', url: url.origin }]);
      await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ar'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
      /* S1: the server's own HTML, with the cookie */
      const res = await ctx.request.get(url.toString()); expect(res.ok(), `${path} answered ${res.status()}`).toBeTruthy(); const html = await res.text();
      const tag = /<html[^>]*>/i.exec(html)?.[0] ?? ''; console.log(`[AR] ${path} server html tag: ${tag.slice(0, 200)}; Arabic letters in the server HTML: ${ARABIC.test(html)}`);
      expect(/\blang="en"/.test(tag), `${path} server <html> is not lang="en": ${tag.slice(0, 160)}`).toBe(true); expect(/\bdir="rtl"/.test(tag), `${path} server <html> is right-to-left: ${tag.slice(0, 160)}`).toBe(false);   /* no dir attribute = left to right (the default); Arabic would say rtl */
      expect(ARABIC.test(html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')), `${path}: Arabic letters in the server HTML`).toBe(false);
      /* S2: the loaded page */
      const page = await ctx.newPage(); await page.goto(url.toString(), { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000);
      const st = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, dataLang: document.documentElement.dataset.lang ?? null, text: document.body.innerText, stored: (() => { try { return localStorage.getItem('lhq_lang_v1'); } catch { return null; } })(), cookie: document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('lhq_lang=')) ?? null, h1: (document.querySelector('h1')?.textContent ?? '').trim().slice(0, 80) }));
      console.log(`[AR] ${path} loaded: lang=${st.lang} dir=${st.dir}; first heading ${JSON.stringify(st.h1)}; Arabic letters in the visible text: ${ARABIC.test(st.text)}`);
      expect(st.lang, `${path} <html lang> after load`).toBe('en'); expect(['', 'ltr'], `${path} <html dir> after load is ${JSON.stringify(st.dir)}`).toContain(st.dir); expect(ARABIC.test(st.text), `${path}: Arabic letters in the visible text`).toBe(false);
      expect(st.text.length, `${path}: the page drew text`).toBeGreaterThan(200);
      console.log(`[AR] ${path} S3 (printed, not asserted): data-lang=${JSON.stringify(st.dataLang)}, stored lhq_lang_v1=${JSON.stringify(st.stored)}, cookie ${JSON.stringify(st.cookie)}`);
    } finally { await ctx.close(); }
  });
}
