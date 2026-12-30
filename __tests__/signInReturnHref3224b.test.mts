/* QA: branch fix/gate-and-sign-in-links-return (stacked on #3224): signInReturnHref(here) sends a visitor to /login?next=<the page they are on>, so signing in brings them back. The sign-in and account pages, the landing page and anything that is not a plain same-origin path get the plain /login.
 * R1 runs the REAL function over a grid; R2 pins the five places that use it and that none sends to a bare /login. WHAT THIS CANNOT PROVE: the sign-in round trip in a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signInReturnHref } from '../lib/signInWall.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BS = String.fromCharCode(92), LF = String.fromCharCode(10), NUL = String.fromCharCode(0);

test('R1. a page comes back through ?next= whole; the landing page, the sign-in and account pages and every unsafe value get the plain /login', () => {
  assert.equal(signInReturnHref('/liq'), '/login?next=%2Fliq');
  assert.equal(signInReturnHref('/arena?coin=eth&tf=1h'), '/login?next=%2Farena%3Fcoin%3Deth%26tf%3D1h');
  assert.equal(signInReturnHref('/calc?entry=65000#a'), '/login?next=%2Fcalc%3Fentry%3D65000%23a');
  for (const none of ['/', '/login', '/login?next=/x', '/login/', '/login#a', '/auth/callback', '/auth/callback?code=1', '/forgot-password', '/reset-password?x=1']) assert.equal(signInReturnHref(none), '/login', none);
  for (const bad of ['//evil.com', '//evil.com/x', 'https://evil.com', 'javascript:alert(1)', '/' + BS + 'evil.com', '/a b', '/a' + LF + 'b', '/a' + NUL, '', null, undefined, 'arena']) assert.equal(signInReturnHref(bad as never), '/login', JSON.stringify(bad));
  assert.equal(signInReturnHref('/loginx'), '/login?next=%2Floginx', 'only the real login page is excluded, not every path that starts with those letters');
  assert.equal(signInReturnHref('/authors'), '/login?next=%2Fauthors');
});
test('R2. the gate, the top nav, the drawer, the idle sign-out notice and Settings use the helper, and none of them sends to a bare /login', () => {
  /* ROW 307 (#3767): the four components render <SignInReturnLink>, which reads the page and its query WHEN THE LINK IS PRESSED; Settings keeps its own fixed way back */
  for (const f of ['components/AuthGate.tsx', 'components/TerminalNav.tsx', 'components/NavDrawer.tsx', 'components/IdleSignOutNotice.tsx']) {
    const s = read(f);
    assert.ok(s.includes("import SignInReturnLink from '@/components/SignInReturnLink';") && /<SignInReturnLink\b/.test(s), `${f}: does not use SignInReturnLink`);
    assert.ok(!/href="\/login"/.test(s) && !/href=\{'\/login'\}/.test(s), `${f}: a bare /login link is back`);
  }
  assert.equal(read('app/(main)/settings/page.tsx').split('signInReturnHref(').length - 1, 1, 'Settings: expected 1 use of signInReturnHref'); assert.ok(!/href="\/login"/.test(read('app/(main)/settings/page.tsx')), 'Settings: a bare /login link is back');
  assert.ok(/<SignInReturnLink wall\b/.test(read('components/AuthGate.tsx')), 'the gate\'s sign-up button is not a wall link');
});
