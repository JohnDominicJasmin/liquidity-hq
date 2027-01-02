/* ROW 388 (Dev's hand-over, 2 Jan 2027): the stricter-signals switch must not ring, and one mode's remembered answers are never read for the other.
 *   SND1  lib/useArenaSounds.ts, the REAL signal effect run with a fake clock and a recording ping: same coin, timeframe and strategy, strict false -> true -> false, each time with a NEWER mark from the other rule: NO sound; then a really new signal under the same rule: ONE sound (the control).
 *   KEY1  lib/strategies/types.ts strategyModeKey: a strategy that follows the switch keeps its answers under different keys in the two modes; one that does not, under one key.
 *   KEY2  lib/useStrategySignal.ts: the client's remembered-answer key (altKey) is built with strategyModeKey(def, strictOn) and the hook's own cache key carries `|strict`; lib/arenaStrategyServer.ts builds BOTH its keys from the mode.
 * EACH IS RED ON A PLANTED FAULT: SND1 runs the same scenario on the effect text with `strict` taken out of the baseline key (the press then rings); KEY1 on a function that ignores the mode; KEY2 on source copies with the mode removed. The real code must pass and every plant must fail. */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { TF_MS } from '../lib/candles.ts';
import { pingForSignalChange, signalIdentity, signalTsOf } from '../lib/arenaSoundTriggers.ts';
import { strategyModeKey } from '../lib/strategies/types.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type Sig = { loading?: boolean; signalTimestamp?: number | null; signalDir?: 'long' | 'short' | null };
const sig = (ts: number, dir: 'long' | 'short' = 'long'): Sig => ({ signalTimestamp: ts, signalDir: dir });

/** the REAL effect text of useArenaSounds; `fault` edits the text before it is run (a planted fault) */
function soundHarness(t: TestContext, tf: string, start: number, fault?: (body: string) => string) {
  const src = read('lib/useArenaSounds.ts');
  const a = src.indexOf('useEffect(() => {\n    const key = `${coin}|${tf}|${strategyId'); const end = src.indexOf('}, [coin, tf, strategyId, id, loading, enabled, signal]);');
  assert.ok(a > 0 && end > a, 'CONTROL: the signal effect was not found');
  let text = src.slice(a + 'useEffect(() => {'.length, end);
  if (fault) { const changed = fault(text); assert.notEqual(changed, text, 'the planted fault did not change the effect text (the plant is not real)'); text = changed; }
  const body = strip(`function effect(): unknown { ${text} }`);
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const pings: string[] = []; const baseRef = { current: { key: '', id: undefined as string | null | undefined, newest: null as number | null } }; const lastReadingAtRef = { current: null as number | null };
  const intervalToMs = (x: string) => TF_MS[x as keyof typeof TF_MS] ?? null;
  const ctx = { coin: 'btc', tf, strategyId: 'ema_stack' as string | null, strict: false, enabled: true };
  const step = (over: Partial<typeof ctx> & { signal?: Sig | null }) => {
    Object.assign(ctx, over); const signal = over.signal === undefined ? null : over.signal; const id = signalIdentity(signal); const loading = !!signal?.loading;
    const scope = { coin: ctx.coin, tf: ctx.tf, strategyId: ctx.strategyId, strict: ctx.strict, enabled: ctx.enabled, signal, id, loading, baseRef, lastReadingAtRef, intervalToMs, pingForSignalChange, signalTsOf, ctxRef: { current: { prefs: { on: { signal: true }, sound: 's', volume: 1 } } }, playPing: (k: string) => { pings.push(k); return true; }, Date };
    new Function('scope', `with (scope) { ${body}; return effect(); }`)(new Proxy(scope, { has: (tg, k) => k in tg || (typeof k === 'string' && !(k in globalThis)), get: (tg, k) => (typeof k === 'symbol' ? undefined : k in tg ? (tg as Record<string, unknown>)[k as string] : () => { throw new Error(`unexpected dependency ${String(k)}`); }) }));
  };
  return { step, pings, advance: (ms: number) => t.mock.timers.tick(ms) };
}
/** the scenario: a baseline, the switch pressed on and off, each press giving a NEWER mark of the other rule; then a really new signal under the same rule */
function scenario(h: ReturnType<typeof soundHarness>) {
  const T = TF_MS['15m']; const t0 = 1_900_000_000_000;
  h.step({ signal: sig(t0 - 6 * T) });                                  // the baseline (strict false)
  h.advance(T); h.step({ strict: true, signal: sig(t0 - 1 * T) });      // strict false -> true: the other rule's newest mark is NEWER
  const afterFirstPress = [...h.pings];
  h.advance(T); h.step({ strict: false, signal: sig(t0 + 0 * T, 'short') });   // strict true -> false: the fast rule's newest mark is newer again
  const afterSecondPress = [...h.pings];
  h.advance(T); h.step({ signal: sig(t0 + 2 * T, 'long') });            // a really new signal under the same rule
  return { afterFirstPress, afterSecondPress, final: [...h.pings] };
}

