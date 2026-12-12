'use client';
import { useEffect, useState } from 'react';
import { BINANCE_SYMS, venueSymbols } from '@/lib/marketStore';
import { symbolDenominationFactor, binanceKlineSource, arenaPriceUnit } from '@/lib/coins';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { deadlineSignal } from '@/lib/deadlineSignal';

/* The latest price of one coin, read once when the coin changes, for forms that should START with it filled in (OWNER-RULES 30: a price box that starts empty makes the
 * customer look the price up elsewhere). null until it arrives or when it cannot be read; the form then looks exactly as it did before. One light read per change of coin,
 * not a feed. Quoted in the same unit the Arena uses. */
export function useLivePrice(coin: string): number | null {
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    setPrice(null);
    (async () => {
      try {
        const bin = BINANCE_SYMS[coin] as string | undefined;
        const byb = venueSymbols(coin).bybit as string | undefined;
        let close: number | null = null;
        if (bin) {
          const r = await fetch(`/api/market/klines?source=${binanceKlineSource(coin)}&symbol=${bin}&interval=1m&limit=1`, { signal: deadlineSignal(15_000) });
          if (r.ok) {
            const raw = await r.json() as (string | number)[][];
            const c = Number(raw?.[raw.length - 1]?.[4]);
            if (Number.isFinite(c)) close = c * symbolDenominationFactor(bin) * arenaPriceUnit(coin);
          }
        }
        if (close == null && byb) {
          const d = await fetchBybitKlinesRetry(byb, '1', 1, { attemptTimeoutMs: 10_000 });
          const c = Number(d?.result?.list?.[0]?.[4]);
          if (Number.isFinite(c)) close = c * symbolDenominationFactor(byb) * arenaPriceUnit(coin);
        }
        if (alive && close != null && close > 0) setPrice(close);
      } catch { /* the form stays as it was */ }
    })();
    return () => { alive = false; };
  }, [coin]);
  return price;
}

/** A price as the plain number a price box takes: six significant digits, no exponent. */
export function priceForInput(price: number): string {
  return String(Number(price.toPrecision(6)));
}
