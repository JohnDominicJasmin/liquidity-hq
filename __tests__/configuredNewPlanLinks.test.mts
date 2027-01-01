/* QA, open check 3 (#1630, c8065142743): the four new plan links are checked by `configured` (lib/configured.ts configuredFlags, lib/checkoutPlan.ts newPlanLinkMatches). The REAL functions run on a made-up environment (no real id, no real link).
 *   F0 all four links and ids set and matching: whopPlanMatchesLinkFoundingMonthly / FoundingAnnual / StandardMonthly / StandardAnnual are all true
 *   F1 one link removed (unset, blank, spaces): only its flag turns false, the other three stay true
 *   F2 one plan id removed (WHOP_PLAN_ID_*): only that plan's flag turns false
 *   F3 a link that names ANOTHER plan's id (the founding monthly link carries the founding annual plan's id): that flag is false, the plan it wrongly names keeps its own true
 *   F4 a link that is not a Whop plan link (http, no plan_ part, not a URL): false
 *   F5 the sandbox host is read the same way; the flags are plain booleans and carry no id
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { configuredFlags } from '../lib/configured.ts';

const ID = { FOUNDING_MONTHLY: 'plan_FoundM1', FOUNDING_ANNUAL: 'plan_FoundA1', STANDARD_MONTHLY: 'plan_StdM1', STANDARD_ANNUAL: 'plan_StdA1' } as const;
type K = keyof typeof ID;
const KEYS = Object.keys(ID) as K[];
const FLAG: Record<K, string> = { FOUNDING_MONTHLY: 'whopPlanMatchesLinkFoundingMonthly', FOUNDING_ANNUAL: 'whopPlanMatchesLinkFoundingAnnual', STANDARD_MONTHLY: 'whopPlanMatchesLinkStandardMonthly', STANDARD_ANNUAL: 'whopPlanMatchesLinkStandardAnnual' };
const base = (): Record<string, string | undefined> => {
  const env: Record<string, string | undefined> = {};
  for (const k of KEYS) { env[`WHOP_CHECKOUT_${k}`] = `https://whop.com/checkout/${ID[k]}/`; env[`WHOP_PLAN_ID_${k}`] = ID[k]; }
  return env;
};
const flagsOf = (env: Record<string, string | undefined>) => { const f = configuredFlags(env); return Object.fromEntries(KEYS.map((k) => [k, f[FLAG[k]]])) as Record<K, boolean>; };

test('F0. all four set and matching: all four true', () => {
  assert.deepEqual(flagsOf(base()), { FOUNDING_MONTHLY: true, FOUNDING_ANNUAL: true, STANDARD_MONTHLY: true, STANDARD_ANNUAL: true });
});

test('F1. one link removed: only its flag is false', () => {
  for (const k of KEYS) for (const gone of [undefined, '', '   ']) {
    const env = base(); env[`WHOP_CHECKOUT_${k}`] = gone;
    const f = flagsOf(env); for (const o of KEYS) assert.equal(f[o], o !== k, `link ${k} = ${JSON.stringify(gone)}: flag ${o} is ${f[o]}`);
  }
});

test('F2. one plan id removed: only that plan\'s flag is false', () => {
  for (const k of KEYS) {
    const env = base(); delete env[`WHOP_PLAN_ID_${k}`];
    const f = flagsOf(env); for (const o of KEYS) assert.equal(f[o], o !== k, `id ${k} removed: flag ${o} is ${f[o]}`);
  }
});

test('F3. a link that names another plan\'s id: its flag is false, the other plan keeps its own', () => {
  const env = base(); env.WHOP_CHECKOUT_FOUNDING_MONTHLY = `https://whop.com/checkout/${ID.FOUNDING_ANNUAL}/`;
  assert.deepEqual(flagsOf(env), { FOUNDING_MONTHLY: false, FOUNDING_ANNUAL: true, STANDARD_MONTHLY: true, STANDARD_ANNUAL: true });
  const env2 = base(); env2.WHOP_CHECKOUT_STANDARD_ANNUAL = `https://whop.com/checkout/${ID.STANDARD_MONTHLY}/`;
  assert.deepEqual(flagsOf(env2), { FOUNDING_MONTHLY: true, FOUNDING_ANNUAL: true, STANDARD_MONTHLY: true, STANDARD_ANNUAL: false });
  const env3 = base(); env3.WHOP_CHECKOUT_STANDARD_MONTHLY = 'https://whop.com/checkout/plan_SomethingElse/';   /* an id the unlock table does not know */
  assert.equal(flagsOf(env3).STANDARD_MONTHLY, false);
});

test('F4. not a Whop plan link: false', () => {
  for (const bad of [`http://whop.com/checkout/${ID.STANDARD_MONTHLY}/`, 'https://whop.com/checkout/', 'not a url', `whop.com/checkout/${ID.STANDARD_MONTHLY}`]) {
    const env = base(); env.WHOP_CHECKOUT_STANDARD_MONTHLY = bad;
    assert.equal(flagsOf(env).STANDARD_MONTHLY, false, `${bad} counted as a matching link`);
    assert.equal(flagsOf(env).STANDARD_ANNUAL, true, 'another plan changed');
  }
});

test('F5. the sandbox host reads the same; the flags are plain booleans and carry no id', () => {
  const env = base(); env.WHOP_CHECKOUT_FOUNDING_ANNUAL = `https://sandbox.whop.com/checkout/${ID.FOUNDING_ANNUAL}/`;
  assert.equal(flagsOf(env).FOUNDING_ANNUAL, true);
  const all = configuredFlags(base());
  for (const v of Object.values(all)) assert.equal(typeof v, 'boolean');
  assert.doesNotMatch(JSON.stringify(all), /plan_/, 'a plan id leaked into the flags');
});
