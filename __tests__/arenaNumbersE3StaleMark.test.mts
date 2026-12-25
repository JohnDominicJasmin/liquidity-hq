import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';
import { installFakeNet } from './_fakeVenue.mts';

/* E3 (Arena numbers): WITH THE CANDLES FAILING, "UPDATED X AGO" STAYS AND GROWS.
 * The statement: while the candle reads fail, the EMA card keeps the signal it has and says how old it is ("Updated 12 min ago"). The line stays on screen until a read succeeds, and the age counts from the last SUCCESSFUL candle
 * read, so it only gets bigger. The REAL hook (lib/useEMAStrategy.ts) runs in a small hooks runtime with a fake clock and a fake network (__tests__/_fakeVenue.mts); the funding rate ticks the way the live feed does (each tick re-derives the
 * signal from the cached candles, with no candle read).
 *   E3a  the mark is still there after a funding tick while the candles are failing (the tick must not drop the line)
 *   E3b  the mark's time is the last successful candle read, even when a funding tick re-derived the signal after that read
 *   E3c  a later failed read does not move the mark (so the age only grows)
 *   E3d  a successful read clears the mark, and the signal is the new one
 * The age text itself (just now / N min / N h) is pinned in staleSignalKept2678.test.mts T5. */
const { useEMAStrategy } = await import('../lib/useEMAStrategy.ts');
const { DEFAULT_FILTER_PARAMS } = await import('../lib/strategyCore.ts');
const NO_SELECTION: readonly string[] = []; const NO_PARAMS: Readonly<Record<string, Readonly<Record<string, string | number | boolean>>>> = {};

const TF = 300_000;
const START = (Math.floor(Date.UTC(2026, 11, 25, 12, 0, 0) / TF) + 1) * TF - 4 * 60_000;       // four minutes before a 5 m boundary
const BOUNDARY = START + 4 * 60_000;

type Obs = { controls: string[]; lastRead: number; now: number; firstMark: number | null; afterTick: number | null; afterMore: number | null; renderMarksOk: boolean; afterRecover: number | null; recoveredVerdict: string };
async function scenario(): Promise<Obs> {
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: START });
  let down = false; let funding = 0.0001; const controls: string[] = [];
  const net = installFakeNet({ klinesDown: () => down });
  const marks: Array<{ at: number; mark: number | null; verdict: string }> = [];
  const h = mount(() => { const sig = useEMAStrategy('btc', '5m', funding, 0, DEFAULT_FILTER_PARAMS, NO_SELECTION, true, NO_PARAMS); marks.push({ at: Date.now(), mark: sig.staleSince ?? null, verdict: sig.verdict }); return sig; });
  const run = async (ms: number) => { for (let i = 0; i < ms / 500; i++) { mock.timers.tick(500); await flush(); } };
  const tick = async (f: number) => { funding = f; h.rerender(); await flush(); };
  try {
    await run(1_000);
    if (h.current.verdict === 'LOADING') controls.push('the first read gave no signal'); if (h.current.staleSince != null) controls.push('a fresh signal carries a mark');
    const lastRead = Date.now() - 1_000;                          // the successful candle read happened at the mount
    await run(2 * 60_000); await tick(0.0002);                  // two minutes on, a funding tick re-derives the signal from the cached candles
    if (h.current.staleSince != null) controls.push('a tick on a fresh signal added a mark');
    down = true;
    await run(BOUNDARY + 3_000 - Date.now() + 8_000);             // the close: the read fails on every venue, the signal is kept with its mark
    if (h.current.verdict === 'LOADING') controls.push('the previous signal was not kept while the read fails'); if (h.current.error) controls.push('a kept signal is an error');
    const firstMark = h.current.staleSince ?? null; if (firstMark == null) controls.push('the failed read did not mark the signal');
    await tick(0.0003);                                         // a funding tick while the candles are still failing
    const afterTick = h.current.staleSince ?? null;
    await run(3 * 60_000); await tick(0.0004);                  // several more failed reads and another tick
    const afterMore = h.current.staleSince ?? null;
    const renderMarksOk = marks.filter((m) => m.at > BOUNDARY + 12_000 && m.verdict !== 'LOADING').every((m) => m.mark === firstMark);
    const now = Date.now();
    down = false; await run(70_000);                              // the next retry succeeds
    return { controls, lastRead, now, firstMark, afterTick, afterMore, renderMarksOk, afterRecover: h.current.staleSince ?? null, recoveredVerdict: h.current.verdict };
  } finally { h.unmount(); net.restore(); mock.timers.reset(); }
}
const obs = await scenario();
test('E3 CONTROL. the scenario ran as described', () => { assert.deepEqual(obs.controls, []); });
test('E3a. a funding tick while the candles are failing keeps the "Updated X ago" line', () => { assert.notEqual(obs.firstMark, null, 'CONTROL: marked'); assert.notEqual(obs.afterTick, null, 'the tick dropped the line'); assert.equal(obs.afterTick, obs.firstMark, 'the tick moved the mark'); });
test('E3b. the mark counts from the last successful candle read, not from a later re-derive of the same candles', () => {
  assert.notEqual(obs.firstMark, null, 'CONTROL: marked');
  assert.ok(Math.abs((obs.firstMark ?? 0) - obs.lastRead) <= 1_000, `the mark says the signal is ${Math.round((obs.now - (obs.firstMark ?? 0)) / 1000)} s old, but the last successful candle read was ${Math.round((obs.now - obs.lastRead) / 1000)} s ago`);
});
test('E3c. more failed reads and ticks do not move the mark (so the age only grows)', () => { assert.notEqual(obs.firstMark, null, 'CONTROL: marked'); assert.equal(obs.afterMore, obs.firstMark, 'the mark moved while the candles kept failing'); assert.ok(obs.renderMarksOk, 'a render in between lost or changed the mark'); });
test('E3d. a successful read clears the mark and gives a signal', () => { assert.equal(obs.afterRecover, null, 'the mark stayed after a successful read'); assert.notEqual(obs.recoveredVerdict, 'LOADING'); });
