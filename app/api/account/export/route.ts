import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { selectAllRows } from '@/lib/selectAllRows';

export const dynamic = 'force-dynamic';

/* GET /api/account/export: the signed-in account downloads what we hold about it (OWNER-RULES 30, 142e). One JSON file.
 *
 * WHO: only the account named by the verified token. WHAT: the account's own rows from every table that holds its id, plus the account's basic details.
 * WHAT IS LEFT OUT: the browser push keys (secrets, not data about the person), payment-provider internals beyond what the subscription row says, our
 * cost log, the admin audit trail. Journal rules and theses are here once saved to the account (142ao, table journal_notes); until then they are in the browser only and the file says so.
 * A table that cannot be read is named in `unavailable` rather than silently missing. */

/* [name in the file, table, the unique order the pages are read in] */
const TABLES = [
  ['settings', 'user_settings', ['user_id']], ['subscription', 'user_subscriptions', ['user_id']], ['onboarding', 'user_onboarding', ['user_id']], ['status', 'user_status', ['user_id']],
  ['price_alerts', 'price_alerts', ['id']], ['muted_alerts', 'muted_alerts', ['user_id', 'key']], ['journal_trades', 'trades', ['id']], ['journal_theses_and_rules', 'journal_notes', ['user_id', 'kind']],
  ['hypotheses', 'hypotheses', ['id']], ['problem_reports', 'problem_reports', ['id']], ['hypothesis_evidence', 'hypothesis_evidence', ['id']], ['ai_usage_days', 'grok_usage', ['user_id', 'date']], ['push_subscriptions', 'push_subscriptions', ['id']],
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
    /* H2: EVERY LIST IS READ TO ITS END IN PAGES (one database answer stops at 1,000 rows, so a list used to end at 1,000 while the file said 5,000). A list longer than LIMIT is named in `cut`. */
    const cut: string[] = [];
    for (const [name, table, orderBy] of TABLES) {
      const { data: rows, error, truncated } = await selectAllRows(`account-export:${table}`, orderBy, () => db.from(T[table]).select('*').eq('user_id', user.id), { maxRows: LIMIT });
      if (error) { unavailable.push(name); continue; }
      if (truncated) cut.push(name);
      data[name] = (rows ?? []).map((row) => Object.fromEntries(Object.entries(row as Record<string, unknown>).filter(([k]) => !hidden(k))));
    }

    const body = {
      exported_at: new Date().toISOString(),
      account: { id: user.id, email: user.email ?? null, created_at: user.created_at ?? null, email_confirmed_at: user.email_confirmed_at ?? null },
      data,
      unavailable,
      cut,
      notes: [
        'Journal rules and theses that have not been saved to your account are stored in your browser only, so they are not in this file.',
        'Payment records are held by Whop and in our payment log; the subscription entry shows the plan and period.',
        `Rows are capped at ${LIMIT} per list; a list that reached the cap is named in cut.`,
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
