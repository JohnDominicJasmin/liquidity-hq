/* THE RECORDED CANDLES, RE-TIMED SO THEIR NEWEST CLOSED CANDLE IS THE LATEST CLOSED ONE NOW (QA, 28 Dec).
 * qa/fixtures/btc-klines-2026-12-25 ends on 25 Dec. The page fills the gap between a feed's last candle and the clock with candles of its own (it holds up to ~1000), so every day the data ages the page holds more of
 * its own filler and fewer recorded candles, and a spec that compares the page with the detector on the RECORDED candles drifts red without any change in the app (A1 and A1b, 28 Dec: the page held 1001 candles,
 * 64 of them filler on 1h and 250 on 15m, and found past marks the detector on the recorded window did not). Shifting every row by a whole number of candles keeps the shape, the alignment to the candle size and
 * the detector's input exactly as recorded; only the clock changes. Same method as arena-gate-a6.spec.ts. */
type Row = [number, string, string, string, string, string, number];
const TF_MS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 };
export function rebase(rows: Row[], iv: string, now: number = Date.now()): Row[] {
  const tf = TF_MS[iv]; if (!tf || !rows.length) return rows;
  const lastClosedOpen = Math.floor(now / tf) * tf - tf; const k = Math.max(0, Math.round((lastClosedOpen - rows[rows.length - 1][0]) / tf)); const shift = k * tf;
  return shift === 0 ? rows : rows.map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row);
}
