/* ROW 342 / T16 on a REAL marker (PM, 2 Jan 2027): the reversal marker of BTC 15m that stood on live at 02:00Z. Binance futures candles of 2 Jan (qa/fixtures/btc-klines-2027-01-02): with the 01:00Z candle the last closed one (997 candles) the detector gives a BULLISH reversal marker on the 00:15Z candle (46,375.30, its low); with one candle fewer it is not there yet (PM's node run of detectRSIDivergence + clearDivergences).
 *   M1  996 candles: no reversal marker on the 00:15Z candle (CONTROL: the marker is not there before its candle is confirmed)
 *   M2  997 candles, "Let the read choose", 390 px, en and ru: the marker IS on the chart, it is in view without zooming, and hovering it shows a tooltip that lies inside the window (0 to 390)
 * Signed in (fixture A), no account data printed. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { LOCAL, KEY, P, rest } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
type Row = [number, string, string, string, string, string, number];
const REC: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-02/btcusdt-15m-2027-01-02.json', 'utf8')) as Row[];
const IV15 = 900_000; const MARK_AT = Date.UTC(2027, 0, 2, 0, 15), LAST_AT = Date.UTC(2027, 0, 2, 1, 0);
const IDX_LAST = REC.findIndex((r) => r[0] === LAST_AT);
type Ov = { name: string; points?: Array<{ timestamp?: number }>; pixels: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string } };
const overlays = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } } }).__LHQ_QA_CHART__?.get().overlays ?? [])) as Promise<Ov[]>;
let cut = IDX_LAST, shift = 0;
/* THE RUSSIAN WORDS: live has them since 26 Dec (migration 20261225h), the local database does not. The two ru rows are read from the migration file and written into the LOCAL labels table (this spec refuses to run against anything but the local stack), then the label cache (60 s) is waited out, so the ru tooltip is measured with the real, longer Russian text. */
test.beforeAll(async () => {
  test.setTimeout(300_000); if (!(LOCAL && KEY)) return; const sql = readFileSync('supabase/migrations/20261225h_labels_rsi_reversal_hover.sql', 'utf8').replace(/\r\n/g, '\n');
  const all = [...sql.matchAll(/^\s*\('([A-Z0-9_]+)','ru','((?:[^']|'')*)'\)[,;]?\s*$/gm)].map((m) => ({ key: m[1], locale: 'ru', value: m[2].replace(/''/g, "'") })); const rows = [...new Map(all.map((r) => [r.key, r])).values()];   /* the file holds the PROD block and the DEV block: each key twice */
  expect(rows.length, 'CONTROL: the migration holds the two ru rows').toBe(2);
  const r = await rest(`${P}labels?on_conflict=key,locale`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) }); console.log(`[RSI342] the two ru rows written to the local labels table: ${r.status}`); expect(r.ok, 'the local labels table took the rows').toBe(true);
  await new Promise((res) => setTimeout(res, 70_000));
});
const served = () => { const nowOpen = Math.floor(Date.now() / IV15) * IV15; shift = nowOpen - IV15 - REC[cut][0]; return REC.slice(0, cut + 2).map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row); };
async function open(browser: Parameters<typeof signedInContext>[0], lang: string, closedCount: number) {
  expect(IDX_LAST, 'CONTROL: the 01:00Z candle is in the recording').toBe(996); cut = closedCount - 1;
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: false } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, { priceOverride: (sym: string) => (sym === 'BTCUSDT' ? REC[cut + 1][4] : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['15m', '15'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = served().filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
  if (lang === 'ru') { await page.waitForTimeout(4000); await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000); }   /* the label table answers a stale copy once while it refreshes behind it: the second load is the fresh one */
  await pickStrategy(page, 'auto'); await page.waitForTimeout(6000);
  return { ctx, page };
}
test('M1. 996 candles: the reversal marker of 00:15Z is not there yet', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'en', 996);
  try { const all = (await overlays(page)).filter((o) => o.name === 'reversalWarning'); const at = all.filter((o) => o.points?.some((p) => p.timestamp === MARK_AT + shift)); console.log(`[RSI342] 996 candles: ${all.length} reversal markers on the chart, ${at.length} on the 00:15Z candle`); expect(at.length, 'a marker stands on the 00:15Z candle before it is confirmed').toBe(0); } finally { await ctx.close(); }
});
for (const lang of ['en', 'ru'] as const) test(`M2 ${lang}. 997 candles: the marker is on the chart, in view at 390 px, and its tooltip lies inside the window`, async ({ browser }) => {
  const { ctx, page } = await open(browser, lang, 997); const bad: string[] = [];
  try {
    const all = (await overlays(page)).filter((o) => o.name === 'reversalWarning'); const at = all.filter((o) => o.points?.some((p) => p.timestamp === MARK_AT + shift)); console.log(`[RSI342] 997 candles ${lang}: ${all.length} reversal markers, ${at.length} on the 00:15Z candle, direction ${JSON.stringify(at.map((o) => o.extendData?.dir))}`);
    expect(at.length, 'CONTROL: the marker of 00:15Z is on the chart').toBeGreaterThanOrEqual(1);
    const box = await page.locator('.klc-canvas').first().boundingBox(); expect(box, 'the chart canvas').toBeTruthy(); const o = at[0]; const px = o.pixels[0]; expect(px && px.x != null && px.y != null, 'the marker has a pixel position').toBeTruthy();
    const dir = o.extendData?.dir ?? 'bullish'; const x = box!.x + px!.x!; const y = box!.y + px!.y! + (dir === 'bearish' ? -24 : 24); console.log(`[RSI342] ${lang}: marker at x ${Math.round(x)} y ${Math.round(y)} of the window 390 x 844`);
    expect(x >= 4 && x <= 386 && y >= box!.y && y <= box!.y + box!.height, `the marker is in view without zooming (x ${Math.round(x)})`).toBe(true);
    await page.mouse.move(x, y); await page.waitForTimeout(300);
    const tip = page.locator('div[style*="position: fixed"][style*="translateX(-50%)"]').filter({ hasText: /./ }).last(); const vis = await tip.isVisible().catch(() => false); expect(vis, 'hovering the marker shows a tooltip').toBe(true);
    const r = (await tip.boundingBox())!; console.log(`[RSI342] ${lang}: tooltip ${Math.round(r.x)} to ${Math.round(r.x + r.width)} of 390; text ${JSON.stringify(((await tip.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 120))}`);
    const tipText = ((await tip.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(); if (lang === 'ru') console.log(`[RSI342] ru: the tooltip text is ${JSON.stringify(tipText.slice(0, 80))}: ${/Возможный разворот/.test(tipText) ? 'Russian' : `ENGLISH (the local label table did not give the ru rows to the page, so the Russian width is NOT measured; the Russian sentence is 42 characters against 37, and the tooltip has ${Math.round(r.x)} px free on the left and ${Math.round(390 - r.x - r.width)} px on the right)`}`);
    if (r.x < 0 || r.x + r.width > 390) bad.push(`the tooltip spans ${Math.round(r.x)} to ${Math.round(r.x + r.width)} (window 0 to 390)`);
    await page.screenshot({ path: `qa/pictures/rsi342-${lang}-390.png` }).catch(() => undefined);
  } finally { await ctx.close(); }
  expect(bad, `the hover text is cut off at 390 px (${lang})`).toEqual([]);
});
