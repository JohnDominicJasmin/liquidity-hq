/* What a verified Whop event means for an account (#1567, Phase 3). PURE: no database, no network, no clock; the only outside input is
 * the environment (the plan ids), passed in so a test can set it.
 *
 * TWO HALVES:
 *
 *   1. decideWhopPayment() - the RULES, written over a small normalised record (WhopPayment). They come from the accepted plan and the
 *      owner's rulings on #1567:
 *        - Only a PAID payment for a known plan, with a charged amount above zero, in USD, with a payer email, can grant.
 *        - Which plan = the Whop PLAN ID, by exact table read from WHOP_PLAN_ID_* (different per environment: the Whop sandbox on qa,
 *          the live account on prod). NOT the amount: a promo changes the amount and would send a real paying
 *          customer to review (BoomFi maps by amount; Whop does not).
 *        - The hidden $1 test plan is RECORD ONLY BY DEFAULT, in every environment. One environment can release it by naming its exact
 *          id in WHOP_TEST_PLAN_GRANTS_PRO, which is how the owner's own $1 end-to-end purchase grants Pro on dev (his instruction of
 *          2026-11-08). Production sets nothing and keeps the #1567 ruling. See whopTestPlanIds() for why the default is the safe one.
 *        - An unknown plan id is review, never rounded to the nearest plan.
 *        - Until when = computed here from the payment moment (extendedPeriodEnd). No Whop period field is read.
 *        - Membership events, a failed payment, a cancel, an expiry, a refund, a dispute: NOTHING IS REVOKED (owner rulings: all sales are
 *          final, paid time runs to its end, then lib/paidPeriod.ts demotes). A refund or dispute is reported for a person, never acted on.
 *        - $0 / 100% promo / hand-added members get no Pro (owner ruling): review.
 *
 *   2. readWhopPayment() - the FIELD PATHS. READS TWO SERIALIZATIONS, because we receive two.
 *      Measured 2026-11-07 on ONE payment (pay_AZuVMZJ9qXP89o) delivered to two endpoints 0.23s apart:
 *        PROD endpoint  api_version v1, api_version_date NULL  -> data.plan.id, total as a NUMBER,
 *                       data.user.email, data.company.id, data.membership.id        (65 keys)
 *        DEV endpoint   api_version v1, api_version_date 2026-11-07 -> data.variant_id, total as
 *                       {amount:"1.00"}, data.customer_email, data.account_id, data.membership_id  (68 keys)
 *      BOTH SAY v1. The serialization tracks `api_version_date`, which is set when the webhook is
 *      created - so an older endpoint keeps an older shape indefinitely. Prod's reader worked only
 *      because prod's webhook is pinned; recreating it (rotating the secret, re-adding the endpoint)
 *      would hand prod the newer shape. That is why both are read rather than migrating to one. Written from Whop's OFFICIAL documentation (owner go-ahead 2026-10-20), NOT from a recorded
 *      body, because none existed when this was written. The last time this project acted on an inferred payload shape a successful
 *      payment revoked Pro (#1422), so the reader is DEFENSIVE: every field is type-checked, a missing or oddly typed field is null,
 *      and a null where a rule needs a value is REVIEW, never a default and never a crash. The documented sources:
 *        - webhook envelope:  https://docs.whop.com/developer/guides/webhooks.md  (id msg_..., type "resource.action", data, account_id or
 *          company_id = the biz_... id, timestamp). The Payment object inside `data` for payment.succeeded:
 *        - Payment object:    https://docs.whop.com/api-reference/payments/retrieve-payment.md  (id pay_..., status "paid", substatus
 *          "succeeded", total / usd_total as numbers, currency lowercase, user.email (needs the member:email:read permission, null
 *          without it), plan.id, company.id, billing_reason, refunded_amount).
 *      NOT in the docs, so NOT relied on: whether Payment amounts are dollars or cents (the code only asks "above zero", never "equals
 *      49"), a full example body for payment.succeeded, and the membership.* payloads (they never grant or revoke here, so their shape
 *      does not matter). The owner's $1 test purchase (hidden plan, record only) is the first REAL body: compare it with this reader.
 *
 * Anything refused is { kind: 'review', reason } so the route can report it for a human. Never silently dropped, never guessed. */

