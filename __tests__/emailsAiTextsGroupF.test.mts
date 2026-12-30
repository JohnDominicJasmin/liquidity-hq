/* QA, group F (emails and AI texts). Stub tests: the mail provider, the database and the AI provider are stood in; nothing is sent and nothing is charged.
 *   F1  the welcome mail carries no trial wording ("14 days of Pro") for an account with no trial, or with a paid plan (the real route runs, the mail provider is stood in)
 *   F2  a "payment failed" mail and a "Pro is waiting" mail that the sender refused are followed by something that gives the claim back or queues a retry (so the next delivery sends it once)
 *   F3  every customer mail that says "reply" has the support address as its reply address
 *   F4  the chat and the briefing say "Nothing was charged" (the use came back) only when it did
 *   F5  a monthly cap is not described as today's / daily by the chat or the briefing
 *   F6  a spend record that cannot be read gives an "unavailable" decision, never "you have used today's limit" (free account); the Pro / unknown-plan case is the control
 *   F7  the briefing asks for ko, zh and ru and the route puts the language in the prompt
 *   F8  a macro answer that was cut off is refused, the use is given back, and nothing is cached
 * NOT unit-testable (needs a browser or a real provider): that a real mail arrives with the right words, how the ko / zh / ru briefing reads, and F8's cache behaviour against the real provider (F8 pins the route's source shape).
 * F2 and F4/F5 run the page's or route's own text with stubs; a name they use that the stubs do not know is recorded (F2) or raises "unexpected dependency" (F4/F5). */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { register } from 'node:module';
import { appPath } from './_appPath.mts';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.NEXT_PUBLIC_APP_URL = 'https://app.stand-in.invalid';
process.env.BREVO_API_KEY = 'brevo_stand_in_key';
process.env.BREVO_SENDER_EMAIL = 'hello@stand-in.invalid';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let start = m!.index + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
type Call = { name: string; args: unknown[] };
/** Free names resolve from `stubs`; `loose` names (and any other unknown function-looking name when loose is on) are recorded and return undefined; otherwise an unknown name throws when used. */
function scopeOf(stubs: Record<string, unknown>, opts: { calls?: Call[]; loose?: boolean } = {}) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => {
      if (typeof k === 'symbol') return undefined;
      if (k in t) return t[k];
      if (opts.loose || /^set[A-Z]/.test(k)) return async (...args: unknown[]) => { opts.calls?.push({ name: k, args }); return undefined; };
      return () => { throw new Error(`unexpected dependency ${k}`); };
    },
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;
const tOf = (k: string, v?: Record<string, string | number>) => (EN[k] ?? k).replace(/\{(\w+)\}/g, (_m, n) => String(v?.[n] ?? `{${n}}`));

/* ───────────── the stand-in provider, database and mail ───────────── */
type Mail = { to: string; subject: string; html: string; replyTo?: { email?: string } };
const w = { mails: [] as Mail[], user: null as { id: string; email: string; email_confirmed_at?: string } | null, row: null as Record<string, unknown> | null, rpcFails: false };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.brevo.com') { const b = JSON.parse(String(init?.body ?? (await req.text()))) as { to: { email: string }[]; subject: string; htmlContent: string; replyTo?: { email?: string } }; w.mails.push({ to: b.to[0].email, subject: b.subject, html: b.htmlContent, replyTo: b.replyTo }); return json(201, { messageId: 'x' }); }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.startsWith('/auth/v1/')) return json(404, {});
  if (url.pathname.startsWith('/rest/v1/rpc/')) return w.rpcFails ? json(500, { message: 'down' }) : json(200, [{ total: 0 }]);
  if (url.pathname === '/rest/v1/lhq_dev_user_subscriptions') {
    if (req.method === 'GET') return json(200, w.row ? [w.row] : []);
    if (req.method === 'PATCH') {
      const body = (await req.json()) as { welcome_email_sent_at?: string | null };
      if (body.welcome_email_sent_at === null) { if (w.row) w.row.welcome_email_sent_at = null; return json(200, w.row ? [w.row] : []); }
      if (w.row && w.row.welcome_email_sent_at === null) { w.row.welcome_email_sent_at = body.welcome_email_sent_at ?? null; return json(200, [w.row]); }
      return json(200, []);
    }
  }
  if (url.pathname === '/rest/v1/lhq_dev_email_optout_key') return json(200, [{ key: '\\x' + 'ab'.repeat(32) }]);
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const DAY = 86_400_000;
const email = await import('../lib/email.ts');
const { SUPPORT_EMAIL } = await import('../lib/supportContact.ts');
const { POST: welcomePost } = await import('../app/api/auth/welcome-email/route.ts');
const { spendCapBlock } = await import('../lib/aiSpendCap.ts');
const { aiErrorText } = await import('../lib/aiErrorText.ts');
let n = 0;

