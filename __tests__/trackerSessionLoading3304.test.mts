/* QA: PR #3304, the Hypothesis Tracker says nothing about signing in while the session is still being read.
 *   T1  the "still loading, no user yet" return comes BEFORE the signed-out branch, holds space and says nothing
 *   T2  the signed-out branch still exists, so a visitor who really is signed out is asked to sign in once the read ends
 * Structure only: there is no DOM test library here. The page itself was checked signed in on a browser run of #3223 with this change merged. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/HypothesisTracker.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const wait = src.indexOf('if (authLoading && !user) return');
const out = src.indexOf('if (!user) {');

test('T1. while the session loads with no user, the return comes first and carries no sign-in words', () => {
  assert.ok(wait > 0, 'the loading guard is gone');
  assert.ok(out > 0, 'CONTROL: the signed-out branch is not found');
  assert.ok(wait < out, 'the signed-out branch runs before the loading guard, so a signed-in visitor is told to sign in');
  const line = src.slice(wait, src.indexOf('\n', wait));
  assert.match(line, /aria-busy="true"/);
  assert.match(line, /minHeight: \d+/, 'the space is not held');
  assert.equal(line.includes('SIGN_IN'), false);
});

test('T2. a signed-out visitor is still asked to sign in', () => {
  assert.ok(src.slice(out, out + 500).includes("t('HYPOTHESIS_TRACKER_SIGN_IN_PROMPT')"), 'the sign-in prompt left the signed-out branch');
});
