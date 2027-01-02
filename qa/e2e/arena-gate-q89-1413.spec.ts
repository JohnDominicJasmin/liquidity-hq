/* ARENA GATE ROW A3, Q8 + Q9 (PM, 2 Jan 2027, box on #1413): THE CALL AND THE FIGURES. Same stand-in and routes as arena-gate-a3 (its own file, so it runs alone).
 *   Q8 THE CALL: a shown Buy and a shown Sell (the app's own alternation rule decides what is shown) and a Wait are found with the strategies' own detectors on the candles the app serves, each candidate is confirmed in the page (verdict and drawn box); the Quick request's strategy block names the same direction, entry and stop as the position box; a Wait line gives no levels
 *   Q9 THE FIGURES: price, 24h change, funding (the stand-in answers one value), 1h open interest change and the ribbon verdict in the request against the page at that moment; a figure the request has and the page does not show is printed, never failed. */
import { test, expect, type Page } from '@playwright/test';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';
import { findStrategy, STRATEGIES } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';
import { shownResult, ALTERNATE_LOOKBACK } from '../../lib/strategyAlternate.ts';
import { PAST_MARKS_CANDLES, withWatchedDrawing } from '../../lib/strategies/chartDrawings.ts';
import { stopTooClose } from '../../lib/strategies/shared.ts';
import { synthUpstream } from '../syntheticMarket.mjs';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(process.env.QA_AI_STANDIN !== '1', 'needs the AI stand-in: dispatch local-db-e2e.yml with ai_standin=true (local build)');
test.describe.configure({ retries: 0, timeout: 900_000 });
const MODE_FILE = process.env.QA_AI_STANDIN_FILE || 'qa/.standin-mode.json', LOG_FILE = process.env.QA_AI_STANDIN_LOG || 'qa/.standin-requests.jsonl';
const LABELS = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const nameOf = (id: string) => LABELS[findStrategy(id)!.nameKey];
type Entry = { kind: string; path: string; body?: string };
const log = (): Entry[] => (existsSync(LOG_FILE) ? readFileSync(LOG_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Entry) : []);
const textOf = (e: Entry): string => { try { const j = JSON.parse(e.body ?? '{}') as { messages?: Array<{ content?: unknown }>; input?: unknown }; const m = j.messages ?? (Array.isArray(j.input) ? j.input as Array<{ content?: unknown }> : []); return m.map((x) => (typeof x.content === 'string' ? x.content : JSON.stringify(x.content ?? ''))).join('\n'); } catch { return e.body ?? ''; } };
async function nextRequest(before: number, ms = 120_000): Promise<Entry | null> { const t0 = Date.now(); while (Date.now() - t0 < ms) { const l = log().filter((e) => e.kind === 'request'); if (l.length > before) return l[l.length - 1]; await new Promise((r) => setTimeout(r, 1500)); } return null; }
const count = () => log().filter((e) => e.kind === 'request').length;
let uid = '';
const setUsage = async () => { const d = new Date().toISOString().slice(0, 10); const r = await rest(`${P}grok_usage?on_conflict=user_id,date`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, date: d, quick_count: 0, deep_count: 0, chat_count: 0, chat_search_count: 0 }) }); if (!r.ok) throw new Error(`counter: ${r.status}`); };
const bad: string[] = []; const say = (c: string, ok: boolean, what: string) => { console.log(`[A3] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${c}: ${what}`); };
const strat = (t: string) => { const i = t.indexOf("=== THE TRADER'S STRATEGY ==="), j = t.indexOf('=== STRATEGY CHECK'); return { picked: i >= 0, check: j >= 0, block: i >= 0 ? t.slice(i, i + 700) : j >= 0 ? t.slice(j, j + 1500) : '' }; };
const header = (t: string) => t.split('\n').filter((l) => /\b(coin|symbol|timeframe)\b/i.test(l)).slice(0, 4).map((l) => l.slice(0, 120));
async function quick(page: Page): Promise<string> { const n = count(); await expect(page.locator('button.arena-quick-btn')).toBeEnabled({ timeout: 60_000 }); await page.locator('button.arena-quick-btn').click(); const e = await nextRequest(n); expect(e, 'no Quick request reached the stand-in').not.toBeNull(); await page.waitForTimeout(3000); return textOf(e!); }

