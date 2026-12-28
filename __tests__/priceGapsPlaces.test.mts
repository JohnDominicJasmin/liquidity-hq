/* THE 50 FOUNDING PLACES AND THE CHECKOUT THEY OPEN (QA, 28 Dec; #1630 boxes "At 50 paying members ...", "Member 50 gets $19, member 51 gets $29", "A founding member's renewal, cancel, return and switch to yearly").
 *
 * The real lib/pricing.ts, lib/foundingSeats.ts and lib/checkoutPlan.ts run. Only the database is a stand-in: a tiny table with the one UNIQUE key the real table has (place_key) and
 * the `excluded` flag, answering the two calls foundingSeatsTaken and takeFoundingPlace make. Invented practice values only (placeholder plan ids, example addresses).
 *
 *   P1  the step: 0, 49 taken = founding; 50, 51, an unknown count = standard; seats left 50 ... 1, 0, null
 *   P2  the checkout opens the plan the count says: 49 taken -> founding links, 50 taken -> standard links, an unknown count -> standard, a missing founding link -> standard,
 *       a missing standard link -> nothing; the price it names is the plan's price
 *   P3  a running founding member keeps the founding plan whatever the count says (monthly <-> yearly at $19 / $190); a standard member at a full count is offered $29 / $290
 *   P4  the 50th and the 51st: the place rows are counted, the 50th person's place is the last founding one, the 51st is priced standard
 *   P5  one person, one place: a renewal, a switch to yearly and a repeated delivery find the same row ('held'), the count does not move
 *   P6  test and owner accounts are written excluded and are not counted; a malformed id in the list is ignored (it excludes nobody)
 *   P7  an unreadable count is never founding (null -> standard, checkout opens standard)
 *   P8  a legacy monthly member asking to switch to yearly while founding places are free is offered the founding yearly price: this is what the code does today; PRINTED, not asserted as right
 * Each cell was shown red by a planted fault (see the PR). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { FOUNDING_SEATS, PRICES, tierFor, foundingSeatsLeft, planIdFor } from '../lib/pricing.ts';
import { excludedAccountIds, foundingSeatsTaken, takeFoundingPlace, quoteFrom, isRunningFoundingMember } from '../lib/foundingSeats.ts';
import { checkoutChoiceFor } from '../lib/checkoutPlan.ts';

const ENV = {
  WHOP_CHECKOUT_FOUNDING_MONTHLY: 'https://whop.example.test/checkout/plan_QaFoundM1', WHOP_CHECKOUT_FOUNDING_ANNUAL: 'https://whop.example.test/checkout/plan_QaFoundA1',
  WHOP_CHECKOUT_STANDARD_MONTHLY: 'https://whop.example.test/checkout/plan_QaStdM1', WHOP_CHECKOUT_STANDARD_ANNUAL: 'https://whop.example.test/checkout/plan_QaStdA1',
};
const idOf = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

/** A stand-in for the admin client: one table of places with a unique place_key, and a subscriptions table for isRunningFoundingMember. */
function fakeDb(seed: { taken?: number; excludedRows?: number } = {}) {
  const places = new Map<string, { excluded: boolean }>();
  for (let i = 0; i < (seed.taken ?? 0); i++) places.set(`seed-${i}`, { excluded: false });
  for (let i = 0; i < (seed.excludedRows ?? 0); i++) places.set(`seed-x-${i}`, { excluded: true });
  const subs = new Map<string, { role?: string; plan?: string; current_period_end?: string }>();
  let failRead = false;
  const sb = {
    from(table: string) {
      if (/founding_places$/.test(table)) {
        return {
          select: () => ({ eq: (_c: string, v: boolean) => Promise.resolve(failRead ? { count: null, error: { message: 'read boom' } } : { count: [...places.values()].filter((r) => r.excluded === v).length, error: null }) }),
          insert: (row: { place_key: string; excluded: boolean }) => { if (places.has(row.place_key)) return Promise.resolve({ error: { code: '23505', message: 'duplicate key' } }); places.set(row.place_key, { excluded: row.excluded }); return Promise.resolve({ error: null }); },
        };
      }
      if (/user_subscriptions$/.test(table)) return { select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: () => Promise.resolve({ data: subs.get(id) ?? null, error: null }) }) }) };
      throw new Error(`stand-in does not know the table ${table}`);
    },
  };
  return { sb: sb as unknown as Parameters<typeof foundingSeatsTaken>[0], places, subs, failRead: (v: boolean) => { failRead = v; } };
}
const keyOf = (id: string) => createHash('sha256').update(`founding-place:${id}`).digest('hex');