test('SND1. the switch pressed on and off, each time with a newer mark of the other rule: no sound; then a really new signal under the same rule: one sound (control)', (t) => {
  const r = scenario(soundHarness(t, '15m', 1_900_000_000_000));
  assert.deepEqual(r.afterFirstPress, [], 'pressing the switch ON rang (the other rule\'s newer mark was taken as a new signal)');
  assert.deepEqual(r.afterSecondPress, [], 'pressing the switch OFF rang');
  assert.deepEqual(r.final, ['buy'], 'CONTROL: a really new signal under the same rule must ring exactly once');
});
test('SND1 plant. with `strict` taken out of the baseline key the press rings, so the scenario above is able to fail', (t) => {
  const r = scenario(soundHarness(t, '15m', 1_900_000_000_000, (body) => body.replace("${strict ? 'strict' : ''}", '')));
  assert.ok(r.afterFirstPress.length + r.afterSecondPress.length > 0, 'the scenario stayed silent on the planted fault (it cannot fail)');
});

const follow = { id: 'ema_stack', followsStrictSwitch: true }, other = { id: 'vwap_reclaim', followsStrictSwitch: false };
const modeKeyOf = (f: { id: string; followsStrictSwitch?: boolean }, s: boolean | undefined, impl: typeof strategyModeKey = strategyModeKey) => impl(f, s);
test('KEY1. a strategy that follows the switch keeps its answers under different keys in the two modes; one that does not, under one key', () => {
  assert.notEqual(modeKeyOf(follow, true), modeKeyOf(follow, false), 'the two modes share one key');
  assert.equal(modeKeyOf(follow, false), modeKeyOf(follow, undefined), 'off and unknown are the same mode');
  assert.equal(modeKeyOf(other, true), modeKeyOf(other, false), 'a strategy that ignores the switch must keep one key');
  /* PLANT: a function that ignores the mode must fail the first assertion */
  const ignoring: typeof strategyModeKey = (def) => def.id; assert.equal(modeKeyOf(follow, true, ignoring), modeKeyOf(follow, false, ignoring), 'CONTROL: the plant really ignores the mode');
});
test('KEY2. the client and the server build their remembered-answer keys from the mode', () => {
  const client = read('lib/useStrategySignal.ts'); const server = read('lib/arenaStrategyServer.ts');
  const checks = (c: string, s: string): string[] => {
    const out: string[] = [];
    if (!c.includes('${strategyModeKey(def, strictOn)}')) out.push('client: the remembered answer key (altKey) is not built with strategyModeKey(def, strictOn)');
    if (!c.includes("${strictOn ? '|strict' : ''}")) out.push("client: the hook's own key does not carry |strict");
    if (!s.includes('const mode = strategyModeKey(def, inp.strict);')) out.push('server: no mode from strategyModeKey(def, inp.strict)');
    if (!/const key = `\$\{mode\}\|/.test(s)) out.push("server: the answer key does not start with the mode");
    if (!/sharedRawCache\(mode,/.test(s)) out.push('server: the walk\'s kept answers are not keyed by the mode');
    return out;
  };
  assert.deepEqual(checks(client, server), []);
  const plants: Array<[string, string, string]> = [
    ['client altKey without the mode', client.replace('${strategyModeKey(def, strictOn)}', '${def.id}'), server],
    ["client key without |strict", client.replace("${strictOn ? '|strict' : ''}", ''), server],
    ['server without the mode', client, server.replace('const mode = strategyModeKey(def, inp.strict);', 'const mode = def.id;')],
    ['server walk cache not keyed by the mode', client, server.replace('sharedRawCache(mode,', 'sharedRawCache(def.id,')],
  ];
  for (const [name, c, s] of plants) { assert.ok(c !== client || s !== server, `PLANT "${name}" did not change the source`); assert.ok(checks(c, s).length > 0, `the key check stayed silent on the plant "${name}"`); }
});
