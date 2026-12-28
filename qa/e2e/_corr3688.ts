/* PRICES FOR THE CORRELATION PAGE'S SPECS (QA, 28 Dec; #3688). One route for /api/market/klines, three kinds of series:
 *  - 'walk'   a repeatable pseudo-random walk (every coin follows one common factor plus its own noise): the tests use this, so a number can be computed independently;
 *  - 'real'   the REAL recent candles, read from the public exchange APIs by this test process (not by the app; the page never talks to an exchange), for the pictures the owner looks at: BNB and gold must not be at -0.91 against BTC because of a made-up series;
 *  - 'negative' four coins whose returns are pairwise negative (each is its own noise minus the mean of the four noises: correlation about -1/3 for every pair), so that no pair is above zero.
 * Reads that fail are answered 503; a coin's candles are never mixed from two sources. Nothing is written anywhere. */
import type { Page } from '@playwright/test';

export type Mode = 'walk' | 'real' | 'negative';
export type State = 'normal' | 'loading' | 'failed' | 'few' | 'missing';
export const FEW_OK = new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']);
export const IVMS: Record<string, number> = { '1h': 3_600_000, '60': 3_600_000, '4h': 14_400_000, '240': 14_400_000 };
export type Row = [number, string, string, string, string, string, number];

function rng(seed: number): () => number { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 - 0.5; }; }
const mix = (i: number): number => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296 - 0.5; };
export const hash = (x: string) => [...x].reduce((a, ch) => (Math.imul(a, 31) + ch.charCodeAt(0)) >>> 0, 7);

export function walkRows(symbol: string, ms: number, limit: number, nowMs: number): Row[] {
  const lastOpen = Math.floor(nowMs / ms) * ms; const own = rng(hash(symbol)); const beta = (hash(symbol) % 13 === 0 ? -0.6 : 0.3 + (hash(symbol) % 100) / 90); let c = 50 + (hash(symbol) % 5000); const out: Row[] = [];
  for (let i = 0; i < limit; i++) { const t = lastOpen - (limit - 1 - i) * ms; const common = mix(Math.floor(t / ms)); const prev = c; c = c * (1 + beta * 0.02 * common * 2 + own() * 0.008); out.push([t, String(prev), String(Math.max(prev, c)), String(Math.min(prev, c)), String(c), '1000', t + ms - 1]); }
  return out;
}
const noise = (symbol: string, i: number) => mix((hash(symbol) ^ Math.imul(i, 2654435761)) >>> 0);
export function negativeRows(symbol: string, ms: number, limit: number, nowMs: number): Row[] {
  const lastOpen = Math.floor(nowMs / ms) * ms; const syms = [...FEW_OK]; let c = 100 + (hash(symbol) % 900); const out: Row[] = [];
  for (let i = 0; i < limit; i++) { const t = lastOpen - (limit - 1 - i) * ms; const idx = Math.floor(t / ms); const mean = syms.reduce((s, y) => s + noise(y, idx), 0) / syms.length; const prev = c; c = c * (1 + 0.03 * (noise(symbol, idx) - mean)); out.push([t, String(prev), String(Math.max(prev, c)), String(Math.min(prev, c)), String(c), '1000', t + ms - 1]); }
  return out;
}

/* ---- real candles, read by the test process; a small cache so thirty tests read each series once ----
 * ONLY the two public sources a GitHub runner can reach (QA probe, run 52270927990): Binance SPOT through data-api.binance.vision, then OKX (www.okx.com). Bybit answers 403 and Binance api/fapi 451 from a runner and the workflow's interceptor stubs them, so no series is ever taken from them.
 * A coin with no series from either is NOT filled with made-up prices in a real picture: it is answered 503 (the page shows it as missing), and the source of every coin is recorded in realStats.source. */
const cache = new Map<string, Row[] | null>(); const srcCache = new Map<string, string>(); export const realStats = { real: 0, walk: 0, failed: [] as string[], source: new Map<string, string>() };
async function getJson(url: string): Promise<unknown | null> { try { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) return null; return await r.json(); } catch { return null; } }
const binIv = (iv: string) => (iv === '60' || iv === '1h' ? '1h' : '4h'), okxIv = (iv: string) => (iv === '60' || iv === '1h' ? '1H' : '4H');
async function realRows(symbol: string, interval: string, limit: number): Promise<Row[] | null> {
  const key = `${symbol}|${interval}|${limit}`; if (cache.has(key)) { realStats.source.set(symbol, srcCache.get(key) ?? 'none'); return cache.get(key)!; }
  const ms = IVMS[interval]; const stripped = symbol.replace(/^1000/, '');
  const fromBin = (j: unknown): Row[] | null => (Array.isArray(j) && j.length > 5 ? (j as unknown[][]).map((k) => [Number(k[0]), String(k[1]), String(k[2]), String(k[3]), String(k[4]), String(k[5]), Number(k[0]) + ms - 1] as Row) : null);
  const fromOkx = (j: unknown): Row[] | null => { const l = (j as { data?: string[][] } | null)?.data; return Array.isArray(l) && l.length > 5 ? l.slice().reverse().map((k) => [Number(k[0]), k[1], k[2], k[3], k[4], k[5], Number(k[0]) + ms - 1] as Row) : null; };
  const tries: Array<[string, () => Promise<Row[] | null>]> = [
    ['binance spot', async () => fromBin(await getJson(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${binIv(interval)}&limit=${limit}`))],
    ['okx', async () => fromOkx(await getJson(`https://www.okx.com/api/v5/market/candles?instId=${stripped.replace(/USDT$/, '')}-USDT&bar=${okxIv(interval)}&limit=${Math.min(limit, 300)}`))],
  ];
  for (const [name, t] of tries) { const rows = await t(); if (rows) { cache.set(key, rows); srcCache.set(key, name); realStats.source.set(symbol, name); return rows; } }
  cache.set(key, null); srcCache.set(key, 'none'); realStats.source.set(symbol, 'none'); return null;
}

/** Installs the klines route for one state and one kind of series. Returns what it served (symbols asked, how many real). */
export async function installCorrelationPrices(page: Page, state: State, mode: Mode): Promise<{ seen: Set<string> }> {
  const seen = new Set<string>(); let answered = 0;
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const symbol = q.get('symbol') ?? ''; const interval = q.get('interval') ?? ''; const ms = IVMS[interval]; if (!ms) return r.fallback();
    seen.add(symbol); const limit = Number(q.get('limit') ?? 100); const source = q.get('source') ?? 'binance';
    if (state === 'failed' || (state === 'missing' && symbol === 'BTCUSDT') || ((state === 'few' || mode === 'negative') && !FEW_OK.has(symbol))) return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Upstream unavailable' }) });
    if (state === 'loading') { answered++; if (answered > 24) return new Promise<void>(() => undefined); }   // the first 24 reads answer, the rest never do
    let rows: Row[] | null = null;
    if (mode === 'real') { rows = await realRows(symbol, interval, limit); if (rows) realStats.real++; else { realStats.failed.push(symbol); return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'no real series for this coin from a source a runner can reach' }) }); } }
    else rows = mode === 'negative' ? negativeRows(symbol, ms, limit, Date.now()) : walkRows(symbol, ms, limit, Date.now());
    if (source === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: rows.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
  return { seen };
}
