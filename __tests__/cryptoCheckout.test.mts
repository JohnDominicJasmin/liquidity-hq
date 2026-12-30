/* The payment panel on /upgrade (#861, then Whop only since #1567). The page is a React component and this repo has no DOM test library, so it is asserted from its source
 * (comments stripped). That proves how it is written, not that it renders. The checkout link readers are tested in whopPlanStates.test.mts and whopEmbedCheckout.test.mts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LABEL_KEYS } from '../lib/labelKeys.ts';
import { appPath } from './_appPath.mts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const UPGRADE = stripComments(read(appPath('app/upgrade/page.tsx')));
const OFFER = stripComments(read('components/UpgradeOffer.tsx'));   /* #3654: the top of the page, with the plan rows and the one buy button */
const labelDefaults = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

/* ══ /upgrade: source-asserted ══ */

test('U1. /upgrade sells only what the SERVER offers (#3654): the plan to open comes from askCheckoutPlan, the link from hostedCheckoutUrlFor, and the page reads no checkout link or payment switch of its own', () => {
  /* Written from the rule: the four new plans' links are server-only settings, so the page has nothing to read; it asks the server which plan opens. */
  assert.match(UPGRADE, /import \{[^}]*\baskCheckoutPlan\b[^}]*\} from '@\/lib\/checkout';/, 'the page no longer asks the server which plan opens');
  assert.match(UPGRADE, /import \{[^}]*\bhostedCheckoutUrlFor\b[^}]*\} from '@\/lib\/checkout';/, 'the hosted link no longer comes from the server\'s choice');
  for (const gone of ['isProBuyable', 'isWhopCheckoutConfigured', 'getWhopCheckoutUrl', 'getWhopEmbed', 'CHECKOUT_CONFIGURED', 'CHECKOUT_ANNUAL_CONFIGURED', 'process.env', 'NEXT_PUBLIC_']) {
    assert.equal(UPGRADE.includes(gone), false, `/upgrade reads ${gone} itself again: a link or a switch the server must own`);
  }
  assert.equal(/\bgetCheckoutUrl(Annual|Fortnightly)?\b|\bisCheckoutConfigured(Annual|Fortnightly)?\b/.test(UPGRADE), false, '/upgrade still references a Lemon Squeezy checkout function');
});

test('U2. step 1 - a plan button only CHOOSES: signed out it goes to sign-up and stops, signed in it sets the plan, and it never navigates to a payment page', () => {
  const at = UPGRADE.indexOf('function choosePlan(');
  assert.ok(at >= 0, 'choosePlan not found - re-derive this test');
  const body = UPGRADE.slice(at, UPGRADE.indexOf('\n  }', at));
  /* RE-ANCHORED for #3224: the signed-out line goes through the sign-in wall helper and carries the plan (?plan=, allow-listed on the way back). */
  assert.ok(body.includes("if (!user) { router.push(signInWallHref(`/upgrade?plan=${plan}`, '/upgrade')); return; }"), 'the signed-out guard changed or no longer returns before choosing');
  assert.ok(body.indexOf('return;') < body.indexOf('setSelectedPlan(plan)'), 'the plan is set before the signed-out return - a signed-out visitor would reach the payment step with no account to credit');
  assert.equal(/window\.location|getWhopCheckoutUrl/.test(body), false, 'choosePlan navigates or reads a link - step 1 must not leave the page');
});

test('U3. the ONE button chooses the PICKED period, a row only picks it, and no plan is sold every two weeks', () => {
  assert.match(UPGRADE, /async function choosePlan\(plan: BillingPeriod\)/, 'choosePlan takes something other than a billing period (monthly or annual)');
  assert.match(UPGRADE, /onBuy=\{\(\) => \{ void choosePlan\(period\); \}\}/, 'the button no longer chooses the PICKED period');
  assert.match(OFFER, /onChange=\{\(\) => onPeriod\(r\.p\)\}/, 'a row no longer just reports its pick');
  assert.equal(/fortnight|two-week|two weeks|handleCheckout/i.test(UPGRADE + OFFER), false, 'a two-week plan or a per-plan handler is back on the page');
});

