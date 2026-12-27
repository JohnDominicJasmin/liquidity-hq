/* The /upgrade plan choices (#3654, the price release; the approved page of 25 Dec). WRITTEN FROM THE APPROVED RULES, NOT FROM THE CODE:
 *   - two plans as rows, YEARLY FIRST and MONTHLY PICKED; picking a row only changes the button's price, it never opens or charges anything;
 *   - ONE buy button, and it says the price of the picked row; it cannot be pressed until the account and the prices are known;
 *   - the prices come from the server's quote, never typed on the page; the first-50 note shows only while a founding place is free, and its room is held
 *     (hidden) until the server has answered, so the page does not jump;
 *   - the trust line is exactly "Cancel anytime. Secure checkout."; nothing says "Instant access";
 *   - the Free vs Pro table is the shared component, once, after the offer (its numbers are held in planFeaturesSingleSource P6);
 *   - nothing is for sale (the launching-soon block, no button) only when the server ANSWERED and offered no plan, never while loading or failed;
 *   - opening the checkout moves focus to its title and scrolls it into view (no smooth scroll for a reader who asked for reduced motion).
 * Structure only, the same limit as every component file here: there is no DOM test library, and the rendered proof is QA's runner pictures. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appPath } from './_appPath.mts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const UPGRADE = code(read(appPath('app/upgrade/page.tsx')));
const OFFER = code(read('components/UpgradeOffer.tsx'));
const TABLE = code(read('components/PlanCompareTable.tsx'));
const defaults = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const count = (s: string, needle: string) => s.split(needle).length - 1;

test('UP1. nothing is for sale ONLY when the server answered and offered no plan: that block has no button, and the offer sits in the other branch', () => {
  const soon = UPGRADE.indexOf('data-testid="upgrade-coming-soon"');
  assert.ok(soon > 0, 'CONTROL: the launching-soon block is gone');
  const gate = UPGRADE.lastIndexOf("quote.status === 'ready' && !quote.monthly && !quote.annual", soon);
  assert.ok(gate > 0 && soon - gate < 260, 'the launching-soon block is no longer gated on "the server answered and offered neither plan" (a loading or failed read must not say launching soon)');
  assert.equal(count(UPGRADE, '<UpgradeOffer'), 1, 'the offer is not mounted exactly once');
  const offerAt = UPGRADE.indexOf('<UpgradeOffer');
  assert.ok(offerAt > soon, 'the offer must be in the branch AFTER the launching-soon block');
  const region = UPGRADE.slice(soon, offerAt);
  assert.doesNotMatch(region, /<button|upgrade-buy|<UpgradeOffer|methodPanel|checkout-method/, 'the launching-soon block gained a button, the offer or the checkout panel');
});

test('UP1b. until the account and the prices are known the button cannot be pressed and the price keeps its room (no price jumps in, no hidden digits a search engine could read)', () => {
  assert.match(OFFER, /data-testid="upgrade-buy"[^>]*disabled=\{!canBuy \|\| !!busyLabel \|\| !shown\}/, 'the buy button is no longer disabled while the account, the price or a request is pending');
  assert.match(UPGRADE, /canBuy=\{purchaseReady && !nothingToSell && quote\.status === 'ready' && !!quote\[period\]\}/, 'canBuy no longer needs: the account read settled, nothing to sell false, the quote ready and the picked price present');
  assert.match(OFFER, /const HOLD = <span aria-hidden="true">/, 'the held price room is gone or is not hidden from a screen reader');
  assert.equal(/\$\s?\d/.test(OFFER), false, 'a price (or a hidden "$000") is typed into the offer');
  assert.match(OFFER, /data-testid="upgrade-prices-failed"/, 'a failed price read has no line');
  assert.match(OFFER, /role="alert" data-testid="upgrade-prices-failed"[\s\S]{0,200}onClick=\{quote\.reload\}/, 'a failed price read has no working retry');
});

test('UP2. two plan rows, yearly first, monthly picked at the start; picking a row only changes the price and never opens, asks or charges', () => {
  const y = OFFER.indexOf("p: 'annual'"), m = OFFER.indexOf("p: 'monthly'");
  assert.ok(y > 0 && m > 0, 'CONTROL: a plan row is gone');
  assert.ok(y < m, 'the yearly row must come BEFORE the monthly row');
  assert.equal(count(OFFER, 'type="radio" name="upgrade-period"'), 1, 'the two rows are not one radio group of real inputs (the arrow keys would not move between them)');
  assert.match(OFFER, /<input type="radio" name="upgrade-period" value=\{r\.p\} checked=\{period === r\.p\} onChange=\{\(\) => onPeriod\(r\.p\)\}/, 'a row no longer shows whether it is picked or no longer just reports the pick');
  assert.match(OFFER, /className="sr-only"/, 'the radio input is not visually hidden through the sr-only class (it must stay focusable)');
  const tag = OFFER.slice(OFFER.indexOf('<input type="radio"'), OFFER.indexOf('/>', OFFER.indexOf('<input type="radio"')));
  assert.doesNotMatch(tag, /display:\s*'?none|\shidden(\s|=|$)|type="hidden"|tabIndex=\{-1\}/, 'the radio input is removed from the keyboard');
  assert.match(UPGRADE, /const \[period, setPeriod\] = useState<BillingPeriod>\('monthly'\);/, 'monthly is no longer the row picked at the start');
  const at = UPGRADE.indexOf('onPeriod={(p) => {');
  assert.ok(at > 0, 'CONTROL: the row handler moved');
  const handler = UPGRADE.slice(at, UPGRADE.indexOf('onBuy=', at));
  assert.doesNotMatch(handler, /choosePlan|askCheckoutPlan|router\.|window\.location|hostedCheckoutUrlFor|fetch\(/, 'picking a row now asks the server, navigates or charges: it must only change the price');
});

test('UP2b. ONE buy button, and it buys the picked row', () => {
  assert.equal(count(OFFER, 'data-testid="upgrade-buy"'), 1, 'there is not exactly one buy button in the offer');
  assert.equal(count(UPGRADE, 'data-testid="upgrade-buy"'), 0, 'the page types a second buy button');
  assert.equal(/checkout-cta-|upgrade-reveal-plans|upgrade-plans-pending/.test(UPGRADE + OFFER), false, 'the old reveal step or the per-plan buttons are back');
  assert.match(UPGRADE, /onBuy=\{\(\) => \{ void choosePlan\(period\); \}\}/, 'the button no longer buys the PICKED period');
  assert.match(OFFER, /const ctaKey = period === 'annual' \? 'UPGRADE_OFFER_CTA_YEARLY' : 'UPGRADE_OFFER_CTA_MONTHLY';/, 'the button sentence no longer follows the picked row');
  assert.match(OFFER, /const shown = quote\[period\];/, 'the price on the button is no longer the quote of the PICKED period');
  assert.match(OFFER, /\{ctaParts\[0\]\}\{shown \? usd\(shown\.usd\) : HOLD\}/, 'the button no longer says the picked row\'s price');
});

test('UP3. the trust line is exactly "Cancel anytime. Secure checkout.", shown once under the button', () => {
  assert.equal(defaults.UPGRADE_OFFER_TRUST, 'Cancel anytime. Secure checkout.', 'the approved trust line changed');
  assert.equal(count(OFFER, "t('UPGRADE_OFFER_TRUST')"), 1, 'the trust line is not shown exactly once');
  assert.ok(OFFER.indexOf("t('UPGRADE_OFFER_TRUST')") > OFFER.indexOf('data-testid="upgrade-buy"'), 'the trust line is not under the button');
});

test('UP4. the Free vs Pro table is the shared component, once, after the offer; no feature list is typed into the page', () => {
  assert.match(UPGRADE, /import PlanCompareTable from '@\/components\/PlanCompareTable';/);
  assert.equal(count(UPGRADE, '<PlanCompareTable />'), 1, 'the table is not rendered exactly once');
  assert.ok(UPGRADE.indexOf('<PlanCompareTable />') > UPGRADE.indexOf('<UpgradeOffer'), 'the table comes before the offer');
  assert.equal(/FREE_PLAN_FEATURES|PRO_PLAN_FEATURES/.test(UPGRADE), false, 'the old Free and Pro cards are back');
  for (const invented of ['Advanced signals', 'Basic charts', 'AI market analysis', 'Why LiquidityHQ Pro', 'Trade with the full picture', 'Continue to Checkout']) {
    assert.equal((UPGRADE + OFFER + TABLE).includes(invented), false, `invented copy is in the page: "${invented}"`);
  }
  assert.match(TABLE, /import \{ PLAN_COMPARE, type CompareCell \} from '@\/lib\/planCompare';/, 'the table does not read its rows from lib/planCompare.ts');
});

test('UP5. no price is typed on the page, the offer or the table: every amount goes through usd() on the server quote or lib/pricing', () => {
  for (const [name, src] of [['the page', UPGRADE], ['the offer', OFFER], ['the table', TABLE]] as const) {
    assert.equal(/\$\s?\d/.test(src), false, `a typed dollar amount is in ${name}`);
  }
  assert.ok(count(OFFER, 'usd(') >= 3, 'the offer no longer formats its prices (two rows and the button) through usd()');
  assert.match(OFFER, /\{q \? usd\(q\.usd\) : HOLD\}/, 'a row no longer shows the price the server quoted for it');
});

test('UP5b. the first-50 note shows only while a founding place is free; the standard price shows no note; before the answer its room is held, hidden', () => {
  assert.match(OFFER, /const founding = ready && \(quote\.monthly\?\.tier === 'founding' \|\| quote\.annual\?\.tier === 'founding'\);/, 'the note is no longer tied to a founding price in the quote');
  assert.match(OFFER, /\{\(founding \|\| !ready\) && <p className="uo-note" data-testid="upgrade-founding-note" data-founding=\{founding \? '1' : '0'\} aria-hidden=\{ready \? undefined : true\} style=\{ready \? undefined : \{ visibility: 'hidden' \}\}>/, 'the note shows at the standard price, or its room is no longer held hidden before the answer');
  assert.match(OFFER, /FOUNDING_SEATS/, 'the number of places is no longer read from lib/pricing');
});

test('UP6. opening the checkout moves focus to its title and scrolls it into view, with no smooth scroll for a reader who asked for reduced motion', () => {
  assert.match(UPGRADE, /document\.getElementById\('checkout-method-title'\)\?\.focus\(\{ preventScroll: true \}\);/, 'opening the checkout no longer moves focus to its title');
  assert.match(UPGRADE, /id="checkout-method-title" tabIndex=\{-1\}/, 'the checkout title cannot take focus');
  assert.match(UPGRADE, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/, 'reduced motion is no longer read');
  assert.match(UPGRADE, /behavior: reduce \? 'auto' : 'smooth'/, 'a reader who asked for reduced motion gets a smooth scroll');
});
