/* THE LINE NAMES GIVE WAY TO "WRONG IF", ENTRY AND TARGET, on RECORDED candles (replaces the hand-made cases of 28 Dec, which since row 364 no longer give a SHOWN signal on their last candle: the EMA stack has the 4-ATR chase limit and fires earlier). Six recorded 1h cuts of qa/fixtures/btc-klines-2026-12-25, each a signal the app SHOWS after the alternation (Dev's replay), the stop close to the named line:
 *   Buy  solusdt k=919 (MA 200, 0.75 % of the 120-candle range) | btcusdt k=881 (EMA 100, 1.86) | btcusdt k=585 (EMA 50, 2.47)     Sell  solusdt k=921 (EMA 50, 0.05) | btcusdt k=606 (EMA 100, 0.20) | ethusdt k=636 (MA 200, 0.35)
 * EXCEPTION written here (PM, 2 Jan): a Target label can stand far (53 to 286 px) from a line that lies OUTSIDE the prices shown; it then carries an arrow toward the line and is not counted as far. Each at 1280 and 390 px. CONTROLS first: the page's own call box says Buy / Sell as expected, the line names and the price label are drawn. Then: no two drawn texts hide each other by more than 2 px, and each Entry / Stop / Target label stays within 30 px of its line. The live candle of the chart is pinned to the cut's last close (the chart reads Binance FUTURES kline sockets: the pin covers fstream as well as stream). Dispatch-only. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { overlapProblems, isTag, type Drawn } from './_labelOverlap';
import { textRecorderInit } from './_textRecorder';
import { readFileSync } from 'node:fs';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
const TF = 3_600_000;
type Row = [number, string, string, string, string, string, number];
const REC: Record<string, Row[]> = {}; for (const sym of ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']) REC[sym] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-1h.json`, 'utf8')) as Row[];
type C = { id: string; sym: string; dir: 'buy' | 'sell'; k: number; near: string };
const CASES: C[] = [
  { id: 'buy-sol-k919-ma200', sym: 'SOLUSDT', dir: 'buy', k: 919, near: 'MA 200' }, { id: 'buy-btc-k881-ema100', sym: 'BTCUSDT', dir: 'buy', k: 881, near: 'EMA 100' }, { id: 'buy-btc-k585-ema50', sym: 'BTCUSDT', dir: 'buy', k: 585, near: 'EMA 50' },
  { id: 'sell-sol-k921-ema50', sym: 'SOLUSDT', dir: 'sell', k: 921, near: 'EMA 50' }, { id: 'sell-btc-k606-ema100', sym: 'BTCUSDT', dir: 'sell', k: 606, near: 'EMA 100' }, { id: 'sell-eth-k636-ma200', sym: 'ETHUSDT', dir: 'sell', k: 636, near: 'MA 200' },
];
/* a line name at the pane edge carries an arrow (↑ ↓ before or after it): "MA 200 ↑" is the name of the MA 200 line and must be counted and checked for overlaps like any other (PM, 2 Jan: it lay UNDER "Target" at the top edge and the old pattern did not see it) */
const NAME = /^[\u2190\u2191\u2193\s]*(EMA|MA)\s?\d+\s*[\u2190\u2191\u2193]?$/i;
const LABEL = /^([\u2190\u2191\u2193\s]*(EMA|MA)\s?\d+\s*[\u2190\u2191\u2193]?|Wrong if.*|Entry.*|Stop.*|Target.*|Golden.*|Death.*)$/i;
const RUNS = CASES.map((c) => ({ c, srOff: false, set: 'recorded', k: 1 }));
for (const vw of [1280, 390]) for (const { c, srOff, set, k } of RUNS) test(`label gap [${set}] ${c.id} (line name ${c.near}) at ${vw}`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vw < 500 ? 844 : 900 }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  await ctx.addInitScript(textRecorderInit);   /* the matrix's drawn-text recorder, before the page loads */
  const page = await ctx.newPage(); await installPaidAiFence(page);
  /* the case's candles, moved in time so that the newest is the latest closed candle now */
  const src = REC[c.sym].slice(0, c.k + 1); const n = src.length; const lastOpen = Math.floor(Date.now() / TF) * TF - TF; const rows = src.map((x, i) => [lastOpen - (n - 1 - i) * TF, x[1], x[2], x[3], x[4], x[5], lastOpen - (n - 1 - i) * TF + TF - 1] as const);
  const lastClose = src[n - 1][4];
  await installSyntheticSocket(page, { priceOverride: (s) => (s === c.sym ? lastClose : undefined) });
  /* 1 Jan (PM): the chart takes its live candle from its OWN candle sockets: the Bybit ones are closed and the Binance kline socket is pinned to the case's last close (as arena-setup-chip.spec.ts does), so a real candle never stands beside the case's and the price scale is the same on every day */
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => ws.close());
  await page.routeWebSocket(/(f?stream)\.binance\.com\/.*@kline_/, (ws) => { const t0 = Math.floor(Date.now() / TF) * TF; const lc = Number(lastClose); const dd = lc * 0.0003; const send = () => { try { ws.send(JSON.stringify({ e: 'kline', k: { t: t0, T: t0 + TF - 1, s: c.sym, i: '1h', o: String(lc - dd), h: String(lc + dd), l: String(lc - 2 * dd), c: lastClose, v: '10', x: false } })); } catch { /* closed */ } }; send(); const iv = setInterval(send, 1000); ws.onClose(() => clearInterval(iv)); });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== c.sym || !['60', '1h'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: c.sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  try {
    await gotoSignedIn(page, `/arena?coin=${c.sym.replace('USDT', '').toLowerCase()}&tf=1h`); await page.waitForTimeout(9000);
    const id = 'ema_stack'; if (!(await enabledStrategyIds(page)).includes(id)) throw new Error('the strategy is not offered');
    await pickStrategy(page, id); await page.waitForTimeout(6000);
    if (srOff) { const where = await setLayer(page, 'sr', false); if (where === 'disabled') throw new Error('CONTROL: the S/R layer cannot be switched off for this account'); await page.waitForTimeout(3000); }
    const vh = vw < 500 ? 844 : 900;
    await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts; m?.clear(); }); await page.setViewportSize({ width: vw, height: vh + 1 }); await page.waitForTimeout(500); await page.setViewportSize({ width: vw, height: vh }); await page.waitForTimeout(1200);
    const rec = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, Drawn> }).__lhqTexts; return m ? [...m.values()] : []; });
    const items = rec.filter((d) => LABEL.test(d.text.trim()) || isTag(d.text));
    const names = items.filter((d) => NAME.test(d.text.trim())).length; const prices = items.filter((d) => /^(Wrong if|Entry|Stop|Target)/i.test(d.text.trim())).length;
    const probs = overlapProblems(items, 2);   /* PM 28 Dec: an overlap counts from 2 px of height (a box edge touching a tag by 1.3 px is readable); the faults this cell was written for were 5 to 8 px high (EMA 200 under Wrong if 7.0, S tag under Stop 8.0, Entry far away), and still turn it red: see __tests__/labelOverlapThreshold1228.test.mts and the run on the parent of the box-layout commit */
    /* the drawn boxes (left, top, width, height) of the line names, "Wrong if", Entry / Stop / Target and every S/R or liquidation tag */
    const boxes = rec.filter((d) => LABEL.test(d.text.trim()) || isTag(d.text) || /^Realized /.test(d.text.trim())).map((d) => `${d.text.trim().slice(0, 22)}@${Math.round(d.x0)},${Math.round(d.y0)},${Math.round(d.x1 - d.x0)}x${Math.round(d.y1 - d.y0)}`);
    /* EACH PRICE LABEL STAYS NEAR ITS OWN LINE (PM, row 250-ish, 28 Dec: "Entry $9986.72" was drawn at the very top of the chart, 230 px from the entry line): the trade box's own points (the chart seam: entry, target, stop on the entry candle) give the y of each line; a drawn Entry / Stop / Target label must have its middle within 30 px of its line, or carry an arrow glyph. */
    const lineYs = await page.evaluate(() => { const s = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays?: Array<{ extendData?: { entryText?: string; hasTarget?: boolean }; pixels?: Array<{ y: number | null }> }> } | null } }).__LHQ_QA_CHART__?.get(); const out: Record<string, number> = {}; for (const o of s?.overlays ?? []) { const e = o.extendData; if (!e || typeof e.entryText !== 'string') continue; const p = o.pixels ?? []; if (typeof p[0]?.y === 'number') out.Entry = p[0].y; if (e.hasTarget && typeof p[1]?.y === 'number') out.Target = p[1].y; if (typeof p[2]?.y === 'number') out.Stop = p[2].y; } return out; });
    const far: string[] = []; const dists: string[] = []; const shown = new Set(rec.map((d) => /^(Entry|Stop|Target)/i.exec(d.text.trim())?.[1]?.toLowerCase()).filter(Boolean));
    /* PM, 28 Dec: Stop and Target are NEVER left out (they keep within 30 px of their line, else move left along it); Entry and R:R may be left out (the card names the entry). Below 460 px the box writes single letters, which the text record does not hold. */
    if (vw >= 460) for (const k of ['Stop', 'Target']) if (typeof lineYs[k] === 'number' && !shown.has(k.toLowerCase())) far.push(k + ' label is missing although its line is on the chart');
    for (const d of rec) { const k = /^(Entry|Stop|Target)/i.exec(d.text.trim())?.[1]; if (!k) continue; const key = k[0].toUpperCase() + k.slice(1).toLowerCase(); const ly = lineYs[key]; if (typeof ly !== 'number') continue; const mid = (d.y0 + d.y1) / 2; const dist = Math.round(Math.abs(mid - ly)); dists.push(key + ' label ' + dist + ' px from its line (label y ' + Math.round(mid) + ', line y ' + Math.round(ly) + ')'); if (dist > 30 && !/[\u2191\u2193\u2196-\u2199\u2934\u2935]/.test(d.text)) far.push(key + ' label is ' + dist + ' px from its own line (label y ' + Math.round(mid) + ', line y ' + Math.round(ly) + ')'); }
    console.log('[LABELGAP] [' + set + '] ' + c.id + (srOff ? ' srOff' : '') + ' ' + vw + ': lines ' + JSON.stringify(Object.fromEntries(Object.entries(lineYs).map(([k, v]) => [k, Math.round(v)]))) + '; ' + (dists.join(' | ') || 'no price label of the box in the record'));
    const verdict = await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null); const boxText = ((await page.locator('[data-testid="strategy-call-box"]').first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 140);
    console.log(`[LABELGAP] [${set}] ${c.id}${srOff ? ' srOff' : ''} ${vw}: names ${items.filter((d) => NAME.test(d.text.trim())).map((d) => d.text.trim()).sort().join('/')}; boxes ${boxes.join(' | ')}; line names ${names}, price labels ${prices}, overlaps ${probs.length}${probs.length ? ': ' + probs.slice(0, 3).join(' | ') : ''}; the page says ${verdict}: ${boxText}`);
    await test.info().attach(`chart-${c.id}${srOff ? '-sroff' : ''}-${vw}`, { body: await page.screenshot(), contentType: 'image/png' });   /* the picture: below 460 px of chart width the box writes only the letters E, S and T (single letters are not in the text record) */
    if (set === 'true' && lineYs.Entry != null) for (const key of ['Target', 'Stop']) if (typeof lineYs[key] === 'number') expect(Math.abs(lineYs[key] - lineYs.Entry), `CONTROL: ${key} stands ${Math.round(Math.abs(lineYs[key] - lineYs.Entry))} px from Entry: the scale is still squashed`).toBeGreaterThanOrEqual(25);
    expect(verdict, 'CONTROL: the page shows the signal the case was cut for (' + c.dir + ')').toBe(c.dir);
    const distinct = new Set(items.filter((d) => NAME.test(d.text.trim())).map((d) => d.text.replace(/[\u2190\u2191\u2193\s]/g, '').toUpperCase())).size;
    expect(distinct, 'CONTROL: the strategy draws five lines (EMA 9, 20, 50, 100 and MA 200) and each has its name drawn (an edge name carries an arrow): names seen ' + items.filter((d) => NAME.test(d.text.trim())).map((d) => d.text.trim()).join(' / ')).toBe(5);
    expect(names, 'CONTROL: the EMA line names are not on the chart').toBeGreaterThan(0); if (vw >= 460) expect(prices, 'CONTROL: the strategy draws no price label').toBeGreaterThan(0);   /* below 460 px of chart width the trade box writes only the letters E, S and T (PM), which the text record does not hold: the picture shows them */
    expect(probs, 'drawn texts hide each other').toEqual([]);
    expect(far, 'a price label is far from its own line').toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});
