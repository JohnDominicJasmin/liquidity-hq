import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';
import { BASE, finalClose, installFakeNet } from './_fakeVenue.mts';

/* E1 (Arena numbers): AT A CANDLE CLOSE THE VERDICT NEVER USES THE UNFINISHED CANDLE.
 * The statement: the call box's verdict is computed from closed candles only; the candle that has just closed is used once its numbers are final, not before.
 * The REAL hook (lib/useStrategySignal.ts) runs here in a small hooks runtime with a fake clock and a fake network (__tests__/_fakeVenue.mts: a venue whose forming candle shows a lower close that becomes the final one at the boundary, and the
 * klines route's own cache, keyed by closedCandleKey from the real lib/candles.ts, so the first read inside a key window decides what everyone in that window sees until the key rolls).
 *   E1a  every candle list the detector is handed ends on a candle whose close is the FINAL one (not a partial one)
 *   E1b  after the close the verdict reads the candle that has just closed, at its final close, within 10 s (the 10 s is this test's own bound: the route's key rolls 3 s after the boundary; waiting a whole period for it is the thing that fails)
 * Both are read from what the detector was handed, never from the hook's own text. A candle shown at a partial value is not the one the exchange closed on: a verdict from it is a verdict no candle ever closed on. */
const { useStrategySignal } = await import('../lib/useStrategySignal.ts');
const { findStrategy } = await import('../lib/strategies/index.ts');

type Seen = { at: number; lastOpen: number; lastClose: number };
async function closeRun(tfLabel: string, tfMs: number) {
  const B = (Math.floor(Date.UTC(2026, 11, 25, 12, 0, 0) / tfMs) + 1) * tfMs;      // a boundary
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: B - 20_000 });
  const net = installFakeNet();
  const def = findStrategy('ema_stack')!; const orig = def.detect; const seen: Seen[] = [];
  (def as { detect: unknown }).detect = (closed: Array<{ time: number; close: number }>, ctx: unknown) => {
    const last = closed[closed.length - 1]; seen.push({ at: Date.now() - B, lastOpen: last.time, lastClose: last.close });
    return (orig as (a: unknown, b: unknown) => unknown).call(def, closed, ctx);
  };
  const h = mount(() => useStrategySignal('btc', tfLabel, 'ema_stack', [], null));
  try { for (let ms = 0; ms < 35_000; ms += 500) { mock.timers.tick(500); await flush(); } }
  finally { h.unmount(); (def as { detect: unknown }).detect = orig; net.restore(); mock.timers.reset(); }
  return { B, seen, tfMs };
}

for (const [tfLabel, tfMs] of [['5m', 300_000], ['1h', 3_600_000]] as const) {
  test(`E1a (${tfLabel}). the detector is never handed a candle that has not reached its final close`, async () => {
    const { seen, tfMs: ms } = await closeRun(tfLabel, tfMs);
    assert.ok(seen.length >= 2, `CONTROL: the hook ran the detector ${seen.length} time(s) in 35 s around a close; a run that never reads again proves nothing`);
    const partial = seen.filter((s) => Math.abs(s.lastClose - finalClose(BASE.BTC, s.lastOpen, ms)) > 1e-9);
    assert.deepEqual(partial.map((s) => `at close ${s.at >= 0 ? '+' : ''}${s.at} ms: last candle ${new Date(s.lastOpen).toISOString().slice(11, 19)} close ${s.lastClose.toFixed(2)} (final ${finalClose(BASE.BTC, s.lastOpen, ms).toFixed(2)})`), [],
      'a verdict was computed from a candle shown at a partial value');
  });
  test(`E1b (${tfLabel}). the verdict reads the candle that just closed within 10 s of the close`, async () => {
    const { B, seen, tfMs: ms } = await closeRun(tfLabel, tfMs);
    assert.ok(seen.length >= 2, 'CONTROL: the detector ran around the close');
    const justClosed = seen.find((s) => s.lastOpen === B - ms && Math.abs(s.lastClose - finalClose(BASE.BTC, s.lastOpen, ms)) <= 1e-9);
    assert.ok(justClosed, `no detector run read the candle that closed at the boundary at its final close within 35 s of the close (reads from the close on: ${[...seen.filter((s) => s.at >= 0).reduce((m, s) => m.set(s.at, Math.max(m.get(s.at) ?? -Infinity, s.lastOpen)), new Map<number, number>())].map(([at, open]) => `+${at} ms: candle opened ${open - B} ms from the close`).join('; ') || 'none'})`);
    assert.ok(justClosed.at <= 10_000, `the just-closed candle (final) was first read ${justClosed.at} ms after the close; expected within 10000`);
  });
}
