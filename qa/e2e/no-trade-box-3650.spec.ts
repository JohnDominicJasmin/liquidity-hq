/* #3650 (row 219, the owner's decision): a strategy call whose stop is within 0.30 % of its entry gets no trade box; the Buy or Sell call stays, with one plain line that says why. PICTURES FOR THE OWNER: the SAME crafted 15m series on dev (before) and on the PR head (after), a Buy and a Sell, at 1280 and 390, dark.
 * THE CANDLES: 100 candles of 15 minutes sideways around 65,000 (a band of 120), touching both edges, then a last CLOSED candle that bounces: BUY off the low edge (entry 64,958, stop 64,937: 0.032 %) or SELL off the high edge (entry 65,042, stop 65,063: 0.032 %); one forming candle inside the band. The strategy is range_bounce. The series was run through the real detector first (a call with those levels).
 * Per cell it prints "[NTB3650] ..." lines (the strategy, the verdict, the call box text, which overlays are on the chart: the position box and the Entry / Stop / Target lines) and attaches the picture of the Arena. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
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
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8_000); await pickStrategy(page, 'range_bounce');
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

/* THE DRAW STRUCTURE MENU on a channel call with a close stop: a narrow falling channel (0.2 % wide) broken up by 0.05 %: the Channel strategy calls a BUY at about 64,323 with its stop at about 64,221 (0.16 %). The picked strategy is cleared (the never-picked state), the button is Draw structure, as a person does it. */
import { clearSavedStrategyOfA } from './_accountState';
import { channelCandles } from '../fixtures/channelCandles';
const TF4 = 4 * 3_600_000;
for (const [W, H] of [[1280, 900], [390, 844]] as const) {
  test(`Draw structure on a channel call with a close stop at ${W} x ${H}`, async ({ browser }) => {
    await clearSavedStrategyOfA();
    const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme: 'dark', hasTouch: false, isMobile: false } as never);
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const bars = 120, t0 = Math.floor(Date.now() / TF4) * TF4 - bars * TF4; const fx = channelCandles({ dir: 'falling', bars, widthPct: 0.2, breakout: 'up', breakPct: 0.05, startMid: 65_000, slopePct: 0.01, tf: TF4, t0 });
    const kline = fx.candles.map((c) => [c.timestamp, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume ?? 0), c.timestamp + TF4 - 1, '0', 1, '0', '0', '0']);
    await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
    await page.route('**/api/draw-structure**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ shapes: [], tooFew: false, coin: 'btc', tf: '4h' }) }));
    await page.route(/\/api\/market\/klines\?/, async (r) => {
      const q = new URL(r.request().url()).searchParams; if (!/BTC/i.test(q.get('symbol') ?? '') || !/^(240|4h)$/i.test(q.get('interval') ?? '')) return r.fallback(); if (q.get('end')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      if (q.get('source') === 'bybit') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: q.get('symbol'), list: kline.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(kline) });
    });
    await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(8_000);
      if (W <= 640 && !(await page.getByRole('button', { name: /draw structure/i }).count())) { await page.locator('.klc-layers-btn').first().click({ timeout: 15_000 }); await page.waitForTimeout(800); }
      const btn = page.getByRole('button', { name: /draw structure/i }).first(); await expect(btn, 'the Draw structure button is not there').toBeVisible({ timeout: 60_000 }); await btn.click(); await page.waitForTimeout(6_000);
      const ov = await names(page); const sentence = await page.evaluate(() => [...document.querySelectorAll('.klc-draw-item')].map((e) => (e as HTMLElement).innerText).filter((t) => /No trade box/i.test(t)).length);
      say(`channel ${W}x${H}: overlays on the chart: ${JSON.stringify(ov)}`); say(`channel ${W}x${H}: position boxes: ${ov.positionBox ?? 0}; menu sentence shown ${sentence} time(s)`);
      const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`no-trade-box-channel-menu-${W}x${H}`, { body: shot, contentType: 'image/png' });
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* THE CALL BLOCK'S HEIGHT: with the sentence ("No trade box: ...") the call block is as tall as with "Wrong if beyond ..." (the sentence fits the one-line levels row), at 390, 768 and 1280, in English and Russian. The SAME build loads a close-stop call (0.032 %) and then a wide-stop call (about 0.37 %, "Wrong if beyond") of the same strategy, and the two heights are compared; a difference of more than 1 px fails. */
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';
function wideSeries(end: number, n = 100): C[] {
  const L = 64_500, H = 65_500, mid = 65_000, out: C[] = []; const base = end - (n - 1) * TF, k = 1000 / 120;
  for (let i = 0; i < n - 2; i++) {
    const ph = i % 6; const t = base + i * TF; let o = mid, c = mid, h = mid + 20 * k, l = mid - 20 * k;
    if (ph === 0) { o = mid + 30 * k; c = mid + 15 * k; h = H - 4 * k; l = mid; } else if (ph === 3) { o = mid - 30 * k; c = mid - 15 * k; l = L + 4 * k; h = mid; } else if (ph === 1) { o = mid + 15 * k; c = mid + 25 * k; h = mid + 40 * k; l = mid + 5 * k; }
    else if (ph === 2) { o = mid + 10 * k; c = mid - 10 * k; h = mid + 30 * k; l = mid - 30 * k; } else if (ph === 4) { o = mid - 15 * k; c = mid - 25 * k; l = mid - 40 * k; h = mid - 5 * k; } else { o = mid - 10 * k; c = mid + 10 * k; l = mid - 30 * k; h = mid + 30 * k; }
    out.push({ time: t, open: o, high: h, low: l, close: c, volume: 100 + i });
  }
  const tl = base + (n - 2) * TF; out.push({ time: tl, open: L + 300, high: L + 400, low: L - 3, close: L + 240, volume: 300 }); const last = out[out.length - 1].close; out.push({ time: tl + TF, open: last, high: last + 10, low: last - 10, close: last, volume: 50 });
  return out;
}
/* the cases: every width in en and ru with the line that ships; ko and zh at 1280; and Russian at 1280 with the two candidate lines fed to the page (PM, 26 Dec: the line was shortened) */
const NEW_RU = 'Без блока: стоп не покроет издержки.', FALLBACK_RU = 'Без блока: стоп слишком близко.';
const CASES: Array<[string, number, number, string | null, string]> = [];
for (const lang of ['en', 'ru']) for (const [W, H] of [[390, 844], [768, 1024], [1280, 900]] as const) CASES.push([lang, W, H, null, lang]);
for (const lang of ['ko', 'zh']) CASES.push([lang, 1280, 900, null, lang]);
CASES.push(['ru', 1280, 900, NEW_RU, 'ru new line'], ['ru', 1280, 900, FALLBACK_RU, 'ru fallback line']);
for (const [lang, W, H, override, name] of CASES) {
  test(`call block height: sentence against "Wrong if beyond" in ${name} at ${W}`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme: 'dark', hasTouch: false, isMobile: false } as never);
    await ctx.addInitScript((lg) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lg); document.cookie = `lhq_lang=${lg}; path=/`; } catch { /* private */ } }, lang);
    const page = await ctx.newPage(); await installPaidAiFence(page); const served = await serveShippedWords(page, lang); await answerAccountLanguage(page, lang);
    if (override) { const real = await (await page.request.get(`/api/labels?locale=${lang}`)).json() as Record<string, unknown>; const wrapped = real && typeof real === 'object' && 'labels' in real && typeof real.labels === 'object'; await page.route('**/api/labels**', async (rt) => { if (new URL(rt.request().url()).searchParams.get('locale') !== lang) return rt.fallback(); const table = { ...served, STRAT_NO_BOX_STOP_TOO_CLOSE: override }; await rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(wrapped ? { ...real, labels: table } : table) }); }); }
    const periodStart = Math.floor(Date.now() / TF) * TF; let wide = false;
    await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
    await page.route(/\/api\/market\/klines\?/, async (r) => {
      const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; if (!/BTC/i.test(sym) || !/^(15|15m)$/i.test(q.get('interval') ?? '')) return r.fallback();
      const rows = wide ? wideSeries(periodStart) : series('long', periodStart); const end = q.get('end') ? Number(q.get('end')) : Infinity; const closedOnly = q.get('closed') === '1'; const slice = rows.filter((x) => x.time <= end && (!closedOnly || x.time < periodStart)).slice(-Number(q.get('limit') ?? 500));
      if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x.time), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) }, retExtInfo: {}, time: Date.now() }) });
      else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.time, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.time + TF - 1, '0', 0, '0', '0', '0'])) });
    });
    await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
    const measure = async () => page.evaluate(() => { const b = document.querySelector('[data-testid="strategy-call-box"]') as HTMLElement | null; const r = b?.getBoundingClientRect(); return { h: r ? Math.round(r.height * 10) / 10 : -1, text: (b?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 220), noBox: !!document.querySelector('[data-testid="strategy-call-no-box"]'), wrongIf: !!document.querySelector('[data-testid="strategy-call-invalidation"]') }; });
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8_000); await openStrategyPanel(page); await pickStrategy(page, 'range_bounce');
      let a = await measure(); for (let i = 0; i < 40 && !/Buy|Sell|BUY|SELL|Покуп|Продаж|ПОКУП|ПРОДАЖ/.test(a.text); i++) { await page.waitForTimeout(1_000); a = await measure(); }
      await page.waitForTimeout(2_500); a = await measure();
      wide = true; await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8_000); await openStrategyPanel(page); await pickStrategy(page, 'range_bounce'); await page.waitForTimeout(5_000);
      let b = await measure(); for (let i = 0; i < 40 && !b.wrongIf && !b.noBox; i++) { await page.waitForTimeout(1_000); b = await measure(); }
      say(`height ${name} ${W}: close stop ${a.h} px (no-box sentence: ${a.noBox}, wrong-if: ${a.wrongIf}); wide stop ${b.h} px (no-box sentence: ${b.noBox}, wrong-if: ${b.wrongIf}); difference ${(a.h - b.h).toFixed(1)} px`);
      say(`height ${name} ${W}: close text: ${a.text}`); say(`height ${name} ${W}: wide text: ${b.text}`);
      expect(a.h, 'CONTROL: the call block was measured').toBeGreaterThan(0); expect(b.wrongIf, 'CONTROL: the wide-stop call shows "Wrong if beyond"').toBe(true);
      expect(a.h - b.h, `the call block is ${(a.h - b.h).toFixed(1)} px taller with the close-stop sentence than with "Wrong if beyond" (shorter is fine: Korean's old "Wrong if" line already wraps)`).toBeLessThanOrEqual(1);
    } finally { await ctx.close().catch(() => {}); }
  });
}
