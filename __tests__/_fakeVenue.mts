/* A FAKE VENUE AND A FAKE KLINES ROUTE for the Arena hook tests (not a test file). It answers the three GETs the hooks make:
 *   /api/market/klines?source=bybit|binance-futures&symbol=..&interval=..&limit=..&closed=1      candles, newest bar still forming
 *   /api/proxy?type=oi-hist&symbol=..&period=5m&limit=13                                         13 open-interest samples one hour wide
 * THE ROUTE'S CACHE IS MODELLED THE WAY app/api/market/klines/route.ts keeps it: a closed=1 body is held per (source, symbol, interval, limit, closedCandleKey(interval, now)), the key comes from the real lib/candles.ts, and the first
 * request inside a key window fills it (the body then holds whatever the venue showed at that moment, forming bar included, because the route does not cut the forming bar for Bybit).
 * THE VENUE: every candle has one final close, finalClose(base, openTime). While a candle is forming the venue shows a lower value (a partial close that reaches the final one at the boundary); from the boundary on it shows the final one.
 * A fake clock (node:test mock.timers, Date) drives time; this file only reads Date.now(). */
import { closedCandleKey, intervalToMs } from '../lib/candles.ts';

export const BASE: Record<string, number> = { BTC: 60_000, ETH: 3_000 };
const baseOf = (symbol: string) => { const k = Object.keys(BASE).find((p) => symbol.startsWith(p)); return k ? BASE[k] : 100; };

/** the one final close of the candle that opens at `t` */
export const finalClose = (base: number, t: number, tfMs: number) => base * (1 + 0.02 * Math.sin(t / tfMs / 7));
/** what the venue shows for that candle at `now`: partial while forming, final from the boundary on */
export const shownClose = (base: number, t: number, tfMs: number, now: number) => {
  const f = finalClose(base, t, tfMs); const elapsed = Math.min(Math.max(now - t, 0), tfMs);
  return elapsed >= tfMs ? f : f * (1 - 0.01 * (1 - elapsed / tfMs));
};

export interface NetCfg {
  /** per-symbol-prefix open-interest change over the hour, in percent */
  oiPct?: Record<string, number>;
  /** return true to make every klines read fail with a 502 */
  klinesDown?: () => boolean;
  /** return true to make every open-interest read fail */
  oiDown?: () => boolean;
  /** the final close of the candle that opens at `t` (default: finalClose). Lets a test set the price path. */
  finalOf?: (base: number, t: number, tfMs: number) => number;
  /** THE ROUTE AS IT SHOULD BE (R2): a closed=1 answer carries final bars only, never the forming one; a bar is withheld until `lateMs` after its close (the venue has not published it yet); an answer is never kept past 5 s while its newest bar is not the one that just closed. */
  fixedRoute?: { lateMs: number };
}
export interface Parked { url: string; release: () => void }

export function installFakeNet(cfg: NetCfg = {}) {
  const log: Array<{ at: number; url: string }> = [];
  const cache = new Map<string, string[][]>();
  const parked: Array<{ re: RegExp; held: Parked[] }> = [];
  const realFetch = globalThis.fetch;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const candles = (symbol: string, ivMs: number, limit: number, now: number) => {
    const base = baseOf(symbol); const cur = Math.floor(now / ivMs) * ivMs; const rows: string[][] = [];
    for (let k = 0; k < Math.min(limit, 1000); k++) {                      // newest first, the forming bar is rows[0]
      const t = cur - k * ivMs; const f = (cfg.finalOf ?? finalClose)(base, t, ivMs); const el = Math.min(Math.max(now - t, 0), ivMs); const c = el >= ivMs ? f : f * (1 - 0.01 * (1 - el / ivMs));
      rows.push([String(t), String(c * 0.999), String(c * 1.002), String(c * 0.997), String(c), '10', '600000']);
    }
    return rows;
  };
  globalThis.fetch = (async (input: unknown, init?: { signal?: AbortSignal }) => {
    const url = String(input); const u = new URL(url, 'http://fake.local'); const now = Date.now(); log.push({ at: now, url });
    let answer: Response;
    if (u.pathname === '/api/market/klines') {
      if (cfg.klinesDown?.()) answer = json({ error: 'down' }, 502);
      else {
        const source = u.searchParams.get('source') ?? ''; const symbol = u.searchParams.get('symbol') ?? ''; const interval = u.searchParams.get('interval') ?? '';
        const limit = Number(u.searchParams.get('limit')); const ivMs = intervalToMs(interval) ?? 3_600_000;
        const key = `${source}:${symbol}:${interval}:${limit}:closed:${closedCandleKey(ivMs, now)}${cfg.fixedRoute ? ':' + Math.floor((now - closedCandleKey(ivMs, now)) / 5000) : ''}`;
        if (!cache.has(key)) {
          let rs = candles(symbol, ivMs, limit, now);
          if (cfg.fixedRoute) rs = rs.filter((r) => +r[0] + ivMs <= now - cfg.fixedRoute!.lateMs);
          cache.set(key, rs);
        }
        const rows = cache.get(key)!;
        answer = source === 'bybit' ? json({ retCode: 0, result: { list: rows } }) : json([...rows].reverse().map((r) => r.slice(0, 6).concat(['0', '0', '0', '0', '0', '5'])));
      }
    } else if (u.pathname === '/api/proxy' && u.searchParams.get('type') === 'oi-hist') {
      if (cfg.oiDown?.()) answer = json({ error: 'down' }, 502);
      else {
        const symbol = u.searchParams.get('symbol') ?? ''; const key = Object.keys(cfg.oiPct ?? {}).find((p) => symbol.startsWith(p)); const pct = key ? cfg.oiPct![key] : 0;
        const first = 1_000_000 * (baseOf(symbol) / 100);
        answer = json(Array.from({ length: 13 }, (_, i) => ({ sumOpenInterest: String(first * (1 + (pct / 100) * (i / 12))), sumOpenInterestValue: String(first * 100 * (1 + (pct / 100) * (i / 12))), timestamp: now - (12 - i) * 300_000 })));
      }
    } else answer = json({}, 404);
    const hold = parked.find((p) => p.re.test(url));
    if (!hold) return answer;
    return new Promise<Response>((resolve, reject) => {
      const p: Parked = { url, release: () => resolve(answer) };
      hold.held.push(p); init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  }) as typeof fetch;
  return {
    log,
    /** requests whose URL matches are answered with what the venue shows NOW but delivered only when released */
    hold(re: RegExp) { const h = { re, held: [] as Parked[] }; parked.push(h); return { held: h.held, releaseAll: () => { for (const p of h.held.splice(0)) p.release(); }, stop: () => { parked.splice(parked.indexOf(h), 1); } }; },
    restore() { globalThis.fetch = realFetch; },
  };
}
