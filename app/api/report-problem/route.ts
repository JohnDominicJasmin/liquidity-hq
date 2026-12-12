import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { planKindOfRow } from '@/lib/paidPeriod';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { sendProblemReportEmail } from '@/lib/email';
import { parseReportTopic } from '@/lib/reportTopics';
import { reportHealth } from '@/lib/apiHealth';

export const dynamic = 'force-dynamic';

/* POST /api/report-problem (OWNER-RULES 30, 142al): "Report a problem" sends the customer's words to support WITH what support would otherwise have to ask for: the page and coin
 * they were on, their plan, the app version and the browser. Signed in or not. Goes out through our own mail path (lib/email.ts), no new setting.
 *
 * Nothing a visitor sends is trusted as an identity: the account, email and plan come from the verified token when there is one; a signed-out visitor may give a contact address,
 * which is only used as the reply address. Every field is length-limited and goes into the mail as plain text. */

/** Reports mailed to the team per UTC day; past it they are stored and nothing is sent. */
const DAILY_MAIL_CAP = 50;
const clip = (v: unknown, n: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n) : '');

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`report-problem:ip:${getClientIp(req)}`, 5, 60 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
    const capped = await readJsonCapped(req, 8_192);
    if (capped.tooLarge) return NextResponse.json({ error: 'too_large' }, { status: 413 });
    const body = (capped.value ?? {}) as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message.replace(/\u0000/g, '').trim().slice(0, 2_000) : '';
    if (message.length < 5) return NextResponse.json({ error: 'message_required' }, { status: 400 });

    let accountId: string | null = null;
    let accountEmail: string | null = null;
    let plan = 'signed out';
    const token = bearerToken(req.headers);
    if (token) {
      const user = await fetchAuthUser(token);
      if (user?.id) {
        accountId = user.id;
        accountEmail = user.email ?? null;
        if (!rateLimit(`report-problem:user:${user.id}`, 10, 60 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
        const { data: row } = await getSupabaseAdmin().from(T.user_subscriptions).select('role, trial_ends_at, current_period_end, billing_provider').eq('user_id', user.id).maybeSingle();
        const kind = planKindOfRow(row, Date.now());
        plan = kind === 'pro' ? 'Pro' : row?.trial_ends_at && new Date(row.trial_ends_at as string).getTime() > Date.now() ? 'trial' : 'Free';
      }
    }
    const contact = clip(body.email, 200);
    const replyTo = accountEmail ?? (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact) ? contact : null);
    /* A signed-out sender's address is whatever they typed: support is told before replying (subject and body). */
    const unverifiedReply = !accountEmail && replyTo !== null;
    const topic = parseReportTopic(body.topic);

    const meta: Record<string, string> = {
      ...(topic ? { 'Topic': topic } : {}),
      'Account': accountId ?? 'not signed in',
      'Plan': plan,
      ...(unverifiedReply ? { 'Reply address': 'unverified (not signed in)' } : {}),
      'Page': clip(body.page, 300) || 'unknown',
      'Coin': clip(body.coin, 40) || 'none',
      'Language': clip(body.locale, 10) || 'unknown',
      'App version': (process.env.RENDER_GIT_COMMIT ?? 'unknown').slice(0, 7),
      'Browser': clip(req.headers.get('user-agent'), 300) || 'unknown',
    };

    /* A DAILY CEILING ON THE MAIL (path 140 review): the endpoint is public and each report is an email to the team. Every report is STORED; at most DAILY_MAIL_CAP a UTC day are
       MAILED. Past it the report is kept and nothing is sent, and the sender is told it went through (it did: it is stored). A report is counted as mailed once its mail was accepted. */
    const db = getSupabaseAdmin();
    const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
    let overCap = false;
    try {
      const { count, error } = await db.from(T.problem_reports).select('id', { count: 'exact', head: true }).eq('mailed', true).gte('created_at', dayStart.toISOString());
      if (!error && (count ?? 0) >= DAILY_MAIL_CAP) overCap = true;
    } catch { /* a failed count mails, as before: the per-IP and per-account limits above still apply */ }
    let reportId: number | null = null;
    try {
      const { data: row, error } = await db.from(T.problem_reports)
        .insert({ user_id: accountId, plan, message, reply_to: replyTo, meta, mailed: false }).select('id').maybeSingle();
      if (!error && row) reportId = Number(row.id);
      else if (error) console.error(`[report-problem] store failed: ${error.message}`);
    } catch (e) { console.error(`[report-problem] store failed: ${e instanceof Error ? e.message : String(e)}`); }
    if (overCap) {
      if (reportId === null) return NextResponse.json({ error: 'not_sent' }, { status: 503 });   // neither stored nor mailed: the sender must know
      console.error('[report-problem] daily mail cap reached: report stored, not mailed');
      /* THE OPS HEALTH ROW: somebody must be able to see that reports are being kept and not mailed. The count is today's stored-and-not-mailed reports, this one included. */
      let waiting = 1;
      try {
        const { count } = await db.from(T.problem_reports).select('id', { count: 'exact', head: true }).eq('mailed', false).gte('created_at', dayStart.toISOString());
        if (typeof count === 'number' && count > 0) waiting = count;
      } catch { /* the row still says at least this one */ }
      reportHealth('report-problem:mail', 'delivery', false, `${waiting} reports stored, not mailed today (daily mail cap ${DAILY_MAIL_CAP} reached)`, waiting);
      return NextResponse.json({ sent: true });
    }
    const ok = await sendProblemReportEmail({ replyTo, unverifiedReply, message, topic, meta });
    if (!ok) { reportHealth('report-problem:mail', 'delivery', false, 'a problem report could not be mailed (the mail service refused it)'); return NextResponse.json({ error: 'not_sent' }, { status: 502 }); }
    reportHealth('report-problem:mail', 'delivery', true, 'reports are being mailed');
    if (reportId !== null) await db.from(T.problem_reports).update({ mailed: true }).eq('id', reportId);
    return NextResponse.json({ sent: true });
  } catch (e) {
    return apiError('report-problem', e);
  }
}
