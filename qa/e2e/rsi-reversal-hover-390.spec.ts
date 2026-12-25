/* T16 (row 160), the browser cell: the hover text of an RSI reversal marker is not cut off at 390 px. Runner, local database, Pro fixture A, the QA chart seam. Every reversal marker the chart holds (overlay name reversalWarning) that is in view is hovered; the tooltip
 * (position: fixed, centred on the pointer) must lie inside the window on both sides, whatever its wording, language (en and ru, the longest) or marker position. The markers come from the runner's synthetic candles: BTC, ETH and SOL on 5m, 15m and 1h are
 * tried until at least 3 markers have been hovered; a run that finds none says so (it does not pass). Dispatch: -f spec=rsi-reversal-hover-390 -f project=desktop. WHAT IT CANNOT PROVE: how the wording reads. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { readFileSync } from 'node:fs';

/* THE CANDLES ARE RECORDED REAL ONES (26 Dec): the runner's synthetic candles hold no divergence that meets the four limits since #3588, so run 51854323071 hovered nothing (a test-data fault). Offline, the app's own clearDivergences on these recordings gives clear divergences at: SOL 4h 29 bars from the end, SOL 1d 33, BTC 4h 52 (visible at 390 px). */
type Row = [number, string, string, string, string, string, number];
const REC: Record<string, Record<string, Row[]>> = {}; for (const sym of ['BTCUSDT', 'SOLUSDT']) { REC[sym] = {}; for (const iv of ['4h', '1d']) REC[sym][iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[]; }
const IVMAP: Record<string, string> = { '240': '4h', '4h': '4h', D: '1d', '1d': '1d' };

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Ov = { name: string; pixels: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string } };
const overlays = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } } }).__LHQ_QA_CHART__?.get().overlays ?? [])) as Promise<Ov[]>;

for (const lang of ['en', 'ru'] as const) test(`T16 hover ${lang}: the reversal tooltip is inside the window at 390`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: false } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await page.route(/\/api\/market\/klines\?/, async (r) => { const q = new URL(r.request().url()).searchParams; const iv = IVMAP[q.get('interval') ?? '']; const sym = q.get('symbol') ?? ''; const full = iv && REC[sym] ? REC[sym][iv] : undefined; if (!full) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = full.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) }); else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) }); });
  const found: string[] = []; const bad: string[] = []; let hovered = 0;
  try {
    for (const [coin, tf] of [['sol', '4h'], ['sol', '1d'], ['btc', '4h']] as Array<[string, string]>) {
      if (hovered >= 6) break;
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(8000);
      const box = await page.locator('.klc-canvas').first().boundingBox(); if (!box) continue;
      { const all = await overlays(page); const names = all.reduce((m: Record<string, number>, o) => { m[o.name] = (m[o.name] ?? 0) + 1; return m; }, {}); const snapC = await page.evaluate(() => { const s = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ timestamp: number }> } } }).__LHQ_QA_CHART__?.get(); return s ? `${s.candles.length} candles, last ${new Date(s.candles[s.candles.length - 1]?.timestamp ?? 0).toISOString()}` : 'no seam'; }); console.log(`[T16-DIAG] ${lang} ${coin} ${tf}: overlays ${JSON.stringify(names)}; chart ${snapC}; canvas ${Math.round(box.width)}x${Math.round(box.height)}`); }
      /* MOST MARKERS SIT LEFT OF THE VISIBLE PART (1,001 candles on a 356 px chart; PM, 26 Dec): drag the chart 200 px to the right until a marker is in view (up to 12 drags), then hover the markers that are */
      for (let k = 0; k < 12; k++) { const vis = (await overlays(page)).filter((x) => x.name === 'reversalWarning' && x.pixels[0]?.x != null && (x.pixels[0].x as number) > 30 && (x.pixels[0].x as number) < box.width - 30); if (vis.length) break; const cx = box.x + box.width / 2, cy = box.y + box.height * 0.4; await page.mouse.move(cx - 90, cy); await page.mouse.down(); await page.mouse.move(cx + 110, cy, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(700); }
      for (const o of (await overlays(page)).filter((x) => x.name === 'reversalWarning')) {
        const px = o.pixels[0]; if (!px || px.x == null || px.y == null) continue;
        const dir = o.extendData?.dir ?? 'bearish'; const x = box.x + px.x; const y = box.y + px.y + (dir === 'bearish' ? -24 : 24);   // the marker is drawn 24 px off its anchor
        console.log(`[T16-MARK] ${lang} ${coin} ${tf}: pixel ${Math.round(px.x)},${Math.round(px.y)} dir ${dir} -> pointer ${Math.round(x)},${Math.round(y)} (canvas x ${Math.round(box.x)}-${Math.round(box.x + box.width)}, y ${Math.round(box.y)}-${Math.round(box.y + box.height)})`);
        if (x < 4 || x > 386 || y < box.y || y > box.y + box.height) continue;
        await page.mouse.move(x, y); await page.waitForTimeout(250);
        const tip = page.locator('div[style*="position: fixed"][style*="translateX(-50%)"]').filter({ hasText: /./ }).last();
        if (!(await tip.isVisible().catch(() => false))) { const fixedEls = await page.locator('div[style*="position: fixed"]').evaluateAll((els) => els.slice(0, 6).map((e) => `${(e.textContent || '').trim().slice(0, 40)} @${(e as HTMLElement).style.cssText.slice(0, 70)}`)); console.log(`[T16-NOTIP] ${lang} ${coin} ${tf}: no tooltip at the pointer; position-fixed boxes: ${JSON.stringify(fixedEls)}`); continue; }
        const r = (await tip.boundingBox())!; hovered++; found.push(`${coin} ${tf} x=${Math.round(x)}`);
        console.log(`[T16-HOVER] ${lang} ${coin} ${tf}: marker at x ${Math.round(x)}, tooltip ${Math.round(r.x)} to ${Math.round(r.x + r.width)} of 390`);
        if (r.x < 0 || r.x + r.width > 390) bad.push(`${coin} ${tf}: the tooltip spans ${Math.round(r.x)} to ${Math.round(r.x + r.width)} (window 0 to 390)`);
      }
    }
    expect(hovered, 'CONTROL: no reversal marker could be hovered on the recorded candles, so nothing was measured').toBeGreaterThanOrEqual(3);
    expect(bad, `the hover text is cut off at 390 px (${lang})`).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
