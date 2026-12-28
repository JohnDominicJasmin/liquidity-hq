/* ARENA LIST #1413, TWO MEASURING PROBES FOR THE CUT TEXT FOUND IN RUSSIAN (QA, 28 Dec; PM rows 246 and 247). Read-only, runner build, stand-in market, paid AI fenced, nothing written. Prints "[CUTPROBE] ..." lines and attaches pictures.
 *   P1 (row 246) the market strip under the Arena header on a desktop window: for ru, en, ko and zh at every width from 981 to 1700 px (step 20), Pro account A: is the strip's content wider than its box (scrollWidth over clientWidth, the box is one 28 px line with overflow hidden) and WHICH item (the strip's items by their first words) runs past the right edge. Pictures of the strip in ru at 1280 and at the narrowest cut width.
 *   P2 (row 247) the brand word in the phone top bar: for ru and en, Free account B, Pro account A and a signed-out visitor, at 320, 360, 375, 390, 412, 430, 480 and 600 px: the brand word's text width against its box and what else sits in the bar. Pictures of the top bar for Free in ru at 360, 390 and 412. */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });
const say = (s: string) => console.log(`[CUTPROBE] ${s}`);

async function open(browser: Browser, who: 'a' | 'b' | 'out', lang: string, w: number, h: number) {
  const touch = w < 500;
  const init = (l: string) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_cookie_consent', 'denied'); localStorage.setItem('theme', 'dark'); } catch { /* private */ } };
  const ctx = who === 'out'
    ? await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark', ...(touch ? { hasTouch: true, isMobile: true } : {}) })
    : await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark', context: touch ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(init, lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, {});
  await serveShippedWords(page, lang); if (who !== 'out') await answerAccountLanguage(page, lang);
  if (who === 'out') await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
  await expect(page.locator('[data-arena-part="verdict-row"]').first()).toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(8000);
  return { ctx, page };
}
const strip = (page: Page) => page.evaluate(() => {
  const s = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; if (!s) return null; const r = s.getBoundingClientRect();
  const items = Array.from(s.querySelectorAll('.cms-strip-item')).map((e) => { const q = (e as HTMLElement).getBoundingClientRect(); return { t: ((e as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 22), right: Math.round(q.right), w: Math.round(q.width), clipped: q.right > r.right + 0.5 }; });
  const inner = (s.querySelector('.cms-strip') as HTMLElement | null); const cs = getComputedStyle(s);
  return { sw: s.scrollWidth, cw: s.clientWidth, h: Math.round(r.height), overflow: cs.overflowX, right: Math.round(r.right), innerSw: inner?.scrollWidth ?? 0, items };
});

test('P1 the market strip at 981-1700 px in ru, en, ko and zh (Pro): where it is cut and which item', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const table: Record<string, string> = {}; const narrowest: Record<string, number> = {};
  for (const lang of ['ru', 'en', 'ko', 'zh']) {
    const { ctx, page } = await open(browser, 'a', lang, 1280, 900);
    try {
      const cutAt: number[] = []; const rows: string[] = [];
      for (let w = 981; w <= 1700; w += 20) {
        await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(500);
        const s = await strip(page); if (!s) { rows.push(`${w}: no strip`); continue; }
        const cut = s.sw > s.cw + 1 || s.items.some((i) => i.clipped); if (cut) cutAt.push(w);
        rows.push(`${w}${cut ? ` CUT ${s.sw}/${s.cw} item(s) past the edge: ${s.items.filter((i) => i.clipped).map((i) => `"${i.t}"`).join(', ') || '(none past, content wider)'}` : ' ok'}`);
        if (lang === 'ru' && (w === 1281 || w === 1280) && cut) await test.info().attach(`strip-ru-${w}`, { body: await page.locator('[data-arena-part="market-strip"]').first().screenshot().catch(() => Buffer.from('')), contentType: 'image/png' });
      }
      if (lang === 'ru') { await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(600); await test.info().attach('strip-ru-1280', { body: await page.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 330 } }), contentType: 'image/png' }); if (cutAt.length) { await page.setViewportSize({ width: Math.min(...cutAt), height: 900 }); await page.waitForTimeout(600); await test.info().attach(`strip-ru-${Math.min(...cutAt)}`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: Math.min(...cutAt), height: 330 } }), contentType: 'image/png' }); } }
      table[lang] = cutAt.length ? `cut from ${Math.min(...cutAt)} to ${Math.max(...cutAt)} px (${cutAt.length} of 37 widths)` : 'never cut'; narrowest[lang] = cutAt.length ? Math.min(...cutAt) : 0;
      say(`P1 ${lang}: ${table[lang]}`); for (const r of rows.filter((x) => /CUT/.test(x)).slice(0, 40)) say(`P1 ${lang} ${r}`);
    } finally { await ctx.close().catch(() => undefined); }
  }
  say(`P1 summary: ${JSON.stringify(table)}`); expect(Object.keys(table).length).toBe(4);
});

test('P2 the brand word in the phone top bar at 320-600 px for ru and en: Free, Pro, signed out', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  for (const lang of ['ru', 'en']) for (const who of ['b', 'a', 'out'] as const) {
    const { ctx, page } = await open(browser, who, lang, 390, 844);
    try {
      const out: string[] = [];
      for (const w of [320, 360, 375, 390, 412, 430, 480, 600]) {
        await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(700);
        const m = await page.evaluate(() => { const b = document.querySelector('.tnav-mbrand') as HTMLElement | null; if (!b) return null; const bar = b.closest('header, nav, .tnav') as HTMLElement | null; const kids = bar ? Array.from(bar.querySelectorAll('a, button')).map((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return { t: ((e as HTMLElement).innerText || (e as HTMLElement).getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 14), w: Math.round(r.width) }; }).filter((k) => k.w > 0).slice(0, 8) : []; return { text: (b.innerText || '').trim(), sw: b.scrollWidth, cw: b.clientWidth, barW: Math.round(bar?.getBoundingClientRect().width ?? 0), kids }; });
        out.push(m ? `${w}: "${m.text}" ${m.sw}/${m.cw}${m.sw > m.cw + 1 ? ' CUT' : ' ok'} (bar ${m.barW}; ${m.kids.map((k) => `${k.t}:${k.w}`).join(' ')})` : `${w}: no brand word`);
        if (lang === 'ru' && who === 'b' && [360, 390, 412].includes(w)) await test.info().attach(`topbar-free-ru-${w}`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: w, height: 120 } }), contentType: 'image/png' });
      }
      say(`P2 ${lang} ${who === 'b' ? 'Free' : who === 'a' ? 'Pro' : 'signed out'}: ${out.join(' | ')}`);
    } finally { await ctx.close().catch(() => undefined); }
  }
});
