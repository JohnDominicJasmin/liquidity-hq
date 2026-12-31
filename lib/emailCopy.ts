import { getLabels } from '@/lib/labelsServer';
import DEFAULT_EN from '@/lib/labelDefaults.en.json';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { resolveOfferedLocale, type Locale } from '@/lib/locales';
import { paidEndsAtMs } from '@/lib/paidPeriod';

/* THE WORDS OF AN EMAIL, IN THE ACCOUNT'S OWN LANGUAGE (142aj part 2, OWNER-RULES 30).
 *
 * The five emails (welcome, trial ending, ban, payment failed, Pro waiting) used to be English sentences inside the sender. They are label keys now (EMAIL_*), so the same table
 * that carries the app's words carries theirs, and a Korean, Chinese or Russian account gets them in its language. A key with no row for the language falls back to the shipped
 * English default, then to English from the table, never to a raw key a customer would read.
 *
 * Label values are text, never markup: the sentence is escaped, then each {name} is replaced by an escaped value, or by a piece of HTML the CALLER built (a link) passed as `html`. */

const EN = DEFAULT_EN as Record<string, string>;

const esc = (s: string): string => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export type EmailCopy = ((key: string, vars?: Record<string, string | number>, html?: Record<string, string>) => string) & {
  /** The same sentence as PLAIN TEXT, for a subject line: nothing is escaped (an apostrophe stays an apostrophe, not `&#39;`), and line breaks are removed so a value cannot add a header. */
  text: (key: string, vars?: Record<string, string | number>) => string;
  /** The language this copy speaks (row 312: the mail's unsubscribe link carries it). */
  locale: Locale;
};

/** The text function for one language. Never throws: a table that cannot be read answers in English. */
export async function emailCopy(locale?: Locale | null): Promise<EmailCopy> {
  const loc = resolveOfferedLocale(locale ?? 'en');
  let table: Record<string, string> = {};
  try { table = (await getLabels(loc)).data; } catch { /* English defaults below */ }
  const copy = ((key, vars, html) => {
    const template = esc(table[key] ?? EN[key] ?? key);
    return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
      if (html && name in html) return html[name];
      if (vars && name in vars) return esc(String(vars[name]));
      return whole;
    });
  }) as EmailCopy;
  copy.text = (key, vars) => (table[key] ?? EN[key] ?? key)
    .replace(/\{(\w+)\}/g, (whole, name: string) => (vars && name in vars ? String(vars[name]) : whole))
    .replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  copy.locale = 'en';
  return copy;
}

/** The language and the time zone an account chose in Settings (item N: the trial mail names its end in the reader's zone). English and no zone when it
 *  has none or the read fails: an email must still go out, and no zone is written as UTC. */
export async function emailReaderForUser(userId: string | null | undefined): Promise<{ locale: Locale; timeZone: string | null }> {
  if (!userId) return { locale: 'en', timeZone: null };
  try {
    const { data } = await getSupabaseAdmin().from(T.user_settings).select('language, timezone').eq('user_id', userId).maybeSingle();
    const tz = (data as { timezone?: string | null } | null)?.timezone;
    return { locale: resolveOfferedLocale((data?.language as string | null | undefined) ?? 'en'), timeZone: typeof tz === 'string' && tz ? tz : null };
  } catch {
    return { locale: 'en', timeZone: null };
  }
}

/** THE WELCOME MAIL'S LANGUAGE (PM, X1): the account's saved setting first; then the language the page was showing when it asked (if it is an offered one);
 *  then the account's metadata (`lang`, written at sign-up and with every choice); then English. The page asks at the first sign-in, before its own first
 *  save of the setting has landed, which is why the sent language comes second. */
export async function welcomeEmailLocale(userId: string, sent: unknown, metaLang: unknown): Promise<Locale> {
  let saved: string | null = null;
  try {
    const { data } = await getSupabaseAdmin().from(T.user_settings).select('language').eq('user_id', userId).maybeSingle();
    saved = (data?.language as string | null | undefined) ?? null;
  } catch { /* unread: the next candidates decide */ }
  const offered = (v: unknown): Locale | null => (typeof v === 'string' && v && resolveOfferedLocale(v) === v ? (v as Locale) : null);
  return offered(saved) ?? offered(sent) ?? offered(metaLang) ?? 'en';
}

/** For the payment-failed mail (X3): the reader's language and clock, and when Pro ends if the renewal stays unpaid (lib/paidPeriod.ts paidEndsAtMs, the
 *  same calculation that ends it). endsAt is null when the period's end cannot be read; the mail then names no date, and none either when it goes
 *  out late (an hourly retry) after that moment (lib/email.ts). */
export async function paymentFailedReader(userId: string): Promise<{ locale: Locale; timeZone: string | null; endsAt: number | null }> {
  const reader = await emailReaderForUser(userId);
  let endsAt: number | null = null;
  try {
    /* With the cancel mark (#3760), so the date is the one paidPeriodLapsed ends Pro at, as on the payment-failed banner. */
    const { data } = await getSupabaseAdmin().from(T.user_subscriptions).select('current_period_end, cancel_at_period_end').eq('user_id', userId).maybeSingle();
    endsAt = paidEndsAtMs((data?.current_period_end as string | null | undefined) ?? null, (data as { cancel_at_period_end?: unknown } | null)?.cancel_at_period_end === true);
  } catch { /* unread: no date */ }
  return { ...reader, endsAt };
}

/** The language an account chose in Settings, as one the app offers. English when it has none, or when the read fails: an email must still go out. */
export async function emailLocaleForUser(userId: string | null | undefined): Promise<Locale> {
  if (!userId) return 'en';
  try {
    const { data } = await getSupabaseAdmin().from(T.user_settings).select('language').eq('user_id', userId).maybeSingle();
    return resolveOfferedLocale((data?.language as string | null | undefined) ?? 'en');
  } catch {
    return 'en';
  }
}
