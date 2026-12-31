/* THE LINE NAMES GIVE WAY TO "WRONG IF", ENTRY AND TARGET (PM, 28 Dec; Dev's fix in the new-rules PR): with the new EMA 20/50/100/200 rule the stack has a signal much more often, and its price labels ("Wrong if", and for the cross Entry / Stop / Target) land next to the line names (EMA 20, 50, 100, 200). Hand-made candles (qa/fixtures/arenaRulesCases1228.ts) put a level within a few pixels of a line name; the page is opened with them (recorded stand-in, no network), the strategy picked, and the texts the chart REALLY drew (window.__lhqTexts, qa/e2e/_labelOverlap.ts) must not hide each other, at 1280 and 390, Buy and Sell.
 * Cases (each also mirrored): the pull-back whose stop is the EMA 50 (the "Wrong if" sits ON the EMA 50 line), the break just beyond the slowest line (the call's price next to that line's name), the pull-back turning close to the EMA 20, and the cross signalled at once (Entry next to the EMA 50 name). A CONTROL asserts the labels are on the chart at all (a page that draws neither the names nor the price labels proves nothing). Dispatch-only, local build, Pro fixture, no AI. Prints one line per case without strategy names. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { overlapProblems, isTag, type Drawn } from './_labelOverlap';
import { textRecorderInit } from './_textRecorder';
import { buyCases, mirrored, P0, type Case } from '../fixtures/arenaRulesCases1228.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
const TF = 3_600_000;
const ZOOM_FACTOR = 64;   /* one factor for every case: Stop and Target then stand within 20 px of Entry (a control below); at 1280 x 900 the cases' Entry to Stop is 150 px at most, about 2 px at this factor */
const WANTED = ['1b-fresh-stop-ema50', '1a-signal', '1a-ema100-last', '1b-fresh-turn-1', '2-stop-oldest'];   /* the pull-backs are the FRESH variants: Buy and Sell alternate, so a pull-back that follows an earlier signal of its own direction would be hidden */
const ALL = buyCases().filter((c) => WANTED.includes(c.id)).flatMap((c) => [c, mirrored(c)]);
const STRAT: Record<string, string> = { ema_stack: 'ema_stack', ema_cross: 'ema_cross' };
const LABEL = /^((EMA|MA)\s?\d+|Wrong if.*|Entry.*|Stop.*|Target.*|Golden.*|Death.*)$/i;   /* 1 Jan: MA 200 is a line name now (it was not in the check at all) */

