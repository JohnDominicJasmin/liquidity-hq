import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, flush } from './_hooksRuntime.mts';
import { installFakeNet } from './_fakeVenue.mts';

/* E2 (Arena numbers): SWITCHING COIN WHILE A READ OR A SLOW ANSWER IS UNDER WAY NEVER PUTS THE OLD COIN'S EMA, ABSORPTION OR OPEN INTEREST INTO THE NEW ONE.
 * The REAL hooks run here (lib/useOI1h.ts, lib/useEMAStrategy.ts, lib/useStrategySignal.ts) in a small hooks runtime with a fake clock and a fake network (__tests__/_fakeVenue.mts). A "slow answer" is a request that is answered with what the
 * venue showed when it was SENT and delivered only after the coin has changed (the fake network parks it). The two coins are told apart by size: BTC prices near 60 000, ETH near 3 000; BTC open interest +5 % an hour, ETH -5 %.
 *   E2a  open interest: a slow answer for the old coin, delivered after the switch, does not become the new coin's reading
 *   E2b  the EMA card's "Open Interest Confirming" row, wired exactly as the Arena page wires it (the argument expression is cut out of app/(main)/arena/page.tsx and run), never shows the other coin's percentage in any render
 *   E2c  EMA: a slow candle read for the old coin, delivered after the switch, never reaches the new coin's signal
 *   E2d  absorption (the CVD absorption strategy through useStrategySignal): same, for the call box
 * The chart's structure markers are the chart component's state and run in a browser: qa/e2e/arena-structure-closed-bars-e4.spec.ts. */
(globalThis as unknown as { document: unknown }).document = { hidden: false, addEventListener() {}, removeEventListener() {} };
const { useOI1h } = await import('../lib/useOI1h.ts');
const { useEMAStrategy } = await import('../lib/useEMAStrategy.ts');
const { useStrategySignal } = await import('../lib/useStrategySignal.ts');
const { findStrategy } = await import('../lib/strategies/index.ts');
const { DEFAULT_FILTER_PARAMS } = await import('../lib/strategyCore.ts');

const NOW = Date.UTC(2026, 11, 25, 12, 30, 0);   // half past the hour: no boundary within the run
const OI = { BTC: 5, ETH: -5 };
/* stable references, as the page holds them in state: a fresh [] or {} each render would re-run the hook's recompute effect on every render */
const NO_SELECTION: readonly string[] = []; const NO_PARAMS: Readonly<Record<string, Readonly<Record<string, string | number | boolean>>>> = {};
const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const setup = (oiPct: Record<string, number> = OI) => { mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: NOW }); return installFakeNet({ oiPct }); };
const teardown = (net: { restore: () => void }) => { net.restore(); mock.timers.reset(); };
const settle = async (ms = 0) => { for (let i = 0; i < Math.max(1, ms / 500); i++) { if (ms) mock.timers.tick(500); await flush(); } };

test('E2a. open interest: a slow answer for the old coin delivered after the switch is not the new coin\'s reading', async () => {
  const net = setup(); let coin: 'btc' | 'eth' = 'btc';
  const seen: Array<{ coin: string; oiCoin: string; pct: number | null; loading: boolean }> = [];
  const h = mount(() => { const d = useOI1h(coin); seen.push({ coin, oiCoin: d.coin, pct: d.pct, loading: d.loading }); return d; });
  try {
    await settle();
    assert.equal(h.current.coin, 'btc', 'CONTROL: the first coin read'); assert.ok(Math.abs((h.current.pct ?? NaN) - 5) < 0.01, `CONTROL: BTC reads +5 % (got ${h.current.pct})`);
    const slow = net.hold(/type=oi-hist&symbol=BTCUSDT/);
    await settle(60_000);                                             // the minute poll goes out for BTC and is parked
    assert.equal(slow.held.length, 1, 'CONTROL: one BTC open-interest read is under way');
    coin = 'eth'; h.rerender(); await settle();
    assert.equal(h.current.coin, 'eth', 'CONTROL: the new coin has its own answer'); assert.ok(Math.abs((h.current.pct ?? NaN) + 5) < 0.01, `CONTROL: ETH reads -5 % (got ${h.current.pct})`);
    const before = seen.length;
    slow.releaseAll(); await settle();
    const after = seen.slice(before);
    assert.deepEqual(after.filter((r) => r.coin === 'eth' && r.oiCoin !== 'eth' && r.pct != null).map((r) => `coin ${r.coin} shows ${r.oiCoin}'s ${r.pct?.toFixed(2)} %`), [], 'the old coin\'s slow answer was written into the new coin\'s data');
    assert.equal(h.current.coin, 'eth', 'the data still belongs to the coin on screen'); assert.ok(Math.abs((h.current.pct ?? NaN) + 5) < 0.01, `ETH still reads -5 % (got ${h.current.pct})`);
  } finally { h.unmount(); teardown(net); }
});

