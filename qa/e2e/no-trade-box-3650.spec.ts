/* #3650 (row 219, the owner's decision): a strategy call whose stop is within 0.30 % of its entry gets no trade box; the Buy or Sell call stays, with one plain line that says why. PICTURES FOR THE OWNER: the SAME crafted 15m series on dev (before) and on the PR head (after), a Buy and a Sell, at 1280 and 390, dark.
 * THE CANDLES: 100 candles of 15 minutes sideways around 65,000 (a band of 120), touching both edges, then a last CLOSED candle that bounces: BUY off the low edge (entry 64,958, stop 64,937: 0.032 %) or SELL off the high edge (entry 65,042, stop 65,063: 0.032 %); one forming candle inside the band. The strategy is range_bounce. The series was run through the real detector first (a call with those levels).
 * Per cell it prints "[NTB3650] ..." lines (the strategy, the verdict, the call box text, which overlays are on the chart: the position box and the Entry / Stop / Target lines) and attaches the picture of the Arena. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[NTB3650] ${s}`);
const TF = 900_000;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
function series(dir: 'long' | 'short', end: number, n = 100): C[] {
  const L = 64_940, H = 65_060, mid = 65_000, out: C[] = []; const base = end - (n - 1) * TF;
  for (let i = 0; i < n - 2; i++) {
    const ph = i % 6; const t = base + i * TF; let o = mid, c = mid, h = mid + 20, l = mid - 20;
    if (ph === 0) { o = mid + 30; c = mid + 15; h = H - 4; l = mid; } else if (ph === 3) { o = mid - 30; c = mid - 15; l = L + 4; h = mid; } else if (ph === 1) { o = mid + 15; c = mid + 25; h = mid + 40; l = mid + 5; }
    else if (ph === 2) { o = mid + 10; c = mid - 10; h = mid + 30; l = mid - 30; } else if (ph === 4) { o = mid - 15; c = mid - 25; l = mid - 40; h = mid - 5; } else { o = mid - 10; c = mid + 10; l = mid - 30; h = mid + 30; }
    out.push({ time: t, open: o, high: h, low: l, close: c, volume: 100 + i });
  }
  const tl = base + (n - 2) * TF;
  out.push(dir === 'long' ? { time: tl, open: L + 40, high: L + 55, low: L - 3, close: L + 18, volume: 300 } : { time: tl, open: H - 40, high: H + 3, low: H - 55, close: H - 18, volume: 300 });
  const last = out[out.length - 1].close; out.push({ time: tl + TF, open: last, high: last + 10, low: last - 10, close: last, volume: 50 });
  return out;
}
const names = (page: Page) => page.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays?: Array<{ name: string; visible?: boolean }> } | null } }).__LHQ_QA_CHART__; const s = g?.get(); const c: Record<string, number> = {}; for (const o of s?.overlays ?? []) if (o.visible !== false) c[o.name] = (c[o.name] ?? 0) + 1; return c; });

for (const dir of ['long', 'short'] as const) for (const [W, H] of [[1280, 900], [390, 844]] as const) {
  test(`no trade box on a close stop: ${dir === 'long' ? 'BUY' : 'SELL'} at ${W} x ${H}`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme: 'dark', hasTouch: false, isMobile: false } as never);
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const periodStart = Math.floor(Date.now() / TF) * TF; const rows = series(dir, periodStart);
    await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
    await page.route(/\/api\/market\/klines\?/, async (r) => {
      const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; if (!/BTC/i.test(sym) || !/^(15|15m)$/i.test(q.get('interval') ?? '')) return r.fallback();
      const end = q.get('end') ? Number(q.get('end')) : Infinity; const closedOnly = q.get('closed') === '1'; const slice = rows.filter((x) => x.time <= end && (!closedOnly || x.time < periodStart)).slice(-Number(q.get('limit') ?? 500));
      if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x.time), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) }, retExtInfo: {}, time: Date.now() }) });
      else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.time, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.time + TF - 1, '0', 0, '0', '0', '0'])) });
    });
    await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); const sel = page.getByTestId('strategy-set-select').first(); await sel.waitFor({ state: 'visible', timeout: 90_000 }); await expect(sel).toBeEnabled({ timeout: 90_000 }); await page.waitForTimeout(6_000);
      await sel.selectOption('range_bounce', { timeout: 30_000 });
      let box = ''; for (let i = 0; i < 60; i++) { box = await page.evaluate(() => (document.querySelector('[data-testid="strategy-call-box"]') as HTMLElement | null)?.innerText ?? ''); if (/Buy|Sell|BUY|SELL/.test(box)) break; await page.waitForTimeout(1_000); }
      await page.waitForTimeout(3_000);
      const ov = await names(page); const callBox = await page.evaluate(() => (document.querySelector('[data-testid="strategy-call-box"]') as HTMLElement | null)?.innerText ?? '');
      say(`${dir} ${W}x${H}: call box: ${callBox.replace(/\s+/g, ' ').slice(0, 260)}`); say(`${dir} ${W}x${H}: overlays on the chart: ${JSON.stringify(ov)}`);
      say(`${dir} ${W}x${H}: has "Wrong if beyond": ${/Wrong if beyond/i.test(callBox)}; has "No trade box": ${/No trade box/i.test(callBox)}; position box: ${ov.positionBox ?? 0}; level lines: ${ov.strategyLevelLine ?? 0}`);
      expect(callBox, 'CONTROL: the call box shows a Buy or Sell call').toMatch(dir === 'long' ? /Buy/i : /Sell/i);
      const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`no-trade-box-${dir}-${W}x${H}`, { body: shot, contentType: 'image/png' });
    } finally { await ctx.close().catch(() => {}); }
  });
}