import { extendedPeriodEnd } from './subscriptionPeriod.ts';
import type { PlanId } from './pricing.ts';
import { ENDED_STATUSES } from './whopStatuses.ts';

export { extendedPeriodEnd };

export type WhopPlan = PlanId;   // #1630: the three legacy plans and the four new ones (lib/pricing.ts)

export type WhopPlanTable = Readonly<Record<string, { plan: WhopPlan; add: { months?: number; days?: number } }>>;

/** What ONE payment of each plan buys. */
const PLAN_PERIODS: Record<WhopPlan, { months?: number; days?: number }> = {
  monthly: { months: 1 },
  annual: { months: 12 },
  fortnightly: { days: 14 },
  founding_monthly: { months: 1 },
  founding_annual: { months: 12 },
  standard_monthly: { months: 1 },
  standard_annual: { months: 12 },
};

/** The hidden $1/month plan the owner made to record a real delivery (#1567). Record-only BY DEFAULT in every environment. */
export const WHOP_TEST_PLAN_ID = 'plan_Lt14d8fRCCBIa';

/** The plan ids that are record-only in this environment.
 *
 *  THE OWNER CHANGED THIS RULING ON 2026-11-08 AND THE OLD ONE IS LEFT VISIBLE RATHER THAN EDITED AWAY. The header above, and this
 *  function, used to say the $1 plan "is NOT a Pro plan and never becomes one" - his #1567 ruling, correct as written. He has now asked
 *  for the opposite on dev, in these words: *"$1 payment on dev. I will check out and I wanna see my account from free to pro. That's
 *  it. That's what I'm asking you. Don't invent anything. Don't try to cut anything."* The later instruction wins, and it wins only
 *  where he aimed it: dev. Production keeps the #1567 ruling.
 *
 *  WHY HE IS RIGHT TO WANT THE REAL THING: `lhq_whop_webhook_events` on prod has 0 rows, ever. So today "nobody has bought" and "the
 *  webhook silently rejects every delivery and we are losing real payments" produce identical evidence. One real purchase separates
 *  them, and nothing we could simulate does.
 *
 *  ── HOW THE RELEASE IS SHAPED, BECAUSE A WRONG ENV VALUE MUST NOT BE ABLE TO SELL $1 PRO ON PRODUCTION ──
 *
 *  The id is removed from the record-only set only by `WHOP_TEST_PLAN_GRANTS_PRO` NAMING IT EXACTLY. Three properties follow, and they
 *  are the whole design:
 *
 *    1. A TRUTHY VALUE DOES NOTHING. `WHOP_TEST_PLAN_GRANTS_PRO=true` (or `1`, or `yes`) deletes nothing from the set, so the plan stays
 *       record-only. The most likely wrong value is inert, which a boolean flag could not promise.
 *    2. RELEASING IS NOT GRANTING. A released plan still has to appear in `whopPlanTable` (`WHOP_PLAN_ID_MONTHLY` etc.) to grant
 *       anything; released and absent from the table is `unknown_plan` REVIEW. So two independent variables must agree.
 *    3. PRODUCTION IS SAFE WITHOUT SETTING ANYTHING. Prod's `WHOP_PLAN_ID_MONTHLY` is its real monthly plan, not this one, so even if
 *       this variable were copied to prod by mistake the $1 plan would not be in prod's table and could not grant.
 *
 *  QA ASKED FOR A DIFFERENT SHAPE - the record-only list read from env, with production setting it explicitly - AND I DID NOT BUILD IT.
 *  Their requirement is right ("production cannot grant Pro on that plan by accident"); that shape achieves the opposite. A list that
 *  comes only from env defaults to EMPTY, so the day someone forgets the variable on prod, or clears it, or restores the service from a
 *  blueprint that omits it, prod starts selling Pro for a dollar. Safety has to come from the default, not from remembering. Here the
 *  default is the restrictive case and env can only widen it, deliberately, by name.
 *
 *  `WHOP_TEST_PLAN_ID` still ADDS another environment's record-only plan (the Whop sandbox's copy). Both variables accept a
 *  comma-separated list; the release is applied last, so it can release either. */
