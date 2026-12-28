/* QA: THE NEW ARENA IN RUSSIAN AND KOREAN, SIDEWAYS SCROLL AND CUT TEXT (2026-12-23).
 *
 * WHY: the regression of the new Arena ran with English words, because this release's label rows (migration 20261222c) are in no label table yet, so every language read English on the runner. The header's
 * verdict row broke in ru and ko at once (see arena-header-verdicts.spec.ts). This pass looks at the REST of the new Arena in those two languages: the page at 1280 px, and at 390 px every one of the seven tabs, the
 * four header buttons, the toolbar, the panel titles. It measures only two things, once per screen state:
 *   - the page is not wider than the window;
 *   - no visible text is cut (an element with overflow hidden / clip / ellipsis whose content is wider than its box; scrolling rows are not counted).
 * Words: what ships (every label migration of this checkout laid over /api/labels, see _shippedLabels.ts), so a branch that shortens the words is read from its own migration file. The account's saved language is
 * answered as ru / ko on the page's own settings read (nothing is written). Pro account A, signed in, 15m BTC with the runner's synthetic feed. Dispatch-only (QA_SWEEP), project desktop. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

const LANGS = ['ru', 'ko'];

/** The measuring step (the same rule as P6 of arena-phone-layout.spec.ts). */
const measure = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
    if (out.length >= 12 || e.children.length > 3 || e.classList.contains('sr-only') || e.closest('.sr-only, .nav-drawer') || e.matches('[data-testid="strategy-call-desc"]') || e.matches('.strat-call-levels, .strat-call-reason-clamp'))   /* a line that ends in an ellipsis ON PURPOSE and opens in place (StrategyCallBox.tsx: the watched levels and the clamped reason) */ continue;
    const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis')) out.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 28)} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 40)}"`);
  }
  return { cut: out, sideways: document.documentElement.scrollWidth - innerWidth, width: document.documentElement.scrollWidth };
});

test.describe('The new Arena in ru and ko: sideways scroll and cut text', () => {
  test.describe.configure({ timeout: 300_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const lang of LANGS) test(`L1 ${lang}: 1280 px page and 390 px page with each of its seven tabs, no sideways scroll and no cut text`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      const L = await serveShippedWords(page, lang); await answerAccountLanguage(page, lang);
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
      await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'the verdict row is in the header').toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(9000);
      const shown = (await page.locator('[data-verdict="timeframes"] .arena-verdict-label-full').first().textContent())?.trim();
      expect(shown, `the signed-in page is not in ${lang} (the label is ${JSON.stringify(shown)}, the shipped word ${JSON.stringify(L.ARENA_VERDICT_TIMEFRAMES)})`).toBe(L.ARENA_VERDICT_TIMEFRAMES);

      const bad: string[] = []; const states: string[] = [];
      const check = async (tag: string) => {
        const m = await measure(page); states.push(`${tag}: width ${m.width}, cut ${m.cut.length}`);
        if (m.sideways > 0) bad.push(`${lang} ${tag}: the page is ${m.width} wide in the window (${m.sideways} px sideways)`);
        for (const c of m.cut) bad.push(`${lang} ${tag}: cut text: ${c}`);
      };
      /* 1280: the page as it opens, then each of the three wide tabs */
      await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(900); await check('1280 as opened');
      const wide = page.locator('[data-arena-tab-wide]'); const nWide = await wide.count();
      for (let i = 0; i < nWide; i++) { const t = wide.nth(i); const name = ((await t.getAttribute('data-arena-tab-wide')) ?? String(i)); if (!(await t.isVisible())) continue; await t.click(); await page.waitForTimeout(900); await check(`1280 tab ${name}`); }
      /* 390: the page as it opens, then each of the seven tabs with a real tap */
      await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(1500); await check('390 as opened');
      const tabs = await page.locator('[data-testid="arena-tabs"] [data-arena-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab') as string));
      expect(tabs.length, 'the seven phone tabs are there').toBeGreaterThanOrEqual(7);
      for (const id of tabs) { const t = page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${id}"]`).first(); await t.scrollIntoViewIfNeeded(); await t.click(); await page.waitForTimeout(900); await check(`390 tab ${id}`); }
      console.log(`[LANGFIT] ${lang}\n  ${states.join('\n  ')}`);
      expect(bad, `the new Arena in ${lang} breaks:\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
});
