// Best-effort transactional email via Brevo (single-sender - no domain needed;
// the sender address is a Brevo-verified email like the owner's Gmail).
// Sending must NEVER block or fail an admin action: callers treat a false
// return as "couldn't notify", not an error. If the env vars are unset, this
// silently no-ops so the feature is simply inert until configured.
//
// Env: BREVO_API_KEY (server-only), BREVO_SENDER_EMAIL (the verified sender).

interface AdminAddedArgs {
  to: string;
  role: 'owner' | 'staff';
  invitedBy?: string | null;
}

interface SpikeAlertArgs {
  todayCalls: number;
  capCalls: number;
  pct: number;
}

interface WelcomeEmailArgs {
  to: string;
  /** The account's language (lib/emailCopy.ts emailLocaleForUser); English when absent. */
  locale?: Locale;
  /** X4: 'free' for an account that got no trial (the body names the Free plan and why there is no trial); the trial form when absent. */
  form?: 'trial' | 'free';
}

interface BanEmailArgs {
  to: string;
  reason?: string | null;
  locale?: Locale;
}

interface TrialEndingArgs {
  to: string;
  /** When the trial ends (epoch ms): the mail names the day and the time, never a count (item N). */
  endsAt: number;
  /** The zone the account saved in Settings; none (or an invalid one) is written as UTC. */
  timeZone?: string | null;
  locale?: Locale;
}

/* Server only: the build refuses this file in anything the browser loads. */
import 'server-only';
import { reportHealth, healthError } from '@/lib/apiHealth';
import { WHOP_MANAGE_URL } from './checkout.ts';
import { SUPPORT_EMAIL } from './supportContact.ts';
import { isOptedOut, unsubscribeUrl } from '@/lib/emailOptOut';
import { trialEndParts } from '@/lib/trialEndText';
import { emailCopy, type EmailCopy } from '@/lib/emailCopy';
import type { Locale } from '@/lib/locales';

/* Every sender in this file ends in `return res.ok` inside a try/catch that
   returns false - so a bounced welcome email, an expired Brevo key or a
   suspended account all look identical to the caller, which typically ignores
   the boolean anyway. Nothing anywhere recorded whether mail was going out.
   One source for the provider, not one per template: they share a key, a
   sender domain and a reputation, and they fail together.
   Deliverability is a separate question this cannot answer - Brevo accepting a
   message is not Gmail putting it in an inbox (see the freemail-sender note in
   the project docs). This only reports whether the API took it. */
async function brevoFetch(init: RequestInit): Promise<Response> {
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email',
      { signal: AbortSignal.timeout(15_000), ...init });
    reportHealth('brevo:smtp', 'delivery', res.ok, res.ok ? 'accepted' : `HTTP ${res.status}`);
    return res;
  } catch (e) {
    reportHealth('brevo:smtp', 'delivery', false, healthError(e));
    throw e;
  }
}

/* EVERY EMAIL TO A CUSTOMER GOES THROUGH HERE (142aj): a footer with the unsubscribe link, and the List-Unsubscribe headers mail apps use for their own
   button. Product emails (welcome, trial) can be switched off; mail about a payment or the account is always sent, and its footer says so. The link is
   signed with the key lib/emailOptOut.ts reads from the database (lhq_email_optout_key), not from an environment variable; when that key cannot be read
   there is no link to make, and the mail goes out without one. Admin and alert mail does not use this. */
