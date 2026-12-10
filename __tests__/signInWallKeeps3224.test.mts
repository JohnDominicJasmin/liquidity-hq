/* QA: PR #3224 (first-hour bug hunt #4): the sign-in wall keeps where the visitor was. lib/signInWall.ts builds /login?signup=1&next=<path>; the path goes through safeNextPath, so anything that is not a plain same-origin path falls back.
 * S1-S3 run the REAL function; S4 pins the four places that use it; S5 the wizard staying on the page the visitor came for. WHAT THIS CANNOT PROVE: the pages in a browser or the sign-up and emailed-link round trip (a browser cell).*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signInWallHref } from '../lib/signInWall.ts';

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
  assert.ok(chat.includes('signInWallHref(typeof window === \'undefined\' ? null : window.location.pathname + window.location.search)'), 'the chat sign-in lost the page the visitor is on');
  assert.ok(!/href="\/login"/.test(chat), 'a bare /login link is back in the chat');
});
test('S5. after the setup wizard a visitor who came for a coin or timeframe stays on that page; the tour is still asked for; everyone else goes to the dashboard', () => {
  const g = read('components/OnboardingGate.tsx');
  assert.ok(g.includes("const cameForACoin = typeof window !== 'undefined' && /[?&](coin|tf)=/.test(window.location.search);"), 'the coin and timeframe test changed');
  assert.ok(g.includes('onStartTour={() => { requestTour(); if (!cameForACoin) router.push(\'/dashboard\'); }}'), 'the tour request or the dashboard redirect changed');
  const re = /[?&](coin|tf)=/; for (const s of ['?coin=eth', '?x=1&tf=1h', '?tf=4h&coin=btc']) assert.ok(re.test(s), s); for (const s of ['', '?next=/dashboard', '?mycoin=1']) assert.ok(!re.test(s), s);
});