test('P1. the step: 0 and 49 taken are founding, 50, 51 and an unknown count are standard; seats left count down to 0', () => {
  assert.equal(FOUNDING_SEATS, 50, 'the owner\'s number');
  for (const [taken, tier, left] of [[0, 'founding', 50], [1, 'founding', 49], [49, 'founding', 1], [50, 'standard', 0], [51, 'standard', 0], [500, 'standard', 0], [null, 'standard', null], [-1, 'standard', null]] as const) {
    assert.equal(tierFor(taken), tier, `${taken} taken`); assert.equal(foundingSeatsLeft(taken), left, `${taken} taken: seats left`);
  }
  assert.deepEqual(quoteFrom(49), { tier: 'founding', seatsLeft: 1, foundingOpen: true });
  assert.deepEqual(quoteFrom(50), { tier: 'standard', seatsLeft: 0, foundingOpen: false });
  assert.deepEqual(quoteFrom(null), { tier: 'standard', seatsLeft: null, foundingOpen: false });
});

test('P2. the checkout opens the plan the count says, at that plan\'s price', () => {
  for (const period of ['monthly', 'annual'] as const) {
    const founding = checkoutChoiceFor(period, quoteFrom(49), ENV); const standard = checkoutChoiceFor(period, quoteFrom(50), ENV); const unknown = checkoutChoiceFor(period, quoteFrom(null), ENV);
    assert.equal(founding?.plan, planIdFor('founding', period)); assert.equal(founding?.usd, PRICES.founding[period]); assert.match(founding?.whopPlanId ?? '', /^plan_QaFound/);
    assert.equal(standard?.plan, planIdFor('standard', period)); assert.equal(standard?.usd, PRICES.standard[period]); assert.match(standard?.whopPlanId ?? '', /^plan_QaStd/);
    assert.equal(unknown?.plan, planIdFor('standard', period), 'an unknown count opens the standard plan');
    /* a missing founding link at 49 taken: standard, with ITS price (never a founding price on a standard plan) */
    const noFounding = checkoutChoiceFor(period, quoteFrom(49), { ...ENV, [`WHOP_CHECKOUT_FOUNDING_${period.toUpperCase()}`]: '' });
    assert.equal(noFounding?.plan, planIdFor('standard', period)); assert.equal(noFounding?.usd, PRICES.standard[period]);
    /* a missing standard link at a full count: nothing opens */
    assert.equal(checkoutChoiceFor(period, quoteFrom(50), { ...ENV, [`WHOP_CHECKOUT_STANDARD_${period.toUpperCase()}`]: '' }), null);
    /* a link that is not https, or has no plan id, is not a link */
    assert.equal(checkoutChoiceFor(period, quoteFrom(50), { ...ENV, [`WHOP_CHECKOUT_STANDARD_${period.toUpperCase()}`]: 'http://whop.example.test/checkout/plan_QaStdM1' }), null);
    assert.equal(checkoutChoiceFor(period, quoteFrom(50), { ...ENV, [`WHOP_CHECKOUT_STANDARD_${period.toUpperCase()}`]: 'https://whop.example.test/checkout/' }), null);
  }
});

test('P3. a running founding member keeps the founding plan at a full count ($19 / $190); a standard member at a full count is offered $29 / $290', () => {
  const full = quoteFrom(50);
  const m = checkoutChoiceFor('monthly', full, ENV, { foundingRunning: true }); const a = checkoutChoiceFor('annual', full, ENV, { foundingRunning: true });
  assert.deepEqual([m?.plan, m?.usd, a?.plan, a?.usd], ['founding_monthly', 19, 'founding_annual', 190]);
  const sm = checkoutChoiceFor('monthly', full, ENV, { foundingRunning: false }); const sa = checkoutChoiceFor('annual', full, ENV);
  assert.deepEqual([sm?.plan, sm?.usd, sa?.plan, sa?.usd], ['standard_monthly', 29, 'standard_annual', 290]);
});

test('P4. the 50th and the 51st: 49 places taken -> the next buyer is founding; 50 taken -> the next is standard', async () => {
  const d = fakeDb({ taken: 49 });
  assert.equal(await foundingSeatsTaken(d.sb), 49); assert.equal(checkoutChoiceFor('monthly', quoteFrom(await foundingSeatsTaken(d.sb)), ENV)?.usd, 19, 'member 50 is offered $19');
  assert.equal(await takeFoundingPlace(d.sb, idOf(50), {}), 'new');
  assert.equal(await foundingSeatsTaken(d.sb), 50); assert.equal(checkoutChoiceFor('monthly', quoteFrom(await foundingSeatsTaken(d.sb)), ENV)?.usd, 29, 'member 51 is offered $29');
  assert.equal(checkoutChoiceFor('annual', quoteFrom(await foundingSeatsTaken(d.sb)), ENV)?.usd, 290);
});

