/* The three plan links, per host state (was checkoutAnnualStates + checkoutFortnightlyStates, on the removed Lemon Squeezy readers). A plan that resolves to another plan's
 * link charges the wrong amount and looks like it worked; a plan reported as set with no link is a button to nowhere. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { whopCheckoutBase, isWhopCheckoutConfigured, isWhopCheckoutConfiguredAnnual, isWhopCheckoutConfiguredFortnightly, type CheckoutPlan } from '../lib/checkout.ts';
import { configuredFlags } from '../lib/configured.ts';
import { appPath } from './_appPath.mts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECKOUT = readFileSync(path.join(ROOT, 'lib', 'checkout.ts'), 'utf8');
const UPGRADE = readFileSync(path.join(ROOT, appPath('app', 'upgrade', 'page.tsx')), 'utf8');

const PLANS: CheckoutPlan[] = ['monthly', 'annual', 'fortnightly'];
const VAR: Record<CheckoutPlan, string> = { monthly: 'NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY', annual: 'NEXT_PUBLIC_WHOP_CHECKOUT_ANNUAL', fortnightly: 'NEXT_PUBLIC_WHOP_CHECKOUT_FORTNIGHTLY' };
const LINK: Record<CheckoutPlan, string> = { monthly: 'https://whop.example.test/checkout/plan_m', annual: 'https://whop.example.test/checkout/plan_a', fortnightly: 'https://whop.example.test/checkout/plan_f' };
const set = { monthly: isWhopCheckoutConfigured, annual: isWhopCheckoutConfiguredAnnual, fortnightly: isWhopCheckoutConfiguredFortnightly };
const env = (v: Partial<Record<CheckoutPlan, string>>): Record<string, string | undefined> => Object.fromEntries(PLANS.map((p) => [VAR[p], v[p]]));

test('all three set: each plan reads its own link', () => {
  for (const p of PLANS) { assert.equal(set[p](env(LINK)), true, p); assert.equal(whopCheckoutBase(p, env(LINK)), LINK[p], p); }
});

test('a plan with no link is not set, and is never filled from another plan', () => {
  for (const missing of PLANS) {
    const e = env({ ...LINK, [missing]: undefined });
    assert.equal(set[missing](e), false, missing);
    assert.equal(whopCheckoutBase(missing, e), null, `${missing} was filled from another plan`);
  }
});

test('only an https link counts: #, empty, blank, http, a script address and junk are all unset', () => {
  for (const p of PLANS) for (const v of ['#', '', '   ', 'http://whop.example.test/x', 'javascript:alert(1)', 'not a url']) {
    assert.equal(whopCheckoutBase(p, env({ ...LINK, [p]: v })), null, `${p} ${JSON.stringify(v)}`);
    assert.equal(set[p](env({ ...LINK, [p]: v })), false, `${p} ${JSON.stringify(v)}`);
  }
});

test('the values are read as literals at module scope, so the browser bundle gets them (#243)', () => {
  for (const [constant, name] of [['INLINED_WHOP_MONTHLY', VAR.monthly], ['INLINED_WHOP_ANNUAL', VAR.annual], ['INLINED_WHOP_FORTNIGHTLY', VAR.fortnightly]]) {
    assert.ok(CHECKOUT.includes(`const ${constant} = process.env.${name};`), `${name} is not read as a literal`);
  }
  assert.equal(/env: Record<string, string \| undefined> = process\.env/.test(CHECKOUT), false, 'a `= process.env` default parameter is back');
});

test('/api/version reports each plan as a yes or no from the same read, and never the link', () => {
  const flags = configuredFlags(env({ monthly: LINK.monthly, annual: '#' })) as Record<string, unknown>;
  assert.equal(flags.whopCheckout, true); assert.equal(flags.whopCheckoutAnnual, false); assert.equal(flags.whopCheckoutFortnightly, false);
  assert.equal(JSON.stringify(configuredFlags(env(LINK))).includes('whop.example.test'), false, 'a link value reached /api/version');
});

test('/upgrade branches on both flags, in the order that makes state 2 safe', () => {
  /* Source-asserted because the states are a render, and the ORDER is the part
     that matters: `both ? … : monthly ? … : coming-soon`. Testing `monthly`
     first would show the monthly-only layout even when annual is configured. */
  assert.match(UPGRADE, /CHECKOUT_CONFIGURED && CHECKOUT_ANNUAL_CONFIGURED \?/);
  assert.match(UPGRADE, /\) : CHECKOUT_CONFIGURED \?/);
  const both = UPGRADE.indexOf('CHECKOUT_CONFIGURED && CHECKOUT_ANNUAL_CONFIGURED');
  const monthlyOnly = UPGRADE.indexOf(') : CHECKOUT_CONFIGURED ?');
  assert.ok(both > 0 && monthlyOnly > both,
    'the monthly-only branch is tested before the both branch - annual would never render');
});

