import { symbolDenominationFactor } from './coins.ts';

export interface UnitBar { timestamp: number; open: number; high: number; low: number; close: number; volume: number }

/* ROW 158: ONE UNIT PER COIN ON THE CHART. Four coins are quoted at different scales by the two venues (sats: Bybit 10000SATS, Binance 1000SATS;
   tag, toshi, turbo: Bybit 1000x, Binance per token). The chart draws every coin in one unit, the Bybit symbol's when it has one, else the Binance
   symbol's, so a candle from the other venue is converted into it here. Pure, so it can be tested by itself.

   Same scale (every other coin, and any bar already in the target unit): the bar itself, the same object, unchanged. A different scale: prices by
   the ratio of the two denominations, the volume by its inverse (a contract of 1000 tokens counts 1000 per-token units). */
export function toUnitOf<T extends UnitBar>(bar: T, fromSym: string, toSym: string): T {
  if (!fromSym || !toSym || fromSym === toSym) return bar;
  const fFrom = symbolDenominationFactor(fromSym) || 1, fTo = symbolDenominationFactor(toSym) || 1;
  if (fFrom === fTo) return bar;
  const k = fFrom / fTo;
  return { ...bar, open: bar.open * k, high: bar.high * k, low: bar.low * k, close: bar.close * k, volume: bar.volume / k };
}
