/* #2876 (owner item #130, QA): the Accumulation and Distribution tracker rows draw no text over text on a phone. Signed out against the branch build, read-only.
 * Measures every painted line of every text inside a row against every other. CONTROL: with the fix's rules switched off in the page, the same measurement must
 * find the overlap. Prints [TRK] lines. */
import { test, expect, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 300_000, retries: 0 });

const measure = (page: Page) => page.evaluate(() => {
  const rows = Array.from(document.querySelectorAll<HTMLElement>('.trk-row'));
  const overlaps: string[] = [];
  let marks = 0;
  for (const row of rows) {
    const texts: { name: string; rects: DOMRect[] }[] = [];
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const value = (n.textContent ?? '').trim(); if (!value) continue;
      const parent = n.parentElement!; if (parent.closest('[role="tooltip"]') || getComputedStyle(parent).visibility === 'hidden') continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
      if (rects.length) texts.push({ name: value, rects });
    }
    if (/\d+ of \d+ inputs/.test(row.innerText)) marks++;
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++)
      if (texts[i].rects.some((a) => texts[j].rects.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2.5)))
        overlaps.push(`${texts[i].name} / ${texts[j].name}`);
  }
  const edge = rows.filter((r) => r.getBoundingClientRect().right > window.innerWidth + 1).length;
  return { rows: rows.length, marks, overlaps: overlaps.length, first: overlaps.slice(0, 3), edge, sideways: document.documentElement.scrollWidth - window.innerWidth, sample: rows[0]?.innerText.replace(/\s+/g, ' ').slice(0, 120) ?? '' };
});

for (const width of [320, 360, 390, 767, 768, 1280] as const) for (const theme of ['dark', 'light'] as const) {
  test(`TRK /scanner ${width} ${theme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, theme);
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await page.goto('/scanner', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('.trk-row').first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(8_000);
      const fixed = await measure(page);
      await page.screenshot({ path: `qa/.shots/trk-${width}-${theme}.png` });
      let tapped: string | boolean = false;
      if (fixed.rows) tapped = await page.evaluate(() => { const b = document.querySelector<HTMLElement>('.trk-row .trk-main')!; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + 12, r.top + 8); return hit === b || b.contains(hit) ? true : `${hit?.tagName}.${String(hit?.className).slice(0, 30)}`; });
      await page.addStyleTag({ content: '.trk-row{flex-wrap:nowrap!important;justify-content:normal!important}.trk-main{flex:1 1 0%!important;flex-wrap:nowrap!important}.trk-reasons{order:0!important;flex:1 1 0%!important}' });
      await page.waitForTimeout(500);
      const without = await measure(page);
      console.log(`[TRK] ${width} ${theme}: ${JSON.stringify({ ...fixed, rowTapReachesButton: tapped, withFixOff: { overlaps: without.overlaps, first: without.first } })}`);
      expect(fixed.rows, 'CONTROL: no tracker row was drawn, so nothing was measured').toBeGreaterThan(0);
      expect.soft(fixed.overlaps, fixed.first.join(' ; ')).toBe(0);
      expect.soft(fixed.sideways).toBe(0);
      if (width <= 390) { expect.soft(fixed.marks, 'CONTROL: no row had the partial-inputs mark').toBeGreaterThan(0); expect.soft(without.overlaps, 'CONTROL: with the fix off the measurement found no overlap, so it proves nothing').toBeGreaterThan(0); }
    } finally { await ctx.close().catch(() => {}); }
  });
}