test('/upgrade: the two-weekly button is ADDITIVE - only inside a monthly-anchored state, and the annual branching order is untouched', () => {
  /* Source-asserted, like the annual test, because the states are a render. */
  assert.match(UPGRADE, /const CHECKOUT_FORTNIGHTLY_CONFIGURED = isWhopCheckoutConfiguredFortnightly\(\);/);
  assert.match(UPGRADE, /const fortnightlyButton = CHECKOUT_FORTNIGHTLY_CONFIGURED && \(/, 'the button must be gated on its own flag');
  assert.match(UPGRADE, /data-testid="checkout-cta-fortnightly"/);

  // The annual test's pinned order still holds: both -> monthly-only -> coming-soon.
  const both = UPGRADE.indexOf('CHECKOUT_CONFIGURED && CHECKOUT_ANNUAL_CONFIGURED ?');
  const monthlyOnly = UPGRADE.indexOf(') : CHECKOUT_CONFIGURED ?');
  assert.ok(both > 0 && monthlyOnly > both, 'the branching order the annual test pins has moved');

  // The button is placed inside the "both" and "monthly only" branches, and NOT after the monthly-only branch closes (the coming-soon block).
  const uses = [...UPGRADE.matchAll(/\{fortnightlyButton\}/g)].map(m => m.index!);
  assert.equal(uses.length, 2, `expected the button in exactly the two anchored states, found ${uses.length} placements`);
  assert.ok(uses[0] > both && uses[0] < monthlyOnly, 'first placement is not inside the "both" branch');
  const comingSoon = UPGRADE.indexOf('coming', monthlyOnly);
  assert.ok(uses[1] > monthlyOnly && (comingSoon === -1 || uses[1] < comingSoon), 'second placement is not inside the monthly-only branch');
  // No third, unanchored render path: the flag never decides a branch on its own.
  assert.equal(/CHECKOUT_FORTNIGHTLY_CONFIGURED \?/.test(UPGRADE), false, 'the two-weekly flag opens its own branch - a two-weekly link without a monthly one would render a lone button');
});

test('the page renders no "$25" any more, and every price literal became a label', () => {
  // Comments stripped: a historical note may still say "$25"; what a visitor sees may not.
  const code = UPGRADE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/\$25\b/.test(code), false, 'a $25 literal survives in /upgrade\'s rendered code');
  assert.equal(/\$\{'250'\}|\$250\b/.test(code), false, 'the $250 annual literal survives on /upgrade');
  for (const key of ['UPGRADE_PRICE_MONTHLY', 'UPGRADE_PRICE_ANNUAL', 'UPGRADE_PRICE_FORTNIGHTLY', 'UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA', 'UPGRADE_PRICE_SUFFIX_FORTNIGHTLY']) {
    assert.ok(UPGRADE.includes(`t('${key}')`), `${key} is not rendered through t()`);
  }
});
