import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

/* BATCH 9, T3: THE READ'S LEVELS LIE WITHIN THE CHART'S RANGE, FOR PEPE AND SATS TOO.
 * WHAT RUNS: the two stretches of app/api/grok/route.ts that handle a read's levels are CUT OUT and run on the real functions (fetchRibbonCandles, readLevels, candleRange, levelsInside), with the exchange stood in for:
 *   (a) the levels and the candle range the server works out from the candles it fetches     (b) the read's own levels kept only inside that range, and the server's fixed levels handed to the page
 * The exchange answers on the Arena's own series: the chart draws PEPE on Bybit's 1000PEPE series (price 0.0038 where one token is 0.0000038) and SATS on the 10000SATS series; BTC is the unchanged control.
 * THE CLAIM: a read that quotes a level 1 % under and 1 % over the chart's last close (in the price the chart and the Arena show) keeps both, and every fixed level the server hands the page lies between the chart's lowest low and highest high.
 * If the route is rewritten so that a stretch cannot be cut out (an identifier it uses is not injected here), the cell stops with CONTROL "re-point", it is not read as red or green. */
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(specifier, context, next) { if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true }; return next(specifier, context); }`));
const src = readFileSync(new URL('../app/api/grok/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { fetchRibbonCandles } = await import('../lib/ribbonCandles.ts');
const { readLevels, candleRange, levelsInside } = await import('../lib/readLevels.ts');
const coins = await import('../lib/coins.ts');
const { TF_MS } = await import('../lib/candles.ts');
const { EMA_SIGNAL_TFS } = await import('../lib/ribbonCandles.ts');

const IV = 900_000;
/** the exchange: Bybit answers newest first on the series the chart draws; Binance refuses (so the fallback venue is the one asked) */
const priceOf = new Map<string, number>();
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : String(input)); await new Promise((r) => setImmediate(r));
  if (url.host === 'api.bybit.com') {
    const sym = url.searchParams.get('symbol') ?? ''; const base = priceOf.get(sym) ?? 100; const now = Date.now(); const cur = Math.floor(now / IV) * IV; const rows: string[][] = [];
    for (let k = 0; k < 400; k++) { const t = cur - k * IV; const c = base * (1 + 0.02 * Math.sin(k / 9)); /* FIXED PHASE (2026-12-25): the wave was keyed to the clock, so at some quarter-hours the last close sat within 1 % of the range top and the read's +1 % level was legitimately outside the range: red on every coin at those times */ rows.push([String(t), String(c), String(c * 1.004), String(c * 0.996), String(c), '10', '1000']); }
    return Response.json({ retCode: 0, result: { list: rows } });
  }
  return new Response('down', { status: 502 });
}) as typeof fetch;

const stretch = (from: string, to: string, what: string) => { const a = src.indexOf(from); assert.ok(a >= 0, `CONTROL re-point: ${what}: start not found`); const z = src.indexOf(to, a); assert.ok(z > a, `CONTROL re-point: ${what}: end not found`); return src.slice(a, z + to.length); };
const A = stretch('let levels: ReturnType<typeof readLevels> = null;', 'catch { levels = null; range = null; }\n  }', 'the levels and range');
const B = stretch('result.fixedLevels = levels ?', "result.levels = inside;\n  }", 'the fixed levels and the inside filter');
const names = ['coin', 'tf', 'EMA_SIGNAL_TFS', 'TF_MS', 'fetchRibbonCandles', 'readLevels', 'candleRange', 'levelsInside', 'result', 'arenaPriceUnit', 'symbolDenominationFactor', 'venueSymbols', 'coinRow', 'Date'];
const nodeModule = await import('node:module'); const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const run = new Function(`${stripTypeScriptTypes(`async function _t(${names.join(', ')}) {${A}\n${B}\nreturn { levels, range, result };}`)}\nreturn _t;`)() as (...v: unknown[]) => Promise<unknown>;

for (const [coin, raw, sym] of [['btc', 71_000, 'BTCUSDT'], ['pepe', 0.0038, '1000PEPEUSDT'], ['sats', 0.42, '10000SATSUSDT']] as const) {
  test(`T3 ${coin}: the read's own levels are kept and the server's fixed levels lie inside the chart's range`, async () => {
    priceOf.set(sym, raw);
    const venue = coins.venueSymbols(coin); assert.ok(venue.bybit === sym || coin === 'btc', `CONTROL: ${coin} is read from ${venue.bybit}, expected ${sym}`);
    const now = Date.now(); const cur = Math.floor(now / IV) * IV;
    /* the chart's own range, in the price it shows (the series as the exchange gives it): the closed candles */
    const closes: number[] = []; for (let k = 1; k < 400; k++) closes.push(raw * (1 + 0.02 * Math.sin(k / 9)));
    const chartLow = Math.min(...closes) * 0.996, chartHigh = Math.max(...closes) * 1.004, chartLast = closes[0];
    const result = { levels: [{ type: 'support', price: chartLast * 0.99, label: 'S1' }, { type: 'resistance', price: chartLast * 1.01, label: 'R1' }] as Array<{ type: string; price: number; label: string }>, checks: undefined as string[] | undefined, fixedLevels: undefined as unknown };
    let out: { result: typeof result; levels: { above: number | null; below: number | null; close: number } | null; range: { low: number; high: number } | null };
    try { out = await run(coin, '15m', EMA_SIGNAL_TFS, TF_MS, fetchRibbonCandles, readLevels, candleRange, levelsInside, result, coins.arenaPriceUnit, coins.symbolDenominationFactor, coins.venueSymbols, coins.coinRow, Date) as typeof out; }
    catch (e) { if (e instanceof ReferenceError) assert.fail(`CONTROL re-point: the cut-out route stretch uses ${e.message}`); throw e; }
    const fixed = out.result.fixedLevels as { above: number | null; below: number | null } | null;
    console.log(`[B9-T3] ${coin}: chart range ${chartLow.toPrecision(5)} to ${chartHigh.toPrecision(5)}; server range ${out.range?.low.toPrecision(5)} to ${out.range?.high.toPrecision(5)}; fixed levels ${fixed?.below?.toPrecision(5)} / ${fixed?.above?.toPrecision(5)}; the read's own levels kept ${out.result.levels.length} of 2`);
    assert.equal(out.result.levels.length, 2, `the read's own levels (1 % under and over the chart's last close ${chartLast.toPrecision(5)}) were dropped as outside the candles' range ${out.range?.low.toPrecision(5)} to ${out.range?.high.toPrecision(5)}`);
    for (const [name, v] of [['above', fixed?.above], ['below', fixed?.below]] as const) assert.ok(v != null && v >= chartLow && v <= chartHigh, `the fixed level ${name} (${v}) is outside the chart's range ${chartLow.toPrecision(5)} to ${chartHigh.toPrecision(5)}`);
  });
}
import { after } from 'node:test';
after(() => { globalThis.fetch = realFetch; });