/* ───────────── F1 ───────────── */
async function welcome(row: Record<string, unknown>) {
  n += 1; const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  w.user = { id, email: `new${n}@stand-in.invalid`, email_confirmed_at: new Date().toISOString() };
  w.row = { user_id: id, welcome_email_sent_at: null, trial_ends_at: null, role: 'free', ...row };
  w.mails = [];
  const res = await welcomePost(new Request('http://localhost/api/auth/welcome-email', { method: 'POST', headers: { Authorization: 'Bearer tok' } }) as never);
  await res.json();
  return w.mails;
}
const TRIAL_WORDS = /14 days of Pro|\btrial\b/i;
test('F1a. CONTROL: an account with a fresh 14-day trial gets the welcome with the trial wording', async () => {
  const mails = await welcome({ trial_ends_at: new Date(Date.now() + 14 * DAY).toISOString() });
  assert.equal(mails.length, 1); assert.match(mails[0].html, /14 days of Pro/);
});
test('F1b. an account with no trial gets no trial wording', async () => {
  const mails = await welcome({ trial_ends_at: null });
  assert.deepEqual(mails.filter((m) => TRIAL_WORDS.test(`${m.subject} ${m.html}`)).map((m) => m.subject), [], 'a welcome promising 14 days of Pro went to an account with no trial');
});
test('F1c. an account with a paid plan gets no trial wording', async () => {
  const mails = await welcome({ role: 'pro', plan: 'pro', trial_ends_at: new Date(Date.now() + 14 * DAY).toISOString(), paid_period_end: new Date(Date.now() + 30 * DAY).toISOString() });
  assert.deepEqual(mails.filter((m) => TRIAL_WORDS.test(`${m.subject} ${m.html}`)).map((m) => m.subject), [], 'a welcome promising 14 days of Pro went to an account that already pays');
});