/* ---- recorded candles for Q8 (the same shapes as arena-gate-a6b-1413): the call the detector gives on the closed candles when rows[0..kLast-1] are closed, and whether the app's own alternation rule SHOWS it ---- */
type Row8 = [number, string, string, string, string, string, number];
const COINS8: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const FIX8 = (sym: string) => `qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-1h.json`;
const REC8: Record<string, Row8[]> = {}; for (const [, sym] of COINS8) REC8[sym] = JSON.parse(readFileSync(FIX8(sym), 'utf8')) as Row8[];
const cands8 = (rows: Row8[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
type Call8 = { ts: number; dir: 'long' | 'short'; tooClose?: boolean };
function callAt8(id: string, coin: string, sym: string, kLast: number): Call8 | null {
  const def = findStrategy(id)!; const tfMs = TF_MS['1h']; const all = cands8(REC8[sym].slice(0, kLast + 1)); const use = all.slice(-candlesWanted(def, tfMs, Date.now())).slice(0, -1);
  const cx = { coin, tf: '1h', tfMs, btcCandles: def.needsBtc && coin !== 'btc' ? cands8(REC8.BTCUSDT.filter((r) => r[0] <= all[kLast].time).slice(-300)) : undefined } as never;
  let ov; try { ov = withWatchedDrawing(def, def.detect(use, cx), use, cx).overlay; } catch { return null; }
  if (!ov?.marker || ov.marker.ts !== use[use.length - 1].time) return null;   /* the call stands on the newest closed candle */
  const at = (key: string) => { const l = ov!.levels.find((x: { labelKey: string }) => x.labelKey === key); return l && Number.isFinite(l.price) ? l.price : null; };
  const entry = at('STRAT_OV_ENTRY'), stop = at('STRAT_OV_STOP'), target = at('STRAT_OV_TARGET'); if (entry == null || stop == null || target == null || entry === stop) return null;
  return { ts: ov.marker.ts, dir: ov.marker.dir, tooClose: stopTooClose(entry, stop) };
}
async function shownAt8(id: string, coin: string, sym: string, kLast: number, c: Call8): Promise<boolean> {
  const def = findStrategy(id)!; const tfMs = TF_MS['1h']; const wanted = candlesWanted(def, tfMs, Date.now()); const fetchN = Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);
  const loaded = cands8(REC8[sym].slice(0, kLast + 1)).slice(-fetchN).slice(0, -1);
  const btcAll = def.needsBtc && coin !== 'btc' ? cands8(REC8.BTCUSDT.filter((r) => r[0] <= loaded[loaded.length - 1].time).slice(-1000)) : undefined;
  const ctxAt = (i: number) => ({ coin, tf: '1h', tfMs, historyComplete: false, btcCandles: btcAll?.filter((x) => x.time <= loaded[i].time) }) as never;
  return (await shownResult(def, loaded, { ts: c.ts, dir: c.dir }, { window: wanted, ctxAt, isCancelled: () => false })).shown;
}
/** one SHOWN Buy and one SHOWN Sell on recorded 1h candles, each on its own symbol (the server keeps one cut per symbol and interval): { coin, sym, id, k } with k the newest closed row */
async function findShown8(): Promise<{ buy?: { coin: string; sym: string; id: string; k: number }; sell?: { coin: string; sym: string; id: string; k: number } }> {
  const out: { buy?: { coin: string; sym: string; id: string; k: number }; sell?: { coin: string; sym: string; id: string; k: number } } = {}; const IDS = ['ema_stack', 'ema_cross', 'fvg', 'sr_flip', 'bb_squeeze', 'range_bounce'];
  for (const want of ['long', 'short'] as const) {
    const key = want === 'long' ? 'buy' : 'sell';
    outer: for (const [coin, sym] of COINS8) { if (out.buy?.sym === sym || out.sell?.sym === sym) continue;
      for (const id of IDS) { const def = findStrategy(id)!; const need = Math.max(def.minCandles, 50) + 1; const rows = REC8[sym];
        for (let kLast = rows.length - 2; kLast >= Math.max(need, rows.length - 220); kLast--) { const c = callAt8(id, coin, sym, kLast); if (!c || c.tooClose || c.dir !== want) continue; if (!(await shownAt8(id, coin, sym, kLast, c))) continue; out[key] = { coin, sym, id, k: kLast - 1 }; break outer; } } }
  }
  return out;
}
type Snap7 = { overlays: Array<{ name: string; points?: Array<{ timestamp?: number; value?: number }> }> };
const snap7 = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap7 | null>;
const num = (s: string | undefined | null): number | null => { if (!s) return null; const m = s.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
const close = (a: number, b: number, rel = 0.004) => Math.abs(a - b) <= Math.max(Math.abs(b) * rel, 1e-9);
const CUT_FILE = 'qa/.synthetic-cut.json';
test('A3 Q8 + Q9: the strategy block matches the call box; the figures match the page', async ({ browser }) => {
  test.setTimeout(1_500_000);
  writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); uid = (await tokenOf('a')).user.id; await setUsage(); await clearSavedStrategyOfA();
  /* the recorded candles are put in BEFORE any page is opened: the server keeps closed candles for a while, and both the page and the strategy reading behind Quick must see these */
  const shown = await findShown8(); const cut: Record<string, { file: string; k: number }> = {}; for (const v of ['buy', 'sell'] as const) { const f = shown[v]; if (f) cut[f.sym + '|1h'] = { file: FIX8(f.sym), k: f.k }; }
  /* CONTROL: no entry = nothing changes; an entry = the recorded candles; back to no entry = the same answer as before */
  const U8 = 'https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1h&limit=50'; writeFileSync(CUT_FILE, '{}'); const plain = synthUpstream(U8); const bk = shown.buy ?? shown.sell; writeFileSync(CUT_FILE, JSON.stringify(bk ? { [bk.sym + '|1h']: { file: FIX8(bk.sym), k: bk.k } } : {})); const viaCut = synthUpstream(U8.replace('BTCUSDT', bk?.sym ?? 'BTCUSDT')); writeFileSync(CUT_FILE, '{}'); const again = synthUpstream(U8);
  say('Q8 CONTROL the switch: no entry changes nothing', plain === again && plain !== null, 'the klines answer with no entry is the same before and after an entry was set and removed'); say('Q8 CONTROL the switch: an entry acts', viaCut !== null && viaCut !== synthUpstream(U8.replace('BTCUSDT', bk?.sym ?? 'BTCUSDT')) , 'with an entry the klines are the recorded candles, not the generator');
  writeFileSync(CUT_FILE, JSON.stringify(cut)); console.log('[A3] Q8 recorded cells: buy ' + JSON.stringify(shown.buy ? { coin: shown.buy.coin, id: shown.buy.id } : null) + ', sell ' + JSON.stringify(shown.sell ? { coin: shown.sell.coin, id: shown.sell.id } : null));
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage();
  /* NO REAL EXCHANGE: the page's own sockets (ticker, klines) are answered by the synthetic feed, with the price of the recorded candle for the cut symbols (its running candle's close); without this the head price is today's real market price */
  const px8: Record<string, string> = {}; for (const v of ['buy', 'sell'] as const) { const f = shown[v]; if (f) px8[f.sym] = String(REC8[f.sym][f.k + 1][4]); }
  await installSyntheticSocket(page, { priceOverride: (sym: string) => px8[sym], everyMs: 500 });
  try {
    /* ---- Q8: find a Buy, a Sell and a Wait: the strategies' own detectors on the candles the app serves (no scan through the page), then only those cells are opened ---- */
    await setUsage(); const found: Record<string, { coin: string; tf: string; id: string } | undefined> = {}; const cells: Array<[string, string]> = [['sol', '1h'], ['eth', '4h'], ['btc', '4h']];   /* the Wait cell: coins and timeframes the recorded cut does not touch */
    const verdictOf = async () => ((await page.locator('[data-testid=strategy-call-verdict]').first().getAttribute('data-verdict').catch(() => null)) ?? '');
    const candlesOf = async (coin: string, tf: string) => { const rows = await page.evaluate(async ([c, i]) => { const r = await fetch(`/api/market/klines?source=binance-futures&symbol=${c.toUpperCase()}USDT&interval=${i}&limit=1500&closed=1`); return r.ok ? await r.json() as unknown[][] : []; }, [coin, tf]); return rows.map((r) => ({ time: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5]) })); };
    const cand: Record<'buy' | 'sell', Array<{ coin: string; tf: string; id: string }>> = { buy: [], sell: [] }; const waitCells: Array<{ coin: string; tf: string; id: string }> = [];
    for (const [coin, tf] of cells) {
      if (cand.buy.length >= 4 && cand.sell.length >= 4 && waitCells.length >= 1) break;
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(5000); const tfMs = TF_MS[tf]; const now = Date.now();
      const all = await candlesOf(coin, tf); const btcAll = coin === 'btc' ? undefined : await candlesOf('btc', tf); let seen = 0;
      for (const def of STRATEGIES) {
        if (def.needsLive || def.needsTaker || all.length === 0) continue;
        const w = candlesWanted(def, tfMs, now), fetchN = Math.max(w + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);
        const loaded = dropForming(all.slice(-fetchN), tfMs, now - CLOSE_SKEW_MS); if (loaded.length < def.minCandles) continue; const closed = loaded.slice(-w);
        const btcCut = btcAll ? dropForming(btcAll, tfMs, now - CLOSE_SKEW_MS) : undefined;
        let r; try { r = def.detect(closed, { coin, tf, tfMs, historyComplete: false, btcCandles: btcCut } as never); } catch { continue; } seen++;
        if ((r.verdict === 'buy' || r.verdict === 'sell') && r.signalDir && r.signalTimestamp != null) {
          /* a raw hit is not a shown call: the app hides a repeat of the direction before it (lib/strategyAlternate.ts), so only a call its own rule SHOWS is a candidate */
          const ctxAt = (i: number) => ({ coin, tf, tfMs, historyComplete: false, btcCandles: btcCut?.filter((x) => x.time <= loaded[i].time) }) as never;
          const sh = await shownResult(def, loaded, { ts: r.signalTimestamp, dir: r.signalDir }, { window: w, ctxAt, isCancelled: () => false }).catch(() => null);
          if (sh?.shown && cand[r.verdict].length < 4) cand[r.verdict].push({ coin, tf, id: def.id });
        } else if (r.verdict === 'wait' && waitCells.length < 1) waitCells.push({ coin, tf, id: def.id });
      }
      console.log(`[A3] Q8 looked at ${coin} ${tf}: ${all.length} candles, ${seen} strategies worked out; shown-call candidates so far buy ${cand.buy.length}, sell ${cand.sell.length}, wait ${waitCells.length}`);
    }
    for (const v of ['buy', 'sell'] as const) { const f = shown[v]; cand[v] = f ? [{ coin: f.coin, tf: '1h', id: f.id }] : []; }
    /* each candidate is opened in the page: the call box must say the same verdict and the box must be drawn (the control), else the next one */
    for (const v of ['buy', 'sell'] as const) for (const c of cand[v]) {
      if (found[v]) break; await gotoSignedIn(page, `/arena?coin=${c.coin}&tf=${c.tf}`); await page.waitForTimeout(6000); try { await pickStrategy(page, c.id); } catch { continue; } await page.waitForTimeout(4500);
      const vNow = await verdictOf(); const hasBox = await snap7(page).then((s) => s?.overlays.some((o) => o.name === 'positionBox') ?? false); const noBox = (await page.locator('[data-testid="strategy-call-no-box"]').count()) > 0;
      console.log(`[A3] Q8 candidate ${v} ${c.coin} ${c.tf} ${c.id}: the page says ${JSON.stringify(vNow)}, position box ${hasBox}, no-box sentence ${noBox}`); if (vNow === v && (hasBox || noBox)) found[v] = c;
    }
    if (waitCells[0]) found.wait = waitCells[0];
    console.log(`[A3] Q8 cells found: buy ${JSON.stringify(found.buy ?? null)}, sell ${JSON.stringify(found.sell ?? null)}, wait ${JSON.stringify(found.wait ?? null)}`);
    say('Q8 CONTROL a Buy or a Sell with a drawn box exists in the cells looked at', !!(found.buy || found.sell), 'at least one strategy shows a Buy or a Sell with its position box on the synthetic market (else the cell proves nothing; a control line, not a product verdict)');
    for (const v of ['buy', 'sell', 'wait'] as const) {
      const f = found[v]; if (!f) { console.log(`[A3] Q8 ${v}: no cell found (not looked at further)`); continue; }
      await gotoSignedIn(page, `/arena?coin=${f.coin}&tf=${f.tf}`); await page.waitForTimeout(7000); await pickStrategy(page, f.id); await page.waitForTimeout(4500);
      const vNow = await verdictOf(); const s0 = await snap7(page); const box = s0?.overlays.find((o) => o.name === 'positionBox'); const noBox = (await page.locator('[data-testid="strategy-call-no-box"]').count()) > 0;
      const t = await quick(page); const line = t.split('\n').find((l) => l.includes(`${nameOf(f.id)}:`)) ?? ''; console.log(`[A3] Q8 ${v} ${f.coin} ${f.tf} ${f.id}: page verdict ${vNow}; strategy line ${JSON.stringify(line.slice(0, 260))}`);
      say(`Q8 ${v} direction`, new RegExp(`${nameOf(f.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*${vNow}\\b`, 'i').test(line), `the request's strategy line says "${vNow}" as the call box does`);
      if (v === 'wait') { say('Q8 wait has no entry', !/Levels:|entry\s*\d/i.test(line), 'the Wait line gives no levels'); continue; }
      if (noBox) { say(`Q8 ${v} no box`, /No trade levels/i.test(line) && !/Levels:/i.test(line), 'the page shows no trade box (stop too close) and the request says so and gives no levels'); continue; }
      const sym8 = COINS8.find(([c]) => c === f.coin)![1]; const recClose = REC8[sym8][shown[v]!.k][4]; const pagePx = num(await page.locator('.arena-head-price').first().innerText().catch(() => ''));
      console.log(`[A3] Q8 ${v} price control: the page's price ${pagePx} next to the recorded close of row k ${recClose}`); say(`Q8 ${v} price control`, pagePx !== null && close(pagePx, +recClose, 0.03), 'the page price is near the recorded close of the cut, within 3% (else the box counts as stopped or run away; the head price is the close of the running candle)');
      const pts = box?.points ?? []; const pe = pts[0]?.value, ps = pts[2]?.value; say(`Q8 ${v} CONTROL box points`, typeof pe === 'number' && typeof ps === 'number', `the position box carries entry and stop values (${pe}, ${ps})`);
      if (typeof pe === 'number' && typeof ps === 'number') { const re = num(line.match(/entry\s+\$?([\d,.]+)/i)?.[1]), rs = num(line.match(/stop\s+\$?([\d,.]+)/i)?.[1]); console.log(`[A3] Q8 ${v}: chart entry ${pe}, stop ${ps}; request entry ${re}, stop ${rs}`);
        say(`Q8 ${v} entry`, re !== null && close(re, pe), `the request's entry ${re} equals the chart's ${pe} (rounding allowed)`); say(`Q8 ${v} stop`, rs !== null && close(rs, ps), `the request's stop ${rs} equals the chart's ${ps} (rounding allowed)`); }
    }

    /* ---- Q9: the figures, on BTC 1h with nothing picked ---- */

    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000); await pickStrategy(page, 'auto'); await page.waitForTimeout(4000);
    const txt = async (sel: string) => ((await page.locator(sel).first().innerText({ timeout: 5000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const pagePrice = await txt('.arena-head-price'), pageChg = await txt('.arena-head-chg'), strip = await page.locator('[data-testid="market-strip"] .cms-strip-val').allInnerTexts().catch(() => [] as string[]); const ribbonPage = await txt('[data-arena-part="ema-ribbon"]');
    const t9 = await quick(page); const pickLine = (re: RegExp) => t9.split('\n').find((l) => re.test(l)) ?? '';
    const lPrice = pickLine(/^Coin:.*Price:/), lFund = pickLine(/^Funding rate \(Binance/), lOi = pickLine(/^OI 1h Change/), lOiAbs = pickLine(/^Open Interest:/), lRib = pickLine(/^EMA Ribbon Strategy:/);
    console.log(`[A3] Q9 page: price ${JSON.stringify(pagePrice)}, change ${JSON.stringify(pageChg)}, strip ${JSON.stringify(strip.map((s) => s.trim()))}; request: ${JSON.stringify([lPrice, lFund, lOi, lOiAbs, lRib].map((l) => l.slice(0, 150)))}`);
    const reqPrice = num(lPrice.match(/Price:\s*([^|]+)/)?.[1]), reqChg = num(lPrice.match(/24h Change:\s*([^|]+)/)?.[1]); const pp = num(pagePrice), pc = num(pageChg);
    if (pp !== null && reqPrice !== null) say('Q9 price', close(reqPrice, pp, 0.003), `request ${reqPrice} against the page ${pp} (0.3% for the live tick)`); else console.log(`[A3] Q9 price: not comparable (page ${pp}, request ${reqPrice})`);
    if (pc !== null && reqChg !== null) say('Q9 24h change', Math.abs(reqChg - pc) <= 0.15, `request ${reqChg}% against the page ${pc}%`); else console.log(`[A3] Q9 24h change: not comparable (page ${pc}, request ${reqChg})`);
    const sFund = strip.map((s) => s.trim()).find((s) => /^[+-]?\d+\.\d{4}%$/.test(s)); const reqFundWord = lFund.split(':').slice(1).join(':').trim(); const lCross = pickLine(/^Cross-exchange funding/); console.log(`[A3] Q9 funding: page ${JSON.stringify(sFund ?? null)}; the request's lines: ${JSON.stringify(lFund.slice(0, 120))} and ${JSON.stringify(lCross.slice(0, 160))}`);
    if (sFund) { const v = num(sFund)!; const reqNum = num(lFund.split(':').slice(1).join(':')); if (reqNum !== null) say('Q9 funding', Math.abs(v - reqNum) <= 0.0002, `request ${reqNum}% against the page ${sFund}`); else say('Q9 funding band', v > -0.03 && v < 0.05 ? /neutral/i.test(reqFundWord) : reqFundWord.length > 0 && reqFundWord !== '-', `the page shows ${sFund} (heavy starts at +0.05% and at -0.03%); the request states the band word ${JSON.stringify(reqFundWord)}`); } else console.log('[A3] Q9 funding: the page shows no funding number: not comparable');
    const sOi = strip.map((s) => s.trim()).find((s) => /^[+-]\d+\.\d{2}%$/.test(s)); const reqOi = num(lOi.split(':').slice(1).join(':')); if (sOi && reqOi !== null) say('Q9 OI 1h change', Math.abs(num(sOi)! - reqOi) <= 0.02, `request ${reqOi}% against the page ${sOi}`); else console.log(`[A3] Q9 OI 1h change: page ${JSON.stringify(sOi ?? null)}, request ${reqOi}: not comparable`);
    console.log(`[A3] Q9 the request's Open Interest line (an absolute figure) is ${lOiAbs ? JSON.stringify(lOiAbs.slice(0, 80)) : 'absent'}; the page's strip shows ${JSON.stringify(strip.map((s) => s.trim()))}`);
    const word = (lRib.split(':').slice(1).join(':').match(/\b(LONG_SETUP|SHORT_SETUP|TRENDING_LONG|TRENDING_SHORT|FREEZE|NO_SETUP|NEUTRAL)\b/) ?? [])[1]; const norm = (x: string) => x.toLowerCase().replace(/[_\s]+/g, ' ');
    if (word) { const shown = norm(ribbonPage).includes(norm(word)); const others = ['LONG_SETUP', 'SHORT_SETUP', 'TRENDING_LONG', 'TRENDING_SHORT', 'FREEZE'].filter((w) => w !== word && norm(ribbonPage).includes(norm(w))); say('Q9 ribbon verdict', shown || others.length === 0, shown ? `the request's "${word}" is on the page` : others.length ? `the page shows ${others.join(', ')} and the request says ${word}` : `the page's ribbon panel does not print "${word}" in that form (printed, not a failure)`); }
    else console.log(`[A3] Q9 ribbon: the request line is ${JSON.stringify(lRib.slice(0, 120))}; no known verdict word`);
  } finally { await ctx.close().catch(() => {}); writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); writeFileSync(CUT_FILE, '{}'); }
  expect(bad, 'Q8 / Q9').toEqual([]);
});
