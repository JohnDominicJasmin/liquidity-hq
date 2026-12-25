import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planWasPro, rememberPlan } from '../lib/lastKnownPlan.ts';

/* #2692 (QA L103: the dry-powder request left 2.1-4.9 s after navigation because it waited for the entitlement) AS CHANGED BY #3434 (QA phone sweep, #1185: a Free account's Dashboard and Research got a 403 and a console error on every load).
 * Written rule (#3434 body + PM): the Pro cards send their read before the plan is known ONLY IF THIS BROWSER LAST SAW A PRO PLAN (lib/lastKnownPlan.ts, localStorage 'lhq:plan-was-pro'); a Free, unknown or first-time browser waits for the plan.
 *   E1 DryPowder gate, full truth table (auth loading x plan loading x status x already started x last-seen-Pro): plan loading => send only if planWasPro(); plan resolved => only 'entitled'; auth loading or already started => never
 *   E2 the 403 PRO_REQUIRED answer still becomes the locked state, and a signed-out visitor still gets the unauth state
 *   E3 GlobalMacroContext gate: plan loading => send only if planWasPro(); resolved => everything but 'not_entitled' (the server answers an 'unknown' plan itself); once per user and language
 *   E4 lib/lastKnownPlan.ts for real against a stand-in localStorage: unset / '0' => false, '1' => true, storage that throws => false and no crash; rememberPlan writes '1' or '0' and swallows a blocked store
 *   E5 both cards REMEMBER the plan only once it is resolved (signed in, auth and plan loaded, status not 'unknown'), so a transient 'unknown' never turns the hint off
 *   Proven red by planting 10 defects in the REAL sources (old send-for-everyone rule, unknown allowed, hint ignored, macro gate flipped, deps dropped, once-flag dropped, remember-on-unknown, unset reads as Pro, blocked store throws): E1, E3, E4 or E5 failed each time (QA, 2026-12-20)
 * The REAL gate lines are cut out of components/DryPowder.tsx and components/GlobalMacroContext.tsx and run. NOT covered (browser cell after deploy): the measured time to figures (L103 re-measure), and a Free account's network log on the deployed page. */
const strip = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const src = strip('../components/DryPowder.tsx');
const macroSrc = strip('../components/GlobalMacroContext.tsx');
/* RE-ANCHORED 25 Dec (#3615, row 86): the card reads once PER LANGUAGE now (startedForRef.current === locale), so a language change reads again. The gate is cut from the source as before; for the single-language cells below the flag stands for "started for this language". */
const gateOf = (code: string) => { const m = /(if \(authLoading\) return;\s*if \([^\n]*\) return;\s*if \(startedForRef\.current === locale\) return;)\s*startedForRef\.current = locale;/.exec(code); assert.ok(m, 'CONTROL: the effect gate was not found'); return m![1]; };
const build = (code: string) => { const gate = gateOf(code); const f = new Function('authLoading', 'entitlementsLoading', 'entitlementStatus', 'startedRef', 'planWasPro', `const locale = 'en'; const startedForRef = { get current() { return startedRef.current ? 'en' : null; }, set current(v) { startedRef.current = v === 'en'; } }; ${gate} startedForRef.current = locale; return 'fetch';`) as (a: boolean, e: boolean, s: string, r: { current: boolean }, w: () => boolean) => string | undefined; return f; };
/* ONE READ PER LANGUAGE: the same gate with the language as a parameter: a second language reads again, the same language does not */
const buildByLocale = (code: string) => new Function('authLoading', 'entitlementsLoading', 'entitlementStatus', 'startedForRef', 'planWasPro', 'locale', `${gateOf(code)} startedForRef.current = locale; return 'fetch';`) as (a: boolean, e: boolean, s: string, r: { current: string | null }, w: () => boolean, l: string) => string | undefined;
const decide = build(src);
/* the rule, written from the PR text and not from the code */
const ruled = (authLoading: boolean, entitlementsLoading: boolean, status: string, started: boolean, wasPro: boolean): 'fetch' | undefined => (authLoading ? undefined : (entitlementsLoading ? !wasPro : status !== 'entitled') ? undefined : started ? undefined : 'fetch');

