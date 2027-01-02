import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { strategyUnavailable } from '../../lib/strategies/availability.ts';
import { withWatchedDrawing, pastSignals, PAST_MARKS_CANDLES } from '../../lib/strategies/chartDrawings.ts';
import { alternateMarks, ALTERNATE_LOOKBACK } from '../../lib/strategyAlternate.ts';
import { historyEnds } from '../../lib/strategies/types.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';

/* THE HOLLOW ("forming") MARK, WITH A CONTROLLED RUNNING CANDLE (PM, 25 and 26 Dec). The recorded real candles are RE-TIMED so that the candle the test chooses is the candle running NOW (its time = the start of the current period); the page's price
 * feed is held at that candle's close, so the page's running candle is the recorded one. WRITTEN RULE (lib/formingMarker.ts, lib/useStrategySignal.ts): the hollow mark is the detector run on the closed candles PLUS the running candle, as if it had
 * closed: it stands ON the running candle with the direction the detector gives, and there is none when the detector says wait. The detector is run here in node on the served candles (nothing of the hook is reused).
 *   H1 a Buy on the running candle: one hollow mark, long, on that candle     H2 a Sell on the running candle: one hollow mark, short, on that candle
 *   H3 the detector says wait on the running candle: no hollow mark           H4 TURNS SOLID: the same fire, then the candle has closed (the next candle is the running one): the mark on it is a solid mark of the same direction, and no hollow mark stays on it
 *   H5 GOES AWAY: the running candle (part-way close) fires, then the candle closes with its final shape and the detector no longer fires on it: the hollow mark is gone and no solid mark takes its place
 * "At the close" is a page load with the series that holds the closed candle (the clock of the test cannot cross a real period boundary); the check at each moment is the same. A mark on the wrong candle or with the wrong direction is red:
 * proven with the planted app branches (run apart). Cells: strategies that do not depend on the time of day or on live inputs.
 * REPAIRED 2 Jan 2027 (PM's reading of the red run, two faults of the TEST): (a) a cell is chosen only where the hollow mark is SHOWN: its direction is not the direction that already stands (the newest mark the alternation shows on the candles before it): the old search picked candles whose side already stood, and the page is right to draw no hollow mark there; (b) every cell starts with the tab's session memory cleared (the answers of the alternation are kept per candle in sessionStorage, and the cells are re-timed onto the same clock hour in one tab, so an earlier cell answered for a later one). */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_800_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Row = [number, string, string, string, string, string, number];
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['1h', '4h', '15m'];
const REC: Record<string, Record<string, Row[]>> = {};
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[]; }
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'rsi_divergence', 'bb_squeeze'];
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', '1h': '1h', '4h': '4h', '15m': '15m' };
const cands = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const ctxFor = (coin: string, tf: string, tfMs: number, upTo: number, btcRows: Row[] | undefined) => ({ coin, tf, tfMs, btcCandles: btcRows ? cands(btcRows.filter((r) => r[0] <= upTo).slice(-300)) : undefined }) as never;
const shiftRows = (rows: Row[], sh: number): Row[] => rows.map((r) => [r[0] + sh, r[1], r[2], r[3], r[4], r[5], r[6]] as Row);
const periodStart = (tfMs: number) => Math.floor(Date.now() / tfMs) * tfMs;

