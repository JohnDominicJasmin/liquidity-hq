/* QA, #3798 (row 370): THE COIN RULE COVERS THE PICKED STRATEGY. The coin ladder of #1545 (signed out: BTC; Free and trial: BTC, ETH, SOL; paid Pro: every coin) was applied to the ribbon only. The REAL gateStrategyState (lib/signalCoinGate.ts) runs on a strategy state with a Buy, its marks, its trade levels and its lines; the expected ladder is written here from the words, not read from the lists.
 *   G1  the ladder: for every plan (signed out, Free, trial, paid Pro, pending, a failed read = null) and every coin (BTC, ETH, SOL, XRP, AERO) the state is locked exactly where the words say, and an allowed coin gets the SAME object back
 *   G2  a locked state: no call, no marker, no past marks, no forming mark, no Entry / Stop / Target / Invalid level; the other levels, lines and zones stay; loading and error are kept; coinLock names the plan (signed_out / trial / free)
 *   G3  a pending plan on a coin outside the Free list: nothing at all yet (loading, no result, no lock), so no call flashes and vanishes; a pending plan on a Free-list coin is not held back
 *   G4  one rule: the strategy is locked exactly where the ribbon (gateSignal) is locked, for every plan and coin
 *   G5  a failed plan read (null) and paid Pro are never locked, for any coin
 *   G6  the wiring: the page gates the strategy state once, right after its hook; the call box shows the plan's lock line and "Pro"; the top row shows "Pro"; a locked state is not handed to the AI read as a call (source pins)
 * WHAT THIS CANNOT PROVE: the box on screen for a trial account on AERO 15m (the runner spec). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gateStrategyState, gateSignal, type SignalPlan } from '../lib/signalCoinGate.ts';
import type { StrategySignalState } from '../lib/useStrategySignal.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PLANS: Array<SignalPlan | null> = ['signed_out', 'free', 'trial', 'pro', 'pending', null];
const COINS = ['btc', 'eth', 'sol', 'xrp', 'aero'];
/** the ladder, from the words: who may see signals on which coin */
const allowed = (plan: SignalPlan | null, coin: string): boolean => (plan === null || plan === 'pro' ? true : plan === 'signed_out' ? coin === 'btc' : ['btc', 'eth', 'sol'].includes(coin));

const level = (labelKey: string, price: number) => ({ price, role: 'watch', fromTs: 1, labelKey });
const state = (): StrategySignalState => ({
  result: {
    verdict: 'buy', signalTimestamp: 1_700_000_000_000, signalDir: 'long', params: { stop: 95, ema9: 100, lineSet: 3 },
    overlay: {
      levels: [level('STRAT_OV_ENTRY', 100), level('STRAT_OV_STOP', 95), level('STRAT_OV_TARGET', 110), level('STRAT_OV_INVALID', 94), level('STRAT_OV_CHANNEL_BOTTOM', 90)],
      zones: [{ top: 99, bottom: 98, fromTs: 1, toTs: 2, labelKey: 'STRAT_OV_EMA', role: 'watch' }], lines: [{ points: [{ ts: 1, price: 99 }], role: 'ref', labelKey: 'STRAT_OV_EMA', labelParams: { n: '20' } }],
      marker: { ts: 1_700_000_000_000, dir: 'long' }, history: [{ ts: 1_600_000_000_000, dir: 'short' }], formingFrom: 1_699_000_000_000,
    },
  },
  loading: false, error: false, unavailable: undefined,
} as unknown as StrategySignalState);
const tradeKeys = ['STRAT_OV_ENTRY', 'STRAT_OV_STOP', 'STRAT_OV_TARGET', 'STRAT_OV_INVALID'];

test('G1. the ladder: locked exactly where the words say; an allowed coin gets the same object back', () => {
  let locked = 0, open = 0;
  for (const plan of PLANS) for (const coin of COINS) {
    const s = state(); const out = gateStrategyState(s, plan, coin);
    if (allowed(plan, coin)) { assert.equal(out, s, `${String(plan)} ${coin}: an allowed coin must get the same object back`); open++; }
    else { assert.notEqual(out, s, `${String(plan)} ${coin}: locked state is the open one`); assert.ok(plan === 'pending' || out.coinLock != null, `${String(plan)} ${coin}: no lock named`); locked++; }
  }
  assert.ok(locked >= 12 && open >= 15, `CONTROL: ${locked} locked and ${open} open cells`);
  /* the two coins in the customer's case: AERO and XRP are outside the Free list for a trial and for Free, and inside for paid Pro */
  const lock = (plan: SignalPlan | null, coin: string) => (gateStrategyState(state(), plan, coin) as StrategySignalState).coinLock;
  for (const coin of ['aero', 'xrp']) { assert.ok(lock('trial', coin), `trial ${coin}`); assert.ok(lock('free', coin), `free ${coin}`); assert.equal(lock('pro', coin), undefined, `pro ${coin}`); }
});