test('E1. the read goes out before the plan is known only for a browser that last saw Pro; resolved: only a confirmed Pro plan; never while auth loads, never twice', () => {
  let rows = 0;
  for (const authLoading of [true, false]) for (const entitlementsLoading of [true, false]) for (const status of ['entitled', 'not_entitled', 'unknown']) for (const started of [false, true]) for (const wasPro of [false, true]) {
    const ref = { current: started }; const got = decide(authLoading, entitlementsLoading, status, ref, () => wasPro); rows++;
    assert.equal(got, ruled(authLoading, entitlementsLoading, status, started, wasPro), JSON.stringify({ authLoading, entitlementsLoading, status, started, wasPro }));
    if (got === 'fetch') assert.equal(ref.current, true, 'the once-per-mount flag must be set when the read is sent'); else assert.equal(ref.current, started, 'a skipped run must not set the flag (a later plan answer can still start the read)');
  }
  assert.equal(rows, 48);
  assert.equal(decide(false, true, 'not_entitled', { current: false }, () => true), 'fetch', 'THE POINT FOR PRO: plan still loading and this browser last saw Pro => the read is already sent');
  assert.equal(decide(false, true, 'not_entitled', { current: false }, () => false), undefined, 'THE POINT FOR FREE: plan still loading and this browser did not last see Pro => nothing is sent (no 403)');
  assert.equal(decide(true, true, 'entitled', { current: false }, () => true), undefined, 'auth still loading => never');
  /* sequences as the page lives them */
  const run = (wasPro: boolean, steps: ReadonlyArray<readonly [boolean, boolean, string]>) => { const ref = { current: false }; return steps.map(([a, e, st]) => decide(a, e, st, ref, () => wasPro)); };
  assert.deepEqual(run(true, [[true, true, 'not_entitled'], [false, true, 'not_entitled'], [false, false, 'entitled'], [false, false, 'entitled']]), [undefined, 'fetch', undefined, undefined], 'a Pro browser: one read, sent before the plan resolved, none after');
  assert.deepEqual(run(false, [[true, true, 'not_entitled'], [false, true, 'not_entitled'], [false, false, 'entitled']]), [undefined, undefined, 'fetch'], 'a first-time Pro visit waits for the plan, then sends once');
  assert.deepEqual(run(false, [[true, true, 'not_entitled'], [false, true, 'not_entitled'], [false, false, 'not_entitled']]), [undefined, undefined, undefined], 'a Free visit sends nothing at all');
  assert.deepEqual(run(true, [[false, true, 'not_entitled'], [false, false, 'not_entitled']]), ['fetch', undefined], 'a stale Pro hint on a now-Free account: one read is sent, the server answers 403 PRO_REQUIRED (E2: locked card) and the hint is rewritten by E5');
  assert.deepEqual(run(false, [[false, false, 'not_entitled'], [false, false, 'unknown']]), [undefined, undefined], 'a signed-out or unknown plan never sends');
});
test('E1b. one read per language: the same language never reads twice, a changed language reads again (row 86)', () => {
  const g = buildByLocale(src); const ref = { current: null as string | null };
  assert.deepEqual(['en', 'en', 'ko', 'ko', 'en'].map((l) => g(false, false, 'entitled', ref, () => true, l)), ['fetch', undefined, 'fetch', undefined, 'fetch']);
  /* a Free or signed-out visitor: nothing in any language (plan resolved and not entitled, unknown, auth loading; plan loading with no Pro hint) */
  for (const [auth, loading, status, wasPro] of [[false, false, 'not_entitled', false], [false, false, 'unknown', false], [true, false, 'not_entitled', false], [false, true, 'not_entitled', false]] as const) {
    const r2 = { current: null as string | null };
    assert.deepEqual(['en', 'ko', 'zh', 'ru'].map((l) => g(auth, loading, status, r2, () => wasPro, l)), [undefined, undefined, undefined, undefined], `a visitor without a confirmed Pro plan sent a read (${JSON.stringify({ auth, loading, status, wasPro })})`);
    assert.equal(r2.current, null, 'a skipped run must not mark any language as started');
  }
});
test('E2. a 403 PRO_REQUIRED answer is the locked state and a missing token is the unauth state without a read', () => {
  assert.match(src, /if \(res\.status === 403 && json\.error === 'PRO_REQUIRED'\) \{ setState\('locked'\); return; \}/, 'the 403 no longer becomes the locked card (a Free visitor whose plan was still loading would see a failure or nothing)');
  assert.match(src, /if \(!token\) \{ setState\('unauth'\); return; \}/, 'a visitor with no token must be unauth, not an error');
  const tokenAt = src.indexOf("if (!token) { setState('unauth'); return; }"), fetchAt = src.indexOf("fetch('/api/dry-powder?part=numbers'"); assert.ok(tokenAt > 0 && fetchAt > tokenAt, 'the unauth return must come BEFORE the first request');
});

