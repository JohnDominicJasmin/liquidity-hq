/* QA: PR #3221 (security, account hunt S6): the held migration 20261213h refuses a sign-up from a suspended account's address with EXACTLY the refusal of paused sign-ups (same code, same words), so a visitor cannot tell the two apart; the page maps that one line to one translated message.
 * WHAT THIS CANNOT PROVE: the hook running in the database (PM applies the file), or timing differences between the two paths. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { friendlyAuthError } from '../lib/authErrors.ts';

const sql = readFileSync(new URL('../supabase/migrations/20261213h_ban_email_fingerprint.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const refusals = [...sql.matchAll(/jsonb_build_object[(]'error', jsonb_build_object[(][\s]*'http_code', ([0-9]+),[\s]*'message', '([^']*)'[)][)]/g)].map((m) => ({ code: m[1], message: m[2] }));

test('B1. every refusal in the sign-up hook is the same code and the same words: paused sign-ups and a suspended address cannot be told apart', () => {
  /* the 429 velocity refusal is a different case (too many tries from one place) and says so; the 403 ones are the closed-door refusals */
  const closed = refusals.filter((r) => r.code === '403');
  assert.ok(closed.length >= 2, `CONTROL: ${closed.length} closed-door refusal(s) found, expected the paused and the fingerprint one`);
    assert.equal(new Set(closed.map((r) => r.message)).size, 1, JSON.stringify(refusals));
  assert.equal(closed[0].message, 'New signups are temporarily paused. Please try again later.');
});
test('B2. the fingerprint refusal says nothing about why: no word about a ban, suspension, fingerprint or address in any message the hook returns', () => {
  const messages = [...sql.matchAll(/'message', '([^']*)'/g)].map((m) => m[1]);
  assert.ok(messages.length >= 2);
  for (const m of messages) assert.ok(!/ban|suspend|fingerprint|address|email|trial/i.test(m), `a message tells the reason: ${m}`);
});
test('B3. the page maps BOTH words to the one translated message, and not to anything that names a reason', () => {
  const t = (k: string) => `T:${k}`;
  for (const raw of ['Signups not allowed for this address.', 'Signups not allowed', 'New signups are temporarily paused. Please try again later.', 'new signups temporarily paused']) {
    assert.equal(friendlyAuthError(raw, t as never), 'T:AUTH_ERR_SIGNUPS_CLOSED', raw);
  }
  assert.equal(friendlyAuthError('New signups are temporarily paused. Please try again later.'), 'New accounts cannot be created right now. Try again later.');
  assert.notEqual(friendlyAuthError('Something else entirely', t as never), 'T:AUTH_ERR_SIGNUPS_CLOSED', 'every message maps to the sign-up closed line');
});
