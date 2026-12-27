/* #3673 (row 222): the names of a strategy's lines (EMA 20 / 50 / 100 / 200) at the chart's right edge on one height. SAME CANDLES on dev and on the PR head (a fixed series served through the klines route: 440 flat candles, then a 1.2 % rally,
 * so the slow EMAs sit bunched near the chart's foot and the fast ones near the price: the case of the PR text). The strategy EMA stack is picked; every drawn text is recorded with its glyph box (the same recorder as the matrix) and the EMA names are
 * checked against each other; the picture of the chart goes into the report. 390 and 1280, dark and light. Prints "[EMANAMES] ...". On the PR head (lib/lineLabelStack.ts exists) no two names overlap; on dev the overlap is printed (it is the control: the
 * fixture must show the bug). Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { overlapProblems, type Drawn } from './_labelOverlap';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[EMANAMES] ${s}`);
const AFTER = existsSync('lib/lineLabelStack.ts');
const TF = 3_600_000; const periodStart = () => Math.floor(Date.now() / TF) * TF;
/** 500 hourly candles ending at the current hour: 460 flat ones with a small fixed wobble around 60,000, then 40 candles of a steady 1.2 % rise (the EMAs stay inside the visible price range, the slow three bunched just above the low, near the chart's foot) */
function series(): Array<[number, string, string, string, string, string, number]> {
  const out: Array<[number, string, string, string, string, string, number]> = []; const end = periodStart(); let price = 60_000;
  for (let i = 0; i < 500; i++) {
    const t = end - (499 - i) * TF; const open = price;
    const close = i < 460 ? 60_000 * (1 + 0.0004 * Math.sin(i * 0.7) + 0.0002 * Math.sin(i * 0.23)) : price * 1.0003;
    const hi = Math.max(open, close) * 1.0004, lo = Math.min(open, close) * 0.9996; price = close;
    out.push([t, open.toFixed(2), hi.toFixed(2), lo.toFixed(2), close.toFixed(2), '100', t + TF - 1]);
  }
  return out;
}
const init = () => {
  try {
    const w = window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }; w.__lhqTexts = new Map(); const proto = CanvasRenderingContext2D.prototype; const orig = proto.fillText; let cid = 0;
    const cidOf = (c: HTMLCanvasElement & { __cid?: number }) => { if (!c.__cid) c.__cid = ++cid; return c.__cid; };
    for (const dim of ['width', 'height'] as const) { const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, dim); if (d?.set) { const set = d.set; Object.defineProperty(HTMLCanvasElement.prototype, dim, { ...d, set(this: HTMLCanvasElement & { __cid?: number }, v: number) { if (this.__cid) for (const k of [...w.__lhqTexts!.keys()]) if (k.startsWith(`${this.__cid}|`)) w.__lhqTexts!.delete(k); set.call(this, v); } }); } }
    const clear = proto.clearRect; proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; if (cv.__cid) for (const k of [...w.__lhqTexts!.keys()]) if (k.startsWith(`${cv.__cid}|`)) w.__lhqTexts!.delete(k); } catch { /* never break the page */ } return clear.call(this, x, y, wd, ht); };
    proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, ...rest: unknown[]) {
      try { if (typeof text === 'string' && text.length > 1) { const m = this.measureText(text); const fm = /(\d+(?:\.\d+)?)px/.exec(this.font); const h = fm ? parseFloat(fm[1]) : 12; const asc = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : h * 0.8; const desc = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : h * 0.2;
        const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const X = (v: number) => (tr.a * v + tr.e) / dpr, Y = (v: number) => (tr.d * v + tr.f) / dpr; const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; const al = this.textAlign; const bl = this.textBaseline;
        const left = al === 'right' || al === 'end' ? x - m.width : al === 'center' ? x - m.width / 2 : x; const top = bl === 'bottom' || bl === 'ideographic' ? y - (asc + desc) : bl === 'middle' ? y - (asc + desc) / 2 : bl === 'alphabetic' ? y - asc : y;
        const rec = { text, x0: X(left), x1: X(left + m.width), y0: Y(top), y1: Y(top + asc + desc) }; w.__lhqTexts!.set(`${cidOf(cv)}|${text}|${Math.round(rec.x0)}|${Math.round(rec.y0)}`, rec); } } catch { /* never break the page */ }
      return (orig as (...a: unknown[]) => void).call(this, text, x, y, ...rest);
    } as typeof proto.fillText;
  } catch { /* no canvas */ }
  try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
};
const texts = (page: Page) => page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts; return m ? [...m.values()] : []; }) as Promise<Drawn[]>;

