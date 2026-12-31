/* SERVER ONLY. Taker buy and sell volume per candle from Binance futures klines (field 9 is the taker buy base volume, field 5 the whole volume), for
 * the strategy fire log's taker reads (app/api/strategies/track). A read is HELD UNTIL ITS CANDLE CLOSES: a closed candle's volumes cannot change, so
 * the next run within the same candle gets the held rows instead of asking again. A new candle, or a caller that needs more candles than are held,
 * asks again. A read is held only when it already shows the newest closed bar and the new forming bar; one made before Binance rolled over is used
 * once and asked for again on the next run. The forming bar's row is in the held rows, but callers read closed candles only. */
import { exchangeFetch } from '@/lib/exchangeGuard';
import { TF_MS } from '@/lib/candles';

export type TakerRows = Map<number, { buy: number; sell: number }>;

interface Held { bucket: number; limit: number; rows: TakerRows }
const g = globalThis as { __lhqTakerKlines?: Map<string, Held> };
const HELD = (g.__lhqTakerKlines ??= new Map<string, Held>());

/** The taker rows of `limit` candles for this symbol and timeframe, keyed by open time; or the HTTP status when Binance did not answer 2xx. */
export async function takerKlines(sym: string, tf: string, limit: number, callMs: number, nowMs: number = Date.now()): Promise<TakerRows | number> {
  const tfMs = TF_MS[tf];
  const bucket = tfMs ? Math.floor(nowMs / tfMs) * tfMs : NaN;
  const key = `${sym}|${tf}`;
  const held = HELD.get(key);
  if (held && held.bucket === bucket && held.limit >= limit) return held.rows;
  const res = await exchangeFetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${tf}&limit=${limit}`, { cache: 'no-store', signal: AbortSignal.timeout(callMs) });
  if (!res.ok) return res.status;
  const raw = (await res.json()) as (string | number)[][];
  const rows: TakerRows = new Map(raw.map(k => [+k[0], { buy: +k[9], sell: +k[5] - +k[9] }] as const));
  if (Number.isFinite(bucket) && rows.has(bucket - tfMs) && rows.has(bucket)) HELD.set(key, { bucket, limit, rows });
  return rows;
}

/** Test seam: drop every held read. */
export function clearTakerKlines(): void { HELD.clear(); }