export function whopTestPlanIds(env: Record<string, string | undefined> = process.env): string[] {
  const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const ids = new Set<string>([WHOP_TEST_PLAN_ID, ...list(env.WHOP_TEST_PLAN_ID)]);
  for (const released of list(env.WHOP_TEST_PLAN_GRANTS_PRO)) ids.delete(released);
  return [...ids];
}

/** The Pro plans for THIS environment, from server-side settings (the ids in each checkout link): WHOP_PLAN_ID_MONTHLY / _ANNUAL /
 *  _FORTNIGHTLY. Not hardcoded, because the Whop sandbox (qa) and the live account (prod) have different ids. An unset plan is simply
 *  absent from the table, so its payments are unknown-plan REVIEW, never a grant. The table refuses to be ambiguous: an id given to
 *  two plans, or equal to a record-only test plan, is dropped from it. */
export function whopPlanTable(env: Record<string, string | undefined> = process.env): WhopPlanTable {
  const wanted: Array<[string, WhopPlan]> = [
    [(env.WHOP_PLAN_ID_MONTHLY ?? '').trim(), 'monthly'],
    [(env.WHOP_PLAN_ID_ANNUAL ?? '').trim(), 'annual'],
    [(env.WHOP_PLAN_ID_FORTNIGHTLY ?? '').trim(), 'fortnightly'],
    // #1630: the four new plans; server-only settings, set on the service, never in the repository
    [(env.WHOP_PLAN_ID_FOUNDING_MONTHLY ?? '').trim(), 'founding_monthly'],
    [(env.WHOP_PLAN_ID_FOUNDING_ANNUAL ?? '').trim(), 'founding_annual'],
    [(env.WHOP_PLAN_ID_STANDARD_MONTHLY ?? '').trim(), 'standard_monthly'],
    [(env.WHOP_PLAN_ID_STANDARD_ANNUAL ?? '').trim(), 'standard_annual'],
  ];
  const testIds = new Set(whopTestPlanIds(env));
  const table: Record<string, { plan: WhopPlan; add: { months?: number; days?: number } }> = {};
  for (const [id, plan] of wanted) {
    if (!id || testIds.has(id)) continue;
    if (wanted.filter(([other]) => other === id).length > 1) continue;
    table[id] = { plan, add: PLAN_PERIODS[plan] };
  }
  return table;
}

/** What readWhopPayment() lifts out of a verified body. Every field is null when the body does not carry it: a missing field is a
 *  review, never a default. */
export interface WhopPayment {
  /** What the event IS, as far as access is concerned. 'other' = any event name this code does not know. */
  kind: 'payment_succeeded' | 'payment_failed' | 'membership' | 'refund' | 'dispute' | 'other';
  /** The event name as Whop sent it (stored as the row's `event`, and the key the replay check uses). */
  eventName: string | null;
  paymentId: string | null;
  planId: string | null;
  /** The amount actually charged, in major units (49, not 4900). */
  amount: number | null;
  currency: string | null;
  /** True only when the body says the money arrived (status "paid" and no contradicting substatus). Anything else is review. */
  paid: boolean | null;
  payerEmail: string | null;
  /** The company/business id the event belongs to, if the body carries one. */
  companyId: string | null;
  /** The membership this payment belongs to (`mem_...`), from `data.membership.id` - documented as "The membership attached to this
   *  payment" (https://docs.whop.com/api-reference/payments/retrieve-payment.md). NOT used by any access decision. It is recorded at
   *  grant time because it is the ONLY id a later cancellation can be matched on: `membership.updated` carries the membership, not the
   *  payment and not our account. Null when the body does not carry it, which costs nothing but the ability to show a cancel state. */
  membershipId: string | null;
  /** WHEN THE MONEY WAS PAID, from the payment's own `paid_at` (else `created_at`), as an ISO string, or null. Not used to decide WHETHER to grant, only to count the period from the payment and not from the day Whop's retry was delivered. */
  paidAt: string | null;
  /** `data.metadata` as Whop sent it (our own key/value pairs from the checkout, see lib/whopAccountBinding.ts), or null. Never trusted as it stands: only a verified signature makes it an account. */
  metadata?: Record<string, unknown> | null;
}

