/* #2957 pictures (QA), runner build. Signed out, writes answered by the test. The disabled look is forced on the drawn chips just before the picture: the app only disables them
 * briefly (plan still loading) or for a coin with no such layer. Pictures go to qa/.shots, named by SIDE. Prints [A] lines. */
import { test, expect } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const SIDE = 'before';
test.describe.configure({ timeout: 600_000, retries: 0 });

test(`strategy panel disabled chips, ${SIDE}`, async ({ browser }) => {
  for (const width of [390, 1280]) for (const theme of ['light', 'dark'] as const) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
    await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installSyntheticSocket(page); await installPaidAiFence(page);
    await page.goto('/arena', { waitUntil: 'domcontentloaded', timeout: 150_000 });
    await page.waitForTimeout(12_000);
    const panel = page.locator('.strat-panel').first();
    const found = await panel.count();
    if (!found) { console.log(`[A] ${width} ${theme}: no strategy panel drawn`); await page.screenshot({ path: `qa/.shots/${SIDE}-arena-${width}-${theme}-page.png`, fullPage: true }); await ctx.close(); continue; }
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `qa/.shots/${SIDE}-arena-${width}-${theme}-screen.png` });
    const looks = await page.evaluate(() => {
      const pick = (sel: string) => Array.from(document.querySelectorAll<HTMLButtonElement>(`.strat-panel ${sel}`));
      const out: string[] = [];
      for (const sel of ['button.strat-ind-chip', 'button.strat-layer-chip']) {
        const all = pick(sel); const half = all.filter((_, i) => i % 2 === 1); half.forEach((b) => { b.disabled = true; });
        const s = half[0] ? getComputedStyle(half[0]) : null;
        out.push(`${sel}: ${all.length} drawn, ${half.length} shown disabled${s ? `, colour ${s.color} opacity ${s.opacity} cursor ${s.cursor}` : ''}`);
      }
      return out;
    });
    await page.waitForTimeout(500);
    console.log(`[A] ${SIDE} ${width} ${theme}: ${looks.join(' | ')}`);
    await panel.screenshot({ path: `qa/.shots/${SIDE}-arena-${width}-${theme}-panel.png` });
    expect.soft(await panel.locator('button:disabled').count()).toBeGreaterThan(0);
    await ctx.close();
  }
});
