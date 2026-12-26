/* QA: PR #3537, a welcome mail that would be late is not sent. POST /api/auth/welcome-email, the REAL handler, with Auth, the database and the mail provider stood in
 * (same harness as welcomeEmailConfirmed3299, with a subscription row that remembers its claim).
 *   L1  on time (14 days of trial left, and 13.5): one mail, the claim taken, answer { ok, sent: true } as before
 *   L2  late (12.9 days left, 10 days left, trial ended 3 days ago): NO mail, the claim IS recorded, answer { ok, sent: false, outcome: 'late' }
 *   L3  a held-back mail is not sent later by another path: asking again sends nothing and takes no second claim; and the route is the only caller of sendWelcomeEmail
 *   L4  no trial date (null, or a date nobody can read): the old behaviour, one mail
 *   L5  an unconfirmed address that is also late: still no mail and NO claim (the W1 rule wins)
 *   L6  an on-time mail the sender refuses gives the claim back (unchanged: the next sign-in tries again)
 *   P1  welcomeIsTooLate: exactly 13 days left is not late; 1 ms under is; 1 ms over is not; empty or garbage is not; the limit is 13
 * WHAT THIS CANNOT PROVE: that a real mail arrives, or what a real account's trial date is. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { register } from 'node:module';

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

const DAY = 86_400_000;
type U = { id: string; email: string; email_confirmed_at?: string };
type Row = { user_id: string; welcome_email_sent_at: string | null; trial_ends_at: string | null };
const w = { user: null as U | null, row: null as Row | null, mails: 0, claims: 0, gives: 0, brevoStatus: 201 };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.brevo.com') { w.mails += 1; return json(w.brevoStatus, w.brevoStatus < 300 ? { messageId: 'x' } : { message: 'refused' }); }
  assert.equal(url.host, 'stand-in.invalid', `a request left for ${url.host}`);
  if (url.pathname === '/auth/v1/user') return w.user ? json(200, w.user) : json(401, { message: 'bad token' });
  if (url.pathname.startsWith('/auth/v1/')) return json(404, {});
  if (url.pathname === '/rest/v1/lhq_dev_user_subscriptions') {
    if (req.method === 'GET') return json(200, w.row ? [w.row] : []);
    if (req.method === 'PATCH') {
      const body = (await req.json()) as { welcome_email_sent_at?: string | null };
      if (body.welcome_email_sent_at === null) { w.gives += 1; if (w.row) w.row.welcome_email_sent_at = null; return json(200, w.row ? [w.row] : []); }
      /* the claim is `UPDATE ... WHERE welcome_email_sent_at IS NULL`: a row that already carries one is not claimed again */
      if (w.row && w.row.welcome_email_sent_at === null) { w.claims += 1; w.row.welcome_email_sent_at = body.welcome_email_sent_at ?? null; return json(200, [w.row]); }
      return json(200, []);
    }
  }
  if (url.pathname === '/rest/v1/lhq_dev_email_optout_key') return json(200, [{ key: '\\x' + 'ab'.repeat(32) }]);   // the sender will not mail without the opt-out list being readable
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { POST } = await import('../app/api/auth/welcome-email/route.ts');
const { welcomeIsTooLate, WELCOME_MIN_TRIAL_LEFT_DAYS } = await import('../lib/signupIntegrity.ts');
let n = 0;
const setup = (trialEndsAt: string | null, confirmed = true) => {
  n += 1;
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  w.user = { id, email: `new${n}@stand-in.invalid`, ...(confirmed ? { email_confirmed_at: new Date().toISOString() } : {}) };
  w.row = { user_id: id, welcome_email_sent_at: null, trial_ends_at: trialEndsAt };
  w.mails = 0; w.claims = 0; w.gives = 0; w.brevoStatus = 201;
};
const left = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const call = async () => {
  const res = await POST(new Request('http://localhost/api/auth/welcome-email', { method: 'POST', headers: { Authorization: 'Bearer tok' } }) as never);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
beforeEach(() => { w.user = null; w.row = null; });

for (const days of [14, 13.5]) {
  test(`L1. on time (${days} days of trial left): one mail, the claim taken, answer unchanged`, async () => {
    setup(left(days));
    const r = await call();
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true, sent: true });
    assert.equal(w.mails, 1, 'an on-time welcome was not mailed');
    assert.equal(w.claims, 1);
    assert.equal(w.gives, 0);
  });
}