export type WhopDecision =
  | { kind: 'grant'; plan: WhopPlan; add: { months?: number; days?: number }; paymentId: string; payerEmail: string; planId: string; membershipId: string | null }
  | { kind: 'ignore'; reason: string }
  | { kind: 'review'; reason: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : null);

/** A Whop money field, read from the REAL body shape and the documented one.
 *
 *  THE REAL ONE IS A NESTED OBJECT WITH A STRING AMOUNT (measured, pay_AZuVMZJ9qXP89o, 2026-11-07):
 *
 *      "total": { "amount": "1.00", "currency": "usd", "decimals": 2, "display_decimals": 2 }
 *
 *  The documented one is a bare number, which is what this file read until that payment arrived.
 *  Both are accepted; neither is guessed at.
 *
 *  `Number()` RATHER THAN `parseFloat`, deliberately. `parseFloat('1.00 USD')` is 1 and
 *  `parseFloat('')` is NaN, so parseFloat silently accepts a string that is not purely a number -
 *  and this value decides whether money arrived. `Number('1.00')` is 1, `Number('1.00 USD')` is
 *  NaN, `Number('')` is 0 - so the empty-string case is excluded explicitly before converting.
 *  Anything that does not read as a finite number is null, and a null where a rule needs a value is
 *  review, never a default. */