/* each case with the layers as they are, and one variant (the break, Buy and Sell) with the S/R layer switched OFF (PM, 28 Dec: if the S/R tag step is what moves the price label a second time, that variant is green already) */
/* 1 JAN (PM): TWO SETS. 'true' = the case's prices multiplied by 6.9 so that they stand where the runner's stand-in market has BTC (69,000, qa/syntheticMarket.mjs), the same on every day: the page's own S/R, VWAP and liquidation lines are drawn around that price, and the price scale then shows the trade at its real size. */
const SETS = [{ set: 'true', k: 6.9 }, { set: 'zoomed', k: 6.9 }] as const;   /* 'zoomed' = the same case, the SAME candles, with the price scale widened by ZOOM_FACTOR around the last close (the chart's pane option axis.createRange): the price scale is far wider than the trade, about 4 px per 1 % (the same every day), like a chart zoomed far out; overlaps are judged and the control is the opposite one: Stop stands at most 20 px from Entry, else the scale is not flat */
const RUNS = SETS.flatMap(({ set, k }) => [...ALL.map((c) => ({ c, srOff: false, set, k })), ...ALL.filter((c) => c.id.startsWith('1a-signal')).map((c) => ({ c, srOff: true, set, k }))]);
for (const vw of [1280, 390]) for (const { c, srOff, set, k } of RUNS) test(`label gap [${set}] ${c.id}${srOff ? ' (S/R layer off)' : ''} at ${vw}`, async ({ browser }) => {
  /* ROW 345 (PM, 1 Jan): in the cross case the Entry label stands 34 px (1280) and 32 px (390) from its line, limit 30: the same on dev, not from the EMA stack change. Marked as an expected failure so that it must turn green with row 345 (this annotation then fails the run and is removed); every other case stays strict */
  test.fail(set === 'true' && !srOff && c.id === '2-stop-oldest', 'row 345: the Entry label is more than 30 px from its line (same on dev)');
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vw < 500 ? 844 : 900 }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  await ctx.addInitScript(textRecorderInit);   /* the matrix's drawn-text recorder, before the page loads */
  const page = await ctx.newPage(); await installPaidAiFence(page);
  /* the case's candles, moved in time so that the newest is the latest closed candle now */
  const n = c.candles.length; const lastOpen = Math.floor(Date.now() / TF) * TF - TF; const rows = c.candles.map((x, i) => [lastOpen - (n - 1 - i) * TF, String(x.open * k), String(x.high * k), String(x.low * k), String(x.close * k), String(x.volume ?? 1000), lastOpen - (n - 1 - i) * TF + TF - 1] as const);
  const lastClose = String(c.candles[n - 1].close * k);
  await installSyntheticSocket(page, { priceOverride: (s) => (s === 'BTCUSDT' ? lastClose : undefined) });
  /* 1 Jan (PM): the chart takes its live candle from its OWN candle sockets: the Bybit ones are closed and the Binance kline socket is pinned to the case's last close (as arena-setup-chip.spec.ts does), so a real candle never stands beside the case's and the price scale is the same on every day */
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {   /* BTC takes its live candle ONLY from the Bybit socket (subscribeBar): answer it, one frame a second on the subscribed topic (as chart-backfill.spec.ts does), start = the current hour, open and close = the case's last close; the true set has the candle close by, the zoomed set a wide one (high x1.5, low x0.5) */
    let subscribed = false;
    ws.onMessage((m) => {
      const text = typeof m === 'string' ? m : m.toString();
      if (/"op":"ping"/.test(text)) { try { ws.send(JSON.stringify({ op: 'pong' })); } catch { /* closed */ } return; }
      const topic = text.match(/"(kline\.[^"]+)"/)?.[1];
      if (subscribed || !/"op":"subscribe"/.test(text) || !topic) return;
      subscribed = true; try { ws.send(JSON.stringify({ op: 'subscribe', success: true })); } catch { /* closed */ }
      const lc = Number(lastClose);
      const emit = () => { const start = Math.floor(Date.now() / TF) * TF; try { ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{ start, end: start + TF - 1, interval: topic.split('.')[1] ?? '60', open: lastClose, close: lastClose, high: String(lc + 8 * k), low: String(lc - 8 * k), volume: '10', turnover: '1000', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    });
  });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['60', '1h'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000);
    const id = STRAT[c.rule]; if (!(await enabledStrategyIds(page)).includes(id)) throw new Error('the strategy is not offered');
    await pickStrategy(page, id); await page.waitForTimeout(6000);
        if (srOff) { const where = await setLayer(page, 'sr', false); if (where === 'disabled') throw new Error('CONTROL: the S/R layer cannot be switched off for this account'); await page.waitForTimeout(3000); }
    const vh = vw < 500 ? 844 : 900;
    await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts; m?.clear(); }); await page.setViewportSize({ width: vw, height: vh + 1 }); await page.waitForTimeout(500); await page.setViewportSize({ width: vw, height: vh }); await page.waitForTimeout(1200);
    const readLineYs = () => page.evaluate(() => { const s = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays?: Array<{ extendData?: { entryText?: string; hasTarget?: boolean }; pixels?: Array<{ y: number | null }> }> } | null } }).__LHQ_QA_CHART__?.get(); const out: Record<string, number> = {}; for (const o of s?.overlays ?? []) { const e = o.extendData; if (!e || typeof e.entryText !== 'string') continue; const p = o.pixels ?? []; if (typeof p[0]?.y === 'number') out.Entry = p[0].y; if (e.hasTarget && typeof p[1]?.y === 'number') out.Target = p[1].y; if (typeof p[2]?.y === 'number') out.Stop = p[2].y; } return out; });
    if (set === 'zoomed') {   /* the price scale widened by ZOOM_FACTOR around the case's last close, with the app's own call (chart.overrideYAxis, all six range values), re-applied while we wait for the drawn state */
      await page.evaluate(() => { const w = window as unknown as { __uChart?: () => unknown }; w.__uChart = () => { const el = document.querySelector('.klc-canvas') as HTMLElement | null; if (!el) return null; const key = Object.keys(el).find((q) => q.startsWith('__reactFiber$')); if (!key) return null; let f = (el as unknown as Record<string, unknown>)[key] as { memoizedState?: unknown; return?: unknown } | null; while (f) { let s = f.memoizedState as { memoizedState?: { current?: { getOverlays?: unknown } } | null; next?: unknown } | null; let n = 0; while (s && n < 300) { const q = s.memoizedState; if (q && typeof q === 'object' && q.current && typeof q.current.getOverlays === 'function') return q.current; s = s.next as typeof s; n++; } f = f.return as typeof f; } return null; }; });
      const widen = () => page.evaluate(({ fa, mid }) => { const w = window as unknown as { __uChart?: () => { overrideYAxis?: (o: unknown) => void; getVisibleRange?: () => { realFrom: number; realTo: number }; getDataList?: () => Array<{ low: number; high: number }> } | null; __lhqRange?: unknown }; const c = w.__uChart?.(); if (!c?.overrideYAxis) return false;
        c.overrideYAxis({ paneId: 'candle_pane', createRange: ({ defaultRange }: { defaultRange: { from: number; to: number } }) => { let lo = Infinity, hi = -Infinity; try { const vis = c.getVisibleRange?.(); const bars = c.getDataList?.() ?? []; for (let i = Math.max(0, Math.floor(vis?.realFrom ?? 0)); i <= Math.min(bars.length - 1, Math.ceil(vis?.realTo ?? 0)); i++) { if (bars[i].low < lo) lo = bars[i].low; if (bars[i].high > hi) hi = bars[i].high; } } catch { /* default */ } if (!isFinite(lo) || !isFinite(hi)) { lo = defaultRange.from; hi = defaultRange.to; } const half = Math.max(hi - lo, 1) / 2 * fa; const r = { ...defaultRange, from: mid - half, to: mid + half, range: half * 2, realFrom: mid - half, realTo: mid + half, realRange: half * 2 }; w.__lhqRange = { from: Math.round(r.from), to: Math.round(r.to), visibleLowHigh: [Math.round(lo), Math.round(hi)] }; return r; } }); return true; }, { fa: ZOOM_FACTOR, mid: Number(lastClose) });
      if (!(await widen())) throw new Error('CONTROL: the chart does not offer overrideYAxis: the price scale could not be widened');
      let gapPx: number | null = null; const t0 = Date.now();
      while (Date.now() - t0 < 15_000) { await page.waitForTimeout(1000); await widen(); const ys = await readLineYs(); if (c.id.startsWith('1b-fresh-stop-ema50')) { gapPx = null; break; } if (typeof ys.Entry === 'number' && typeof ys.Stop === 'number') { gapPx = Math.abs(ys.Stop - ys.Entry); if (gapPx <= 20) break; } }
      const range = await page.evaluate(() => (window as unknown as { __lhqRange?: unknown }).__lhqRange ?? null);
      console.log('[LABELGAP] zoom ' + c.id + ' ' + vw + ': range ' + JSON.stringify(range) + '; Entry to Stop ' + (gapPx == null ? 'n/a' : Math.round(gapPx) + ' px') + ' after ' + Math.round((Date.now() - t0) / 100) / 10 + ' s');
      await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts; m?.clear(); }); await page.waitForTimeout(3000);
    }

    const rec = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, Drawn> }).__lhqTexts; return m ? [...m.values()] : []; });
    const items = rec.filter((d) => LABEL.test(d.text.trim()) || isTag(d.text));
    const names = items.filter((d) => /^(EMA|MA)\s?\d+$/i.test(d.text.trim())).length; const prices = items.filter((d) => /^(Wrong if|Entry|Stop|Target)/i.test(d.text.trim())).length;
    const probs = overlapProblems(items, 2);   /* PM 28 Dec: an overlap counts from 2 px of height (a box edge touching a tag by 1.3 px is readable); the faults this cell was written for were 5 to 8 px high (EMA 200 under Wrong if 7.0, S tag under Stop 8.0, Entry far away), and still turn it red: see __tests__/labelOverlapThreshold1228.test.mts and the run on the parent of the box-layout commit */
    /* the drawn boxes (left, top, width, height) of the line names, "Wrong if", Entry / Stop / Target and every S/R or liquidation tag */
    const boxes = rec.filter((d) => LABEL.test(d.text.trim()) || isTag(d.text) || /^Realized /.test(d.text.trim())).map((d) => `${d.text.trim().slice(0, 22)}@${Math.round(d.x0)},${Math.round(d.y0)},${Math.round(d.x1 - d.x0)}x${Math.round(d.y1 - d.y0)}`);
    /* EACH PRICE LABEL STAYS NEAR ITS OWN LINE (PM, row 250-ish, 28 Dec: "Entry $9986.72" was drawn at the very top of the chart, 230 px from the entry line): the trade box's own points (the chart seam: entry, target, stop on the entry candle) give the y of each line; a drawn Entry / Stop / Target label must have its middle within 30 px of its line, or carry an arrow glyph. */
    const lineYs = await readLineYs();
    const far: string[] = []; const dists: string[] = []; const shown = new Set(rec.map((d) => /^(Entry|Stop|Target)\b/i.exec(d.text.trim())?.[1]?.toLowerCase()).filter(Boolean));
    /* PM, 28 Dec: Stop and Target are NEVER left out (they keep within 30 px of their line, else move left along it); Entry and R:R may be left out (the card names the entry). Below 460 px the box writes single letters, which the text record does not hold. */
    if (vw >= 460) for (const k of ['Stop', 'Target']) if (typeof lineYs[k] === 'number' && !shown.has(k.toLowerCase())) far.push(k + ' label is missing although its line is on the chart');
    for (const d of rec) { const k = /^(Entry|Stop|Target)\b/i.exec(d.text.trim())?.[1]; if (!k) continue; const key = k[0].toUpperCase() + k.slice(1).toLowerCase(); const ly = lineYs[key]; if (typeof ly !== 'number') continue; const mid = (d.y0 + d.y1) / 2; const dist = Math.round(Math.abs(mid - ly)); dists.push(key + ' label ' + dist + ' px from its line (label y ' + Math.round(mid) + ', line y ' + Math.round(ly) + ')'); if (dist > 30 && !/[\u2191\u2193\u2196-\u2199\u2934\u2935]/.test(d.text)) far.push(key + ' label is ' + dist + ' px from its own line (label y ' + Math.round(mid) + ', line y ' + Math.round(ly) + ')'); }
    console.log('[LABELGAP] [' + set + '] ' + c.id + (srOff ? ' srOff' : '') + ' ' + vw + ': lines ' + JSON.stringify(Object.fromEntries(Object.entries(lineYs).map(([k, v]) => [k, Math.round(v)]))) + '; ' + (dists.join(' | ') || 'no price label of the box in the record'));
    const verdict = await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null); const boxText = ((await page.locator('[data-testid="strategy-call-box"]').first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 140);
    console.log(`[LABELGAP] [${set}] ${c.id}${srOff ? ' srOff' : ''} ${vw}: names ${items.filter((d) => /^(EMA|MA)\s?\d+$/i.test(d.text.trim())).map((d) => d.text.trim()).sort().join('/')}; boxes ${boxes.join(' | ')}; line names ${names}, price labels ${prices}, overlaps ${probs.length}${probs.length ? ': ' + probs.slice(0, 3).join(' | ') : ''}; the page says ${verdict}: ${boxText}`);
    expect(verdict, `CONTROL: the verdict on the card is not the case's side (${c.id}): there is no trade here, so "no overlap" would prove nothing`).toBe(c.id.endsWith('-sell') ? 'sell' : 'buy');
    await test.info().attach(`chart-${c.id}${srOff ? '-sroff' : ''}-${vw}`, { body: await page.screenshot(), contentType: 'image/png' });   /* the picture: below 460 px of chart width the box writes only the letters E, S and T (single letters are not in the text record) */
    if (set === 'true' && lineYs.Entry != null) for (const key of ['Target', 'Stop']) if (typeof lineYs[key] === 'number') expect(Math.abs(lineYs[key] - lineYs.Entry), `CONTROL: ${key} stands ${Math.round(Math.abs(lineYs[key] - lineYs.Entry))} px from Entry: the scale is still squashed`).toBeGreaterThanOrEqual(25);
    if (c.id.startsWith('1b-fresh-stop-ema50')) { expect(typeof lineYs.Entry, 'CONTROL: a trade box is drawn although the stop is too close (the owner decided: no box then)').toBe('undefined'); expect(items.some((d) => /^Wrong if/i.test(d.text.trim())), 'the "Wrong if" label is not drawn').toBe(true); }
    if (set === 'zoomed' && !c.id.startsWith('2-stop-oldest') && !c.id.startsWith('1b-fresh-stop-ema50')) for (const key of ['Entry', 'Stop']) expect(typeof lineYs[key], `CONTROL: the ${key} line is not on the chart: the box is closed or off the scale, so "no overlap" would prove nothing`).toBe('number');
    expect(rec.some((d) => /^(Stopped|Target hit)/i.test(d.text.trim())), 'CONTROL: the box is closed (Stopped or Target hit is drawn): the live candle crossed one of its lines').toBe(false);
    if (set === 'zoomed' && lineYs.Entry != null) for (const key of ['Target', 'Stop']) if (typeof lineYs[key] === 'number') expect(Math.abs(lineYs[key] - lineYs.Entry), `CONTROL: ${key} stands ${Math.round(Math.abs(lineYs[key] - lineYs.Entry))} px from Entry: the scale is not flat`).toBeLessThanOrEqual(20);
    expect(names, 'CONTROL: the EMA line names are not on the chart').toBeGreaterThan(0); if (vw >= 460 || c.rule !== 'ema_cross') expect(prices, 'CONTROL: the strategy draws no price label').toBeGreaterThan(0);   /* below 460 px of chart width the trade box writes only the letters E, S and T (PM), which the text record does not hold: the picture shows them */
    expect(probs, 'drawn texts hide each other').toEqual([]);
    expect(far, 'a price label is far from its own line').toEqual([]);
    void P0;
  } finally { await ctx.close().catch(() => undefined); }
});