for (const [label, days] of [['12.9 days left', 12.9], ['10 days left', 10], ['trial ended 3 days ago', -3]] as const) {
  test(`L2. late (${label}): no mail, the claim IS recorded, outcome late`, async () => {
    setup(left(days));
    const r = await call();
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true, sent: false, outcome: 'late' });
    assert.equal(w.mails, 0, 'a late welcome was mailed: it would promise 14 days of Pro that are partly or wholly gone');
    assert.equal(w.claims, 1, 'the claim was not recorded, so the question would be asked again at every sign-in');
    assert.equal(w.gives, 0, 'the claim was given back, so another sign-in would try again');
    assert.ok(w.row!.welcome_email_sent_at, 'the row carries no claim');
  });
}

test('L3. a held-back welcome is not sent later by another sign-in, and no second claim is taken', async () => {
  setup(left(10));
  await call();
  for (let i = 0; i < 3; i += 1) {
    const again = await call();
    assert.equal(again.body.sent, false, JSON.stringify(again.body));
    assert.equal(again.body.outcome, 'already-sent');
  }
  assert.equal(w.mails, 0, 'a held-back welcome went out on a later call');
  assert.equal(w.claims, 1, 'a second claim was taken');
});

test('L3b. the route is the ONLY caller of sendWelcomeEmail, so no other path can send a held-back welcome', () => {
  const callers: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mts|mjs|js)$/.test(name) && /sendWelcomeEmail\s*\(/.test(readFileSync(p, 'utf8'))) callers.push(p.replace(/\\/g, '/'));
    }
  };
  for (const d of ['app', 'lib', 'components']) walk(d);
  assert.deepEqual(callers.filter((f) => !f.endsWith('lib/email.ts')), ['app/api/auth/welcome-email/route.ts']);
});

test('L4. RE-ANCHORED 2026-12-25 (#3594 F1): NO trial date means NO mail (the welcome that says 14 days of Pro goes only to an account with a trial date); the claim stays so it is never sent later', async () => {
  setup(null);
  const r = await call();
  assert.deepEqual(r.body, { ok: true, sent: false, outcome: 'no-trial' }, 'a welcome mail may have gone out for an account with no trial date');
  assert.equal(w.mails, 0, 'no trial date: a mail was sent');
});
test('L4b. a trial date that is present but unreadable still sends the one welcome mail (the choice made in the code as of #3594; PM to confirm it is intended)', async () => {
  setup('not a date');
  const r = await call();
  assert.deepEqual(r.body, { ok: true, sent: true });
  assert.equal(w.mails, 1);
});

test('L5. an unconfirmed address that is also late: no mail and NO claim', async () => {
  setup(left(5), false);
  const r = await call();
  assert.deepEqual(r.body, { ok: true, sent: false, outcome: 'unconfirmed' });
  assert.equal(w.mails, 0);
  assert.equal(w.claims, 0);
});

test('L6. an on-time mail the sender refuses gives the claim back, so the next sign-in tries again', async () => {
  setup(left(14));
  w.brevoStatus = 500;
  const r = await call();
  assert.equal(r.body.sent, false, JSON.stringify(r.body));
  assert.equal(w.claims, 1);
  assert.equal(w.gives, 1, 'the claim stayed after a failed send');
  assert.equal(w.row!.welcome_email_sent_at, null);
});

test('P1. welcomeIsTooLate: the limit is 13 days, exact at the edge', () => {
  assert.equal(WELCOME_MIN_TRIAL_LEFT_DAYS, 13);
  const now = Date.parse('2026-12-24T12:00:00.000Z');
  const ends = (ms: number) => new Date(now + ms).toISOString();
  assert.equal(welcomeIsTooLate(ends(13 * DAY), now), false, 'exactly 13 days left is not late');
  assert.equal(welcomeIsTooLate(ends(13 * DAY - 1), now), true, '1 ms under 13 days is late');
  assert.equal(welcomeIsTooLate(ends(13 * DAY + 1), now), false);
  assert.equal(welcomeIsTooLate(ends(14 * DAY), now), false);
  assert.equal(welcomeIsTooLate(ends(0), now), true);
  assert.equal(welcomeIsTooLate(ends(-DAY), now), true);
  for (const v of [null, undefined, '', 'garbage']) assert.equal(welcomeIsTooLate(v as never, now), false, String(v));
});