type Pick = { id: string; coin: string; sym: string; tf: string; k: number; want: 'buy' | 'sell' | 'wait'; partial?: Row };
const usable = (id: string, coin: string, tfMs: number) => { const d = findStrategy(id)!; return !d.needsLive && !d.needsTaker && !strategyUnavailable(id, coin, tfMs); };
/** the verdict of the detector on the candles of one recording up to k, where candle k is the LAST one (the running candle taken as closed); `override` replaces candle k */
function verdictAt(id: string, coin: string, sym: string, tf: string, k: number, override?: Row) {
  const def = findStrategy(id)!; const tfMs = TF_MS[tf]; const rows = REC[sym][tf].slice(0, k + 1); if (override) rows[k] = override;
  const all = cands(rows); const upTo = all.slice(Math.max(0, k + 1 - candlesWanted(def, tfMs, Date.now())), k + 1);
  return def.detect(upTo, ctxFor(coin, tf, tfMs, all[k].time, def.needsBtc && coin !== 'btc' ? REC.BTCUSDT[tf] : undefined));
}
/** the direction that already STANDS before row k: the call on the last closed candle when it is a Buy or a Sell, else the newest mark the app SHOWS on the closed candles (pastSignals, then the alternation), or null: a hollow mark in that direction is not drawn */
async function standingBefore(id: string, coin: string, sym: string, tf: string, k: number): Promise<'long' | 'short' | null> {
  /* the hook's own rule (lib/useStrategySignal.ts standingDir): when the call on the last closed candle is itself a Buy or a Sell, THAT direction stands (even if the alternation hides it as a repeat); only when it is a wait does the direction of the last shown signal stand */
  const r0 = verdictAt(id, coin, sym, tf, k - 1); if (r0.verdict !== 'wait' && r0.signalDir) return r0.signalDir as 'long' | 'short';
  const def = findStrategy(id)!; const tfMs = TF_MS[tf]; const wanted = candlesWanted(def, tfMs, Date.now()); const fetchN = Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);
  const loaded = cands(REC[sym][tf].slice(0, k)).slice(-fetchN); if (loaded.length < def.minCandles) return null; const btcAll = def.needsBtc && coin !== 'btc' ? cands(REC.BTCUSDT[tf].filter((r) => r[0] <= loaded[loaded.length - 1].time).slice(-1000)) : undefined;
  const cx = { coin, tf, tfMs, historyComplete: historyEnds(loaded.length, fetchN), btcCandles: btcAll } as never; const idx = new Map(loaded.map((c, i) => [c.time, i] as const));
  const all = await pastSignals(def, loaded, cx, { window: wanted, historyComplete: historyEnds(loaded.length, fetchN) }).catch(() => []);
  const shown = alternateMarks(all.map((p) => ({ ts: p.ts, dir: p.dir })), (ts) => idx.get(ts) ?? -1).slice().sort((a, b) => b.ts - a.ts); return shown[0]?.dir ?? null;
}
async function search(want: 'buy' | 'sell' | 'wait', skip: string[] = [], partial = false): Promise<Pick | null> {
  for (const id of IDS) { if (skip.includes(id)) continue;
    for (const tf of TFS) for (const [coin, sym] of COINS) {
      const tfMs = TF_MS[tf]; if (!usable(id, coin, tfMs)) continue; const rows = REC[sym][tf]; const def = findStrategy(id)!; const need = Math.max(def.minCandles, 50);
      for (let k = rows.length - 3; k >= Math.max(need, rows.length - 300); k--) {
        if (!partial) { const r = verdictAt(id, coin, sym, tf, k); if (want === 'wait' ? r.verdict === 'wait' && k % 7 === 0 : r.verdict === want && r.signalTimestamp === rows[k][0] && (await standingBefore(id, coin, sym, tf, k)) !== (want === 'buy' ? 'long' : 'short')) return { id, coin, sym, tf, k, want }; }
        else for (const f of [0.35, 0.5, 0.65]) {   // PART-WAY: the candle's close is only part of the way from its open to its final close
          const o = +rows[k][1], c = +rows[k][4], pc = o + f * (c - o); const p: Row = [rows[k][0], rows[k][1], String(Math.max(o, pc)), String(Math.min(o, pc)), String(pc), rows[k][5], rows[k][6]];
          const a = verdictAt(id, coin, sym, tf, k, p), b = verdictAt(id, coin, sym, tf, k);
          if (a.verdict === want && a.signalTimestamp === rows[k][0] && b.verdict !== want && (await standingBefore(id, coin, sym, tf, k)) !== (want === 'buy' ? 'long' : 'short')) return { id, coin, sym, tf, k, want, partial: p };
        }
      }
    }
  }
  return null;
}

