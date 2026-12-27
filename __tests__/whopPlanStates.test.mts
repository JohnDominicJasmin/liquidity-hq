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
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const PAGE = noComments(UPGRADE.replace(/\r\n/g, '\n'));
const OFFER = noComments(readFileSync(path.join(ROOT, 'components', 'UpgradeOffer.tsx'), 'utf8').replace(/\r\n/g, '\n'));
const TABLE = noComments(readFileSync(path.join(ROOT, 'components', 'PlanCompareTable.tsx'), 'utf8').replace(/\r\n/g, '\n'));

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

test('W1. /upgrade has two states, decided by the SERVER\'s answer: the offer, and nothing-for-sale only after an answer that offered no plan (never while loading or failed)', () => {
  /* #3654: the page no longer branches on three public link flags. Written from the rule: a price read that is still loading or has failed must never say "launching soon". */
  assert.equal(/CHECKOUT_CONFIGURED|CHECKOUT_ANNUAL_CONFIGURED|CHECKOUT_FORTNIGHTLY_CONFIGURED/.test(PAGE), false, 'the page branches on a public link flag again');
  const soon = PAGE.indexOf("quote.status === 'ready' && !quote.monthly && !quote.annual ?");
  const offer = PAGE.indexOf('<UpgradeOffer');
  assert.ok(soon > 0 && offer > soon, 'the nothing-for-sale branch is not "answered, and offered neither plan", or the offer is not the other branch');
  assert.match(OFFER, /quote\.status === 'failed' && \(/, 'a failed price read has no line of its own');
  assert.match(OFFER, /aria-busy=\{quote\.status === 'loading'\}/, 'the plan rows do not say they are loading');
});

test('W2. no plan is sold every two weeks: nothing on the page, the offer or the table, and the checkout answer is monthly or yearly only', async () => {
  for (const [name, src] of [['the page', PAGE], ['the offer', OFFER], ['the table', TABLE]] as const) {
    assert.equal(/fortnight|two-week|two weeks|biweekly|bi-weekly/i.test(src), false, `a two-week plan is on ${name}`);
  }
  const { parseBillingPeriod } = await import('../lib/checkoutPlan.ts');
  for (const ok of ['monthly', 'annual']) assert.equal(parseBillingPeriod(ok), ok, ok);
  for (const bad of ['fortnightly', 'weekly', 'ANNUAL', ' annual', 'annual ', '', null, undefined]) assert.equal(parseBillingPeriod(bad as never), null, JSON.stringify(bad));
});

test('W3. no old price on the page: every amount goes through usd(), and the owner\'s prices live in lib/pricing only (founding 19 / 190, standard 29 / 290, the first 50)', async () => {
  for (const [name, src] of [['the page', PAGE], ['the offer', OFFER], ['the table', TABLE]] as const) {
    assert.equal(/\$\s?\d/.test(src), false, `a typed dollar amount is in ${name}`);
    assert.equal(/'(250|490|49|25|20)'|\$\{'250'\}/.test(src), false, `an old price literal is in ${name}`);
  }
  const { PRICES, FOUNDING_SEATS } = await import('../lib/pricing.ts');
  assert.deepEqual(PRICES, { founding: { monthly: 19, annual: 190 }, standard: { monthly: 29, annual: 290 } }, 'the approved prices changed');
  assert.equal(FOUNDING_SEATS, 50, 'the number of founding places changed');
});