test('P5. one person, one place: a renewal, a switch to yearly and a repeated delivery find the same row and change nothing', async () => {
  const d = fakeDb({ taken: 10 }); const me = idOf(7);
  assert.equal(await takeFoundingPlace(d.sb, me, {}), 'new'); assert.equal(await foundingSeatsTaken(d.sb), 11);
  for (const why of ['a renewal', 'a switch to yearly', 'the same delivery again']) { assert.equal(await takeFoundingPlace(d.sb, me, {}), 'held', why); assert.equal(await foundingSeatsTaken(d.sb), 11, `${why}: the count did not move`); }
  assert.ok(d.places.has(keyOf(me)), 'the row is the one-way hash of the account, no account id stored');
  assert.ok(![...d.places.keys()].some((k) => k.includes(me)), 'the account id itself is in no row');
});

test('P6. test and owner accounts are written excluded and are not counted; a malformed id in the list excludes nobody', async () => {
  const ownerId = idOf(1), testId = idOf(2), other = idOf(3);
  const env = { PRICING_EXCLUDED_ACCOUNT_IDS: ` ${ownerId} , ${testId},not-an-id,, 123 ` };
  assert.deepEqual(excludedAccountIds(env), [ownerId, testId], 'only well-formed ids count; blanks and junk are dropped');
  const d = fakeDb({ taken: 49 });
  assert.equal(await takeFoundingPlace(d.sb, ownerId, env), 'new'); assert.equal(await takeFoundingPlace(d.sb, testId, env), 'new');
  assert.equal(await foundingSeatsTaken(d.sb), 49, 'two excluded places written, the count of paying members is still 49: founding is still open');
  assert.equal(d.places.get(keyOf(ownerId))?.excluded, true); assert.equal(d.places.get(keyOf(testId))?.excluded, true);
  assert.equal(await takeFoundingPlace(d.sb, other, env), 'new'); assert.equal(d.places.get(keyOf(other))?.excluded, false, 'a stranger is counted');
  assert.equal(await foundingSeatsTaken(d.sb), 50);
  /* a list that is only junk excludes nobody: the owner is then counted (so the production list is a real check, see envCheck.test.mts) */
  assert.deepEqual(excludedAccountIds({ PRICING_EXCLUDED_ACCOUNT_IDS: 'placeholder-one,placeholder-two' }), []);
  assert.deepEqual(excludedAccountIds({}), []);
});

test('P7. an unreadable count is never founding: null, standard price, the checkout opens standard', async () => {
  const d = fakeDb({ taken: 3 }); d.failRead(true);
  assert.equal(await foundingSeatsTaken(d.sb), null);
  const q = quoteFrom(await foundingSeatsTaken(d.sb)); assert.equal(q.tier, 'standard'); assert.equal(q.foundingOpen, false);
  assert.equal(checkoutChoiceFor('monthly', q, ENV)?.plan, 'standard_monthly');
});

test('P8. isRunningFoundingMember: Pro on a founding plan with paid time left is true; lapsed, standard, legacy and none are false', async () => {
  const d = fakeDb(); const future = new Date(Date.now() + 10 * 86400_000).toISOString(); const past = new Date(Date.now() - 86400_000).toISOString();
  d.subs.set('a', { role: 'pro', plan: 'founding_monthly', current_period_end: future }); d.subs.set('b', { role: 'pro', plan: 'founding_annual', current_period_end: past });
  d.subs.set('c', { role: 'pro', plan: 'standard_monthly', current_period_end: future }); d.subs.set('d', { role: 'pro', plan: 'monthly', current_period_end: future }); d.subs.set('e', { role: 'free', plan: 'founding_monthly', current_period_end: future });
  const got = await Promise.all(['a', 'b', 'c', 'd', 'e', 'nobody'].map((id) => isRunningFoundingMember(d.sb, id)));
  assert.deepEqual(got, [true, false, false, false, false, false]);
  /* what a LEGACY monthly member is offered for "switch to yearly" while founding places are free: PRINTED so the owner's rule can be checked against it */
  const q = quoteFrom(20); const offered = checkoutChoiceFor('annual', q, ENV, { foundingRunning: got[3] === true });
  console.log(`[PRICEGAPS] a legacy monthly member asking for yearly while places are free is offered: ${offered?.plan} at $${offered?.usd}`);
  assert.equal(offered?.plan, 'founding_annual'); assert.equal(offered?.usd, 190, 'any new purchase gets the founding price while places are free: $190 (PM, 28 Dec)');
});