type Ov = { name: string; points?: Array<{ timestamp: number }>; extendData?: { dir?: string; past?: boolean; forming?: boolean } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number; open?: number; high?: number; low?: number; close?: number; volume?: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;
/** the same mark one period later on the clock: the page is re-timed so the running candle is always the CURRENT period, so after the close the candle is one period older */
const olderBy = (m: string, ms: number) => { const [d, ts] = m.split(':'); return `${d}:${Number(ts) - ms}`; };

test('H1-H5: hollow marks on a controlled running candle', async ({ browser }) => {
  const buy = await search('buy'), sell = await search('sell', buy ? [buy.id] : []), wait = await search('wait'), away = (await search('buy', [], true)) ?? (await search('sell', [], true));
  const solid = (await search('sell', sell ? [sell.id] : [])) ?? sell;
  console.log(`[FORMING] plan: H1 ${JSON.stringify(buy)} | H2 ${JSON.stringify(sell)} | H3 ${JSON.stringify(wait)} | H4 ${JSON.stringify(solid)} | H5 ${JSON.stringify(away)}`);
  expect(buy && sell && wait && solid && away, 'CONTROL: a cell could not be found in the recordings (see the plan line)').toBeTruthy();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  /* what the page is served: the target coin and timeframe are re-timed so that row `last` is the running candle, every other recording is left as it is */
  let cur: { sym: string; tf: string; last: number; sh: number; override?: Row } | null = null; 
  /* NO LIVE FEED AT ALL: every socket closes. With a feed the page builds its running candle from the feed's 24-hour figures (run 51829917120: every cell showed the same 49374 / 49516 / 49312 candle whatever was served), so the running candle here is the last row of the served series and nothing else */
  await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
  const served = (symbol: string, iv: string): Row[] | undefined => {
    const full = REC[symbol]?.[iv]; if (!full) return undefined; if (!cur || cur.tf !== iv) return full;
    const lastTime = REC[cur.sym][iv][cur.last][0]; const rows = shiftRows(full.filter((r) => r[0] <= lastTime), cur.sh);
    if (cur.override && symbol === cur.sym) rows[rows.length - 1] = [rows[rows.length - 1][0], ...cur.override.slice(1)] as Row; return rows;
  };
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const full = iv ? served(symbol, iv) : undefined;
    if (!full) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = full.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  /* THE RUNNING CANDLE COMES ONLY FROM THE SERVED SERIES AND THE HELD PRICE: the REST reads that carry a live candle or price on their own are refused (the first run, 51826378221, showed a running candle that was not the served one at the Sell cells) */
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));

  type Seen = { runningIsServed: string; hollow: string[]; solid: string[]; expHollow: string[]; expSolid: string[]; strategy: string | null };
  /** open the page with candle `last` of the pick's recording running now (optionally part-way), and read both what the page draws and what the detector gives */
  async function visit(p: Pick, last: number, override?: Row): Promise<Seen> {
    const tfMs = TF_MS[p.tf]; const sh = periodStart(tfMs) - REC[p.sym][p.tf][last][0]; cur = { sym: p.sym, tf: p.tf, last, sh, override };
    await page.evaluate(() => { try { sessionStorage.clear(); } catch { /* not on the app yet */ } }).catch(() => undefined);   /* (b) no answer of an earlier cell is left for this one */
    await gotoSignedIn(page, `/arena?coin=${p.coin}&tf=${p.tf}`); await page.waitForTimeout(8000);
    expect(await enabledStrategyIds(page), `${p.id} is not offered on ${p.coin} ${p.tf}`).toContain(p.id); await pickStrategy(page, p.id); await page.waitForTimeout(4000);
    const s = (await snap(page))!; const def = findStrategy(p.id)!;
    const servedRows = served(p.sym, p.tf)!; const all = cands(servedRows); const closed = dropForming(all.slice(-candlesWanted(def, tfMs, Date.now())), tfMs, Date.now() - CLOSE_SKEW_MS);
    const btcRows = def.needsBtc && p.coin !== 'btc' ? served('BTCUSDT', p.tf) : undefined; const cx = ctxFor(p.coin, p.tf, tfMs, all[all.length - 1].time, btcRows);
    const bar = s.candles[s.candles.length - 1]; const held = new Set(s.candles.map((c) => c.timestamp));
    const srv = servedRows[servedRows.length - 1]; const eq = (a: number | undefined, b: string) => a != null && Math.abs(a - +b) <= Math.abs(+b) * 1e-9 + 1e-12;
    const runningIsServed = bar && bar.timestamp === srv[0] && eq(bar.open, srv[1]) && eq(bar.high, srv[2]) && eq(bar.low, srv[3]) && eq(bar.close, srv[4]) ? 'yes' : `NO: page O ${bar?.open} H ${bar?.high} L ${bar?.low} C ${bar?.close} at ${bar?.timestamp}, served O ${srv[1]} H ${srv[2]} L ${srv[3]} C ${srv[4]} at ${srv[0]}`;
    let expHollow: string[] = []; const closedLast = closed[closed.length - 1];
    if (bar && bar.close != null && closedLast && bar.timestamp > closedLast.time) {   // a running candle exists after the closed set
      const live = { time: bar.timestamp, open: bar.open!, high: bar.high!, low: bar.low!, close: bar.close!, volume: bar.volume ?? 0 }; const r = def.detect([...closed, live], cx);
      const rawClosed = def.detect(closed, cx); const standing = rawClosed.verdict !== 'wait' && rawClosed.signalDir ? rawClosed.signalDir : null;   /* the hook's rule: a hollow mark in the direction that already stands (the call on the last closed candle) is not drawn */
      if (r.overlay?.marker && r.overlay.marker.ts === live.time && r.verdict !== 'wait' && r.overlay.marker.dir !== standing) expHollow = [`${r.overlay.marker.dir}:${live.time}`];
    }
    const read = withWatchedDrawing(def, def.detect(closed, cx), closed, cx); const expSolid = read.overlay?.marker && held.has(read.overlay.marker.ts) ? [`${read.overlay.marker.dir}:${read.overlay.marker.ts}`] : [];
    const marks = s.overlays.filter((o) => o.name === 'strategyMarker');
    const fmt = (m: Ov) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`;
    return { runningIsServed, hollow: marks.filter((m) => !m.extendData?.past && m.extendData?.forming).map(fmt), solid: marks.filter((m) => !m.extendData?.past && !m.extendData?.forming).map(fmt), expHollow, expSolid, strategy: s.strategy };
  }
  const bad: string[] = []; const say = (c: string, ok: boolean, what: string) => { console.log(`[FORMING] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${c}: ${what}`); };
  const same = (c: string, p: Pick, v: Seen) => { say(`${c} CONTROL running candle`, v.runningIsServed === 'yes', `the candle running on the page is the served one: ${v.runningIsServed}`); say(`${c} hollow`, JSON.stringify(v.hollow) === JSON.stringify(v.expHollow), `${p.id} ${p.coin} ${p.tf}: page ${JSON.stringify(v.hollow)}, detector ${JSON.stringify(v.expHollow)}`); say(`${c} solid`, JSON.stringify(v.solid) === JSON.stringify(v.expSolid), `page ${JSON.stringify(v.solid)}, detector ${JSON.stringify(v.expSolid)}`); };
  try {
    { const v = await visit(buy!, buy!.k); same('H1 buy', buy!, v); say('H1 buy CONTROL', v.expHollow.length === 1 && v.expHollow[0].startsWith(`long:`), `the detector gives a hollow Buy: ${JSON.stringify(v.expHollow)}`); }
    { const v = await visit(sell!, sell!.k); same('H2 sell', sell!, v); say('H2 sell CONTROL', v.expHollow.length === 1 && v.expHollow[0].startsWith(`short:`), `the detector gives a hollow Sell: ${JSON.stringify(v.expHollow)}`); }
    { const v = await visit(wait!, wait!.k); same('H3 wait', wait!, v); say('H3 wait CONTROL', v.expHollow.length === 0, `the detector says wait on the running candle: ${JSON.stringify(v.expHollow)}`); }
    { const a = await visit(solid!, solid!.k); same('H4 before the close', solid!, a); const b = await visit(solid!, solid!.k + 1); same('H4 after the close', solid!, b);
      say('H4 CONTROL turns solid', a.hollow.length === 1 && b.solid.length === 1 && olderBy(a.hollow[0], TF_MS[solid!.tf]) === b.solid[0], `hollow ${JSON.stringify(a.hollow)} became solid ${JSON.stringify(b.solid)} (hollow left on it: ${JSON.stringify(b.hollow)})`); }
    { const a = await visit(away!, away!.k, away!.partial); same('H5 part-way candle', away!, a); const b = await visit(away!, away!.k + 1);
      same('H5 after the close', away!, b); say('H5 CONTROL goes away', a.hollow.length === 1 && !b.solid.includes(olderBy(a.hollow[0], TF_MS[away!.tf])) && !b.hollow.includes(olderBy(a.hollow[0], TF_MS[away!.tf])), `hollow ${JSON.stringify(a.hollow)} then page solid ${JSON.stringify(b.solid)} hollow ${JSON.stringify(b.hollow)}`); }
  } finally { await ctx.close().catch(() => {}); }
  expect(bad, 'hollow marks differ from the detector on the same candles').toEqual([]);
});