async function brevoCustomerFetch(kind: 'product' | 'transactional', c: EmailCopy, init: RequestInit): Promise<Response> {
  const body = JSON.parse(String(init.body)) as { to?: { email: string }[]; htmlContent?: string; headers?: Record<string, string> };
  const to = body.to?.[0]?.email ?? '';
  const url = to ? await unsubscribeUrl(to, process.env, c.locale) : null;   // in the mail's language
  // The footer speaks the same language as the mail above it.
  const note = kind === 'product' ? c('EMAIL_FOOTER_PRODUCT', { app: APP_NAME }) : c('EMAIL_FOOTER_ACCOUNT');
  const link = url ? ` <a href="${url}" style="color:#666">${c('EMAIL_FOOTER_UNSUBSCRIBE')}</a>` : '';
  const footer = `<p style="margin:20px 0 0;color:#888;font-size:12px">${note}${link}</p>`;
  if (typeof body.htmlContent === 'string') body.htmlContent = body.htmlContent.replace(/<\/div>\s*$/, `${footer}</div>`);
  if (url) body.headers = { ...(body.headers ?? {}), 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
  return brevoFetch({ ...init, body: JSON.stringify(body) });
}

const APP_NAME = 'LiquidityHQ';

/* Recipients for the AI-spend spike alert. Still not a per-user setting and
   still no admin UI - but out of the source, because this repo is public.
   The two addresses that used to sit here were real inboxes readable by anyone
   who cloned it; the risk is spam and social engineering rather than access,
   which is why this is a scrub and not an incident.

   Comma-separated and server-only, the same shape as ADMIN_EMAILS
   (lib/admin-auth.ts:28). NOT NEXT_PUBLIC_ - a NEXT_PUBLIC_ var is inlined
   into the browser bundle at build time, which would put the addresses back in
   public view by a longer route.

   EMPTY IS THE CORRECT FALLBACK and it is a deliberate trade. With the var
   unset the alert is built and sent to nobody, so the spend spike goes
   unannounced - that is worse than mail arriving, and better than a repo that
   hardcodes someone's inbox. Every service that should page a human needs
   SPIKE_ALERT_RECIPIENTS set; see the PR for which ones. */
function spikeAlertRecipients(): string[] {
  return (process.env.SPIKE_ALERT_RECIPIENTS ?? '')
    .split(',')
    .map(e => e.trim())
    .filter(Boolean);
}

function appUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || 'https://liquidity-hq.com';
  return `${base}${path}`;
}

function opsLoginUrl(): string {
  return appUrl('/ops');
}

// Notification only - tells someone their email was granted admin access.
// No password, no action link required beyond the normal login URL.
export async function sendAdminAddedEmail(args: AdminAddedArgs): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false; // not configured -> skip quietly

  const loginUrl = opsLoginUrl();
  const subject = `You've been added to ${APP_NAME} Ops`;
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">You've been added to ${APP_NAME} Ops</h2>
      <p style="margin:0 0 12px">
        Your email (<b>${args.to}</b>) was granted <b>${args.role}</b> access to the
        ${APP_NAME} operations console${args.invitedBy ? ` by ${args.invitedBy}` : ''}.
      </p>
      <p style="margin:0 0 12px">Sign in here: <a href="${loginUrl}">${loginUrl}</a></p>
      <p style="margin:16px 0 0;color:#666;font-size:13px">
        This is a notification only - it doesn't contain a password. If you weren't expecting this, you can ignore it.
      </p>
    </div>`;

  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: `${APP_NAME} Ops`, email: from },
        to: [{ email: args.to }],
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/* #1630 N4: sent when a founding place is taken at or past the 50th, to the operations recipients. `hidden` says whether the server hid the two
   founding plans on Whop itself; when it could not, the person reading this hides them by hand. Nobody who paid is refused either way. */
export async function sendFoundingPlacesAlertEmail(args: { taken: number; seats: number; hidden: boolean }): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  const to = spikeAlertRecipients();
  if (!apiKey || !from || to.length === 0) return false;
  const what = args.hidden
    ? 'The server hid the two founding plans on Whop. The site sells the standard price; founding members can still switch between monthly and yearly.'
    : 'The server could NOT hide the two founding plans on Whop. Hide both founding plans in Whop now (do not set their stock to 0: founding members still switch on them); the site already sells the standard price.';
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">Founding places full</h2>
      <p style="margin:0 0 12px">Founding places taken: ${args.taken} of ${args.seats}.</p>
      <p style="margin:0 0 12px">${what}</p>
      <p style="margin:0 0 12px">Everyone who paid keeps their price and has Pro.</p>
    </div>`;
  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: `${APP_NAME} Ops`, email: from }, to: to.map(email => ({ email })), subject: `${APP_NAME}: founding places full`, htmlContent: html }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/* A billing step the hourly job could not finish by itself (lib/whopRenewalCheck.ts), to the operations recipients. Plain lines,
   no customer address: the account is named by its short log tag and Whop's membership id, which a person looks up in Whop. */