const money = (v: unknown): number | null => {
  const direct = num(v);
  if (direct !== null) return direct;
  const o = obj(v);
  if (!o) return null;
  const raw = o.amount;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const t = str(raw);
  if (t === null) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** Whop event name to what it means for access. Unknown names are 'other' (recorded, not acted on). */
function kindForType(type: string | null): WhopPayment['kind'] {
  if (!type) return 'other';
  if (type === 'payment.succeeded') return 'payment_succeeded';
  if (type === 'payment.failed') return 'payment_failed';
  if (type.startsWith('membership.')) return 'membership';
  if (type.startsWith('refund.')) return 'refund';
  if (type.startsWith('dispute.') || type.startsWith('resolution.')) return 'dispute';
  return 'other';
}

/** Lifts the fields out of a verified body, per the documented shapes in the header. NEVER THROWS: a body of any other shape yields
 *  nulls, which the rules turn into review. Returns null only when the body has no event type at all. */
export function readWhopPayment(event: Record<string, unknown>): WhopPayment | null {
  try {
    const type = str(event.type);
    if (!type) return null;
    const kind = kindForType(type);
    const data = obj(event.data);
    const user = obj(data?.user);
    const plan = obj(data?.plan);
    const company = obj(data?.company);
    const membership = obj(data?.membership);

    /* ── THE PLAN ID: `data.variant_id`, NOT `data.plan.id` ────────────────────────────────────
     *
     * `data.plan` does not exist in the body the DEV endpoint receives - all 68 keys under `data`
     * were listed and plan identity appears only as `variant_id` and inside `line_items`. So on that
     * endpoint `planId` was null, `decideWhopPayment` returned `review / payment_has_no_plan`, and
     * nothing could grant.
     *
     * `plan.id` IS NOT A LEGACY FALLBACK - IT IS WHAT PRODUCTION ACTUALLY RECEIVES TODAY. An earlier
     * version of this comment called the new path "what Whop actually sends", which was measured on
     * one endpoint and wrong about the other: prod's body carries `plan.id` and `main` reads it
     * correctly. Both paths are live, on different endpoints, at the same `api_version`.
     *
     * LINE ITEMS ARE THE LAST RESORT AND REFUSE TO GUESS. Both `data.variant_id` and
     * `line_items[0].variant_id` carried the plan id on the one body we have, and QA's point stands
     * that a single-item sample cannot say which is authoritative. So: payment-level `variant_id`
     * first, because it is the payment's own field rather than a property of one of its parts. If
     * it is absent, line items are used ONLY when every item agrees on one variant - two different
     * variants in one order is ambiguous and returns null, which is review. Picking the first of
     * several would be choosing which product someone bought. */
    const items = arr(data?.line_items) ?? [];
    const itemVariants = [...new Set(items.map((it) => str(obj(it)?.variant_id)).filter((v): v is string => v !== null))];
    const planId = str(data?.variant_id) ?? str(plan?.id) ?? (itemVariants.length === 1 ? itemVariants[0] : null);

    /* ── THE AMOUNT: a nested object with a STRING amount, not a number ───────────────────────
     * `usd_total` is the total in USD so it needs no currency question; otherwise `total` counts
     * only when the payment's own currency is usd. Both are `{amount:"1.00",...}` on a real body
     * and a bare number in the docs - see `money()`. Dollars versus cents is still not documented
     * and nothing here depends on it: only "above zero" is asked. */
    const usdTotal = money(data?.usd_total);
    const currencyRaw = str(data?.currency);
    const total = money(data?.total);
    const amount = usdTotal !== null ? usdTotal : (currencyRaw && currencyRaw.toLowerCase() === 'usd' ? total : null);
    const currency = usdTotal !== null ? 'USD' : currencyRaw;

    // "paid" is the documented status of a succeeded payment. A substatus that says refunded/disputed/failed contradicts it.
    const status = str(data?.status);
    const substatus = str(data?.substatus);
    const contradicted = substatus !== null && substatus !== 'succeeded';
    const paid = status === null ? null : status === 'paid' && !contradicted;

    const paidAtRaw = str(data?.paid_at) ?? str(data?.created_at);
    return {
      kind,
      eventName: type,
      paidAt: paidAtRaw && Number.isFinite(Date.parse(paidAtRaw)) ? new Date(paidAtRaw).toISOString() : null,
      paymentId: str(data?.id),
      metadata: obj(data?.metadata),
      planId,
      amount,
      currency,
      paid,
      /* `data.customer_email` on the DEV endpoint, `data.user.email` on PROD - both live, neither
         legacy. On the dev endpoint's body `user` carries id, name, username and profile_picture and
         no email at all; on prod's body `user.email` is present. So the docs' note about
         `member:email:read` describes prod's shape, not a missing permission.
         ── TRUST LEVEL OF THIS FIELD, because it is a payment identity and the next reader should
         not have to infer it. `customer_email` is TYPED AT CHECKOUT by the payer, so it is
         payer-controlled, not Whop-verified. Preferring it over `user.email` is a step DOWN in
         assurance and is taken only because `user.email` does not exist in a real body: the
         alternative is no grant for anybody, which is the defect this fixes.
         WHAT BOUNDS IT TODAY: `lib/whopGrant.ts` grants only to an account whose CONFIRMED email
         equals this value (`:306` match, `:308` confirmation), so a payer typing someone else's
         address cannot TAKE access - at worst they pay for the real owner's Pro. There is no
         escalation here; the residual is paying and then disputing, which the owner's never-revoke
         ruling accepts deliberately and which does not depend on which email field is read.
         THE RIGHT FIX IS NOT A BETTER EMAIL FIELD. `data.metadata` exists on the body and arrives
         EMPTY because we never populate it. Putting our own user id in the checkout metadata and
         joining on that removes a payer-controlled key from the identity path entirely and makes
         email the fallback. QA proposed it and an automated review reached the same place from the
         security side. Tracked on #1630; not done here, because whether the embedded checkout
         surface carries metadata has to be measured on a real body and we have exactly one. */
      payerEmail: str(data?.customer_email) ?? str(user?.email),
      /* `data.account_id` added ahead of the envelope fallback: it is present on the dev endpoint's
         body (`biz_...`) where `data.company` is absent. Prod's body HAS `data.company.id`, so that
         first path is not dead code. The envelope fallback covers neither being present. */
      companyId: str(company?.id) ?? str(data?.account_id) ?? str(event.account_id) ?? str(event.company_id),
      /* `data.membership_id` (flat, dev endpoint) or `data.membership.id` (object, prod endpoint).
         Not used by any access decision - it is the only id a later cancellation can be matched on. */
      membershipId: str(data?.membership_id) ?? str(membership?.id),
    };
  } catch {
    return null;
  }
}

/** Whether a payment belongs to a subscription that RENEWS, for stopping the older subscriptions it replaces (never for access).
 *  False only when the body itself says the payment is one-off (`billing_reason` or the plan's `plan_type` "one_time", as Whop documents them);
 *  otherwise a payment for one of our plan ids is recurring, because every plan in whopPlanTable is a renewing Whop plan. Null when the plan is not ours. */
export function paymentRenews(event: Record<string, unknown>, env: Record<string, string | undefined> = process.env): boolean | null {
  try {
    const data = obj(event.data);
    const plan = obj(data?.plan);
    const oneOff = (v: unknown) => { const t = str(v); return t !== null && t.toLowerCase() === 'one_time'; };
    if (oneOff(data?.billing_reason) || oneOff(plan?.plan_type) || oneOff(data?.plan_type)) return false;
    const p = readWhopPayment(event);
    if (!p?.planId) return null;
    return Object.prototype.hasOwnProperty.call(whopPlanTable(env), p.planId) ? true : null;
  } catch {
    return null;
  }
}

/** Whop's own next charge date for the membership a payment belongs to (`data.membership.renewal_period_end`), or null when the body does not carry it.
 *  Display only: the period end that decides access is still computed here from the payment. */
export function paymentRenewsAt(event: Record<string, unknown>): string | null {
  try {
    return tsString(obj(obj(event.data)?.membership)?.renewal_period_end);
  } catch {
    return null;
  }
}

export function decideWhopPayment(p: WhopPayment, env: Record<string, string | undefined> = process.env): WhopDecision {
  // Access never moves on these. A refund or dispute is reported so a person sees it (owner: all sales final, never revoke).
  if (p.kind === 'refund' || p.kind === 'dispute') return { kind: 'review', reason: `${p.kind}_flagged_not_revoked` };
  if (p.kind === 'payment_failed') return { kind: 'ignore', reason: 'failed_payment_keeps_paid_time' };
  if (p.kind === 'membership') return { kind: 'ignore', reason: 'membership_event_never_grants_or_revokes' };
  if (p.kind !== 'payment_succeeded') return { kind: 'ignore', reason: 'not_a_payment_confirmation' };

  if (p.planId !== null && whopTestPlanIds(env).includes(p.planId)) return { kind: 'ignore', reason: 'test_plan_record_only' };
  // "payment.succeeded" whose own body does not say paid (or says refunded / disputed) is not money in.
  if (p.paid !== true) return { kind: 'review', reason: 'payment_not_confirmed_paid' };
  if (!p.paymentId) return { kind: 'review', reason: 'payment_has_no_id' };
  if (!p.planId) return { kind: 'review', reason: 'payment_has_no_plan' };
  const table = whopPlanTable(env);
  const row = Object.prototype.hasOwnProperty.call(table, p.planId) ? table[p.planId] : undefined;
  if (!row) return { kind: 'review', reason: `unknown_plan:${p.planId}` };

  // Money in is what grants. $0 (a 100% promo, a comp, a hand-added member) is the owner's case to decide.
  if (p.amount === null || !Number.isFinite(p.amount)) return { kind: 'review', reason: 'payment_has_no_amount' };
  if (p.amount <= 0) return { kind: 'review', reason: 'zero_amount_needs_owner' };
  if (p.currency === null || p.currency.trim().toUpperCase() !== 'USD') return { kind: 'review', reason: `currency_not_usd:${p.currency ?? '(absent)'}` };

  const email = (p.payerEmail ?? '').trim().toLowerCase();
  if (!email || !EMAIL.test(email)) return { kind: 'review', reason: 'no_payer_email' };

  return { kind: 'grant', plan: row.plan, add: row.add, paymentId: p.paymentId, payerEmail: email, planId: p.planId, membershipId: p.membershipId };
}

/** The whole decision for a verified body. A body the reader cannot read is review, so an unmapped reader can never grant. */
export function decideWhopEvent(
  event: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  read: (e: Record<string, unknown>) => WhopPayment | null = readWhopPayment,
): WhopDecision {
  const payment = read(event);
  if (!payment) return { kind: 'review', reason: 'payload_shape_not_mapped' };
  return decideWhopPayment(payment, env);
}

/** The optional company check. Unset = not checked (the plan-id table and the signature already confine this to our plans and our
 *  endpoint); set = the body's company id must equal it, and a body with no company id fails it. */
export function whopCompanyMatches(payment: Pick<WhopPayment, 'companyId'>, expected: string | undefined): boolean {
  const want = (expected ?? '').trim();
  if (!want) return true;
  return payment.companyId !== null && payment.companyId.trim() === want;
}

/* ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * MEMBERSHIP STATE (#1630, the cancel flow). SEPARATE FROM ACCESS, ON PURPOSE.
 *
 * `decideWhopPayment` still answers `membership_event_never_grants_or_revokes` for every `membership.*` event and that does not change.
 * What follows reads the SAME events for one thing only: whether the customer has told Whop to stop renewing. It writes no role, moves no
 * period end and grants nothing. The access decision stays exactly where it has always been - `current_period_end` and
 * lib/paidPeriod.ts.
 *
 * WHY THE DISTINCTION IS NOT A TECHNICALITY. #1422 was an event moving access directly. The recorded cancel flag IS an input to a
 * demotion (no 48 h grace once cancelled, PM's ruling 2026-10-29), so a wrong `membership.updated` would demote a paying customer at
 * their period end rather than 48 h later - a quieter #1422, as QA put it. Three things bound that:
 *   - a cancelled membership whose period end is in the FUTURE is still Pro, so a wrong flag costs nobody access today;
 *   - the flag is CLEARED by the same path that sets it (see 'uncancelled' below), so it is not a one-way door;
 *   - the event is matched to an account by MEMBERSHIP ID and never by email, so a wrong flag cannot land on a stranger's row.
 *
 * THE FIELD PATHS ARE AGAIN FROM DOCUMENTATION, NOT FROM A RECORDED BODY. docs.whop.com documents that `membership.updated` fires when
 * `cancel_at_period_end` flips and that `previous_attributes` carries what changed; it publishes no example body and no membership
 * schema. So this reader is as defensive as readWhopPayment: every field type-checked, anything unexpected null, null means "no cancel
 * state in this event" and that means DO NOTHING. The first real cancellation on the Whop sandbox is the check on it.
 */

export interface WhopMembershipState {
  eventName: string | null;
  /** `mem_...`. The only id this path matches on. */
  membershipId: string | null;
  /** True = will not renew, access runs to the period end. False = renewing again. **Null = this event says nothing about cancellation**
   *  (`membership.activated`, a metadata change), which is not the same as false and must never be written as one. */
  cancelAtPeriodEnd: boolean | null;
  /** When the customer cancelled, as an ISO string, if the body carries it. Display only. */
  canceledAt: string | null;
  /** Whop's status for the membership, as sent, or null. Only a status in ENDED_STATUSES is acted on (row 362). */
  status?: string | null;
  companyId: string | null;
  /** WHEN THIS EVENT HAPPENED, as an ISO string, from the event's own time (`timestamp`, `created_at` or the membership's `updated_at`), or null when the body carries none. NOT the
   *  membership's `created_at` (that is when it began, older than every cancel) and NOT the webhook-timestamp header (that is when this ATTEMPT was sent, and a retry is sent later than
   *  the event). Used to apply an older event after a newer one never (hunt P1). */
  eventAt: string | null;
  /** When Whop will charge this membership next (`renewal_period_end`), as an ISO string, or null when the body does not carry it. Display only. */
  renewsAt: string | null;
}

/** A timestamp field that may be an ISO string or a unix number, normalised to ISO - or null. Whop documents neither the field nor its
 *  type here, so both are accepted and anything else is null. A number below 1e12 is read as SECONDS (1e12 ms is 2001, 1e12 s is the
 *  year 33658: no real timestamp is ambiguous between the two this century). */
function tsString(v: unknown): string | null {
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  }
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    const ms = v < 1e12 ? v * 1000 : v;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }
  return null;
}

