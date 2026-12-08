/* #2969 (142ai): an out-of-date or used sign-in link is recognised, so the page can say so and offer a new one. Anything else keeps the old "Sign-in failed: ..." line. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isExpiredLink } from '../lib/authErrors.ts';

test('the messages for an expired or used link are recognised, whatever the case', () => {
  for (const m of ['Email link is invalid or has expired', 'otp_expired', 'Token has expired or is invalid', 'OTP_EXPIRED', 'invalid or expired']) assert.equal(isExpiredLink(m), true, m);
});

test('other failures are not called an expired link', () => {
  for (const m of ['', 'Invalid code', 'Failed to fetch', 'User already registered', 'Invalid login credentials', 'access_denied']) assert.equal(isExpiredLink(m), false, m);
});

test('the two new lines have English words that say what happened and what to do', () => {
  const def = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
  for (const k of ['AUTH_CALLBACK_LINK_EXPIRED', 'AUTH_CALLBACK_NEW_LINK']) assert.ok(def[k]?.trim(), k + ' has no English default');
  assert.doesNotMatch(def.AUTH_CALLBACK_LINK_EXPIRED, /otp|token|\{/i);
});