export async function sendBillingOpsAlertEmail(args: { subject: string; lines: string[] }): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  const to = spikeAlertRecipients();
  if (!apiKey || !from || to.length === 0) return false;
  const esc = (v: string) => v.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] as string));
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:560px">
      <h2 style="margin:0 0 12px;font-size:18px">${esc(args.subject)}</h2>
      ${args.lines.map(l => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('')}
    </div>`;
  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: `${APP_NAME} Ops`, email: from }, to: to.map(email => ({ email })), subject: `${APP_NAME}: ${args.subject}`, htmlContent: html }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/* Sent by lib/aiCapAlert the first time a day that a site-wide AI cap refuses calls. Same owner recipient list as the other operations notices. */
export async function sendAiCapAlertEmail(args: { kind: 'global_free' | 'global' | 'fuse' | 'free_monthly'; day: string }): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  const to = spikeAlertRecipients();
  if (!apiKey || !from || to.length === 0) return false;

  const what = {
    global_free: 'Free and trial AI calls reached their share of the daily call cap. Free and trial calls are now refused; Pro calls continue.',
    global: 'The daily AI call cap is reached. All AI calls are now refused.',
    fuse: 'The daily AI spend fuse tripped. Free and trial AI calls are now refused; Pro calls continue under their own limits.',
    free_monthly: 'Free and trial accounts reached this month\'s AI limit ($100 together). Their AI calls are refused until the 1st (UTC); paying members continue.',
  }[args.kind];
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">AI limit reached</h2>
      <p style="margin:0 0 12px">${what}</p>
      <p style="margin:0 0 12px">Day (UTC): ${args.day}. The count resets at 00:00 UTC.</p>
      <p style="margin:0 0 12px">Details: <a href="${opsLoginUrl()}">${opsLoginUrl()}</a></p>
    </div>`;

  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: `${APP_NAME} Ops`, email: from },
        to: to.map(email => ({ email })),
        subject: `${APP_NAME}: AI limit reached`,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/* Sent by app/api/usage-alarm once a day while a Supabase limit is at 70% or more, or while the usage check cannot read the numbers. Same fixed owner list as the other operations notices. */
export async function sendUsageAlarmEmail(args: {
  over: Array<{ org: string; metric: string; usage: number; limit: number; fraction: number }>;
  problems: string[];
  requests: Array<{ ref: string; name: string; count: number | null }>;
  fraction: number;
}): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  const to = spikeAlertRecipients();
  if (!apiKey || !from || to.length === 0) return false;

  const { formatUsage } = await import('@/lib/supabaseUsage');
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const top = args.over[0];
  const subject = top
    ? `${APP_NAME}: Supabase ${top.metric.toLowerCase().replace(/_/g, ' ')} at ${Math.round(top.fraction * 100)}% of its limit`
    : `${APP_NAME}: the Supabase usage check could not read the numbers`;
  const rows = args.over.map(r => `
    <tr>
      <td style="padding:6px 10px 6px 0"><b>${esc(r.metric)}</b></td>
      <td style="padding:6px 10px 6px 0">${esc(formatUsage(r.metric, r.usage))} of ${esc(formatUsage(r.metric, r.limit))}</td>
      <td style="padding:6px 0;color:#b91c1c"><b>${Math.round(r.fraction * 100)}%</b></td>
    </tr>`).join('');
  const reqs = args.requests.filter(r => r.count !== null).map(r => `${esc(r.name)}: ${(r.count as number).toLocaleString('en-US')}`).join(', ');
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:560px">
      ${args.over.length ? `
        <h2 style="margin:0 0 12px;font-size:18px">Supabase usage at ${Math.round(args.fraction * 100)}% or more</h2>
        <table style="border-collapse:collapse;font-size:14px;margin:0 0 16px">${rows}</table>
        <p style="margin:0 0 12px;color:#444">Past 100% of a free limit Supabase restricts the project.</p>` : ''}
      ${args.problems.length ? `
        <h2 style="margin:0 0 8px;font-size:16px">Could not be read</h2>
        <ul style="margin:0 0 16px;padding-left:20px">${args.problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      ${reqs ? `<p style="margin:0 0 12px;color:#444">API requests, last 24 h: ${reqs}.</p>` : ''}
      <p style="margin:0;color:#666;font-size:13px">Sent once a day while the database is over the warning, and once when its size cannot be read. Outgoing traffic is not measured: look at the dashboard's organisation usage page.</p>
    </div>`;

  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: `${APP_NAME} Ops`, email: from }, to: to.map(email => ({ email })), subject, htmlContent: html }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Owner-only warning: today's xAI call volume crossed 80% of the global
