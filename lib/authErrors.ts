import type { LabelKey } from '@/lib/labelKeys';
// Supabase's raw ban error text ("User is banned", sometimes with a
// until-timestamp appended) leaks internal wording straight to the sign-in
// screen. Swap it for a message that tells the user what actually happened
// without echoing GoTrue's phrasing.
type TFn = (key: LabelKey, vars?: Record<string, string | number>) => string;

/* `t` is optional on purpose (#1185): called without it the English text comes back exactly as before; the pages pass their label function so ko / zh / ru / ar visitors read it in their language. */
/** What lib/signInDeadline.ts reports when a sign-in call runs past its limit. Defined here because this is where it is worded. */
export const SIGN_IN_TIMED_OUT = 'sign-in timed out';

export function friendlyAuthError(message: string, t?: TFn): string {
  const L = (key: LabelKey, en: string) => (t ? t(key) : en);
  if (message === SIGN_IN_TIMED_OUT) return L('AUTH_ERR_TIMED_OUT', 'Sign-in is taking too long. Check your connection, then try again.');
  /* GoTrue's raw "Email not confirmed" left a user with an expired confirmation link guessing; the sign-in screen now says what to do and offers a resend (isEmailNotConfirmed). */
  if (/couldn't confirm your password change/i.test(message)) return L('AUTH_ERR_PASSWORD_UNCONFIRMED', "We couldn't confirm your password change. Check your connection and try again.");
  /* THE SESSION OR LINK RAN OUT (#1185 account hunt): Auth says "Auth session missing!" when a reset link's session or a sign-in ended while a form was open. It used to reach the page as raw English. */
  if (/auth session missing|session_not_found|refresh_token_not_found|jwt expired/i.test(message)) return L('AUTH_ERR_SESSION_ENDED', 'This link or session has ended. Sign in again, or ask for a new link.');
  if (/captcha/i.test(message)) return L('LOGIN_ERROR_COMPLETE_VERIFICATION', 'Please complete the verification check before continuing.');
  if (isEmailNotConfirmed(message)) return L('AUTH_ERR_EMAIL_NOT_CONFIRMED', 'Please confirm your email first. Check your inbox, or resend the confirmation email.');
  if (/banned/i.test(message)) {
    return L('AUTH_ERR_SUSPENDED', 'This account has been suspended. Contact support if you believe this is a mistake.');
  }
  /* GoTrue spells out its password policy by listing the raw character sets -
     "Password should contain at least one character of each:
     abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789." -
     which lands on the sign-up screen as a wall of alphabet.

     The client now checks the same policy before submitting (see
     lib/passwordPolicy.ts), so this should be unreachable. It stays as a
     backstop for the case that actually bites: someone changes the policy in
     the Supabase dashboard and not in the code, and this is the only thing
     standing between that and the user seeing the alphabet again. */
  /* "New password should be different from the old password." also matches the
     policy pattern below, and was rewritten into the rules message - false, and
     it lands right after a password change that timed out (#1512), when a retry
     with the same password is exactly how the user learns the change went
     through. Checked first, so it gets its own message. */
  if (/should be different from the old password/i.test(message)) {
    return L('AUTH_ERR_SAME_PASSWORD', 'That is already your current password.');
  }
  if (/password should (be|contain)/i.test(message)) {
    return L('AUTH_ERR_PASSWORD_POLICY', 'That password does not meet the requirements. Use at least 12 characters with an uppercase letter, a lowercase letter and a number.');
  }
  /* THE PROVIDER'S OWN ENGLISH IS NOT SHOWN FOR THE ANSWERS A VISITOR MEETS (142qd2): wrong password, too many tries, a lost connection, a failed sign-up. Anything not listed here comes
     back as it came. */
  if (/invalid login credentials/i.test(message)) return L('AUTH_ERR_BAD_CREDENTIALS', 'That email or password is not right.');
  const wait = /you can only request this after (\d+) seconds?/i.exec(message);
  if (wait) return t ? t('AUTH_ERR_WAIT_SECONDS', { seconds: wait[1] }) : `Please wait ${wait[1]} seconds, then try again.`;
  if (/rate limit|too many requests/i.test(message)) return L('AUTH_ERR_RATE_LIMIT', 'Too many tries. Wait a few minutes, then try again.');
  if (/failed to fetch|network request failed|networkerror|load failed/i.test(message)) return L('AUTH_ERR_NETWORK', 'We could not reach the server. Check your connection and try again.');
  if (/database error saving new user/i.test(message)) return L('AUTH_ERR_SIGNUP_FAILED', 'We could not create your account just now. Try again in a moment.');
  /* The sign-up hook refuses with "New signups are temporarily paused" both when sign-ups are paused and for a suspended account's address (migration 20261213h), so one translated line answers both. */
  if (/signups? (?:not allowed|(?:are )?temporarily paused)/i.test(message)) return L('AUTH_ERR_SIGNUPS_CLOSED', 'New accounts cannot be created right now. Try again later.');
  if (/unable to validate email address|email address .* is invalid/i.test(message)) return L('AUTH_ERR_BAD_EMAIL', 'That email address does not look right.');
  /* AN ERROR THIS LIST DOES NOT KNOW (PM 2026-12-29): the reader gets one plain line in their language that says what to do next, never the provider's
     own English text; that text goes to our error log, with any email address, link or token taken out first (scrubAuthMessage). */
  logUnknownAuthError(message);
  return L('AUTH_ERR_UNKNOWN', 'That did not work. Try again in a moment, or sign in again.');
}

/** The provider's message with what could name a person or open a session taken out: email addresses, links, and long tokens (a JWT, a code, an id). */
export function scrubAuthMessage(message: string): string {
  return String(message)
    .replace(/[^\s@<>"']+@[^\s@<>"']+/g, '<email>')
    .replace(/https?:\/\/\S+/gi, '<link>')
    .replace(/[A-Za-z0-9_\-]{20,}(?:\.[A-Za-z0-9_\-]+)*/g, '<token>')
    .replace(/\b\d{6,}\b/g, '<number>')
    .slice(0, 200);
}

/** Sends the scrubbed message to monitoring, in the browser only; the page works without it. */
function logUnknownAuthError(message: string): void {
  if (typeof window === 'undefined') return;
  const clean = scrubAuthMessage(message);
  void import('@sentry/nextjs').then(S => S.captureMessage(`auth error not mapped: ${clean}`, { level: 'warning', fingerprint: ['auth-error-unmapped', clean], tags: { area: 'account' } })).catch(() => { /* monitoring unavailable */ });
}

/** GoTrue's answers for a sign-in or confirmation LINK that is out of date or was already used ("Email link is invalid or has expired", `otp_expired`,
 *  "Token has expired or is invalid"). The callback page shows plain words and a way to get a new one instead of the raw text (OWNER-RULES 30). */
export function isExpiredLink(message: string): boolean {
  return /otp_expired|link is invalid or has expired|token has expired or is invalid|has expired or is invalid|invalid or expired/i.test(message);
}

/** GoTrue's answer to a password sign-in on an account whose email link was never clicked. */
export function isEmailNotConfirmed(message: string): boolean {
  return /email not confirmed/i.test(message);
}
