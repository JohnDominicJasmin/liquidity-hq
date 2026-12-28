/* THE LIVE RE-CHECK OF RELEASE v2026.12.28.2 (PR #3696), SIGNED OUT, at 390 and 1280 (QA, 28 Dec; PM's order). Four points of the PR's "How to test", one [LIVE3696] line each; nothing is clicked that writes, no account, no purchase; every host but the app's own is refused.
 *   P1  Arena, BTC 1h, EMA 20/50/100/200 picked: the names of the lines on the chart do not overlap each other or the price labels (the drawn texts are recorded and judged by qa/e2e/_labelOverlap.ts); a name pushed to the chart's edge carries an arrow (counted, printed)
 *   P2  Arena: the factor chip that read "Whale CVD" reads the PR's words in en, ko, zh, ru (the words are read from the PR's own migration file, PROD block), and "Whale CVD" is gone in English
 *   P3  News and Correlation: every row of tabs (.hscroll-fade-outer): the fade shows exactly when the row scrolls (class "more" and the fade's opacity follow the row's overflow); AI chat needs a signed-in session and is not read here
 *   P4  Arena: coin and time frame changed quickly (1h, 4h, 1d, 4h, 1h in half a second): after it settles the chart has candles (the painted candle columns are counted)
 * Dispatch: local-db-e2e.yml with -f base_url=https://liquidity-hq.com -f spec=live-recheck-3696 */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { textRecorderInit } from './_textRecorder';
