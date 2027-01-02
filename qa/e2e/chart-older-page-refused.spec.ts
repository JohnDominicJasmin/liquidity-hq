/* REVIEW FINDING a (PM, 2 Jan 2027): scroll-back: ONE refused older page (HTTP 429 or 502) ends the history for that chart until the timeframe changes (components/KLineProChart.tsx, the older-page read). THE RULE: a refused older page is not the end of the history; the next scroll back asks again and gets its candles. BTC 15m on the RECORDED candles of 2 Jan (about 1,000): the first read gives the newest 300 only; the first request for an OLDER page (the request carries `end`) is refused with 502 once (then 429 in a second cell); every later older page is answered from the recording. The chart is dragged back to its left edge again and again. Counted: the older-page requests and their answers, and the candles the chart holds (the chart seam). RED on 4305493e5 when the chart never asks again after the refusal (older requests stay at 1 and the candles stay at 300). CONTROL: without any refusal the same drags load older candles (the count grows past 300). Local build on the runner, signed in (account A), dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
type Row = [number, string, string, string, string, string, number];
const REC: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-02/btcusdt-15m-2027-01-02.json', 'utf8')) as Row[];
const IV15 = 900_000, CUT = REC.findIndex((r) => r[0] === Date.UTC(2027, 0, 2, 1, 0));
const say = (s: string) => console.log(`[OLDER] ${s}`);
async function run(browser: import('@playwright/test').Browser, refusal: 0 | 429 | 502) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, { priceOverride: (s: string) => (s === 'BTCUSDT' ? REC[CUT + 1][4] : undefined), everyMs: 500 });
  const served = () => { const nowOpen = Math.floor(Date.now() / IV15) * IV15; const sh = nowOpen - IV15 - REC[CUT][0]; return REC.slice(0, CUT + 2).map((r) => [r[0] + sh, r[1], r[2], r[3], r[4], r[5], r[6] + sh] as Row); };
  const older: Array<{ n: number; answer: number }> = []; let refused = false;
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['15m', '15'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const all = served().filter((x) => x[0] <= end); const lim = Number(q.get('limit') ?? 1000); const isOlder = Number.isFinite(end);
    if (isOlder && refusal && !refused) { refused = true; older.push({ n: older.length + 1, answer: refusal }); return r.fulfill({ status: refusal, contentType: 'application/json', body: '{"error":"stand-in refusal"}' }); }
    const slice = isOlder ? all.slice(-lim) : all.slice(-Math.min(lim, 300)); if (isOlder) older.push({ n: older.length + 1, answer: 200 });
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) }); else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  const count = (p: Page) => p.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: unknown[] } } }).__LHQ_QA_CHART__?.get().candles ?? []).length);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000); const start = await count(page); const box = (await page.locator('.klc-canvas').first().boundingBox())!;
    for (let i = 0; i < 14; i++) { await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.4, { steps: 25 }); await page.mouse.up(); await page.waitForTimeout(1800); }
    const end = await count(page); say(`refusal ${refusal || 'none'}: candles at the start ${start}, after 14 drags back ${end}; older-page requests ${JSON.stringify(older)}`); return { start, end, older };
  } finally { await ctx.close().catch(() => undefined); }
}
test('O0. CONTROL: without a refusal the drags back load older candles', async ({ browser }) => { const r = await run(browser, 0); expect(r.end, 'candles grew past the first 300').toBeGreaterThan(r.start + 50); });
for (const code of [502, 429] as const) test(`O1. one older page refused with ${code}: the next scroll back asks again and the history goes on`, async ({ browser }) => {
  const r = await run(browser, code); expect(r.older.length, 'the chart asked for an older page after the refusal').toBeGreaterThanOrEqual(2); expect(r.end, 'the chart holds older candles after the refusal').toBeGreaterThan(r.start + 50);
});