/* ───────────── F2 ───────────── */
test('F2a. a "payment failed" mail the sender refused is followed by a give-back or a retry', async () => {
  const src = read('app/api/whop/webhook/route.ts');
  const fn = strip(cut(src, /async function tellFailedPayment\(sb: ReturnType<typeof getSupabaseAdmin>, event: Record<string, unknown>\): Promise<void> \{/));
  const calls: Call[] = [];
  const stubs = { noteWhopFailedPayment: async () => ({ kind: 'recorded', tell: true, accountId: 'acct-1' }), sendPaymentFailedEmail: async () => false, emailLocaleForUser: async () => 'en', apiError() {}, console: { warn() {} }, process: { env: {} } };
  const known = new Set(Object.keys(stubs));
  const sb = { auth: { admin: { getUserById: async () => ({ data: { user: { email: 'payer@stand-in.invalid' } } }) } } };
  await run<(sb: unknown, e: unknown) => Promise<void>>(`${fn}\nreturn tellFailedPayment;`, scopeOf(stubs, { calls, loose: true }))(sb, {});
  assert.ok(calls.some((c) => !known.has(c.name)), 'a refused "payment failed" mail only logs a warning: the claim stays taken, so no later delivery sends it');
});
test('F2b. a "Pro is waiting" mail the sender refused is followed by a give-back or a retry', async () => {
  const src = read('app/api/whop/webhook/route.ts');
  const block = strip(cut(src, /if \(outcome\.tellPayer && firstSeen\) \{/));
  const calls: Call[] = [];
  const stubs = { outcome: { kind: 'review', paymentId: 'pay-1', reason: 'no account', tellPayer: { email: 'payer@stand-in.invalid', why: 'no_account' } }, firstSeen: true, sendProWaitingEmail: async () => false, apiError() {}, console: { warn() {} } };
  const known = new Set(Object.keys(stubs));
  await run<Promise<void>>(`return (async () => { ${block} })();`, scopeOf(stubs, { calls, loose: true }));
  assert.ok(calls.some((c) => !known.has(c.name)), 'a refused "Pro is waiting" mail only logs a warning: the claim stays taken, so no later delivery sends it');
});

/* ───────────── F3 ───────────── */
test('F3. every customer mail that says "reply" has the support address as its reply address', async () => {
  w.mails = [];
  const to = 'reader@stand-in.invalid';
  await email.sendWelcomeEmail({ to }); await email.sendTrialEndingEmail({ to, endsAt: Date.now() + 36 * 3600e3 }); await email.sendProWaitingEmail({ to, why: 'no_account' }); await email.sendPaymentFailedEmail({ to });
  await (email as unknown as { sendBanEmail: (a: { to: string; reason: string }) => Promise<boolean> }).sendBanEmail({ to, reason: 'test' });
  assert.ok(w.mails.length >= 4, `CONTROL: ${w.mails.length} mails were captured`);
  const wrong = w.mails.filter((m) => /reply/i.test(m.html) && m.replyTo?.email !== SUPPORT_EMAIL).map((m) => `"${m.subject}" says reply, reply address is ${m.replyTo?.email ?? 'not set (the sending address)'}`);
  assert.deepEqual(wrong, []);
});

/* ───────────── F4, F5 ───────────── */
const resOf = (status: number, reason = '') => ({ status, ok: status < 400, headers: { get: (k: string) => (k === 'x-ai-reason' ? reason : null) } });
const CHAT = read('components/GrokChat.tsx'), BRIEF = read('components/BriefingTerminal.tsx');
class LocalizedError extends Error {}
function chatText(res: ReturnType<typeof resOf>, j: Record<string, unknown>, useSearch = false): string {
  const unavailable = /if \(res\.status === 503\) throw new LocalizedError\([^;]*\);/.exec(CHAT)?.[0];
  const limit = cut(CHAT, /if \(j\?\.code === 'RATE_LIMIT'\) \{/);
  assert.ok(unavailable && limit, 'CONTROL: the chat branches were not found');
  const out: { text: string } = { text: '' };
  const scope = scopeOf({ res, j, useSearch, usage: null, locale: 'en', t: tOf, LocalizedError, nextResetLocalTime: () => '00:00', putBack() {}, setError: (s: string) => { out.text = s; }, setRateLimited() {}, setUsage() {}, setLoading() {} });
  try { run<void>(`${strip(`function __chat() { ${limit}\n ${unavailable} }`)}\n__chat();`, scope); } catch (e) { out.text = (e as Error).message; }
  return out.text;
}
function briefText(res: ReturnType<typeof resOf>, data: Record<string, unknown>): string {
  const expr = /setBriefErr\(\s*(data\.code === 'RATE_LIMIT'[\s\S]*?)\n\s*\);\n/.exec(BRIEF)?.[1];
  assert.ok(expr, 'CONTROL: the briefing error branch was not found');
  return run<string>(`${strip(`const __v = (${expr});`)}\nreturn __v;`, scopeOf({ res, data, locale: 'en', t: tOf, nextResetLocalTime: () => '00:00', apiErrorText: () => 'other' }));
}
test('F4a. CONTROL: the shared error text says "nothing was charged" only for an incomplete answer that was refunded', () => {
  const t = tOf as never;
  assert.match(aiErrorText(t, resOf(502), { code: 'AI_INCOMPLETE', refunded: true }, 'AI_ERR_UNAVAILABLE'), /Nothing was charged/);
  assert.doesNotMatch(aiErrorText(t, resOf(502), { code: 'AI_INCOMPLETE', refunded: false }, 'AI_ERR_UNAVAILABLE'), /Nothing was charged/);
});
test('F4b. the chat and the briefing say "nothing was charged" for an unavailable service only when the use came back', () => {
  const wrong: string[] = [];
  if (/charged/i.test(chatText(resOf(503), { refunded: false }))) wrong.push('chat: "unavailable" says nothing was charged although the use was not given back');
  if (/charged/i.test(briefText(resOf(503), { code: 'UNAVAILABLE', refunded: false }))) wrong.push('briefing: "unavailable" says nothing was charged although the use was not given back');
  assert.deepEqual(wrong, []);
});
test('F5. a monthly cap is not described as today\'s or a daily one by the chat or the briefing', () => {
  const monthly = resOf(429, 'pro_monthly');
  const wrong: string[] = [];
  if (/today|daily|midnight|tomorrow/i.test(chatText(monthly, { code: 'RATE_LIMIT' }))) wrong.push(`chat: "${chatText(monthly, { code: 'RATE_LIMIT' })}"`);
  if (/today|daily|midnight|tomorrow/i.test(briefText(monthly, { code: 'RATE_LIMIT', error: 'cap' }))) wrong.push(`briefing: "${briefText(monthly, { code: 'RATE_LIMIT', error: 'cap' })}"`);
  assert.deepEqual(wrong, [], 'a monthly limit is worded as a daily one');
});

/* ───────────── F6 ───────────── */
test('F6a. CONTROL: an unreadable ledger for an unknown plan is an unavailable decision', async () => {
  w.rpcFails = true;
  try { assert.deepEqual(await spendCapBlock('pro', '00000000-0000-4000-8000-0000000000aa', Date.now(), true), { blocked: true, reason: 'ledger_unreadable' }); } finally { w.rpcFails = false; }
});
test('F6b. an unreadable ledger for a free account is "unavailable", not "you have used today\'s limit"', async () => {
  w.rpcFails = true;
  try {
    const d = await spendCapBlock('free', '00000000-0000-4000-8000-0000000000ab');
    assert.equal(d.blocked, true);
    assert.equal((d as { reason: string }).reason, 'ledger_unreadable', `the decision is "${(d as { reason: string }).reason}", which is worded as a limit the account reached`);
  } finally { w.rpcFails = false; }
});

/* ───────────── F7 ───────────── */
test('F7. the briefing asks for ko, zh and ru and the route puts the language in the prompt', async () => {
  const { withChatLanguage } = await import('../lib/chatPrompt.ts');
  for (const [loc, name] of [['ko', 'Korean'], ['zh', 'Simplified Chinese'], ['ru', 'Russian']]) assert.match(withChatLanguage('P', loc), new RegExp(name), `CONTROL: ${loc}`);
  const route = read('app/api/briefing/route.ts');
  const problems: string[] = [];
  if (!/JSON\.stringify\(\{[^}]*locale/.test(BRIEF.slice(BRIEF.indexOf("fetch('/api/briefing'"), BRIEF.indexOf("fetch('/api/briefing'") + 600))) problems.push('the page does not send its language to /api/briefing');
  if (!/locale/.test(route) || !/(withChatLanguage|withToolLanguage|resolveChatLocale|LANGUAGE)/.test(route)) problems.push('the route does not read a language or put it in the prompt');
  assert.deepEqual(problems, []);
});

/* ───────────── F8 ───────────── */
test('F8. a macro answer that was cut off is refused, the use is given back, and nothing is cached', () => {
  const route = read('app/api/macro-context/route.ts');
  const problems: string[] = [];
  if (!/import \{[^}]*answerWasCutOff[^}]*\} from '@\/lib\/xaiAnswer'/.test(route)) problems.push('the route does not check whether the answer was cut off (answerWasCutOff)');
  else {
    const at = route.search(/if \(answerWasCutOff\(/);
    if (at < 0) problems.push('answerWasCutOff is imported but no branch uses it');
    else {
      const block = cut(route.slice(at), /if \(answerWasCutOff\([^)]*\)\) \{/);
      if (!/giveBack\(\)/.test(block)) problems.push('a cut answer does not give the use back');
      if (!/\bthrow\b/.test(block)) problems.push('a cut answer is returned instead of thrown, so the cache keeps it');
    }
  }
  assert.deepEqual(problems, []);
});