for (const [W, H] of [[390, 844], [1280, 900]] as const) for (const theme of ['dark', 'light'] as const) test(`EMA names ${W} ${theme}: ${AFTER ? 'PR head' : 'dev'}`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme, hasTouch: false, isMobile: false } as never); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); const rows = series();
  await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
  await page.route(/\/api\/market\/klines\?/, async (r) => { const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; if (!/BTC/i.test(sym) || !/^(60|1h)$/i.test(q.get('interval') ?? '')) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) }); else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) }); });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000); await openStrategyPanel(page); let pickNote = 'picked'; await pickStrategy(page, 'ema_cross').catch((e) => { pickNote = `pick failed: ${String(e).slice(0, 120)}`; }); await page.waitForTimeout(1500); await setLayer(page, 'ema', true).catch((e) => say(`${W} ${theme}: the EMA ribbon layer could not be switched on: ${String(e).slice(0, 100)}`)); await page.waitForTimeout(4000);
    const sel = await page.evaluate(() => [...document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy]')].map((e) => `${e.getAttribute('data-arena-strategy')}:${e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked') ?? e.getAttribute('data-selected') ?? '?'}`).slice(0, 20)); say(`${W} ${theme}: strategy ${pickNote}; picker ${JSON.stringify(sel)}`);
    const chart = page.locator('[data-arena-part="chart"]').first(); await chart.scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
    const all = await texts(page); say(`${W} ${theme}: ${all.length} texts recorded: ${JSON.stringify([...new Set(all.map((d) => d.text))].slice(0, 45))}`); const ema = all.filter((d) => /^EMA\s*\d+/.test(d.text)); const probs = overlapProblems(ema);
    say(`${W} ${theme} ${AFTER ? 'PR head' : 'dev'}: ${ema.length} EMA names drawn: ${ema.map((d) => `${d.text}@y${Math.round(d.y0)}-${Math.round(d.y1)}`).join(', ')}`); say(`${W} ${theme}: overlaps: ${probs.length ? probs.join(' | ') : 'none'}`);
    const box = await chart.boundingBox(); say(`${W} ${theme}: chart box ${JSON.stringify(box)}`);
    await test.info().attach(`ema-names-${AFTER ? 'after' : 'before'}-${W}-${theme}`, { body: await chart.screenshot(), contentType: 'image/png' });
    if (box) { const clip = { x: Math.max(0, box.x + box.width - 190), y: Math.max(0, box.y), width: Math.min(190, box.width), height: Math.min(box.height, H - Math.max(0, box.y)) }; await test.info().attach(`ema-edge-${AFTER ? 'after' : 'before'}-${W}-${theme}`, { body: await page.screenshot({ clip }), contentType: 'image/png' }); }
    expect(ema.length, 'CONTROL: the EMA names are drawn (the strategy was picked and the chart has its candles)').toBeGreaterThanOrEqual(2);
    if (AFTER) expect(probs, 'no two EMA names overlap on the PR head').toEqual([]); else if (W < 500) say(`${W} ${theme}: CONTROL on dev: ${probs.length ? 'the fixture shows the overlap' : 'the fixture did NOT show the overlap'}`);
  } finally { await ctx.close().catch(() => {}); }
});
