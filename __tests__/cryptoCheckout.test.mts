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
const labelDefaults = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

/* ══ /upgrade: source-asserted ══ */

test('U1. /upgrade gates every plan on its Whop link (#1567 Phase 2), and imports nothing that could send a buyer to the rejected store', () => {
  /* The monthly gate goes through isProBuyable() since 58f64e3d - the one answer
     the trial-ending email and /api/version also give. Today it IS the BoomFi
     monthly link (proBuyable.test.mts pins that), so the page still shows plan
     buttons exactly when that link is set. */
  assert.match(UPGRADE, /const CHECKOUT_CONFIGURED = isProBuyable\(\);/);
  assert.match(UPGRADE, /const CHECKOUT_ANNUAL_CONFIGURED = isWhopCheckoutConfiguredAnnual\(\);/);
  assert.match(UPGRADE, /const CHECKOUT_FORTNIGHTLY_CONFIGURED = isWhopCheckoutConfiguredFortnightly\(\);/);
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

test('U3. each plan button chooses ITS plan', () => {
  assert.match(UPGRADE, /const handleCheckout = \(\) => choosePlan\('monthly'\);/);
  assert.match(UPGRADE, /const handleCheckoutAnnual = \(\) => choosePlan\('annual'\);/);
  assert.match(UPGRADE, /const handleCheckoutFortnightly = \(\) => choosePlan\('fortnightly'\);/);
  const handlerFor = (testid: string) => {
    const hits = [...UPGRADE.matchAll(new RegExp(`data-testid="${testid}"\\s+onClick=\\{(\\w+)\\}`, 'g'))].map((m) => m[1]);
    assert.ok(hits.length > 0, `${testid} has no onClick directly after its test id - re-derive this test`);
    return [...new Set(hits)];
  };
  assert.deepEqual(handlerFor('checkout-cta-monthly'), ['handleCheckout']);
  assert.deepEqual(handlerFor('checkout-cta-annual'), ['handleCheckoutAnnual']);
  assert.deepEqual(handlerFor('checkout-cta-fortnightly'), ['handleCheckoutFortnightly']);
});

test('U4. step 2 - the only navigation to a payment page is payWithWhop, to the picked plan\'s Whop link, with the account email filled and locked (#1606)', () => {
  assert.match(UPGRADE, /const whopUrl = selectedPlan \? getWhopCheckoutUrl\(selectedPlan, accountEmail\) : null;/, 'the link is no longer read for the selected plan with the account email');
  const navigations = [...UPGRADE.matchAll(/window\.location(?:\.href)?\s*=\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.deepEqual(navigations, ['whopUrl'], `expected exactly one navigation, to whopUrl; found: ${navigations.join(' | ') || '(none)'}`);
  const at = UPGRADE.indexOf('function payWithWhop(');
  const body = UPGRADE.slice(at, UPGRADE.indexOf('\n  }', at));
  assert.match(body, /if \(!selectedPlan \|\| !whopUrl\) return;/, 'payWithWhop no longer refuses when there is no plan or no link');
  assert.ok(body.indexOf('return;') < body.indexOf('window.location.href = whopUrl'), 'the guard comes after the navigation');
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
  const payment = buttons.filter((b) => !/data-testid="checkout-method-close"/.test(b));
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
test('U5e. the price badge never breaks inside itself: all three plan buttons use PRICE_BADGE (nowrap) and share PLAN_BUTTON_SHAPE', () => {
  assert.match(UPGRADE, /const PRICE_BADGE: React\.CSSProperties = \{[^}]*whiteSpace: 'nowrap'[^}]*\};/, 'PRICE_BADGE is gone or no longer nowrap');
  assert.equal((UPGRADE.match(/<span style=\{PRICE_BADGE\}>/g) ?? []).length, 3, 'the two-weekly, monthly and annual buttons do not all use PRICE_BADGE');
  assert.equal(/<span style=\{\{ marginLeft: 8, fontSize: 'var\(--fs-caption\)'/.test(UPGRADE), false, 'an inline badge style that can wrap is back');
  assert.equal((UPGRADE.match(/\.\.\.PRICE_BUTTON_LAYOUT/g) ?? []).length, 3, 'the three plan buttons no longer all use the shared row layout');
  for (const plan of ['fortnightly', 'monthly', 'annual']) {
    const at = UPGRADE.indexOf(`data-testid="checkout-cta-${plan}"`);
    assert.ok(at >= 0, `CONTROL: the ${plan} plan button's test id is gone`);
    const near = UPGRADE.slice(at, at + 900);
    assert.match(near, /\.\.\.PLAN_BUTTON_SHAPE/, `the ${plan} plan button no longer uses PLAN_BUTTON_SHAPE (equal-width plan buttons)`);
  }
  assert.match(UPGRADE, /const PLAN_BUTTON_SHAPE: React\.CSSProperties = \{[^}]*width: '100%'[^}]*minHeight: 76[^}]*\};/, 'PLAN_BUTTON_SHAPE lost its equal width or minimum height');
});

test('U6. no BoomFi-only copy is rendered: the weekly-billing note, the crypto networks line and the on-chain checkout note are gone (#1567 Phase 2)', () => {
  for (const gone of ['checkout-method-crypto-weekly-note', 'UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE', 'UPGRADE_CRYPTO_NETWORKS_NOTE', 'UPGRADE_CRYPTO_CHECKOUT_NOTE', 'UPGRADE_METHOD_CRYPTO_CTA', 'upgrade-crypto-networks-note']) {
    assert.equal(UPGRADE.includes(gone), false, `/upgrade still renders ${gone} - it is untrue for a Whop payment`);
  }
  assert.equal(/moonpay/i.test(UPGRADE), false, 'a MoonPay option is on the page');
});

test('U7. the panel is placed in the two buyable states and not in the coming-soon state', () => {
  const both = UPGRADE.indexOf('CHECKOUT_CONFIGURED && CHECKOUT_ANNUAL_CONFIGURED ?');
  const monthlyOnly = UPGRADE.indexOf(') : CHECKOUT_CONFIGURED ?');
  const comingSoon = UPGRADE.indexOf(') : (', monthlyOnly + 1);
  assert.ok(both > 0 && monthlyOnly > both && comingSoon > monthlyOnly, 'the three-state branching has moved - re-derive this test');
  const uses = [...UPGRADE.matchAll(/\{methodPanel\}/g)].map((m) => m.index!);
  assert.equal(uses.length, 2, `expected the panel in exactly the two buyable states, found ${uses.length}`);
  assert.ok(uses[0] > both && uses[0] < monthlyOnly, 'first placement is not in the all-plans state');
  assert.ok(uses[1] > monthlyOnly && uses[1] < comingSoon, 'second placement is not in the monthly-only state');
});

test('U8. coming BACK from the payment page: a page restored from the back/forward cache clears "redirecting", and only then', () => {
  /* Without this the restored page keeps every button disabled and reading
     "Redirecting..." until a reload. Source only - not reproduced in a browser. */
  assert.match(UPGRADE, /const onPageShow = \(e: PageTransitionEvent\) => \{ if \(e\.persisted\) setRedirecting\(null\); \};/, 'the pageshow handler changed, or no longer checks persisted');
  assert.match(UPGRADE, /window\.addEventListener\('pageshow', onPageShow\);/);
  assert.match(UPGRADE, /return \(\) => window\.removeEventListener\('pageshow', onPageShow\);/, 'the listener is never removed');
});

test('U9. neither "Instant access" nor "Cancel anytime" is shown under the plan buttons - the only way to pay can do neither yet', () => {
  /* Owner's decisions 2026-09-30 (#861), and his standing copy rule: copy says
     only what the product does today. "Instant access" - a crypto payment does
     not unlock the account by itself until the webhook does. "Cancel anytime" - a
     BoomFi subscriber cannot cancel from here yet. Each comes back the day that is
     true, and this test is changed on purpose that day. */
  assert.match(UPGRADE, /const TRUST_LABELS = \['UPGRADE_TRUST_SECURE_CHECKOUT'\] as const;/, 'the trust row\'s label list changed');
  for (const key of ['UPGRADE_TRUST_INSTANT_ACCESS', 'UPGRADE_TRUST_CANCEL_ANYTIME']) {
    assert.equal(new RegExp(key).test(UPGRADE), false, `${key} is referenced in /upgrade's code again`);
    assert.ok((LABEL_KEYS as readonly string[]).includes(key), `${key} was deleted from LABEL_KEYS - production is additive-only; it should stay registered`);
  }
  assert.equal((UPGRADE.match(/TRUST_LABELS\.map\(/g) ?? []).length, 2, 'the two buyable states no longer both render the shared trust row');
  assert.equal(/UPGRADE_TRUST_[A-Z_]+'\s*[,\]]/.test(UPGRADE.replace(/const TRUST_LABELS = [^;]+;/, '')), false, 'a trust label is rendered from somewhere other than TRUST_LABELS');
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
