import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createHash, randomUUID } from 'node:crypto';
import { SUPABASE_URL } from './_auth';
import { retryOwedMails, MAIL_MAX_ATTEMPTS } from '../../lib/whopMailRetry';

/* #3594 F2, PM's end-to-end test on the RUNNER DATABASE: AN OWED MAIL IS SENT ONCE BY THE HOURLY JOB, AND ONE THAT IS NO LONGER TRUE IS CLEARED, NOT SENT.
 * LOCAL STACK ONLY (it skips unless the app points at 127.0.0.1 / localhost and holds the local service key; it never touches the dev or the production project).
 * WHAT RUNS: the REAL lib/whopMailRetry.ts `retryOwedMails`, against the real local tables (lhq_dev_whop_webhook_events, lhq_dev_user_subscriptions, a throwaway auth user), with the two senders replaced by recorders. That makes the jsonb filter that finds owed rows
 * (`body->mail_owed->>kind is not null`), the ordering, and the clearing writes real; only the mail provider is not.
 *   A  a payment-failed mail whose failure is still open, and a Pro-waiting mail whose pending claim still exists with nothing granted: each is SENT ONCE, then cleared; a second run sends nothing
 *   B  a payment-failed mail where the account has PAID since (the period moved ahead), and a Pro-waiting mail whose claim is gone or already applied: CLEARED, NOT SENT
 *   C  a sender that refuses keeps the mail owed with attempts + 1; at the last try it is cleared and counted as given up
 * The expectations are the written rules of F2 (the PR body), not the helper's own output. */
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE_URL.replace(/\/$/, ''));
const P = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_';
test.skip(!LOCAL || !KEY, 'local stack only: the app must point at 127.0.0.1 / localhost and hold the local service key');
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ mode: 'serial', retries: 0, timeout: 120_000 });

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const pending = (paymentId: string) => sha(`whop-pending-claim:${paymentId}`);
const applied = (paymentId: string) => sha(`whop-applied:${paymentId}`);
const HOUR = 3_600_000, DAY = 24 * HOUR;
const EV = `${P}whop_webhook_events`, SUB = `${P}user_subscriptions`;
const adminH = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

