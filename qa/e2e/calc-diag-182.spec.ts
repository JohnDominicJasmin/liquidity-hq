import { test } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';
import { gotoGuarded } from './_shared';

/* ROW 182 (V13): WHY DID calc-live-fill-3595 NEVER FIND ITS TAB BUTTONS ON a7d3a6c11? Opens /calc signed out at 390 and 1280 and prints the url, every button's text and the first words of the page. Read only. */
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 120_000 });
for (const [w, h] of [[1280, 900], [390, 844]] as Array<[number, number]>) test(`calc diag ${w}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page);
  try {
    await gotoGuarded(page, '/calc?coin=eth'); await page.waitForTimeout(15_000);
    const btn = await page.locator('button').evaluateAll((els) => els.slice(0, 60).map((e) => `${(e as HTMLElement).className.split(' ')[0]}:${(e.textContent || '').trim().slice(0, 22)}`));
    const body = ((await page.locator('body').innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 260);
    console.log(`[CALCD] ${w}: url ${page.url()}; presets ${await page.locator('button.ps-preset').count()}; buttons: ${btn.join(' | ')}; text: "${body}"`);
  } finally { await ctx.close().catch(() => {}); }
});