test('U4. step 2 - the only navigation to a payment page is payWithWhop, to the link of the plan the SERVER chose, with the account email filled and locked (#1606); and a price that differs from the button opens nothing (N1)', () => {
  assert.match(UPGRADE, /const whopUrl = choice && selectedPlan \? hostedCheckoutUrlFor\(choice, accountEmail\) : null;/, 'the link is no longer built from the server\'s choice with the account email');
  const navigations = [...UPGRADE.matchAll(/window\.location(?:\.href)?\s*=\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.deepEqual(navigations, ['whopUrl'], `expected exactly one navigation, to whopUrl; found: ${navigations.join(' | ') || '(none)'}`);
  const at = UPGRADE.indexOf('function payWithWhop(');
  const body = UPGRADE.slice(at, UPGRADE.indexOf('\n  }', at));
  assert.match(body, /if \(!selectedPlan \|\| !whopUrl\) return;/, 'payWithWhop no longer refuses when there is no plan or no link');
  assert.ok(body.indexOf('return;') < body.indexOf('window.location.href = whopUrl'), 'the guard comes after the navigation');
  /* N1: the page cannot say one price and open another. When the server's answer is not the price on the button, NOTHING is chosen or opened: the quote is asked for again and the new price is said. */
  const c = UPGRADE.slice(UPGRADE.indexOf('async function choosePlan('), UPGRADE.indexOf('try { sessionStorage.setItem(PICKED_PLAN_KEY'));
  const mismatch = c.indexOf('if (j.usd !== quote[plan]?.usd) {');
  assert.ok(mismatch > 0, 'the check "the server\'s price is the button\'s price" is gone');
  const branch = c.slice(mismatch, c.indexOf('answer = {', mismatch));
  assert.match(branch, /quote\.reload\(\);[\s\S]*setOfferAlert\(t\('UPGRADE_OFFER_PRICE_CHANGED'[\s\S]*return;/, 'a different price no longer reloads the quote, says the new price and stops');
  for (const later of ['setChoice(answer)', 'setSelectedPlan(plan)', 'setPanelOpen(true)']) assert.ok(c.indexOf(later) > mismatch + branch.length - 1, `${later} happens before the price check`);
});

test('U5. the method panel: shows for the picked plan, offers Whop only when that plan has a link, and offers no card button (Polar is not live)', () => {
  /* RE-ANCHORED 2026-12-25 (#3590 V2): the panel shows for a picked plan WHILE it is open (`selectedPlan && panelOpen`), so Back can close only the panel and leave the plan picked */
  const at = UPGRADE.indexOf('const methodPanel = selectedPlan && panelOpen && (');
  assert.ok(at >= 0, 'the panel is no longer gated on a selected plan that is open');
  const panel = UPGRADE.slice(at, UPGRADE.indexOf('\n  );', at));
  assert.match(panel, /data-testid="checkout-method-panel"\s+data-plan=\{selectedPlan\}/);
  assert.match(panel, /\{whopUrl && \(\s*<button\s+data-testid="checkout-method-whop"\s+onClick=\{payWithWhop\}/, 'the Whop button is not gated on the link, or no longer calls payWithWhop');
  /* Two buttons since the close X (#861, owner 2026-09-30). The X is not a payment
     method, so it is set aside by its test id and the PAYMENT buttons are counted. */
  const buttons = [...panel.matchAll(/<button\b[\s\S]*?>/g)].map((m) => m[0]);
  const close = buttons.filter((b) => /data-testid="checkout-method-close"/.test(b));
  assert.equal(close.length, 1, 'the panel has no close button, or more than one');
  /* Z5 (#3768): the Try again button after a failed checkout file is not a payment method either; set aside by its test id, and it must not pay */
  const retry = buttons.filter((b) => /data-testid="checkout-method-whop-embed-retry"/.test(b));
  assert.equal(retry.length, 1, 'the panel has no Try again for a failed checkout file, or more than one'); assert.equal(/payWithWhop/.test(retry[0]), false, 'Try again pays');
  const payment = buttons.filter((b) => !/data-testid="checkout-method-close"/.test(b) && !/data-testid="checkout-method-whop-embed-retry"/.test(b));
  assert.equal(payment.length, 1, `the panel has ${payment.length} payment buttons - a payment method was added; it needs its own link, its own gate and its own tests`);
  assert.equal(/checkout-method-card/.test(UPGRADE), false, 'a card option is on the page before Polar is live');
});

test('U5b. the close X: closes the panel, is disabled while redirecting, is labelled, and never pays', () => {
  const at = UPGRADE.indexOf('data-testid="checkout-method-close"');
  assert.ok(at >= 0, 'the close button is gone');
  const tag = UPGRADE.slice(UPGRADE.lastIndexOf('<button', at), UPGRADE.indexOf('>', UPGRADE.indexOf('style=', at)) + 1);
  assert.match(tag, /type="button"/, 'the X is not type="button"');
  assert.match(tag, /onClick=\{closePanel\}/, 'the X does not call closePanel');
  assert.match(tag, /disabled=\{isRedirecting\}/, 'the X stays clickable while the payment page is loading');
  assert.match(tag, /aria-label=\{t\('UPGRADE_METHOD_PANEL_CLOSE_ARIA'\)\}/, 'the X has no accessible name from the label system');
  assert.equal(/payWithWhop|window\.location/.test(tag), false, 'the X can start a payment');
  assert.match(tag, /width: 44, height: 44/, 'the X hit area shrank below 44x44 (RE-ANCHORED for #3095: the tap target is 44, was 32)');
});

test('U5c. closePanel clears the plan and returns focus to the button that opened it; the opener is recorded when a plan is chosen', () => {
  const at = UPGRADE.indexOf('const closePanel = useCallback(() => {');
  assert.ok(at >= 0, 'closePanel is no longer a useCallback - re-derive this test');
  const body = UPGRADE.slice(at, UPGRADE.indexOf('}, []);', at));
  /* RE-ANCHORED 2026-12-25 (#3590 V2, N1): closing hides the panel and KEEPS the pick (Back closes only the checkout, Yearly stays picked), and does nothing while the payment page is loading */
  assert.match(body, /setPanelOpen\(false\);/, 'closing does not hide the panel'); assert.equal(/setSelectedPlan\(/.test(body), false, 'closing clears the chosen plan: the pick is lost on Back');
  assert.match(body, /if \(redirectingRef\.current\) return;/, 'closing works while the payment page is loading');
  assert.match(body, /if \(opener\?\.isConnected\) opener\.focus\(\);/, 'closing does not return focus to the opener (or focuses a detached node)');
  const choose = UPGRADE.slice(UPGRADE.indexOf('function choosePlan('), UPGRADE.indexOf('setSelectedPlan(plan);')); assert.match(UPGRADE.slice(UPGRADE.indexOf('setSelectedPlan(plan);'), UPGRADE.indexOf('setSelectedPlan(plan);') + 80), /setPanelOpen\(true\);/, 'choosing a plan does not open the panel');
  assert.match(choose, /panelOpener\.current = document\.activeElement;/, 'choosing a plan no longer records which button opened the panel');
  assert.ok(choose.indexOf("router.push('/login?signup=1&next=/upgrade'); return;") < choose.indexOf('panelOpener.current'), 'the opener is recorded before the signed-out return');
});

test('U5d. Escape closes the panel: the listener exists only while a plan is open and not redirecting, and is removed on cleanup', () => {
  const m = UPGRADE.match(/useEffect\(\(\) => \{\s*if \(!panelOpen \|\| isRedirecting\) return;\s*const onKey = \(e: KeyboardEvent\) => \{ if \(e\.key === 'Escape'\) closePanel\(\); \};\s*window\.addEventListener\('keydown', onKey\);\s*return \(\) => window\.removeEventListener\('keydown', onKey\);\s*\}, \[([^\]]*)\]\);/);
  assert.ok(m, 'the Escape effect changed shape: it must return early with the panel shut or while redirecting, close on Escape only, and remove its listener');
  assert.deepEqual(m[1].split(',').map((s) => s.trim()).sort(), ['closePanel', 'isRedirecting', 'panelOpen']);
  assert.equal((UPGRADE.match(/addEventListener\('keydown'/g) ?? []).length, 1, 'more than one keydown listener on /upgrade');
});

/* U5e was re-pinned for the plan-choices layout (#861, Danivy's recommendation; owner decision 2026-10-01 item 7).
   The Monthly button now carries a price badge like the two-weekly and annual ones, so there are THREE badges, and the
   three plan buttons share one shape (PLAN_BUTTON_SHAPE: equal width, equal minimum height). */
test('U5e. a price never breaks inside itself: the amount and its unit in a plan row stay on one line (owner rule since #861), and the held room is blank figure spaces', () => {
  const css = read('app/globals.css');
  const rule = css.match(/\.uo-amt\{[^}]*\}/)?.[0];
  assert.ok(rule, 'CONTROL: the plan row amount rule is gone');
  assert.match(rule!, /white-space:\s*nowrap/, 'the amount and its unit ("$19 a month") may split across two lines: .uo-amt has no white-space: nowrap');
  assert.match(OFFER, /const HOLD = <span aria-hidden="true">\{'\\u2007\\u2007\\u2007\\u2007'\}<\/span>;/, 'the held room is not four blank figure spaces');
});

test('U6. no BoomFi-only copy is rendered: the weekly-billing note, the crypto networks line and the on-chain checkout note are gone (#1567 Phase 2)', () => {
  for (const gone of ['checkout-method-crypto-weekly-note', 'UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE', 'UPGRADE_CRYPTO_NETWORKS_NOTE', 'UPGRADE_CRYPTO_CHECKOUT_NOTE', 'UPGRADE_METHOD_CRYPTO_CTA', 'upgrade-crypto-networks-note']) {
    assert.equal(UPGRADE.includes(gone), false, `/upgrade still renders ${gone} - it is untrue for a Whop payment`);
  }
  assert.equal(/moonpay/i.test(UPGRADE), false, 'a MoonPay option is on the page');
});

test('U7. the checkout panel is placed ONCE, under the offer, only when something is being sold; the launching-soon block never carries it', () => {
  const uses = [...UPGRADE.matchAll(/\{methodPanel\}/g)].map((m) => m.index!);
  assert.equal(uses.length, 1, `expected the panel in exactly one place, found ${uses.length}`);
  const offerAt = UPGRADE.indexOf('<UpgradeOffer'), soon = UPGRADE.indexOf('data-testid="upgrade-coming-soon"');
  assert.ok(soon > 0 && offerAt > soon, 'CONTROL: the two branches moved');
  assert.ok(uses[0] > offerAt, 'the panel is not under the offer');
  assert.match(UPGRADE.slice(offerAt, uses[0] + 20), /\{!nothingToSell && methodPanel && </, 'the panel is no longer held back while nothing is to be sold (a Pro account, or a payment just made)');
  assert.equal(UPGRADE.slice(soon, offerAt).includes('methodPanel'), false, 'the launching-soon block carries the checkout panel');
});

test('U8. coming BACK from the payment page: a page restored from the back/forward cache clears "redirecting", and only then', () => {
  /* Without this the restored page keeps every button disabled and reading
     "Redirecting..." until a reload. Source only - not reproduced in a browser. */
  assert.match(UPGRADE, /const onPageShow = \(e: PageTransitionEvent\) => \{ if \(e\.persisted\) setRedirecting\(null\); \};/, 'the pageshow handler changed, or no longer checks persisted');
  assert.match(UPGRADE, /window\.addEventListener\('pageshow', onPageShow\);/);
  assert.match(UPGRADE, /return \(\) => window\.removeEventListener\('pageshow', onPageShow\);/, 'the listener is never removed');
});

test('U9. the page never says "Instant access" (a payment does not unlock the account by itself until it is recorded); the one trust line is the approved one', () => {
  /* "Cancel anytime" is true since #3654 (cancel in the app exists for a Whop member, PM 25 Dec), so the old ban on it is gone and the approved line is pinned in upgradePlanChoices UP3. "Instant access" stays out. */
  for (const [name, src] of [['the page', UPGRADE], ['the offer', OFFER]] as const) {
    assert.equal(/instant access/i.test(src), false, `"Instant access" is in ${name}`);
    assert.equal(/UPGRADE_TRUST_INSTANT_ACCESS/.test(src), false, `the instant-access label is used in ${name}`);
  }
  for (const key of ['UPGRADE_TRUST_INSTANT_ACCESS', 'UPGRADE_TRUST_CANCEL_ANYTIME']) {
    assert.ok((LABEL_KEYS as readonly string[]).includes(key), `${key} was deleted from LABEL_KEYS - production is additive-only; it should stay registered`);
  }
  assert.equal(labelDefaults.UPGRADE_OFFER_TRUST, 'Cancel anytime. Secure checkout.', 'the approved trust line changed');
  assert.equal(UPGRADE.includes('TRUST_LABELS'), false, 'the old trust row is back');
});

test('L1. the panel labels are registered, have English defaults, and are rendered through t()', () => {
  /* Wording is NOT pinned: the two-weekly note's text is with the owner (#861).
     UPGRADE_METHOD_PANEL_CLOSE_ARIA is the close X's accessible name (2026-09-30). */
  for (const key of ['UPGRADE_WHOP_PANEL_TITLE', 'UPGRADE_WHOP_CTA', 'UPGRADE_WHOP_EMAIL_NOTE', 'UPGRADE_WHOP_CHECKOUT_NOTE', 'UPGRADE_METHOD_PANEL_CLOSE_ARIA']) {
    assert.ok((LABEL_KEYS as readonly string[]).includes(key), `${key} is not in LABEL_KEYS`);
    assert.ok(typeof labelDefaults[key] === 'string' && labelDefaults[key].trim().length > 0, `${key} has no English default`);
    assert.ok(UPGRADE.includes(`t('${key}')`), `${key} is not rendered on /upgrade`);
  }
});