test('G2. a locked state: no call, no marks, no trade box; the lines stay; the lock names the plan', () => {
  for (const [plan, want] of [['signed_out', 'signed_out'], ['free', 'free'], ['trial', 'trial']] as const) {
    const out = gateStrategyState(state(), plan, 'aero'); const r = out.result!; assert.ok(r.overlay, `${plan}: the overlay is gone`); const ov = r.overlay!;
    assert.equal(r.verdict, 'wait', `${plan}: a call is left`); assert.equal(r.signalTimestamp, null); assert.equal(r.signalDir, null); assert.deepEqual(r.params, {}, `${plan}: the call's numbers are left`);
    assert.equal(ov.marker, null, `${plan}: the current mark is left`); assert.deepEqual(ov.history, [], `${plan}: past marks are left`); assert.equal(ov.formingFrom, undefined, `${plan}: the forming mark is left`);
    const keys = ov.levels.map((l: { labelKey: string }) => l.labelKey); for (const k of tradeKeys) assert.ok(!keys.includes(k), `${plan}: ${k} is left`); assert.ok(keys.includes('STRAT_OV_CHANNEL_BOTTOM'), `${plan}: a level that is not a trade level was removed`);
    assert.equal(ov.lines.length, 1, `${plan}: the average lines must stay`); assert.equal(ov.zones.length, 1, `${plan}: the zones must stay`);
    assert.equal(out.coinLock, want, `${plan}: the lock names another plan`); assert.equal(out.loading, false); assert.equal(out.error, false);
  }
  const lm = { tf: '1M', have: 77, need: 201, missingNames: ['EMA 100', 'MA 200'] }; assert.deepEqual(gateStrategyState({ ...state(), linesMissing: lm } as StrategySignalState, 'trial', 'xrp').linesMissing, lm, 'the note that names the lines without history is lost in the locked state (the lines stay, so does their note)');
  const busy = { ...state(), loading: true, error: true } as StrategySignalState; const o = gateStrategyState(busy, 'trial', 'xrp'); assert.equal(o.loading, true, 'loading is kept'); assert.equal(o.error, true, 'error is kept');
  assert.equal(gateStrategyState({ ...state(), unsupportedTf: true } as StrategySignalState, 'free', 'xrp').unsupportedTf, true, 'unsupportedTf is kept'); assert.equal(gateStrategyState({ result: null, loading: false, error: false } as StrategySignalState, 'free', 'xrp').result, null, 'no result stays no result');
});

test('G3. a pending plan: nothing yet on a coin outside the Free list, and a Free-list coin is not held back', () => {
  const out = gateStrategyState(state(), 'pending', 'aero'); const lockOfOut = (out as StrategySignalState).coinLock; assert.deepEqual(out, { result: null, loading: true, error: false }, 'pending on AERO must be a bare loading state'); assert.equal(lockOfOut, undefined, 'a pending plan locks nothing on a guess');
  const s = state(); assert.equal(gateStrategyState(s, 'pending', 'btc'), s, 'pending on BTC is not held back');
});

test('G4. one rule: the strategy is locked exactly where the ribbon is', () => {
  const sig = { loading: false, verdict: 'BUY', lockedMarkers: [], signalLongs: [], signalShorts: [], conditions: [] } as never;
  for (const plan of PLANS) for (const coin of COINS) {
    const ribbonLocked = (gateSignal(sig, plan, coin) as { verdict: string }).verdict !== 'BUY'; const s = state(); const strategyLocked = gateStrategyState(s, plan, coin) !== s;
    assert.equal(strategyLocked, ribbonLocked, `${String(plan)} ${coin}: the strategy and the ribbon disagree on the lock`); assert.equal(strategyLocked, !allowed(plan, coin), `${String(plan)} ${coin}: the lock is not the ladder`);
  }
});

test('G5. a failed plan read (null) and paid Pro are never locked', () => {
  for (const plan of [null, 'pro'] as const) for (const coin of [...COINS, 'pepe', 'hype', 'aapl']) { const s = state(); assert.equal(gateStrategyState(s, plan, coin), s, `${String(plan)} ${coin}`); }
});

test('G6. the wiring: gated once after the hook; the call box and the top row say Pro', () => {
  const page = read('app/(main)/arena/page.tsx'); const hook = page.indexOf('const rawStrategyState = useStrategySignal('); assert.ok(hook > 0, 'the hook is no longer read raw');
  assert.ok(page.includes('const strategyState = useMemo(() => gateStrategyState(rawStrategyState, signalPlan, selectedCoin), [rawStrategyState, signalPlan, selectedCoin]);'), 'the state is not gated with the page\'s plan and coin'); assert.ok(page.indexOf('const strategyState = useMemo(() => gateStrategyState(') > hook);
  assert.equal([...page.matchAll(/useStrategySignal\(/g)].length, 1, 'a second, ungated read of the strategy exists'); assert.ok(page.includes('locked: !!strategyState.coinLock'), 'the top row is not told about the lock');
  const box = read('components/StrategyCallBox.tsx'); assert.ok(box.includes('state.coinLock ? ('), 'the call box has no lock branch'); assert.ok(/data-testid="strategy-call-locked"/.test(box) && /ARENA_VERDICT_PRO/.test(box), 'the lock line or "Pro" is missing from the box');
  assert.ok(/ARENA_SIGNED_OUT_LOCK_LINE2/.test(box) && /ARENA_COIN_LOCK_LINE_TRIAL/.test(box) && /ARENA_COIN_LOCK_LINE'/.test(box), 'a plan has no lock text of its own');
  const row = read('components/ArenaVerdictRow.tsx'); assert.ok(row.includes("else if (i.strategy.locked) st.text = t('ARENA_VERDICT_PRO');"), 'the top row does not say Pro for a locked strategy');
});
