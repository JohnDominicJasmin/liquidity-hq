import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* THE OWNER'S PICTURES, 25 Dec 2026 (PM): before and after for #3591 (Arena Open Interest follows the chart's timeframe, 4h) and #3588 (the RSI reversal marker's hover text), dark, at 1280 and 390.
 * Run the SAME file on a branch with the change and on one without (runner build, local database, Pro fixture A, the QA chart seam); each picture's name carries the commit of the build it came from, so a "before" and an "after" cannot be mixed up.
 * Public market data only, nothing real: the open-interest answers are STUBBED with one fixed series (OI rises 0.002 % a minute, price 0.001 % a minute, so the 1 hour change and the 4 hour change differ on screen), the candles are the runner's synthetic ones.
 * Pictures land in qa/pictures/ and are uploaded by the workflow step of the same name. Dispatch-only. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const SHA = (() => { try { return execFileSync('git', ['rev-parse', '--short=9', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const WIDTHS = [{ w: 1280, h: 900 }, { w: 390, h: 844 }];
const STEP: Record<string, number> = { '5m': 5, '5min': 5, '15m': 15, '15min': 15, '30m': 30, '30min': 30, '1h': 60, '2h': 120, '4h': 240, '1d': 1440 };

/** one fixed open-interest series for any period and limit the app asks for: newest sample at the last period boundary, oldest first (Binance) */
async function stubOpenInterest(page: Page) {
  const T0 = Date.now() - 48 * 3_600_000;
  await page.route(/\/api\/proxy\?(?=[^#]*type=oi-hist)/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const step = (STEP[q.get('period') ?? '5m'] ?? 5) * 60_000; const n = Number(q.get('limit') ?? 13);
    const newest = Math.floor(Date.now() / step) * step; const rows: unknown[] = [];
    for (let k = n - 1; k >= 0; k--) { const t = newest - k * step; const m = (t - T0) / 60_000; const oi = 100_000 * (1 + 0.00002 * m), px = 50_000 * (1 + 0.00001 * m); rows.push({ symbol: 'BTCUSDT', sumOpenInterest: String(oi), sumOpenInterestValue: String(oi * px), timestamp: t }); }
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
}

for (const { w, h } of WIDTHS) test(`X1 pictures ${w}: Arena 4h Open Interest (${SHA})`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); await stubOpenInterest(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(12_000);
    await page.screenshot({ path: `${DIR}/x1-oi-4h-${w}-${SHA}-page.png` });
    /* the strip/card that carries the label: the smallest visible element whose own text mentions Open Interest */
    const label = page.locator('text=/Open Interest|\\bOI\\b/ >> visible=true').first();
    const shown = await label.isVisible().catch(() => false);
    console.log(`[PIC] X1 ${w} ${SHA}: label visible ${shown}; text "${shown ? ((await label.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 80) : ''}"`);
    if (shown) { const box = await label.locator('xpath=ancestor::*[self::div or self::section][2]').first().boundingBox().catch(() => null); if (box) await page.screenshot({ path: `${DIR}/x1-oi-4h-${w}-${SHA}-strip.png`, clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(w, box.width + 16), height: Math.min(h, box.height + 16) } }); }
    /* the same on 1h: before the change both look alike, after it the label and figure follow */
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(10_000);
    await page.screenshot({ path: `${DIR}/x1-oi-1h-${w}-${SHA}-page.png` });
  } finally { await ctx.close().catch(() => {}); }
});

type Ov = { name: string; pixels: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string } };
const overlays = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } } }).__LHQ_QA_CHART__?.get().overlays ?? [])) as Promise<Ov[]>;

for (const { w, h } of WIDTHS) test(`T16 pictures ${w}: RSI reversal marker hover (${SHA})`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', context: { hasTouch: false } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  let taken = 0;
  try {
    for (const coin of ['btc', 'eth', 'sol', 'xrp', 'bnb', 'doge']) for (const tf of ['5m', '15m', '1h', '4h']) {
      if (taken >= 2) break;
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(8000);
      const box = await page.locator('.klc-canvas').first().boundingBox(); if (!box) continue;
      for (const o of (await overlays(page)).filter((x) => x.name === 'reversalWarning')) {
        if (taken >= 2) break;
        const px = o.pixels[0]; if (!px || px.x == null || px.y == null) continue;
        const dir = o.extendData?.dir ?? 'bearish'; const x = box.x + px.x; const y = box.y + px.y + (dir === 'bearish' ? -24 : 24);
        if (x < box.x + 6 || x > box.x + box.width - 6 || y < box.y || y > box.y + box.height) continue;
        await page.mouse.move(x, y); await page.waitForTimeout(300);
        const tip = page.locator('div[style*="position: fixed"][style*="translateX(-50%)"]').filter({ hasText: /./ }).last();
        if (!(await tip.isVisible().catch(() => false))) continue;
        const r = (await tip.boundingBox())!; const text = ((await tip.innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
        taken++; console.log(`[PIC] T16 ${w} ${SHA}: ${coin} ${tf} ${dir}: tooltip ${Math.round(r.x)} to ${Math.round(r.x + r.width)} of ${w}: "${text.slice(0, 160)}"`);
        await page.screenshot({ path: `${DIR}/t16-rsi-hover-${w}-${SHA}-${taken}.png` });
        await page.screenshot({ path: `${DIR}/t16-rsi-hover-${w}-${SHA}-${taken}-crop.png`, clip: { x: Math.max(0, Math.min(x, w) - 200), y: Math.max(0, y - 140), width: Math.min(400, w), height: 220 } });
      }
    }
    expect(taken, 'CONTROL: no reversal marker could be hovered on the synthetic candles').toBeGreaterThanOrEqual(1);
  } finally { await ctx.close().catch(() => {}); }
});

/* THE OWNER SAID MOST REVERSAL MARKERS ARE NOISE (PM, 25 Dec): the SAME synthetic candles, coins and timeframes before and after #3588, 1280 wide, zoomed out so many markers show; the count of reversal markers the chart holds (all loaded bars) and how many of them are inside the picture. */
for (const coin of ['btc', 'eth', 'sol']) for (const tf of ['15m', '1h', '4h']) test(`T16 marker count 1280: ${coin} ${tf} (${SHA})`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(8000);
    const box = await page.locator('.klc-canvas').first().boundingBox(); if (!box) return;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(250); }
    await page.waitForTimeout(1500);
    const ovs = (await overlays(page)).filter((x) => x.name === 'reversalWarning');
    const inView = ovs.filter((o) => { const px = o.pixels[0]; return px && px.x != null && px.x >= 0 && px.x <= box.width; });
    const bull = ovs.filter((o) => o.extendData?.dir === 'bullish').length;
    console.log(`[PIC] T16-COUNT ${SHA} ${coin} ${tf}: markers held ${ovs.length} (bullish ${bull}, bearish ${ovs.length - bull}), inside the picture ${inView.length}`);
    await page.screenshot({ path: `${DIR}/t16-count-${coin}-${tf}-1280-${SHA}.png` });
  } finally { await ctx.close().catch(() => {}); }
});
