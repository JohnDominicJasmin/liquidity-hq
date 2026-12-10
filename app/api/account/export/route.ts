import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';

export const dynamic = 'force-dynamic';

/* GET /api/account/export: the signed-in account downloads what we hold about it (OWNER-RULES 30, 142e). One JSON file.
 *
 * WHO: only the account named by the verified token. WHAT: the account's own rows from every table that holds its id, plus the account's basic details.
 * WHAT IS LEFT OUT: the browser push keys (secrets, not data about the person), payment-provider internals beyond what the subscription row says, our
 * cost log, the admin audit trail. Journal rules and theses are here once saved to the account (142ao, table journal_notes); until then they are in the browser only and the file says so.
 * A table that cannot be read is named in `unavailable` rather than silently missing. */

const TABLES = [
  ['settings', 'user_settings'], ['subscription', 'user_subscriptions'], ['onboarding', 'user_onboarding'], ['status', 'user_status'],
  ['price_alerts', 'price_alerts'], ['muted_alerts', 'muted_alerts'], ['journal_trades', 'trades'], ['journal_theses_and_rules', 'journal_notes'],
  ['hypotheses', 'hypotheses'], ['problem_reports', 'problem_reports'], ['hypothesis_evidence', 'hypothesis_evidence'], ['ai_usage_days', 'grok_usage'], ['push_subscriptions', 'push_subscriptions'],
] as const;
const SECRET_COLUMNS = new Set(['p256dh', 'auth', 'keys', 'auth_key', 'p256dh_key', 'endpoint']);
/* Payment-provider and subscription ids (a customer cannot use them, and they are references into another company's records). The plan, status and dates stay. */
const PROVIDER_ID = /^(ls|whop|boomfi|stripe|membership|payment|customer|checkout|payer)_(.*_)?id$/;
const hidden = (column: string): boolean => SECRET_COLUMNS.has(column) || PROVIDER_ID.test(column);
const LIMIT = 5000;

export async function GET(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`account-export:${user.id}`, 5, 60 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

    const db = getSupabaseAdmin();
    const data: Record<string, unknown> = {};
    const unavailable: string[] = [];
    for (const [name, table] of TABLES) {
      const { data: rows, error } = await db.from(T[table]).select('*').eq('user_id', user.id).limit(LIMIT);
      if (error) { unavailable.push(name); continue; }
      data[name] = (rows ?? []).map((row) => Object.fromEntries(Object.entries(row as Record<string, unknown>).filter(([k]) => !hidden(k))));
    }

    const body = {
      exported_at: new Date().toISOString(),
      account: { id: user.id, email: user.email ?? null, created_at: user.created_at ?? null, email_confirmed_at: user.email_confirmed_at ?? null },
      data,
      unavailable,
      notes: [
        'Journal rules and theses that have not been saved to your account are stored in your browser only, so they are not in this file.',
        'Payment records are held by Whop and in our payment log; the subscription entry shows the plan and period.',
        'Rows are capped at 5000 per list.',
      ],
    };
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(body, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="liquidityhq-my-data-${day}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return apiError('account/export', e);
  }
}