test('E3. the Macro card: plan loading => only if this browser last saw Pro; plan resolved => everything but not_entitled; one start per user and language', () => {
  const m = /if \(entitlementsLoading \? !planWasPro\(\) : entitlementStatus === 'not_entitled'\) return;\s*const startKey = `\$\{user\.id\}\|\$\{locale\}`;\s*if \(startedForRef\.current === startKey\) return;\s*startedForRef\.current = startKey;/.exec(macroSrc);
  assert.ok(m, 'CONTROL: the macro gate (plan hint, start key, once flag) was not found as written');
  assert.match(macroSrc, /if \(authLoading \|\| !user\) return;\s*if \(entitlementsLoading \? !planWasPro\(\)/, 'the auth and signed-out returns must come BEFORE the plan gate');
  const macro = new Function('entitlementsLoading', 'entitlementStatus', 'planWasPro', 'startedForRef', 'user', 'locale', `${m![0]} return 'fetch';`) as (e: boolean, s: string, w: () => boolean, r: { current: string | null }, u: { id: string }, l: string) => string | undefined;
  let rows = 0;
  for (const loading of [true, false]) for (const status of ['entitled', 'not_entitled', 'unknown']) for (const wasPro of [false, true]) {
    const ref = { current: null as string | null }; const got = macro(loading, status, () => wasPro, ref, { id: 'u1' }, 'en'); rows++;
    const want = (loading ? !wasPro : status === 'not_entitled') ? undefined : 'fetch';
    assert.equal(got, want, JSON.stringify({ loading, status, wasPro }));
    assert.equal(ref.current, want ? 'u1|en' : null, 'the start key is set only when the read is sent');
  }
  assert.equal(rows, 12);
  const ref = { current: null as string | null };
  assert.deepEqual([macro(false, 'entitled', () => false, ref, { id: 'u1' }, 'en'), macro(false, 'entitled', () => false, ref, { id: 'u1' }, 'en'), macro(false, 'entitled', () => false, ref, { id: 'u1' }, 'ko'), macro(false, 'entitled', () => false, ref, { id: 'u2' }, 'ko')], ['fetch', undefined, 'fetch', 'fetch'], 'once per user and language: a language or account change reads again');
  assert.match(macroSrc, /\}, \[authLoading, user, entitlementsLoading, entitlementStatus, fetchData\]\);/, 'the effect must depend on the plan state, or the hint-less visit never starts after the plan resolves');
});

test('E4. lib/lastKnownPlan.ts against a stand-in localStorage', () => {
  const g = globalThis as unknown as { localStorage?: unknown };
  const prev = g.localStorage;
  try {
    const store = new Map<string, string>();
    g.localStorage = { getItem: (k: string) => (store.has(k) ? store.get(k)! : null), setItem: (k: string, v: string) => { store.set(k, v); } };
    assert.equal(planWasPro(), false, 'nothing stored: a first-time browser is not assumed Pro');
    rememberPlan(true); assert.equal(store.get('lhq:plan-was-pro'), '1'); assert.equal(planWasPro(), true);
    rememberPlan(false); assert.equal(store.get('lhq:plan-was-pro'), '0'); assert.equal(planWasPro(), false);
    store.set('lhq:plan-was-pro', 'yes'); assert.equal(planWasPro(), false, 'only the exact "1" counts');
    g.localStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    assert.equal(planWasPro(), false, 'a blocked store reads as not-Pro'); assert.doesNotThrow(() => rememberPlan(true), 'a blocked store must not crash the card');
    delete g.localStorage; assert.equal(planWasPro(), false, 'no localStorage at all (server render) reads as not-Pro'); assert.doesNotThrow(() => rememberPlan(true));
  } finally { if (prev === undefined) delete g.localStorage; else g.localStorage = prev; }
});

test('E5. both cards remember the plan only once it is resolved', () => {
  const rule = /if \(user && !authLoading && !entitlementsLoading && entitlementStatus !== 'unknown'\) rememberPlan\(entitlementStatus === 'entitled'\);/;
  assert.match(src, rule, 'DryPowder: the remember effect changed'); assert.match(macroSrc, rule, 'GlobalMacroContext: the remember effect changed');
  const remember = new Function('user', 'authLoading', 'entitlementsLoading', 'entitlementStatus', 'rememberPlan', `${rule.exec(src)![0]}`) as (u: unknown, a: boolean, e: boolean, s: string, r: (b: boolean) => void) => void;
  const calls: boolean[] = []; const rec = (b: boolean) => { calls.push(b); };
  remember(null, false, false, 'entitled', rec); remember({ id: 'u' }, true, false, 'entitled', rec); remember({ id: 'u' }, false, true, 'entitled', rec); remember({ id: 'u' }, false, false, 'unknown', rec);
  assert.deepEqual(calls, [], 'signed out, auth loading, plan loading or an unknown plan must not rewrite the hint');
  remember({ id: 'u' }, false, false, 'entitled', rec); remember({ id: 'u' }, false, false, 'not_entitled', rec);
  assert.deepEqual(calls, [true, false]);
});
