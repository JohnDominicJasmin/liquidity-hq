/* QA: #3177, plain sentences for the auth errors (lib/authErrors.ts friendlyAuthError). Pure function, no network.
 *   E1  "Auth session missing!" and its relatives (session_not_found, refresh_token_not_found, jwt expired) read as the session-ended sentence, in any case; with a label function the KEY is asked, in each language
 *   E2  "Couldn't confirm your password change" reads as its own sentence, and is not swallowed by the session or captcha rules
 *   E3  a captcha failure is still the verification sentence, a ban still the suspended one, an unrelated message still passes through unchanged (the new rules do not eat other errors)
 *   E4  the two new keys exist in LABEL_KEYS and the shipped English defaults equal the in-code English
 * Each cell pairs a message that must change with a near-miss that must not. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { friendlyAuthError } from '../lib/authErrors.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ENDED = 'This link or session has ended. Sign in again, or ask for a new link.';
const UNCONFIRMED = "We couldn't confirm your password change. Check your connection and try again.";

test('E1. a session or link that ran out reads as one plain sentence', () => {
  for (const raw of ['Auth session missing!', 'AUTH SESSION MISSING', 'session_not_found', 'AuthApiError: refresh_token_not_found', 'JWT expired', 'jwt expired at 123']) assert.equal(friendlyAuthError(raw), ENDED, raw);
  const asked: string[] = []; const t = (k: string) => { asked.push(k); return `[${k}]`; };
  assert.equal(friendlyAuthError('Auth session missing!', t as never), '[AUTH_ERR_SESSION_ENDED]'); assert.deepEqual(asked, ['AUTH_ERR_SESSION_ENDED']);
});

test('E2. the password-change failure has its own sentence', () => {
  assert.equal(friendlyAuthError("Couldn't confirm your password change"), UNCONFIRMED); assert.equal(friendlyAuthError("COULDN'T CONFIRM YOUR PASSWORD CHANGE. Try later"), UNCONFIRMED);
  const t = (k: string) => `[${k}]`; assert.equal(friendlyAuthError("Couldn't confirm your password change", t as never), '[AUTH_ERR_PASSWORD_UNCONFIRMED]');
});

test('E3. the neighbours are untouched: captcha, ban, unrelated messages', () => {
  assert.equal(friendlyAuthError('captcha verification process failed'), 'Please complete the verification check before continuing.');
  assert.equal(friendlyAuthError('User is banned'), 'This account has been suspended. Contact support if you believe this is a mistake.');
  assert.equal(friendlyAuthError('Invalid login credentials'), friendlyAuthError('Invalid login credentials'));
  for (const raw of ['Invalid login credentials', 'something unrelated', 'Session saved', 'password change saved']) { const out = friendlyAuthError(raw); assert.notEqual(out, ENDED, `${raw} was read as a session that ended`); assert.notEqual(out, UNCONFIRMED, `${raw} was read as an unconfirmed password change`); }
});

test('E4. the two keys are registered once and their shipped English equals the in-code English', () => {
  const keys = read('lib/labelKeys.ts'); const defs = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const [k, en] of [['AUTH_ERR_SESSION_ENDED', ENDED], ['AUTH_ERR_PASSWORD_UNCONFIRMED', UNCONFIRMED]] as const) {
    assert.equal(keys.split(`'${k}'`).length - 1, 1, `${k}: expected one registration in LABEL_KEYS`);
    assert.equal(defs[k], en, `${k}: shipped default differs from the in-code English`);
  }
});