test('E2b. the EMA card\'s open-interest row never shows the other coin\'s percentage, wired as the Arena page wires it', async () => {
  const page = src('app/(main)/arena/page.tsx');
  const m = /const rawEmaSignal = useEMAStrategy\(\n\s*selectedCoin,\n[^\n]*\n[^\n]*fundingRate \?\? null,\n\s*([^\n]+?),\n\s*filterParams,/.exec(page);
  assert.ok(m, 'CONTROL: the useEMAStrategy call in the Arena page was not found');
  const oiArg = new Function('oi1h', 'selectedCoin', `return (${m![1]});`) as (oi1h: unknown, selectedCoin: string) => number | null;
  const net = setup(); let coin: 'btc' | 'eth' = 'btc';
  const rows: Array<{ coin: string; oiCoin: string; shown: string | null }> = []; const settledRows: typeof rows = [];
  const oiText = (sig: { conditions?: unknown }) => /([+-]\d+\.\d\d)% 1h/.exec(JSON.stringify(sig.conditions ?? []))?.[1] ?? null;
  const h = mount(() => {
    const oi1h = useOI1h(coin);
    const sig = useEMAStrategy(coin, '1h', 0.0001, oiArg(oi1h, coin), DEFAULT_FILTER_PARAMS, NO_SELECTION, true, NO_PARAMS);
    rows.push({ coin, oiCoin: oi1h.coin, shown: oiText(sig) }); return sig;
  });
  try {
    const mark = () => { const last = rows[rows.length - 1]; settledRows.push(last); };
    await settle(2_000); mark();
    coin = 'eth'; h.rerender(); await settle(2_000); mark();
    coin = 'btc'; h.rerender(); await settle(2_000); mark();          // back to a coin whose candles are cached: the card re-derives at once
    const own = (c: string) => (c === 'btc' ? '+5.00' : '-5.00');
    assert.ok(rows.some((r) => r.coin === 'btc' && r.shown === '+5.00') && rows.some((r) => r.coin === 'eth' && r.shown === '-5.00'), `CONTROL: each coin showed its own percentage at some point (${JSON.stringify([...new Set(rows.map((r) => `${r.coin}:${r.shown}`))])})`);
    assert.deepEqual(settledRows.filter((r) => r.shown != null && r.shown !== own(r.coin)).map((r) => `coin ${r.coin} settled on ${r.shown} %`), [], 'after the reads settled, the card showed the other coin\'s open interest');
    /* PER COMMITTED RENDER (stricter): the render right after a switch pairs the new coin with the hook's previous snapshot for one render, and the card derives from it. React can run the corrective render before the browser paints, so this
       is reported separately from the settled check above; it is red when the page passes the hook's `pct` without comparing its `coin`. */
    assert.deepEqual(rows.filter((r) => r.shown != null && r.shown !== own(r.coin)).map((r) => `coin ${r.coin} showed ${r.shown} % (the hook held ${r.oiCoin}'s snapshot)`), [], 'a committed render showed the other coin\'s open interest');
  } finally { h.unmount(); teardown(net); }
});

test('E2c. EMA: a slow candle read for the old coin delivered after the switch never reaches the new coin\'s signal', async () => {
  const net = setup(); let coin: 'btc' | 'eth' = 'btc';
  const seen: Array<{ coin: string; ema9: number | null }> = [];
  const slow = net.hold(/symbol=BTCUSDT/);                           // before the mount: the first read goes out when the hook mounts
  const h = mount(() => { const sig = useEMAStrategy(coin, '1h', 0.0001, 0, DEFAULT_FILTER_PARAMS, NO_SELECTION, true, NO_PARAMS); seen.push({ coin, ema9: sig.ema9_4h ?? null }); return sig; });
  try {
    await settle(1_000);
    assert.ok(slow.held.length >= 1, 'CONTROL: the BTC candle read is under way');
    coin = 'eth'; h.rerender(); await settle(2_000);
    assert.ok(seen.some((r) => r.coin === 'eth' && r.ema9 != null && r.ema9 < 10_000), 'CONTROL: ETH has its own signal (about 3 000)');
    const before = seen.length; for (let i = 0; i < 3; i++) { slow.releaseAll(); await settle(1_000); }
    assert.deepEqual(seen.slice(before).filter((r) => r.coin === 'eth' && r.ema9 != null && r.ema9 > 10_000).map((r) => `coin eth shows an EMA of ${r.ema9?.toFixed(0)}`), [], 'the old coin\'s candles reached the new coin\'s signal');
  } finally { h.unmount(); teardown(net); }
});

test('E2d. absorption: a slow read for the old coin delivered after the switch never reaches the new coin\'s call', async () => {
  const net = setup(); let coin: 'btc' | 'eth' = 'btc';
  const def = findStrategy('cvd_absorption')!; const orig = def.detect;
  (def as { detect: unknown }).detect = (closed: unknown, ctx: { coin: string }) => { const r = (orig as (a: unknown, b: unknown) => { params: Record<string, unknown> }).call(def, closed, ctx); return { ...r, params: { ...r.params, readCoin: ctx.coin } }; };
  const seen: Array<{ coin: string; readCoin: unknown }> = [];
  const slow = net.hold(/symbol=BTCUSDT/);                           // before the mount: the first read goes out when the hook mounts
  const h = mount(() => { const st = useStrategySignal(coin, '1h', 'cvd_absorption', [], null); seen.push({ coin, readCoin: st.result?.params?.readCoin ?? null }); return st; });
  try {
    await settle(1_000);
    assert.ok(slow.held.length >= 1, 'CONTROL: the BTC read is under way');
    coin = 'eth'; h.rerender(); await settle(2_000);
    assert.ok(seen.some((r) => r.coin === 'eth' && r.readCoin === 'eth'), 'CONTROL: ETH has its own call');
    const before = seen.length; for (let i = 0; i < 3; i++) { slow.releaseAll(); await settle(1_000); }   // the old coin's follow-up reads (taker volume) are parked too: release each in turn
    assert.deepEqual(seen.slice(before).filter((r) => r.coin === 'eth' && r.readCoin !== 'eth' && r.readCoin != null).map((r) => `coin eth shows a call read for ${String(r.readCoin)}`), [], 'the old coin\'s read reached the new coin\'s call');
    assert.deepEqual(seen.filter((r) => r.coin === 'eth' && r.readCoin != null && r.readCoin !== 'eth').length, 0, 'at no render did the new coin carry the old coin\'s call');
  } finally { h.unmount(); (def as { detect: unknown }).detect = orig; teardown(net); }
});