test('F2: an owed mail is sent once by the hourly job; one that is no longer true is cleared, not sent; a refusing sender keeps it owed up to the limit', async () => {
  const sb = createClient(SUPABASE_URL, KEY, { auth: { persistSession: false } });
  const tag = randomUUID().slice(0, 8);
  const made = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, { method: 'POST', headers: adminH, body: JSON.stringify({ email: `qa.owed.${tag}@example.test`, password: `Pw-${randomUUID()}`, email_confirm: true }) });
  const user = (await made.json()) as { id?: string }; expect(user.id, 'could not create the throwaway account on the local stack').toBeTruthy();
  const accOpen = user.id!;                         // the failure is still open here
  const hashes: string[] = []; let accPaid = '';
  const put = async (name: string, body: Record<string, unknown>, hash?: string) => { const h = hash ?? sha(`${tag}:${name}`); hashes.push(h); const { error } = await sb.from(EV).insert({ payload_hash: h, event: 'qa.owed', resource_id: name, body }); expect(error, `could not write the ${name} row`).toBeNull(); return h; };
  const owedOf = async (h: string) => { const { data } = await sb.from(EV).select('body').eq('payload_hash', h).maybeSingle(); return (data?.body as { mail_owed?: { attempts?: number } } | undefined)?.mail_owed ?? null; };
  try {
    const failedAt = new Date(Date.now() - 2 * HOUR).toISOString();
    /* the account's paid period ended just before the failure: nobody has paid since, so "payment failed" is still true */
    await sb.from(SUB).upsert({ user_id: accOpen, role: 'free', current_period_end: new Date(Date.now() - 2 * HOUR - 1000).toISOString() });
    const A1 = await put('A1-failed-open', { payment_failed_at: failedAt, mail_owed: { kind: 'payment_failed', account_id: accOpen } });
    const payA2 = `pay_${tag}_A2`; const A2 = await put('A2-waiting-true', { mail_owed: { kind: 'pro_waiting', email: `waiting.${tag}@example.test`, why: 'no_account', paymentId: payA2 } });
    await put('A2-pending-claim', {}, pending(payA2));
    /* B1: the account has paid since: its period end moved a month ahead of the failure */
    accPaid = (await (await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, { method: 'POST', headers: adminH, body: JSON.stringify({ email: `qa.owed.paid.${tag}@example.test`, password: `Pw-${randomUUID()}`, email_confirm: true }) })).json() as { id: string }).id;
    await sb.from(SUB).upsert({ user_id: accPaid, role: 'pro', current_period_end: new Date(Date.now() + 28 * DAY).toISOString() });
    const B1 = await put('B1-failed-paid-since', { payment_failed_at: failedAt, mail_owed: { kind: 'payment_failed', account_id: accPaid } });
    const payB2 = `pay_${tag}_B2`; const B2 = await put('B2-waiting-applied', { mail_owed: { kind: 'pro_waiting', email: `applied.${tag}@example.test`, why: 'unconfirmed', paymentId: payB2 } });
    await put('B2-claim', {}, pending(payB2));
    await put('B2-applied', {}, applied(payB2));
    const B3 = await put('B3-waiting-no-claim', { mail_owed: { kind: 'pro_waiting', email: `noclaim.${tag}@example.test`, why: 'no_account', paymentId: `pay_${tag}_B3` } });

    const sentFailed: string[] = [], sentWaiting: string[] = [];
    const deps = { sendPaymentFailed: async (id: string) => { sentFailed.push(id); return true; }, sendProWaiting: async (email: string) => { sentWaiting.push(email); return true; } };
    const r1 = await retryOwedMails(sb as never, deps);
    expect(r1, 'the owed rows could not be read').not.toBeNull();
    /* A: sent once each; B: cleared, not sent */
    expect(sentFailed.filter((x) => x === accOpen), 'the still-true payment-failed mail was not sent exactly once').toHaveLength(1);
    expect(sentFailed, 'a payment-failed mail was sent for an account that has paid since').not.toContain(accPaid);
    expect(sentWaiting.filter((x) => x === `waiting.${tag}@example.test`), 'the still-true Pro-waiting mail was not sent exactly once').toHaveLength(1);
    expect(sentWaiting, 'a Pro-waiting mail was sent for a claim that was already applied').not.toContain(`applied.${tag}@example.test`);
    expect(sentWaiting, 'a Pro-waiting mail was sent for a payment with no pending claim').not.toContain(`noclaim.${tag}@example.test`);
    for (const [name, h] of [['A1', A1], ['A2', A2], ['B1', B1], ['B2', B2], ['B3', B3]] as const) expect(await owedOf(h), `${name}: the owed mark is still on the row after the job`).toBeNull();
    /* the second run (the next hour) finds nothing of ours to send */
    const before = [sentFailed.length, sentWaiting.length];
    await retryOwedMails(sb as never, deps);
    expect([sentFailed.length, sentWaiting.length], 'the next hourly run sent an owed mail again').toEqual(before);

    /* C: a refusing sender keeps it owed, counts the try, and the last try clears it and gives up */
    const C1 = await put('C1-refused', { payment_failed_at: failedAt, mail_owed: { kind: 'payment_failed', account_id: accOpen } });
    const refuse = { sendPaymentFailed: async () => false, sendProWaiting: async () => false };
    const r2 = await retryOwedMails(sb as never, refuse);
    expect(r2!.failed, 'the refused send was not counted as failed').toBeGreaterThanOrEqual(1);
    expect((await owedOf(C1))?.attempts, 'the refused mail did not keep its place with attempts 1').toBe(1);
    await sb.from(EV).update({ body: { payment_failed_at: failedAt, mail_owed: { kind: 'payment_failed', account_id: accOpen, attempts: MAIL_MAX_ATTEMPTS - 1 } } }).eq('payload_hash', C1);
    const r3 = await retryOwedMails(sb as never, refuse);
    expect(r3!.gaveUp, 'the last try did not give up').toBeGreaterThanOrEqual(1);
    expect(await owedOf(C1), 'a given-up mail is still marked owed (it would be read again every hour)').toBeNull();
    console.log(`[F2] first run ${JSON.stringify(r1)}; sent failed=${sentFailed.length} waiting=${sentWaiting.length}; refused run ${JSON.stringify(r2)}; last try ${JSON.stringify(r3)}`);
  } finally {
    for (let i = 0; i < hashes.length; i += 20) await sb.from(EV).delete().in('payload_hash', hashes.slice(i, i + 20));
    for (const id of [accOpen, accPaid]) if (id) await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: adminH }).catch(() => {});
  }
});
