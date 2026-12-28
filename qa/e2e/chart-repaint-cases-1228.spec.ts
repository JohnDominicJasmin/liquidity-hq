/* THE CHART REPAINTS AFTER EVERY CHANGE (QA, 28 Dec; PM's order for #3695, "chart-stops-painting"): after each action that changes the chart, what is drawn must equal what is held. One test per action, each on a fresh page (BTC 15m, EMA stack picked, recorded candles, the page clock FIXED, the setting in which the fault shows), measured the same way for every action: (1) every canvas of the chart has the size of its element, (2) while the mouse moves over the chart the canvases are cleared (they repaint), (3) the strategy's marks the chart holds are still there. Actions: time frame switch, coin switch, strategy switch, window made 40 px lower (the chart's height), turned phone (390 x 844 to 844 x 390 and back), fullscreen in and out, S/R layer off and on, EMA ribbon off and on, RSI pane on and off. Then the PAINT LOAD: clearRect calls per canvas per second at rest (5 s, no input) and with the mouse moving.
 * One [REPAINT] line per action: ok or FROZEN with the mismatched canvases. Dispatch-only, local build, Pro fixture, no AI. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000 });
const DIR = 'qa/fixtures/real-2026-12-28';
const FILE: Record<string, string> = { 'BTCUSDT 15m': 'BTCUSDT-15m', 'BTCUSDT 1h': 'BTCUSDT-1h', 'BTCUSDT 4h': 'BTCUSDT-4h', 'ETHUSDT 15m': 'ETHUSDT-15m', 'ETHUSDT 1h': 'ETHUSDT-1h', 'ETHUSDT 4h': 'BTCUSDT-4h', 'BTCUSDT 5m': 'BTCUSDT-5m' };
const load = (k: string) => JSON.parse(readFileSync(`${DIR}/${FILE[k]}.json`, 'utf8')) as Array<[number, string, string, string, string, string, number, ...string[]]>;
const IV: Record<string, string> = { '5': '5m', '5m': '5m', '60': '1h', '240': '4h', '15': '15m', '1h': '1h', '4h': '4h', '15m': '15m' };
type Act = { name: string; vw: number; run: (p: Page) => Promise<void> };
const toolBtn = (p: Page, re: RegExp) => p.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: re }).first();
const ACTIONS: Act[] = [
  { name: 'time frame 15m to 1h and back', vw: 1280, run: async (p) => { await p.getByRole('button', { name: /^1h$/ }).first().click(); await p.waitForTimeout(4000); await p.getByRole('button', { name: /^15m$/ }).first().click(); } },
  { name: 'coin BTC to ETH', vw: 1280, run: async (p) => { await p.locator('[data-arena-part="coin-picker"]').first().click(); await p.waitForTimeout(1500); await p.getByRole('button', { name: /^ETH\b/ }).or(p.getByText(/^ETH$/)).first().click({ timeout: 8000 }); } },
  { name: 'strategy EMA stack to golden cross and back', vw: 1280, run: async (p) => { await pickStrategy(p, 'ema_cross'); await p.waitForTimeout(5000); await pickStrategy(p, 'ema_stack'); } },
  { name: 'window 40 px lower (chart height)', vw: 1280, run: async (p) => { await p.setViewportSize({ width: 1280, height: 860 }); } },
  { name: 'turned phone 390x844 to 844x390 and back', vw: 390, run: async (p) => { await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(3000); await p.setViewportSize({ width: 390, height: 844 }); } },
  { name: 'fullscreen in and out', vw: 1280, run: async (p) => { const b = p.locator('button[aria-label*="ullscreen" i], button[title*="ullscreen" i]').first(); await b.click({ timeout: 8000 }); await p.waitForTimeout(3000); await p.keyboard.press('Escape'); await p.waitForTimeout(500); if (await b.isVisible().catch(() => false)) await b.click().catch(() => undefined); } },
  { name: 'S/R layer off and on', vw: 1280, run: async (p) => { await setLayer(p, 'sr', false); await p.waitForTimeout(2500); await setLayer(p, 'sr', true); } },
  { name: 'EMA ribbon off and on', vw: 1280, run: async (p) => { await setLayer(p, 'ema', false); await p.waitForTimeout(2500); await setLayer(p, 'ema', true); } },
  { name: 'RSI pane on and off', vw: 1280, run: async (p) => { await setLayer(p, 'rsi', false); await p.waitForTimeout(2500); await setLayer(p, 'rsi', true); } },
  { name: 'nothing (control)', vw: 1280, run: async () => undefined },
];
ACTIONS.forEach((a, n) => test(`repaint case ${n + 1}: ${a.name}`, async ({ browser }) => {
  const vh = a.vw < 500 ? 844 : 900; const rows = load('BTCUSDT 15m'); const last = rows[rows.length - 1];
  const ctx = await signedInContext(browser, 'a', { viewport: { width: a.vw, height: vh }, theme: 'dark', context: a.vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  await ctx.addInitScript(() => { const w = window as unknown as { __clr: { n: Map<number, number>; seq: number } }; w.__clr = { n: new Map(), seq: 0 }; const orig = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (this: CanvasRenderingContext2D, ...x: [number, number, number, number]) { try { const c = this.canvas as HTMLCanvasElement & { __qaid?: number }; if (!c.__qaid) c.__qaid = ++w.__clr.seq; w.__clr.n.set(c.__qaid, (w.__clr.n.get(c.__qaid) ?? 0) + 1); } catch { /* ignore */ } return orig.apply(this, x); }; });
  const page = await ctx.newPage(); await installPaidAiFence(page); await page.clock.setFixedTime(new Date(last[0] + 40_000));
  await page.routeWebSocket(/bybit\.com/, () => { /* held silent */ }); await installSyntheticSocket(page, { priceOverride: (x) => (x === 'BTCUSDT' ? last[4] : x === 'ETHUSDT' ? load('ETHUSDT 15m').slice(-1)[0][4] : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; const iv = IV[q.get('interval') ?? '']; const key = `${sym} ${iv}`; if (!iv || !FILE[key]) return r.fallback();
    const all = load(key); const end = q.get('end') ? Number(q.get('end')) : Infinity; const closedOnly = q.get('closed') === '1'; const nowMs = last[0] + 40_000; const slice = all.filter((x) => x[0] <= end && (!closedOnly || x[6] < nowMs)).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: nowMs }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  const canv = () => page.evaluate(() => { const w = window as unknown as { __clr: { n: Map<number, number> } }; const dpr = window.devicePixelRatio || 1; return [...document.querySelectorAll<HTMLCanvasElement & { __qaid?: number }>('canvas')].filter((c) => c.clientWidth > 150 && c.clientHeight > 60).map((c) => ({ id: c.__qaid ?? 0, w: c.width, h: c.height, cw: Math.round(c.clientWidth * dpr), ch: Math.round(c.clientHeight * dpr), clears: w.__clr.n.get(c.__qaid ?? -1) ?? 0 })); });
  const marks = () => page.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: Array<{ name: string }> } | null } }).__LHQ_QA_CHART__?.get(); return (g?.overlays ?? []).filter((o) => o.name === 'strategyMarker').length; });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    expect(await enabledStrategyIds(page), 'CONTROL: offered').toContain('ema_stack'); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(9000);
    const m0 = await marks(); let actionError = ''; try { await a.run(page); } catch (e) { actionError = String(e).split('\n')[0].slice(0, 120); }
    await page.waitForTimeout(3500); const before = await canv(); const box = await page.locator('.klc-canvas').first().boundingBox().catch(() => null);
    if (box) for (let i = 0; i < 24; i++) { await page.mouse.move(box.x + 30 + i * Math.max(4, (box.width - 60) / 24), box.y + 40 + (i % 5) * 18); await page.waitForTimeout(90); }
    const after = await canv(); const m1 = await marks();
    const mismatched = after.filter((c) => Math.abs(c.w - c.cw) > 1 || Math.abs(c.h - c.ch) > 1).map((c) => `#${c.id} ${c.w}x${c.h} vs ${c.cw}x${c.ch}`); const notRepainted = after.filter((c) => c.clears - (before.find((b) => b.id === c.id)?.clears ?? 0) === 0 && after.length > 1).length === after.length;
    console.log(`[REPAINT] ${n + 1} ${a.name}: ${mismatched.length || notRepainted ? 'FROZEN' : 'ok'}; size mismatch ${JSON.stringify(mismatched)}; canvases ${after.length}; marks held before ${m0}, after ${m1}${actionError ? '; the action itself: ' + actionError : ''}`);
    if (a.name.startsWith('nothing')) {
      await page.waitForTimeout(500); const r0 = await canv(); await page.waitForTimeout(5000); const r1 = await canv();
      const rest = r1.map((c) => `#${c.id}:${((c.clears - (r0.find((b) => b.id === c.id)?.clears ?? 0)) / 5).toFixed(1)}/s`);
      const k0 = await canv(); if (box) for (let i = 0; i < 40; i++) { await page.mouse.move(box.x + 30 + (i % 20) * 20, box.y + 40 + (i % 7) * 15); await page.waitForTimeout(100); } const k1 = await canv();
      const moving = k1.map((c) => `#${c.id}:${((c.clears - (k0.find((b) => b.id === c.id)?.clears ?? 0)) / 4).toFixed(1)}/s`);
      console.log(`[PAINTLOAD] clearRect calls per canvas per second at rest ${JSON.stringify(rest)}; with the mouse moving ${JSON.stringify(moving)}`);
    }
    await test.info().attach(`repaint-${n + 1}`, { body: await page.screenshot(), contentType: 'image/png' });
    expect(mismatched, 'a canvas has not the size of its element (a dropped resize)').toEqual([]); expect(notRepainted, 'no canvas is repainted while the mouse moves').toBeFalsy(); expect(m1, 'the strategy marks are gone').toBeGreaterThanOrEqual(Math.min(1, m0));
  } finally { await ctx.close().catch(() => undefined); }
}));
