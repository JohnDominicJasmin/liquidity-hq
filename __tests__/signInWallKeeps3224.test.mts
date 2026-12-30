/* QA: PR #3224 (first-hour bug hunt #4): the sign-in wall keeps where the visitor was. lib/signInWall.ts builds /login?signup=1&next=<path>; the path goes through safeNextPath, so anything that is not a plain same-origin path falls back.
 * S1-S3 run the REAL function; S4 pins the four places that use it; S5 the wizard staying on the page the visitor came for. WHAT THIS CANNOT PROVE: the pages in a browser or the sign-up and emailed-link round trip (a browser cell).*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signInWallHref } from '../lib/signInWall.ts';
import { parseCheckoutPlan } from '../lib/checkout.ts';
import { parseBillingPeriod } from '../lib/checkoutPlan.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const nextOf = (href: string) => new URL(href, 'http://x.test').searchParams.get('next');

test('S1. a plain path comes back whole through ?next= with the sign-up flag, coin and timeframe included', () => {
  const href = signInWallHref('/arena?coin=eth&tf=1h');
  assert.equal(href, '/login?signup=1&next=%2Farena%3Fcoin%3Deth%26tf%3D1h');
  const u = new URL(href, 'http://x.test'); assert.equal(u.pathname, '/login'); assert.equal(u.searchParams.get('signup'), '1'); assert.equal(u.searchParams.get('next'), '/arena?coin=eth&tf=1h');
});
test('S2. a hostile or odd next never survives: scheme, double slash, backslash, whitespace, control characters, empty and missing all become the fallback', () => {
  const BS = String.fromCharCode(92), NUL = String.fromCharCode(0), LF = String.fromCharCode(10);
  const bad = ['//evil.test/x', 'https://evil.test/', 'javascript:alert(1)', '/' + BS + 'evil.test', '/ok path', '/ok' + LF + 'path', '/ok' + NUL, '', null, undefined, 'arena'];
  for (const b of bad) { assert.equal(nextOf(signInWallHref(b as never)), '/dashboard', JSON.stringify(b)); assert.equal(nextOf(signInWallHref(b as never, '/arena')), '/arena', JSON.stringify(b)); }
  assert.equal(new URL(signInWallHref('//evil.test/x'), 'http://x.test').host, 'x.test', 'the sign-in link left the site');
});
test('S3. the value in ?next= is one encoded piece: an & or # inside the path cannot add a parameter or cut the path', () => {
  const href = signInWallHref('/arena?coin=eth&tf=1h#chart'); const u = new URL(href, 'http://x.test');
  assert.deepEqual([...u.searchParams.keys()], ['signup', 'next']); assert.equal(u.searchParams.get('next'), '/arena?coin=eth&tf=1h#chart');
});

test('S4. every place a signed-out visitor is sent to sign in uses the helper, and none sends them to a bare /login: Quick, Deep, the sign-in link under the chart, the Ask AI sign-in', () => {
  const arena = read('app/(main)/arena/page.tsx'); const chat = read('components/GrokChat.tsx');
  assert.equal(arena.split("signInWallHref(`/arena?coin=${selectedCoin}&tf=${readTf}`, '/arena')").length - 1, 3, 'Quick, Deep and the chart link must each carry the coin and timeframe');
  assert.ok(!arena.includes("window.location.href = '/login'"), 'a bare /login redirect is back in the Arena');
  assert.ok(!/href="\/login"/.test(arena), 'a bare /login link is back in the Arena');
  /* ROW 307 (#3767): the chat's sign-in is a SignInReturnLink with `wall`: the page and its query are read when the link is pressed */
  assert.ok(/<SignInReturnLink\s+wall\b/.test(chat) && chat.includes("import SignInReturnLink from '@/components/SignInReturnLink';"), 'the chat sign-in lost the page the visitor is on');
  assert.ok(!/href="\/login"/.test(chat), 'a bare /login link is back in the chat');
});
test('S5. after the setup wizard a visitor who came for a coin, a timeframe or any page other than the dashboard and the landing page stays there; the tour is still asked for; everyone else goes to the dashboard', () => {
  const g = read('components/OnboardingGate.tsx');
  assert.ok(g.includes("const cameForACoin = typeof window !== 'undefined' && /[?&](coin|tf)=/.test(window.location.search);"), 'the coin and timeframe test changed');
  assert.ok(g.includes("const staysOnPage = cameForACoin || (typeof window !== 'undefined' && !['/', '/dashboard'].includes(window.location.pathname));"), 'the stay-on-page rule changed');
  assert.ok(g.includes("onStartTour={() => { requestTour(); if (!staysOnPage) router.push('/dashboard'); }}"), 'the tour request or the dashboard redirect changed');
  const re = /[?&](coin|tf)=/; for (const x of ['?coin=eth', '?x=1&tf=1h', '?tf=4h&coin=btc']) assert.ok(re.test(x), x); for (const x of ['', '?next=/dashboard', '?mycoin=1']) assert.ok(!re.test(x), x);
  /* the rule itself, over a grid: only the dashboard and the landing page go on, unless the address names a coin or timeframe */
  const stays = (path: string, coin: boolean) => coin || !['/', '/dashboard'].includes(path);
  for (const p of ['/upgrade', '/arena', '/liq', '/alerts', '/journal']) assert.equal(stays(p, false), true, p);
  for (const p of ['/', '/dashboard']) { assert.equal(stays(p, false), false, p); assert.equal(stays(p, true), true, p + ' with a coin'); }
});
test('S6. parseCheckoutPlan lets exactly the three plans through and nothing else, so a hostile ?plan= is never carried into a link or a checkout', () => {
  for (const p of ['monthly', 'annual', 'fortnightly']) assert.equal(parseCheckoutPlan(p), p);
  for (const bad of ['', 'ANNUAL', 'Annual', ' annual', 'annual ', 'annual&x=1', 'annual#a', 'weekly', 'free', 'pro', '__proto__', 'constructor', '1', 'monthly;x', null, undefined]) assert.equal(parseCheckoutPlan(bad as never), null, JSON.stringify(bad));
});
test('S7. a signed-out plan choice travels through sign-up as next=/upgrade?plan=<plan>, and /upgrade chooses that plan ONCE, only for a signed-in account that can buy and only when the server\'s quote has a price for it', () => {
  /* #3654: two plans are sold (monthly, yearly); the two-week plan is gone, so it must not survive the way back either. */
  for (const plan of ['monthly', 'annual']) assert.equal(nextOf(signInWallHref(`/upgrade?plan=${plan}`, '/upgrade')), `/upgrade?plan=${plan}`, plan);
  const u = read('app/(main)/upgrade/page.tsx');
  assert.ok(u.includes("const planFromLink = parsePeriod(searchParams.get('plan'));"), 'the plan is not allow-listed on the way back');
  /* the page's allow-list line is exactly the two-plan rule, and the real function of the same rule (lib/checkoutPlan.ts) lets exactly those two through and nothing else */
  assert.ok(u.includes("const parsePeriod = (raw: string | null | undefined): BillingPeriod | null => (raw === 'monthly' || raw === 'annual' ? raw : null);"), 'the allow-list line changed: it must let exactly monthly and annual through');
  for (const ok of ['monthly', 'annual']) assert.equal(parseBillingPeriod(ok), ok, ok);
  for (const bad of ['', 'ANNUAL', 'Annual', ' annual', 'annual ', 'annual&x=1', 'annual#a', 'fortnightly', 'weekly', 'free', 'pro', '__proto__', 'constructor', '1', 'monthly;x', null, undefined]) assert.equal(parseBillingPeriod(bad as never), null, JSON.stringify(bad));
  const at = u.indexOf('planPreselected.current || !planFromLink');
  assert.ok(at > 0, 'the preselect guard is gone');
  const guard = u.slice(at, u.indexOf(';', at));
  for (const need of ['!planFromLink', '!user', '!purchaseReady', 'isPro', "quote.status !== 'ready'", '!quote[planFromLink]']) assert.ok(guard.includes(need), `the preselect no longer waits for ${need}`);
  assert.ok(u.indexOf('planPreselected.current = true;', at) > at && u.indexOf('planPreselected.current = true;', at) < u.indexOf('choosePlan(planFromLink);', at), 'the preselect does not mark itself done before choosing: it could choose twice');
});

