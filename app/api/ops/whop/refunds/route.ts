import { NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { withAdmin } from '@/lib/admin-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { planKindOfRow } from '@/lib/paidPeriod';
import { WHOP_APPLIED_EVENT } from '@/lib/whopGrant';
import { paymentIdOfRefundEvent } from '@/lib/whopRefunds';

export const dynamic = 'force-dynamic';

/* GET /api/ops/whop/refunds (money and access hunt, PM 2026-12-11): READ-ONLY. A refund, a dispute or a chargeback never ends Pro by itself (the owner's ruling: lib/whopEntitlement.ts), so a person has to see them.
 * This lists the stored refund and dispute events whose payment was applied to an account that is STILL on Pro, newest first, with the date Pro runs to. The End Pro action is on the account page (/ops/users/<id>), with its
 * reason, note and confirm step: this route changes nothing. Events whose payment cannot be tied to an account are counted, never hidden. A payment id is read from the body defensively (the refund and dispute body
 * shapes have not been recorded here yet): `data.payment.id`, `data.payment_id`, or `data.id` when it is a payment id. */
const LIMIT = 200;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export const GET = withAdmin(async () => {
  const admin = getSupabaseAdmin();
  const { data: rows, error } = await admin
    .from(T.whop_webhook_events)
    .select('event, resource_id, received_at, body')
    .or('event.like.refund.*,event.like.dispute.*,event.like.resolution.*')
    .order('received_at', { ascending: false })
    .limit(LIMIT);
  if (error) return apiError('ops/whop/refunds', error);

  const events = (rows ?? []).map(r => ({
    kind: String(r.event ?? '').startsWith('refund.') ? 'refund' as const : 'dispute' as const,
    receivedAt: r.received_at as string | null,
    paymentId: paymentIdOfRefundEvent(r.body),
  }));
  const ids = [...new Set(events.map(e => e.paymentId).filter((v): v is string => !!v))];

  const accountByPayment = new Map<string, string>();
  if (ids.length) {
    const { data: markers, error: mErr } = await admin
      .from(T.whop_webhook_events)
      .select('resource_id, body')
      .eq('event', WHOP_APPLIED_EVENT)
      .in('resource_id', ids);
    if (mErr) return apiError('ops/whop/refunds', mErr);
    for (const m of markers ?? []) {
      const acct = str(obj(m.body)?.account_id);
      if (acct) accountByPayment.set(String(m.resource_id), acct);
    }
  }

  const accountIds = [...new Set(accountByPayment.values())];
  const subByAccount = new Map<string, { role?: unknown; trial_ends_at?: unknown; current_period_end?: unknown; billing_provider?: unknown }>();
  if (accountIds.length) {
    const { data: subs, error: sErr } = await admin
      .from(T.user_subscriptions)
      .select('user_id, role, trial_ends_at, current_period_end, billing_provider')
      .in('user_id', accountIds);
    if (sErr) return apiError('ops/whop/refunds', sErr);
    for (const s of subs ?? []) subByAccount.set(String(s.user_id), s);
  }

  const now = Date.now();
  let unmatched = 0;
  const items: { kind: 'refund' | 'dispute'; receivedAt: string | null; paymentId: string; accountId: string; periodEnd: string | null }[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    const accountId = e.paymentId ? accountByPayment.get(e.paymentId) : undefined;
    if (!e.paymentId || !accountId) { unmatched++; continue; }
    const sub = subByAccount.get(accountId);
    if (!sub || planKindOfRow(sub, now) !== 'pro') continue;         // the account is not on Pro any more: nothing to do
    const key = `${e.kind}:${e.paymentId}`;
    if (seen.has(key)) continue;                                      // one line per payment and kind
    seen.add(key);
    items.push({ kind: e.kind, receivedAt: e.receivedAt, paymentId: e.paymentId, accountId, periodEnd: typeof sub.current_period_end === 'string' ? sub.current_period_end : null });
  }
  return NextResponse.json({ items, unmatched, scanned: events.length, limit: LIMIT });
});