/** Lifts the cancel state out of a verified `membership.*` body. NEVER THROWS; returns null only when the body has no event type. */
export function readWhopMembership(event: Record<string, unknown>): WhopMembershipState | null {
  try {
    const type = str(event.type);
    if (!type) return null;
    const data = obj(event.data);
    const company = obj(data?.company);
    // Documented as a boolean. Anything else (absent, a string, a number) is "this event carries no cancel state" rather than a guess.
    const flag = data?.cancel_at_period_end;
    return {
      eventName: type,
      membershipId: str(data?.id),
      cancelAtPeriodEnd: typeof flag === 'boolean' ? flag : null,
      canceledAt: tsString(data?.canceled_at),
      status: str(data?.status),
      companyId: str(company?.id) ?? str(event.account_id) ?? str(event.company_id),
      eventAt: tsString(event.timestamp) ?? tsString(event.created_at) ?? tsString(data?.updated_at),
      renewsAt: tsString(data?.renewal_period_end),
    };
  } catch {
    return null;
  }
}

export type WhopMembershipDecision =
  /** Record "will not renew" against this membership. Access is NOT touched. */
  | { kind: 'cancelled'; membershipId: string; canceledAt: string | null }
  /** Record "renewing again" - the customer un-cancelled, or Whop retracted it. **The clearing path**: without this the first
   *  cancellation would be permanent, and the period bought by their next payment would end with no grace. */
  | { kind: 'uncancelled'; membershipId: string }
  | { kind: 'ignore'; reason: string }
  | { kind: 'review'; reason: string };

