/* ARENA LIST #1413, OPEN CHECK 11 (A1, the 8 cells per coin that A1 could not compare: funding_oi_squeeze and cvd_absorption, the page half). Their inputs are live (funding, open interest, taker volume), which recorded candles do not carry; here the stand-in answers FIXED series and the SAME library functions the page uses (fetchFundingHistory, fetchOiRelative, fetchTakerMap, fundingClassRelative) are run in node on the same answers, then the detector, the app's alternation (shownResult) and the drawing (withWatchedDrawing):
 *   F-ON   funding_oi_squeeze: the live funding rate is extreme against 90 days of history and open interest is in the top of its own changes: where the detector fires and the app SHOWS it, the page shows the same verdict and the same entry and stop
 *   F-OFF  the same series with ONE value changed (the live funding rate back inside its history): no signal on the page, and none in node
 *   C-ON   cvd_absorption: taker volume per candle is heavily one-sided over the last candles: the page shows the node's verdict, entry and stop
 *   C-OFF  the same with the NEWEST candle's taker split put back to 50 / 50: the page shows no signal, and node none
 * BOTH CELLS MUST BE ABLE TO FAIL: a cell is used only where node gives a shown signal in ON and a wait in OFF (the search is printed). The last funding, open-interest and taker values the PAGE was served are printed beside node's. Coin BTC 1h on recorded candles (row k newest closed), desktop. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted, historyEnds } from '../../lib/strategies/types.ts';
import { withWatchedDrawing, PAST_MARKS_CANDLES } from '../../lib/strategies/chartDrawings.ts';
import { shownResult, ALTERNATE_LOOKBACK } from '../../lib/strategyAlternate.ts';
import { fetchFundingHistory, fundingClassRelative, fetchOiRelative, fetchTakerMap } from '../../lib/strategies/liveInputs.ts';
import { TF_MS } from '../../lib/candles.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_200_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
type Row = [number, string, string, string, string, string, number];
const RECS: Record<string, Row[]> = {}; for (const c of ['btc', 'eth', 'sol']) for (const tf of ['1h', '4h']) RECS[`${c}|${tf}`] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${c}usdt-${tf}.json`, 'utf8')) as Row[];
let CUR = { coin: 'btc', sym: 'BTCUSDT', tf: '1h', ivKeys: ['1h', '60'] }; let REC: Row[] = RECS['btc|1h']; let TFMS = TF_MS['1h'];
const IVKEYS: Record<string, string[]> = { '1h': ['1h', '60'], '4h': ['4h', '240'] };
const pickSet = (coin: string, tf: string) => { CUR = { coin, sym: coin.toUpperCase() + 'USDT', tf, ivKeys: IVKEYS[tf] }; REC = RECS[`${coin}|${tf}`]; TFMS = TF_MS[tf]; };
const DATASETS: Array<[string, string]> = [['btc', '1h'], ['eth', '1h'], ['sol', '1h'], ['btc', '4h'], ['eth', '4h'], ['sol', '4h']];
const say = (s: string) => console.log(`[LIVEIN] ${s}`);
/** what the stand-in answers for one case */
type Case = { live: number; oi: 'spike' | 'flat'; taker: (i: number) => number };
const NORMAL_LIVE = 0.0001, EXTREME_LIVE = 0.0015;
const histRows = (start: number, end: number) => { const out: Array<{ symbol: string; fundingTime: number; fundingRate: string; markPrice: string }> = []; const H8 = 8 * 3_600_000; for (let t = Math.ceil(start / H8) * H8; t <= end; t += H8) out.push({ symbol: CUR.sym, fundingTime: t, fundingRate: (0.0001 + 0.00008 * Math.sin(t / H8 / 4)).toFixed(8), markPrice: '47000' }); return out; };
const oiRows = (c: Case, period: string, limit: number) => { const ms = TF_MS[period] ?? TFMS; const end = Math.floor(Date.now() / ms) * ms; const n = Math.min(limit, 500); return Array.from({ length: n }, (_, i) => { const back = n - 1 - i; const wob = 1 + 0.004 * Math.sin(i / 3); const ramp = c.oi === 'spike' && back < 6 ? 1 + 0.06 * (6 - back) : 1; return { symbol: CUR.sym, sumOpenInterest: String(Math.round(1_000_000 * wob * ramp)), sumOpenInterestValue: '1', timestamp: end - back * ms }; }); };
const klineRows = (c: Case, rows: Row[], withTaker: boolean) => rows.map((r, i) => withTaker ? [r[0], r[1], r[2], r[3], r[4], r[5], r[6], String(+r[5] * +r[4]), 100, String(+r[5] * c.taker(i)), String(+r[5] * +r[4] * c.taker(i)), '0'] : [r[0], r[1], r[2], r[3], r[4], r[5], r[6]]);
/** one answer function for both sides: the page's routes and node's fetch stub */
function answer(c: Case, url: URL, rows: Row[]): { status: number; body: unknown } | null {
  const q = url.searchParams;
  if (url.pathname === '/api/proxy') { const t = q.get('type'); if (t === 'funding-rate-1') return { status: 200, body: histRows(Number(q.get('startTime')), Number(q.get('endTime'))) }; if (t === 'funding-history') return { status: 502, body: {} }; if (t === 'oi-hist') return { status: 200, body: oiRows(c, q.get('period') ?? '1h', Number(q.get('limit') ?? 500)) }; return null; }
  if (url.pathname === '/api/market/klines' && q.get('symbol') === CUR.sym && CUR.ivKeys.includes(q.get('interval') ?? '')) { const lim = Number(q.get('limit') ?? 1000); return { status: 200, body: klineRows(c, rows, q.get('taker') === '1').slice(-lim) }; }
  return null;
}
/** node's view: the same library functions on the same answers */
async function nodeCtx(c: Case, rows: Row[], id: string) {
  const real = globalThis.fetch; const note = {};
  globalThis.fetch = (async (input: RequestInfo | URL) => { const u = new URL(String(input instanceof Request ? input.url : input), 'http://local.test'); const a = answer(c, u, rows); return a ? new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } }) : new Response('{}', { status: 404 }); }) as typeof fetch;
  try {
    const def = findStrategy(id)!; const history = def.needsLive ? await fetchFundingHistory(CUR.coin, undefined, Date.now(), note).catch(() => null) : null; const oi = def.needsLive ? await fetchOiRelative(CUR.coin, CUR.tf, TFMS, undefined, note).catch(() => null) : null;
    const fc = def.needsLive ? fundingClassRelative(c.live, history, Date.now()) : null; const taker = def.needsTaker ? await fetchTakerMap(CUR.coin, CUR.tf, 1500, undefined, note).catch(() => undefined) : undefined;
    return { ...(fc ?? {}), oiChange6Pct: oi?.oiChange6Pct ?? null, oiExtreme: oi?.oiExtreme ?? null, taker } as Record<string, unknown>;
  } finally { globalThis.fetch = real; }
}
const cands = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
/** node's expected answer for `id` with candle row k newest closed: the verdict the page must show (after the alternation), entry and stop */
async function expectedAt(id: string, c: Case, k: number) {
  const def = findStrategy(id)!; const all = REC.slice(0, k + 1); const wanted = candlesWanted(def, TFMS, Date.now()); const fetchN = Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES); const loaded = cands(all).slice(-fetchN); const closed = loaded.slice(-wanted);
  const live = await nodeCtx(c, all, id); const ctx = { coin: CUR.coin, tf: CUR.tf, tfMs: TFMS, historyComplete: historyEnds(loaded.length, fetchN) && loaded.length <= wanted, btcCandles: undefined, ...live } as never;
  const raw = def.detect(closed, ctx); let verdict: string = raw.verdict === 'wait' ? 'wait' : raw.verdict; let shown = true;
  if (raw.verdict !== 'wait' && raw.signalTimestamp != null && raw.signalDir) { /* ROW 386: a live input has NO earlier reading: the past candles of the walk get no funding and no open interest (only the newest closed candle has them), as the signal log does */ const NOLIVE = { fundingClass: null, fundingPct: undefined, fundingPinned: undefined, oiChange6Pct: null, oiExtreme: null }; const ctxAt = (i: number) => ({ ...(ctx as object), historyComplete: false, ...(def.needsLive && i < loaded.length - 1 ? NOLIVE : {}) }) as never; shown = (await shownResult(def, loaded, { ts: raw.signalTimestamp, dir: raw.signalDir }, { window: wanted, ctxAt, isCancelled: () => false }).catch(() => ({ shown: false }))).shown; if (!shown) verdict = 'wait'; }
  const ov = withWatchedDrawing(def, raw, closed, ctx).overlay; const at = (key: string) => { const l = ov?.levels?.find((x: { labelKey: string }) => x.labelKey === key); return l && Number.isFinite(l.price) ? (l.price as number) : null; };
  const sigIdx = raw.signalTimestamp != null ? REC.findIndex((r) => r[0] === raw.signalTimestamp) : -1; return { verdict, raw: raw.verdict, entry: at('STRAT_OV_ENTRY'), stop: at('STRAT_OV_STOP'), live, sigIdx };
}
type Pick = { id: string; k: number; on: Case; off: Case; expOn: Awaited<ReturnType<typeof expectedAt>>; expOff: Awaited<ReturnType<typeof expectedAt>> };
/** a cell where ON gives a SHOWN signal and OFF (one value changed) gives a wait, so the page can fail both ways. `ons` are the ON variants tried at each candle, `offs` the one-value changes tried against the ON that fired */
async function search(id: string, ons: (k: number) => Case[], offs: (k: number, on: Case, sigIdx: number) => Array<{ how: string; c: Case }>): Promise<(Pick & { how: string }) | null> {
  const def = findStrategy(id)!; const need = Math.max(def.minCandles, 60); let tried = 0, raw = 0, fired = 0; let first = true;
  for (let k = REC.length - 3; k >= Math.max(need, REC.length - 300); k--) {
    tried++;
    for (const on of ons(k)) {
      const eOn = await expectedAt(id, on, k); if (first) { first = false; say(`${id}: node's context at k ${k} (first ON variant): ${JSON.stringify({ ...eOn.live, taker: eOn.live.taker ? 'map of ' + (eOn.live.taker as Map<number, unknown>).size : undefined })}`); }
      if (eOn.raw !== 'wait') raw++; if (eOn.verdict === 'wait' || eOn.entry == null || eOn.stop == null) continue; fired++;
      for (const o of offs(k, on, eOn.sigIdx)) { const eOff = await expectedAt(id, o.c, k); if (eOff.verdict !== 'wait') continue; say(`${id}: searched ${tried} candles (${raw} raw signals, ${fired} shown) with the inputs ON; k ${k} gives a wait with ONE value changed (${o.how})`); return { id, k, on, off: o.c, expOn: eOn, expOff: eOff, how: o.how }; }
    }
  }
  say(`${id}: searched ${tried} candles: ${raw} raw signals, ${fired} shown, none also a wait with one value changed`); return null;
}
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<{ overlays: Array<{ name: string; points?: Array<{ value?: number }> }> } | null>;
async function pageSees(browser: Parameters<typeof signedInContext>[0], id: string, c: Case, k: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const served: Record<string, unknown> = {};
  await installSyntheticSocket(page, { priceOverride: (s: string) => (s === CUR.sym ? REC[k][4] : undefined), everyMs: 500 });
  const nowOpen = Math.floor(Date.now() / TFMS) * TFMS; const shift = nowOpen - TFMS - REC[k][0]; const rows = REC.slice(0, k + 2).map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row);
  await page.route(/\/api\/(proxy|market\/klines)\?/, async (r) => { const u = new URL(r.request().url()); const a = answer(c, u, rows); if (!a) return r.fallback(); if (u.searchParams.get('type') === 'oi-hist') served.oiLast = (a.body as Array<{ sumOpenInterest: string }>).slice(-1)[0]?.sumOpenInterest; if (u.searchParams.get('type') === 'funding-rate-1') served.fundingLast = (a.body as Array<{ fundingRate: string }>).slice(-1)[0]?.fundingRate; if (u.searchParams.get('taker') === '1') served.takerLast3 = (a.body as string[][]).slice(-3).map((x) => `${(+x[9] / +x[5]).toFixed(2)}`); await r.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body) }); });
  await page.route(/\/api\/proxy\?.*type=bybit-tickers/, async (r) => { const res = await r.fetch(); let j: { result?: { list?: Array<Record<string, unknown>> } } = {}; try { j = (await res.json()) as typeof j; } catch { /* empty */ } const list = (j.result?.list ?? []).map((x) => (x.symbol === CUR.sym ? { ...x, fundingRate: String(c.live), fundingIntervalHour: '8' } : x)); await r.fulfill({ response: res, contentType: 'application/json', body: JSON.stringify({ ...j, result: { ...(j.result ?? {}), list } }) }); });
  try {
    await gotoSignedIn(page, `/arena?coin=${CUR.coin}&tf=${CUR.tf}`); await page.waitForTimeout(8000); await pickStrategy(page, 'auto'); await page.waitForTimeout(1500); await pickStrategy(page, id); await page.waitForTimeout(10_000);
    const verdict = (await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null)) ?? ''; const box = (await snap(page))?.overlays.find((o) => o.name === 'positionBox'); const v = (box?.points ?? []).map((p) => p.value);
    return { verdict, entry: typeof v[0] === 'number' ? v[0] : null, stop: typeof v[2] === 'number' ? v[2] : null, served };
  } finally { await ctx.close(); }
}
const near = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) <= Math.max(0.6, Math.abs(b) * 2e-4);
async function cell(browser: Parameters<typeof signedInContext>[0], p: Pick, side: 'on' | 'off') {
  const c = side === 'on' ? p.on : p.off; const e = side === 'on' ? p.expOn : p.expOff; const pg = await pageSees(browser, p.id, c, p.k); const live = e.live as Record<string, unknown>;
  say(`${p.id} ${side.toUpperCase()} k ${p.k}: PAGE verdict ${pg.verdict}, entry ${pg.entry}, stop ${pg.stop}; NODE verdict ${e.verdict}, entry ${e.entry}, stop ${e.stop}`);
  say(`${p.id} ${side.toUpperCase()} values the page was served: funding last row ${pg.served.fundingLast ?? '-'}, live funding ${c.live}, OI last row ${pg.served.oiLast ?? '-'}, taker share of the last 3 candles ${JSON.stringify(pg.served.takerLast3 ?? '-')}; node's context: funding class ${live.fundingClass}/${live.fundingPct}%, OI change ${live.oiChange6Pct}% extreme ${live.oiExtreme}, taker last ${live.taker ? JSON.stringify([...(live.taker as Map<number, { buy: number; sell: number }>).values()].slice(-2).map((x) => (x.buy / (x.buy + x.sell)).toFixed(2))) : 'none'}`);
  expect(pg.verdict, `${p.id} ${side}: the page's verdict`).toBe(e.verdict);
  if (e.verdict !== 'wait') { expect(near(pg.entry, e.entry), `${p.id} ${side}: entry page ${pg.entry} node ${e.entry}`).toBe(true); expect(near(pg.stop, e.stop), `${p.id} ${side}: stop page ${pg.stop} node ${e.stop}`).toBe(true); }
}
let fs: Pick | null | undefined, cv: Pick | null | undefined;
test('F. funding_oi_squeeze: ON shows the signal node shows, OFF (live funding back inside its history) shows none', async ({ browser }) => {
  for (const [coin, tf] of DATASETS) { pickSet(coin, tf); say(`funding_oi_squeeze on ${coin} ${tf}`); fs = await search('funding_oi_squeeze', () => [{ live: EXTREME_LIVE, oi: 'spike', taker: () => 0.5 }, { live: -EXTREME_LIVE, oi: 'spike', taker: () => 0.5 }], (_k, on) => [{ how: 'the live funding rate back inside its history', c: { ...on, live: NORMAL_LIVE } }, { how: 'open interest flat', c: { ...on, oi: 'flat' } }]); if (fs) break; }
  expect(fs, 'CONTROL: a candle where ON gives a shown signal and OFF a wait exists on the recordings (see the search lines)').not.toBeNull();
  await cell(browser, fs!, 'on'); await cell(browser, fs!, 'off');
});
test('C. cvd_absorption: ON shows the signal node shows, OFF (one taker value changed) shows none', async ({ browser }) => {
  outer: for (const [coin, tf] of DATASETS) for (const heavy of [0.2, 0.8]) { pickSet(coin, tf); say(`cvd_absorption on ${coin} ${tf}, one-sided share ${heavy}`); cv = await search('cvd_absorption', (k) => [{ live: NORMAL_LIVE, oi: 'flat', taker: (i) => (i >= k - 5 ? heavy : 0.5) }], (k, on, sig) => [{ how: 'the taker split of the candle the signal stands on put back to 50 / 50', c: { ...on, taker: (i) => (i === sig ? 0.5 : on.taker(i)) } }, { how: 'the newest candle 50 / 50', c: { ...on, taker: (i) => (i >= k - 5 && i !== k ? heavy : 0.5) } }, { how: 'the newest candle one-sided the other way', c: { ...on, taker: (i) => (i >= k - 5 ? (i === k ? 1 - heavy : heavy) : 0.5) } }, { how: 'the newest two candles 50 / 50', c: { ...on, taker: (i) => (i >= k - 5 && i < k - 1 ? heavy : 0.5) } }, { how: 'every candle of the last six 50 / 50', c: { ...on, taker: () => 0.5 } }]); if (cv) break outer; }
  expect(cv, 'CONTROL: a candle where ON gives a shown signal and OFF a wait exists on the recordings (see the search lines)').not.toBeNull();
  await cell(browser, cv!, 'on'); await cell(browser, cv!, 'off');
});
