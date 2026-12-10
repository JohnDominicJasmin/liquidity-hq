/* The payer must own the account (#243). Whop's grant uses this check (lib/whopGrant.ts). The signature and route tests that sat here went with the Lemon Squeezy webhook (#2921). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { payerOwnsAccount } from '../lib/payerOwnsAccount.ts';

test('the payer must own the account the checkout named', () => {
  /* The signature proves LemonSqueezy sent the event. It never proves the payer
     owns the account named in custom_data — lib/checkout.ts writes that into a
     CLIENT-SIDE url, so the payer picks it. Edit the id in your own browser,
     buy once, and Pro lands wherever you said. */
  assert.equal(payerOwnsAccount('buyer@example.com', 'buyer@example.com'), true);
  assert.equal(payerOwnsAccount('attacker@example.com', 'victim@example.com'), false);
});

test('the comparison is case- and whitespace-insensitive, because the sources differ', () => {
  /* LemonSqueezy echoes what the payer typed; Supabase stores what they
     registered with. Treating "Buyer@Example.com " as a different person from
     "buyer@example.com" would refuse legitimate purchases, and a refusal on
     this path costs a customer their Pro after they have paid. */
  assert.equal(payerOwnsAccount(' Buyer@Example.COM ', 'buyer@example.com'), true);
});

test('an empty side is a refusal, never a match', () => {
  /* The shape where a failed lookup authorises everything: getUserById returns
     no user, acctEmail is '', and a bare equality check on two empty strings
     says yes. */
  assert.equal(payerOwnsAccount('', ''), false);
  assert.equal(payerOwnsAccount('buyer@example.com', ''), false);
  assert.equal(payerOwnsAccount('', 'buyer@example.com'), false);
  assert.equal(payerOwnsAccount(null, undefined), false);
  assert.equal(payerOwnsAccount('   ', 'buyer@example.com'), false);
});