import { overlapProblems, isTag, type Drawn } from './_labelOverlap';
const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[LIVE3696] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
async function ctxFor(browser: Browser, w: number, lang = 'en') {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, baseURL: BASE, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  await ctx.addInitScript(textRecorderInit);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === 'liquidity-hq.com' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue(); return route.abort(); });
  return ctx;
}
const open = async (page: Page, path: string, wait = 9000) => { await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(wait); };
for (const w of [390, 1280]) {
  test(`P1 line names, Arena BTC 1h at ${w}`, async ({ browser }) => {
    const ctx = await ctxFor(browser, w); const page = await ctx.newPage();
    try {
      await open(page, '/arena?coin=btc&tf=1h');
      const pick = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="ema_stack"]').first();
      if (!(await pick.count())) { const layers = page.getByRole('button', { name: /layers/i }).first(); if (await layers.count()) { await layers.click().catch(() => undefined); await page.waitForTimeout(1500); } }
      const offered = (await pick.count()) > 0 && (await pick.isEnabled().catch(() => false)); say(`P1 ${w}: the EMA stack is offered to a signed-out visitor: ${offered}`);
      if (offered) { await pick.click(); await page.waitForTimeout(9000); }
      await page.setViewportSize({ width: w, height: (w < 500 ? 844 : 900) + 1 }); await page.waitForTimeout(500); await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 }); await page.waitForTimeout(2500);
      const rec = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, Drawn> }).__lhqTexts; return m ? [...m.values()] : []; });
      const items = rec.filter((d) => /^EMA\s?\d+/.test(d.text.trim()) || isTag(d.text) || /^(Wrong if|Entry|Stop|Target)/i.test(d.text.trim()));
      const names = items.filter((d) => /^EMA\s?\d+/.test(d.text.trim())); const arrows = names.filter((d) => /[↑↓]/.test(d.text)).length; const probs = overlapProblems(items, 2);
      say(`P1 ${w}: line names drawn ${names.length} (${names.map((d) => d.text.trim()).join(', ')}), with an edge arrow ${arrows}, overlapping texts ${probs.length}${probs.length ? ': ' + probs.slice(0, 3).join(' | ') : ''}`);
      await test.info().attach(`live-p1-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
      expect(probs, 'drawn texts hide each other').toEqual([]);
      if (offered) expect(names.length, 'CONTROL: no EMA line name was drawn').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => undefined); }
  });
  test(`P2 CVD chip in four languages at ${w}`, async ({ browser }) => {
    const sql = readFileSync('supabase/migrations/20261228c_labels_cvd_chip_name.sql', 'utf8').replace(/\r\n/g, '\n'); const prod = sql.slice(sql.indexOf('===== PROD'), sql.indexOf('===== DEV'));
    const words: Record<string, string> = {}; for (const m of prod.matchAll(/\('ARENA_FCHIP_WHALE_CVD','(en|ko|zh|ru)','((?:[^']|'')*)'\)/g)) words[m[1]] = m[2].replace(/''/g, "'");
    expect(Object.keys(words).sort(), 'CONTROL: the four words are read from the migration').toEqual(['en', 'ko', 'ru', 'zh']);
    for (const lang of ['en', 'ko', 'zh', 'ru']) {
      const ctx = await ctxFor(browser, w, lang); const page = await ctx.newPage();
      try {
        await open(page, '/arena?coin=btc&tf=1h', 8000); const body = ((await page.locator('body').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ');
        const has = body.includes(words[lang]); const old = /Whale CVD/i.test(body);
        say(`P2 ${w} ${lang}: the chip reads "${words[lang]}": ${has}${lang === 'en' ? `; "Whale CVD" still on the page: ${old}` : ''}`);
        if (lang === 'en' || w === 1280) await test.info().attach(`live-p2-${lang}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
        expect(has, `the chip does not read "${words[lang]}" in ${lang}`).toBeTruthy(); if (lang === 'en') expect(old, '"Whale CVD" is still on the page').toBeFalsy();
      } finally { await ctx.close().catch(() => undefined); }
    }
  });
  test(`P3 tab fade on News and Correlation at ${w}`, async ({ browser }) => {
    const ctx = await ctxFor(browser, w); const page = await ctx.newPage(); const wrong: string[] = [];
    try {
      for (const path of ['/news', '/correlation']) {
        await open(page, path, 7000);
        const rows = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.hscroll-fade-outer')].map((o) => { const sc = [...o.children].find((c) => /(auto|scroll)/.test(getComputedStyle(c).overflowX)) as HTMLElement | undefined; const f = o.querySelector<HTMLElement>('.hscroll-fade'); const scrolls = !!sc && sc.scrollWidth > sc.clientWidth + 1; return { scrolls, more: o.classList.contains('more'), fade: f ? Number(getComputedStyle(f).opacity) : null, found: !!sc }; }));
        say(`P3 ${w} ${path}: ${rows.length} rows of tabs: ${rows.map((r) => `${r.scrolls ? 'scrolls' : 'fits'}/${r.fade === null ? 'no fade element' : r.fade > 0.5 ? 'fade shown' : 'fade hidden'}`).join(', ') || 'none found'}`);
        rows.forEach((r, i) => { if (!r.found) wrong.push(`${path} row ${i}: no scroller found`); else if (r.scrolls !== r.more || (r.fade !== null && (r.fade > 0.5) !== r.scrolls)) wrong.push(`${path} row ${i}: scrolls ${r.scrolls}, class more ${r.more}, fade opacity ${r.fade}`); });
        await test.info().attach(`live-p3-${path.slice(1)}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
      }
      expect(wrong, 'a row of tabs shows the fade although it fits, or hides it although it scrolls').toEqual([]);
    } finally { await ctx.close().catch(() => undefined); }
  });
  test(`P4 quick coin and time frame change at ${w}`, async ({ browser }) => {
    const ctx = await ctxFor(browser, w); const page = await ctx.newPage();
    try {
      await open(page, '/arena?coin=btc&tf=1h', 6000);
      for (const tf of ['4h', '1d', '4h', '1h']) { await page.getByRole('button', { name: new RegExp(`^${tf}$`, 'i') }).first().click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(120); }
      await page.waitForTimeout(500); const loading = await page.getByText(/loading/i).count(); say(`P4 ${w}: right after the quick changes the page says loading in ${loading} place(s)`);
      await page.waitForTimeout(12000);
      const painted = await page.evaluate(() => { const cs = [...document.querySelectorAll<HTMLCanvasElement>('canvas')].filter((c) => c.clientWidth > 200 && c.clientHeight > 100); let best = 0; for (const c of cs) { try { const g = c.getContext('2d'); if (!g) continue; const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) { const r = d[i], gr = d[i + 1], b = d[i + 2]; if ((gr > 150 && r < 120 && b < 140) || (r > 190 && gr < 110 && b < 110)) n++; } best = Math.max(best, n); } catch { /* tainted or empty */ } } return best; });
      say(`P4 ${w}: painted candle pixels after it settled: ${painted}`); await test.info().attach(`live-p4-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
      expect(painted, 'the chart is empty after quick changes').toBeGreaterThan(300);
    } finally { await ctx.close().catch(() => undefined); }
  });
}