/** What a verified `membership.*` event means for the cancel state, and nothing else. */
export function decideWhopMembership(
  event: Record<string, unknown>,
  read: (e: Record<string, unknown>) => WhopMembershipState | null = readWhopMembership,
): WhopMembershipDecision {
  const m = read(event);
  if (!m) return { kind: 'ignore', reason: 'not_a_membership_event' };
  if (!m.eventName || !m.eventName.startsWith('membership.')) return { kind: 'ignore', reason: 'not_a_membership_event' };
  /* No cancel state in the body: membership.activated, trial_ending_soon, a metadata edit. Recorded by the route, acted on by nobody.
   * The reason string is deliberately the SAME one decideWhopPayment has always answered for membership events - it is the literal
   * truth for this event, it is what the webhook's callers and tests read, and inventing a second string for "nothing happened" would
   * change a published contract to say something it already said. */
  /* AN ENDED MEMBERSHIP IS STOPPED, whatever its flag says (row 362): Whop ends a past-due membership at once, or by itself after its retries, and
   * the notice for that carries an ended status with cancel_at_period_end false or absent. Read as "renewing again" it would clear a stop. Any
   * other status, a missing one or an unknown string: exactly as before. */
  const ended = typeof m.status === 'string' && ENDED_STATUSES.includes(m.status);
  if (m.cancelAtPeriodEnd === null && !ended) return { kind: 'ignore', reason: 'membership_event_never_grants_or_revokes' };
  // A cancel state we cannot attach to a membership is worth a person's attention: it is the one case where the customer HAS acted and
  // the product will not show it.
  if (!m.membershipId) return { kind: 'review', reason: 'membership_has_no_id' };
  return m.cancelAtPeriodEnd || ended
    ? { kind: 'cancelled', membershipId: m.membershipId, canceledAt: m.canceledAt }
    : { kind: 'uncancelled', membershipId: m.membershipId };
}
