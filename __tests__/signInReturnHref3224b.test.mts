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
  const files: Array<[string, number]> = [['components/AuthGate.tsx', 1], ['components/TerminalNav.tsx', 1], ['components/NavDrawer.tsx', 1], ['components/IdleSignOutNotice.tsx', 1], ['app/(main)/settings/page.tsx', 1]];
  for (const [f, n] of files) {
    const s = read(f);
    assert.equal(s.split('signInReturnHref(').length - 1, n, `${f}: expected ${n} use(s) of signInReturnHref`);
    assert.ok(!/href="\/login"/.test(s), `${f}: a bare /login link is back`);
  }
  assert.ok(read('components/AuthGate.tsx').includes('setHere(window.location.pathname + window.location.search)'), 'the gate no longer reads the page and its query after mount');
});
