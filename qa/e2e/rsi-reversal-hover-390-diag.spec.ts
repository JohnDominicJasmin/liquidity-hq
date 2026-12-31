/* T16 (row 160), the browser cell: the hover text of an RSI reversal marker is not cut off at 390 px. Runner, local database, Pro fixture A, the QA chart seam. Every reversal marker the chart holds (overlay name reversalWarning) that is in view is hovered; the tooltip
 * (position: fixed, centred on the pointer) must lie inside the window on both sides, whatever its wording, language (en and ru, the longest) or marker position. The markers come from the runner's synthetic candles: BTC, ETH and SOL on 5m, 15m and 1h are
 * tried until at least 3 markers have been hovered; a run that finds none says so (it does not pass). Dispatch: -f spec=rsi-reversal-hover-390 -f project=desktop. WHAT IT CANNOT PROVE: how the wording reads. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { clearSavedStrategyOfA } from './_accountState';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Ov = { name: string; pixels: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string } };
const overlays = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } } }).__LHQ_QA_CHART__?.get().overlays ?? [])) as Promise<Ov[]>;

for (const lang of ['en', 'ru'] as const) test(`T16 hover ${lang}: the reversal tooltip is inside the window at 390`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: false } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  /* 1 Jan: with a strategy picked the RSI reversal circles are left out ON PURPOSE (owner 2026-12-26, PM 2026-12-28: the ribbon's general marks give way to the strategy's own). They show with no strategy / Let the read choose, so the account's saved strategy is cleared first. */
  await clearSavedStrategyOfA();
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const found: string[] = []; const bad: string[] = []; let hovered = 0;
  try {
    for (const coin of ['btc', 'eth', 'sol']) for (const tf of ['5m', '15m', '1h']) {
      if (hovered >= 6) break;
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(8000);
      const box = await page.locator('.klc-canvas').first().boundingBox(); if (!box) continue;
      { const sn = await page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => { strategy: string | null; candles: unknown[]; overlays: Array<{ name: string }> } } }).__LHQ_QA_CHART__?.get() ?? null); const names: Record<string, number> = {}; for (const o of sn?.overlays ?? []) names[o.name] = (names[o.name] ?? 0) + 1; console.log(`[S5D] ${lang} ${coin} ${tf}: strategy ${sn?.strategy} candles ${sn?.candles.length} overlays ${JSON.stringify(names)}`); }
      for (const o of (await overlays(page)).filter((x) => x.name === 'reversalWarning')) {
        const px = o.pixels[0]; if (!px || px.x == null || px.y == null) continue;
        const dir = o.extendData?.dir ?? 'bearish'; const x = box.x + px.x; const y = box.y + px.y + (dir === 'bearish' ? -24 : 24);   // the marker is drawn 24 px off its anchor
        if (x < 4 || x > 386 || y < box.y || y > box.y + box.height) continue;
        await page.mouse.move(x, y); await page.waitForTimeout(250);
        const tip = page.locator('div[style*="position: fixed"][style*="translateX(-50%)"]').filter({ hasText: /./ }).last();
        if (!(await tip.isVisible().catch(() => false))) continue;
        const r = (await tip.boundingBox())!; hovered++; found.push(`${coin} ${tf} x=${Math.round(x)}`);
        console.log(`[T16-HOVER] ${lang} ${coin} ${tf}: marker at x ${Math.round(x)}, tooltip ${Math.round(r.x)} to ${Math.round(r.x + r.width)} of 390`);
        if (r.x < 0 || r.x + r.width > 390) bad.push(`${coin} ${tf}: the tooltip spans ${Math.round(r.x)} to ${Math.round(r.x + r.width)} (window 0 to 390)`);
      }
    }
    expect(hovered, 'CONTROL: no reversal marker could be hovered on the synthetic candles, so nothing was measured').toBeGreaterThanOrEqual(3);
    expect(bad, `the hover text is cut off at 390 px (${lang})`).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
