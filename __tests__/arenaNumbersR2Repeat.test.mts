import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';
import { installFakeNet } from './_fakeVenue.mts';

/* R2 (Arena numbers), the hook side: A LOAD WHOSE LAST CANDLE IS NOT THE ONE THAT JUST CLOSED IS REPEATED.
 * The route is taken as it should be (see klinesClosedAnswersR2.test.mts): a closed=1 answer carries final bars only, and a bar the venue has not published yet is simply not in it. Here the venue publishes each candle 8 s after its close.
 * The hook reads at the close plus its settle time, gets an answer that ends one candle early, and must read again soon (within 15 s of the close, the bound being this test's own) instead of waiting a whole period. The REAL hooks run in a small hooks
 * runtime with a fake clock (__tests__/_hooksRuntime.mts, _fakeVenue.mts).
 *   R2e  useStrategySignal: the detector is handed the just-closed candle within 15 s of the close      R2f  useEMAStrategy: the same, read from the EMA ribbon's last candle */
const { useStrategySignal } = await import('../lib/useStrategySignal.ts');
const { useEMAStrategy } = await import('../lib/useEMAStrategy.ts');
const { findStrategy } = await import('../lib/strategies/index.ts');
const { DEFAULT_FILTER_PARAMS } = await import('../lib/strategyCore.ts');
const NO_SELECTION: readonly string[] = []; const NO_PARAMS = {};
const IV = 300_000; const B = (Math.floor(Date.UTC(2026, 11, 25, 12, 0, 0) / IV) + 1) * IV;
const run = async (ms: number) => { for (let i = 0; i < ms / 500; i++) { mock.timers.tick(500); await flush(); } };

test('R2e. the strategy call is read again after a late answer and reaches the just-closed candle within 15 s of the close', async () => {
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: B - 20_000 });
  const net = installFakeNet({ fixedRoute: { lateMs: 8_000 } });
  const def = findStrategy('ema_stack')!; const orig = def.detect; const lasts: Array<{ at: number; open: number }> = [];
  (def as { detect: unknown }).detect = (closed: Array<{ time: number }>, ctx: unknown) => { lasts.push({ at: Date.now() - B, open: closed[closed.length - 1].time }); return (orig as (a: unknown, b: unknown) => unknown).call(def, closed, ctx); };
  const h = mount(() => useStrategySignal('btc', '5m', 'ema_stack', [], null));
  try { await run(35_000); } finally { h.unmount(); (def as { detect: unknown }).detect = orig; net.restore(); mock.timers.reset(); }
  assert.ok(lasts.some((l) => l.at < 0), 'CONTROL: the hook read before the close');
  const got = lasts.find((l) => l.open === B - IV);
  assert.ok(got, `no read reached the candle that closed at the boundary in 35 s (reads from the close on: ${[...new Set(lasts.filter((l) => l.at >= 0).map((l) => `+${l.at} ms on ${(l.open - B) / IV}`))].join('; ') || 'none'})`);
  assert.ok(got.at <= 15_000, `the just-closed candle was first read ${got.at} ms after the close; expected within 15000`);
});

test('R2f. the EMA card repeats its read after a late answer: a candle read goes out once the venue has the candle (8 to 15 s after the close)', async () => {
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: B - 20_000 });
  const net = installFakeNet({ fixedRoute: { lateMs: 8_000 } });
  const h = mount(() => useEMAStrategy('btc', '5m', 0.0001, 0, DEFAULT_FILTER_PARAMS, NO_SELECTION, true, NO_PARAMS));
  try { await run(35_000); } finally { h.unmount(); const log = net.log.map((l) => ({ at: l.at - B, url: l.url })); net.restore(); mock.timers.reset(); (globalThis as unknown as { __r2f?: unknown }).__r2f = log; }
  const log = (globalThis as unknown as { __r2f: Array<{ at: number; url: string }> }).__r2f.filter((l) => /symbol=BTCUSDT/.test(l.url) && /interval=5(&|m)/.test(l.url));
  assert.ok(log.some((l) => l.at < 0), 'CONTROL: the card read its candles before the close');
  assert.ok(log.some((l) => l.at >= 0 && l.at < 8_000), 'CONTROL: the card read at the close, before the venue had the candle (that read was late)');
  const repeat = log.find((l) => l.at >= 8_000 && l.at <= 15_000);
  assert.ok(repeat, `no candle read went out between 8 and 15 s after the close; reads from the close on: ${log.filter((l) => l.at >= 0).map((l) => '+' + l.at).join(', ') || 'none'}`);
});