// daily cap (app/api/ops/spike-alert/route.ts). Fixed recipient list, not
// per-user - see spikeAlertRecipients() above.
export interface HealthAlertArgs {
  down: Array<{ source: string; category: string; detail: string; failures: number; lastOkAt: string | null }>;
  recovered: string[];
}

/* Sent by lib/healthAlert on the hourly cron. Fixed owner recipient list, same
   as the spike alert - this is an operations notice, never a user-facing one. */
export async function sendHealthAlertEmail(args: HealthAlertArgs): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;

  const opsUrl = opsLoginUrl();
  // Subject carries the actual state - an ops email that needs opening to find
  // out whether anything is wrong gets ignored within a week.
  const subject = args.down.length
    ? `${APP_NAME}: ${args.down.length} data source${args.down.length > 1 ? 's' : ''} down`
    : `${APP_NAME}: ${args.recovered.length} data source${args.recovered.length > 1 ? 's' : ''} recovered`;

  const fmtLastOk = (iso: string | null) => {
    if (!iso) return 'never succeeded';
    const hrs = Math.floor((Date.now() - Date.parse(iso)) / 3_600_000);
    if (hrs < 1) return 'last ok under an hour ago';
    if (hrs < 48) return `last ok ${hrs}h ago`;
    return `last ok ${Math.floor(hrs / 24)}d ago`;
  };

  const downRows = args.down.map(d => `
    <tr>
      <td style="padding:6px 10px 6px 0;font-family:ui-monospace,monospace"><b>${d.source}</b></td>
      <td style="padding:6px 10px 6px 0;color:#666">${d.category}</td>
      <td style="padding:6px 0;color:#b91c1c">${d.detail} · ${d.failures} in a row · ${fmtLastOk(d.lastOkAt)}</td>
    </tr>`).join('');

  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:640px">
      ${args.down.length ? `
        <h2 style="margin:0 0 12px;font-size:18px">Data sources down</h2>
        <p style="margin:0 0 12px;color:#444">
          ${args.down.length === 1
            ? 'This has failed its last few checks in a row.'
            : 'These have failed their last few checks in a row.'}
          A source going quiet does not surface anywhere in the app - the page just shows a dash.
        </p>
        <table style="border-collapse:collapse;font-size:14px;margin:0 0 16px">${downRows}</table>
      ` : ''}
      ${args.recovered.length ? `
        <h2 style="margin:0 0 8px;font-size:16px">Recovered</h2>
        <p style="margin:0 0 16px;font-family:ui-monospace,monospace">${args.recovered.join(', ')}</p>
      ` : ''}
      <p style="margin:0 0 12px">Full list: <a href="${opsUrl}">${opsUrl}</a></p>
      <p style="margin:16px 0 0;color:#666;font-size:13px">
        One notice per source, repeated at most daily while it stays down.
        To stop hearing about a source you have decided to leave broken, add it to
        the <code>api_health_alert_suppress</code> list in app_config.
      </p>
    </div>`;

  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: `${APP_NAME} Ops`, email: from },
        to: spikeAlertRecipients().map(email => ({ email })),
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendSpikeAlertEmail(args: SpikeAlertArgs): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;

  const opsUrl = opsLoginUrl();
  const subject = `${APP_NAME}: AI usage at ${args.pct}% of daily cap`;
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">AI Usage Spike Warning</h2>
      <p style="margin:0 0 12px">
        Today's xAI calls: <b>${args.todayCalls}</b> / ${args.capCalls} (<b>${args.pct}%</b>).
        Getting close to the daily cap.
      </p>
      <p style="margin:0 0 12px">Check the breakdown: <a href="${opsUrl}">${opsUrl}</a></p>
    </div>`;

  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: `${APP_NAME} Ops`, email: from },
        to: spikeAlertRecipients().map(email => ({ email })),
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Fires once per account, right after the first real sign-in (see
// app/api/auth/welcome-email/route.ts for the dedup - this function itself
// has no idempotency, it just sends).
export async function sendWelcomeEmail(args: WelcomeEmailArgs): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;
  // Asked not to get product emails: skipped on purpose, which reads as handled (no retry). If the list cannot be READ, nothing is sent either (the person may have opted out), but it is
  // NOT handled: false gives the caller's claim back, so the next run tries again. Counting it as sent lost the email for good.
  const optedOut = await isOptedOut(args.to);
  if (optedOut === null) return false;
  if (optedOut) return true;

  const arenaUrl = appUrl('/arena');
  const c = await emailCopy(args.locale);
  const subject = c.text('EMAIL_WELCOME_SUBJECT', { app: APP_NAME });
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">${c('EMAIL_WELCOME_TITLE', { app: APP_NAME })}</h2>
      <p style="margin:0 0 12px">${c(args.form === 'free' ? 'EMAIL_WELCOME_BODY_FREE' : 'EMAIL_WELCOME_BODY')}</p>
      <p style="margin:0 0 12px">${c('EMAIL_WELCOME_JUMP_IN', undefined, { link: `<a href="${arenaUrl}">${arenaUrl}</a>` })}</p>
      <p style="margin:16px 0 0;color:#666;font-size:13px">${c('EMAIL_REPLY_FEEDBACK')}</p>
    </div>`;

  try {
    const res = await brevoCustomerFetch('product', c, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: APP_NAME, email: from },
        /* Replies go to the support mailbox, not the sending address (bounty PM-B39): the email says "just reply". */
        replyTo: { email: SUPPORT_EMAIL, name: `${APP_NAME} support` },
        to: [{ email: args.to }],
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Fires once per account near the end of the 14-day trial, from the
// cron-gated /api/trial-reminder route (which owns the dedup - this function
// just sends). The in-app TrialBanner already shows a countdown, but it only
// reaches someone who signs in; this is the one that catches the user who
// signed up, got busy, and would otherwise return weeks later to a silently
// downgraded account with no idea a trial ever ran.
//
// Names what they LOSE rather than what they'd buy: at this point they have
// been using the features for twelve days, so the concrete list is the pitch.
export async function sendTrialEndingEmail(args: TrialEndingArgs): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;
  // Asked not to get product emails: skipped on purpose, which reads as handled (no retry). If the list cannot be READ, nothing is sent either (the person may have opted out), but it is
  // NOT handled: false gives the caller's claim back, so the next run tries again. Counting it as sent lost the email for good.
  const optedOut = await isOptedOut(args.to);
  if (optedOut === null) return false;
  if (optedOut) return true;

  const upgradeUrl = appUrl('/upgrade');
  const c = await emailCopy(args.locale);
  /* THE END IS NAMED, NOT COUNTED (PM, item N): the job runs once a day, so "in 2 days" was usually tomorrow and a late run made "tomorrow" false. The day
     and the time, in the reader's saved zone or in UTC written as such, stay true whenever the mail is sent or read. */
  const { day, time } = trialEndParts(args.endsAt, args.locale ?? 'en', args.timeZone);
  const subject = c.text('EMAIL_TRIAL_SUBJECT_ON', { app: APP_NAME, day });

  /* PRO IS ON SALE (Whop is live; PM 2026-12-10, #3128 B40): the email always carries the way to keep Pro. The "Pro is not on sale yet" branch, and the isProBuyable switch behind it, are gone: it was dead text. */
  const cta = `<p style="margin:0 0 12px">${c('EMAIL_TRIAL_KEEP', undefined, { link: `<a href="${upgradeUrl}">${upgradeUrl}</a>` })}</p>`;
  /* Keep this list in step with what is actually gated. Audited against every LockedFeatureCard call site and lib/limits.ts GATED_TFS: the Confluence Score, on-chain scores,
     macro context and Dry Powder were all Pro-gated but missing from the first version, so the email undersold the loss by four features. */
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">${c('EMAIL_TRIAL_TITLE_ON', { day })}</h2>
      <p style="margin:0 0 12px">${c('EMAIL_TRIAL_ENDS_AT', { day, time })}</p>
      <p style="margin:0 0 12px">${c('EMAIL_TRIAL_INTRO')}</p>
      <ul style="margin:0 0 12px;padding-left:20px">
        <li>${c('EMAIL_TRIAL_LOCK_AI2')}</li>
        <li>${c('EMAIL_TRIAL_LOCK_CONFLUENCE')}</li>
        <li>${c('EMAIL_TRIAL_LOCK_TIMEFRAMES')}</li>
        <li>${c('EMAIL_TRIAL_LOCK_ONCHAIN')}</li>
        <li>${c('EMAIL_TRIAL_LOCK_ALERTS')}</li>
        <li>${c('EMAIL_TRIAL_LOCK_PRICE_ALERTS')}</li>
      </ul>
      <p style="margin:0 0 12px">${c('EMAIL_TRIAL_ALLOWANCE')}</p>
      ${cta}
      <p style="margin:16px 0 0;color:#666;font-size:13px">${c('EMAIL_TRIAL_NO_ACTION')}</p>
    </div>`;

  try {
    const res = await brevoCustomerFetch('product', c, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: APP_NAME, email: from },
        /* Replies go to the support mailbox, not the sending address (bounty PM-B39): the email says "just reply". */
        replyTo: { email: SUPPORT_EMAIL, name: `${APP_NAME} support` },
        to: [{ email: args.to }],
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Fires from the admin ban action (app/api/ops/users/[id]/route.ts) - no
// login link, since the account can no longer sign in.
/** A payment came in for an address that has no account (or an unconfirmed one): Pro is waiting and what to do. Sent once per payment (app/api/whop/webhook). */
export async function sendProWaitingEmail(args: { to: string; why: 'no_account' | 'unconfirmed'; locale?: Locale }): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;

  // No account: the create-account screen. Unconfirmed: the sign-in screen, whose emailed link confirms the address when opened.
  const url = appUrl(args.why === 'no_account' ? '/login?signup=1' : '/login');
  const c = await emailCopy(args.locale);
  const body = args.why === 'no_account'
    ? c('EMAIL_WAITING_NO_ACCOUNT', undefined, { link: `<a href="${url}">liquidity-hq.com</a>` })
    : c('EMAIL_WAITING_UNCONFIRMED', undefined, { link: `<a href="${url}">${c('EMAIL_WAITING_NEW_LINK')}</a>` });
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">${c('EMAIL_WAITING_TITLE', { app: APP_NAME })}</h2>
      <p style="margin:0 0 12px">${body}</p>
      <p style="margin:16px 0 0;color:#666;font-size:13px">${c('EMAIL_REPLY_QUESTIONS')}</p>
    </div>`;

  try {
    const res = await brevoCustomerFetch('transactional', c, {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: APP_NAME, email: from }, to: [{ email: args.to }], replyTo: { email: SUPPORT_EMAIL, name: `${APP_NAME} support` }, subject: c.text('EMAIL_WAITING_SUBJECT', { app: APP_NAME }), htmlContent: html }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** A renewal payment did not go through. Sent once per paid period (app/api/whop/webhook). */
export async function sendPaymentFailedEmail(args: { to: string; locale?: Locale; timeZone?: string | null; endsAt?: number | null }): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;

  const c = await emailCopy(args.locale);
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">${c('EMAIL_FAILED_TITLE')}</h2>
      <p style="margin:0 0 12px">${args.endsAt != null && args.endsAt > Date.now() ? c('EMAIL_FAILED_BODY_UNTIL', trialEndParts(args.endsAt, args.locale ?? 'en', args.timeZone)) : c('EMAIL_FAILED_BODY')}</p>
      <p style="margin:0 0 12px"><a href="${WHOP_MANAGE_URL}">${c('EMAIL_FAILED_LINK')}</a></p>
      <p style="margin:16px 0 0;color:#666;font-size:13px">${c('EMAIL_REPLY_QUESTIONS')}</p>
    </div>`;

  try {
    const res = await brevoCustomerFetch('transactional', c, {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: APP_NAME, email: from }, to: [{ email: args.to }], replyTo: { email: SUPPORT_EMAIL, name: `${APP_NAME} support` }, subject: c.text('EMAIL_FAILED_SUBJECT', { app: APP_NAME }), htmlContent: html }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendBanEmail(args: BanEmailArgs): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;

  /* The reason is free text an admin types into /ops, and the address comes from the account record - neither is markup, so neither can act as markup in the recipient's mail
     client: emailCopy escapes every value it is given (lib/emailCopy.ts). */
  const c = await emailCopy(args.locale);
  const subject = c.text('EMAIL_BAN_SUBJECT', { app: APP_NAME });
  const reason = args.reason?.trim() ? c('EMAIL_BAN_REASON', { reason: args.reason.trim() }) : '';
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:520px">
      <h2 style="margin:0 0 12px;font-size:18px">${c('EMAIL_BAN_TITLE')}</h2>
      <p style="margin:0 0 12px">${c('EMAIL_BAN_BODY', { app: APP_NAME, email: args.to })}</p>
      ${reason ? `<p style="margin:0 0 12px">${reason}</p>` : ''}
      <p style="margin:0 0 12px">${c('EMAIL_BAN_MISTAKE')}</p>
    </div>`;

  try {
    const res = await brevoCustomerFetch('transactional', c, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: APP_NAME, email: from },
        /* Replies go to the support mailbox, not the sending address (bounty PM-B39): the email says "just reply". */
        replyTo: { email: SUPPORT_EMAIL, name: `${APP_NAME} support` },
        to: [{ email: args.to }],
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Fires from the admin ban action (app/api/ops/users/[id]/route.ts) - no
// login link, since the account can no longer sign in.
/** A customer's problem report to support (app/api/report-problem): their words and what support would otherwise ask for. Everything is escaped; the reply address is the sender's. */
export async function sendProblemReportEmail(args: { replyTo: string | null; unverifiedReply?: boolean; message: string; topic?: string; meta: Record<string, string> }): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !from) return false;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rows = Object.entries(args.meta).map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#666">${esc(k)}</td><td style="padding:2px 0">${esc(v)}</td></tr>`).join('');
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#111;max-width:640px">
      <h2 style="margin:0 0 12px;font-size:18px">Problem report</h2>
      <p style="margin:0 0 16px;white-space:pre-wrap">${esc(args.message)}</p>
      <table style="font-size:13px;border-collapse:collapse">${rows}</table>
    </div>`;
  try {
    const res = await brevoFetch({
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: APP_NAME, email: from },
        to: [{ email: SUPPORT_EMAIL }],
        ...(args.replyTo ? { replyTo: { email: args.replyTo } } : {}),
        subject: `Problem report${args.topic ? ` (${args.topic})` : ''}${args.unverifiedReply ? ' (reply address unverified)' : ''}: ${args.message.replace(/\s+/g, ' ').slice(0, 60)}`,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
