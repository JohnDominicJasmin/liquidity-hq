/* QA (1 Jan): the hourly run takes an owed mail before it sends it (#3778, row 317). The REAL retryOwedMails (lib/whopMailRetry.ts) runs against a stand-in database CLIENT that applies the filters the code sends (the
 * mark not null, the attempt count, the claim time), so two runs at the same moment can be played against each other. The clock is fixed; the senders are stand-ins that only write down who they were asked to write to. Every
 * name, address and hash here is a stand-in.
 *   M1  the claim holds 30 minutes (CLAIM_MS) and a mail is given up after 24 tries
 *   M2  one run, three owed mails: each is claimed (the update carries the mark-not-null, the attempt and the claim-time filters as read), THEN sent, THEN its mark is cleared; the claim writes the claim time into the body read again
 *   M3  two runs at the same moment over four owed mails send four, not eight
 *   M4  a claim younger than 30 minutes is skipped (no write at all); exactly 30 minutes, or older, is taken
 *   M5a the mark was cleared by another run after this one read it: the claim is lost, nothing is sent
 *   M5b the attempt count moved after this one read it (from none, and from a number): the claim is lost
 *   M5c another run claimed it after this one read it: the claim is lost
 *   M6a a field written to the row after the batch read is kept by the claim and by the clearing
 *   M6b the mark was replaced by another kind after the batch read: no claim is even tried, nothing is sent
 *   M7  a send that fails (an answer of false, or a throw) leaves the mail owed with attempts + 1 and no claim time; the next run sends it
 *   M8  the 24th failed try clears the mark and says so in the log
 *   M9  a mail that is no longer true is cleared, not claimed and not sent
 * MOVED by this row: nothing in __tests__ asserted the old (claim-less) behaviour of retryOwedMails; whopWebhookGrant only checks that the job sends through this helper.
 * WHAT IT CANNOT PROVE: the real database applying one UPDATE ... WHERE with those filters atomically (the stand-in does it in one step by construction), the real senders, the cron schedule. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createHash } from 'node:crypto';

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://supabase.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';

/* ---- the fixed clock ---- */
const RealDate = Date;
const MIN = 60_000;
const NOW = RealDate.UTC(2026, 11, 31, 12, 0, 0);
const clock = { now: NOW };
globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [clock.now], newTarget),
  get: (target, prop, receiver) => (prop === 'now' ? () => clock.now : Reflect.get(target, prop, receiver)),
}) as unknown as DateConstructor;
after(() => { globalThis.Date = RealDate; });
const iso = (ms: number) => new RealDate(ms).toISOString();

/* ---- the stand-in database client ---- */
type Ev = { payload_hash: string; received_at: string; body: Record<string, unknown> };
type Filter = { kind: 'eq' | 'is' | 'notis' | 'in'; col: string; val: unknown };
type Write = { hash: string; claim: boolean; filters: string[]; body: Record<string, unknown>; matched: number };
const db = {
  events: [] as Ev[], subs: {} as Record<string, string | null>,
  log: [] as string[], writes: [] as Write[],
  interfere: null as ((ev: Ev) => void) | null,         // runs once, at the claim's update, before its filters are applied (another run got there first)
  afterBatchRead: null as (() => void) | null,          // runs once, right after the batch read
  barrier: 0, arrived: 0, waiters: [] as (() => void)[],
  sendResult: 'ok' as 'ok' | 'false' | 'throws',
};
const textAt = (ev: Ev, col: string): string | null => {
  let cur: unknown = ev;
  for (const part of col.split(/->>?/)) cur = cur !== null && typeof cur === 'object' ? (cur as Record<string, unknown>)[part] : undefined;
  if (cur === undefined || cur === null) return null;
  return typeof cur === 'object' ? JSON.stringify(cur) : String(cur);
};
const holds = (ev: Ev, f: Filter): boolean => {
  const t = textAt(ev, f.col);
  if (f.kind === 'eq') return t === String(f.val);
  if (f.kind === 'is') return t === null;
  if (f.kind === 'notis') return t !== null;
  return (f.val as unknown[]).includes(t);
};
interface Builder {
  select(cols?: string): Builder; update(p: { body: Record<string, unknown> }): Builder; eq(c: string, v: unknown): Builder; is(c: string, v: unknown): Builder;
  not(c: string, op: string, v: unknown): Builder; in(c: string, v: unknown[]): Builder; order(): Builder; limit(): Builder; maybeSingle(): Builder;
  then<A = unknown, B = never>(ok?: ((v: unknown) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null): Promise<A | B>;
}
const clone = <T,>(v: T): T => structuredClone(v);
function from(table: string): Builder {
  const st = { op: 'select' as 'select' | 'update', body: {} as Record<string, unknown>, filters: [] as Filter[], single: false, returning: false, cols: '' };
  const exec = async (): Promise<{ data?: unknown; error: { message: string } | null }> => {
    await new Promise((resolve) => setImmediate(resolve));   // every call yields, so two runs advance side by side
    if (table.endsWith('user_subscriptions')) {
      const id = st.filters.find((f) => f.col === 'user_id')?.val as string; const end = db.subs[id];
      return { data: end === undefined ? null : { current_period_end: end }, error: null };
    }
    assert.ok(table.endsWith('whop_webhook_events'), `the stand-in does not know the table ${table}`);
    const hashEq = st.filters.find((f) => f.col === 'payload_hash' && f.kind === 'eq')?.val as string | undefined;
    const batch = st.op === 'select' && !hashEq && st.filters.some((f) => f.kind === 'notis');
    if (batch && db.barrier > 1) {
      db.arrived += 1;
      if (db.arrived >= db.barrier) { const ws = db.waiters; db.waiters = []; for (const release of ws) release(); } else await new Promise<void>((resolve) => { db.waiters.push(resolve); });
    }
    if (st.op === 'select') {
      const rows = db.events.filter((ev) => st.filters.every((f) => holds(ev, f)));
      if (batch && db.afterBatchRead) { const f = db.afterBatchRead; db.afterBatchRead = null; const snapshot = rows.map((ev) => ({ payload_hash: ev.payload_hash, body: clone(ev.body) })); f(); return { data: snapshot, error: null }; }
      if (st.single) return { data: rows[0] ? { body: clone(rows[0].body) } : null, error: null };
      return { data: rows.map((ev) => (st.cols.includes('body') ? { payload_hash: ev.payload_hash, body: clone(ev.body) } : { payload_hash: ev.payload_hash })), error: null };
    }
    const claim = typeof (st.body.mail_owed as { claimed_at?: unknown } | undefined)?.claimed_at === 'string';   // a claim is the write that puts a claim time in the mark
    const hash = hashEq ?? '?';
    if (claim && db.interfere) { const f = db.interfere; db.interfere = null; const target = db.events.find((ev) => ev.payload_hash === hash); if (target) f(target); }
    const matched = db.events.filter((ev) => st.filters.every((f) => holds(ev, f)));
    db.log.push(claim ? `claim:${hash}` : (st.body.mail_owed ? `mark:${hash}` : `clear:${hash}`));
    db.writes.push({ hash, claim, filters: st.filters.map((f) => `${f.kind}:${f.col}:${f.kind === 'notis' ? '' : String(f.val)}`), body: clone(st.body), matched: matched.length });
    for (const ev of matched) ev.body = clone(st.body);
    return st.returning ? { data: matched.map((ev) => ({ payload_hash: ev.payload_hash })), error: null } : { error: null };
  };
  const b: Builder = {
    select: (cols = '') => { if (st.op === 'update') st.returning = true; else st.cols = cols; return b; },
    update: (p) => { st.op = 'update'; st.body = p.body; return b; },
    eq: (col, val) => { st.filters.push({ kind: 'eq', col, val }); return b; },
    is: (col, val) => { st.filters.push({ kind: 'is', col, val }); return b; },
    not: (col) => { st.filters.push({ kind: 'notis', col, val: null }); return b; },
    in: (col, val) => { st.filters.push({ kind: 'in', col, val }); return b; },
    order: () => b, limit: () => b,
    maybeSingle: () => { st.single = true; return b; },
    then: (ok, bad) => exec().then(ok, bad),
  };
  return b;
}
const client = { from } as never;

const { retryOwedMails, markMailOwed, CLAIM_MS, MAIL_MAX_ATTEMPTS } = await import('../lib/whopMailRetry.ts');
beforeEach(() => {
  clock.now = NOW; db.events = []; db.subs = {}; db.log = []; db.writes = []; db.interfere = null; db.afterBatchRead = null; db.barrier = 0; db.arrived = 0; db.waiters = []; db.sendResult = 'ok';
});

const FAILED_AT = '2026-12-30T00:00:00.000Z', END_BEFORE = '2026-12-29T00:00:00.000Z';
/** A stored row with a mail of the first kind owed to account `acct_<n>`; the failure is still open, so the mail is still true. */
function owedFirst(n: number, owed: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): Ev {
  db.subs[`acct_${n}`] = END_BEFORE;
  return { payload_hash: `hash_${n}`, received_at: iso(NOW - n * 1000), body: { payment_failed_at: FAILED_AT, note: `n${n}`, ...extra, mail_owed: { kind: 'payment_failed', account_id: `acct_${n}`, ...owed } } };
}
const claimHash = (paymentId: string) => createHash('sha256').update(`whop-pending-claim:${paymentId}`).digest('hex');
/** A mail of the second kind owed to an address, with the pending row it depends on. */
function owedSecond(): Ev[] {
  return [
    { payload_hash: 'hash_pw', received_at: iso(NOW - 9000), body: { mail_owed: { kind: 'pro_waiting', email: 'reader@example.test', why: 'no_account', paymentId: 'pay_1' } } },
    { payload_hash: claimHash('pay_1'), received_at: iso(NOW - 9500), body: {} },
  ];
}
const deps = () => ({
  sendPaymentFailed: async (id: string) => { db.log.push(`send:first:${id}`); if (db.sendResult === 'throws') throw new Error('stand-in sender failure'); return db.sendResult === 'ok'; },
  sendProWaiting: async (email: string, why: 'no_account' | 'unconfirmed') => { db.log.push(`send:second:${email}:${why}`); return db.sendResult === 'ok'; },
});
const run = () => retryOwedMails(client, deps());
const sends = () => db.log.filter((e) => e.startsWith('send:'));
const owedOf = (hash: string) => db.events.find((e) => e.payload_hash === hash)?.body.mail_owed as Record<string, unknown> | undefined;
async function logged<T>(f: () => Promise<T>): Promise<{ value: T; errors: string[] }> {
  const errors: string[] = []; const e = console.error;
  console.error = (...a: unknown[]) => { errors.push(a.join(' ')); };
  try { return { value: await f(), errors }; } finally { console.error = e; }
}

test('mailRetryClaim3778 M1. the claim holds 30 minutes and a mail is given up after 24 tries', () => {
  assert.equal(CLAIM_MS, 30 * 60_000); assert.equal(MAIL_MAX_ATTEMPTS, 24);
});

test('mailRetryClaim3778 M2. one run: each mail is claimed, then sent, then its mark is cleared; the claim carries the filters and writes from the row read again', async () => {
  db.events = [owedFirst(1), owedFirst(2, { attempts: 3 }), ...owedSecond()];
  assert.deepEqual(await run(), { checked: 3, sent: 3, failed: 0, gaveUp: 0 });
  assert.deepEqual(db.log, [
    'claim:hash_1', 'send:first:acct_1', 'clear:hash_1',
    'claim:hash_2', 'send:first:acct_2', 'clear:hash_2',
    'claim:hash_pw', 'send:second:reader@example.test:no_account', 'clear:hash_pw',
  ]);
  const claims = db.writes.filter((w) => w.claim);
  assert.deepEqual(claims.map((w) => w.filters), [
    ['eq:payload_hash:hash_1', 'notis:body->mail_owed->>kind:', 'is:body->mail_owed->>attempts:null', 'is:body->mail_owed->>claimed_at:null'],
    ['eq:payload_hash:hash_2', 'notis:body->mail_owed->>kind:', 'eq:body->mail_owed->>attempts:3', 'is:body->mail_owed->>claimed_at:null'],
    ['eq:payload_hash:hash_pw', 'notis:body->mail_owed->>kind:', 'is:body->mail_owed->>attempts:null', 'is:body->mail_owed->>claimed_at:null'],
  ], 'the filters of the claims');
  assert.deepEqual(claims[0].body, { payment_failed_at: FAILED_AT, note: 'n1', mail_owed: { kind: 'payment_failed', account_id: 'acct_1', claimed_at: iso(NOW) } });
  assert.deepEqual(claims[1].body.mail_owed, { kind: 'payment_failed', account_id: 'acct_2', attempts: 3, claimed_at: iso(NOW) });
  assert.deepEqual(claims.map((w) => w.matched), [1, 1, 1], 'CONTROL: every claim took its row');
  assert.deepEqual(db.events.filter((e) => e.payload_hash.startsWith('hash_')).map((e) => e.body), [
    { payment_failed_at: FAILED_AT, note: 'n1' }, { payment_failed_at: FAILED_AT, note: 'n2' }, {},
  ], 'the marks are cleared and the other fields kept');
});

test('mailRetryClaim3778 M3. two runs at the same moment over four owed mails send four, not eight', async () => {
  db.events = [1, 2, 3, 4].map((n) => owedFirst(n)); db.barrier = 2;   // both runs read the batch before either claims
  const [a, b] = await Promise.all([run(), run()]);
  assert.ok(a && b, 'CONTROL: both runs could read');
  assert.equal(a.checked, 4, 'CONTROL: the first run read all four'); assert.equal(b.checked, 4, 'CONTROL: the second run read all four');
  assert.equal(sends().length, 4, `the mails were sent ${sends().length} times: ${JSON.stringify(sends())}`);
  assert.deepEqual([...new Set(sends())].sort(), ['send:first:acct_1', 'send:first:acct_2', 'send:first:acct_3', 'send:first:acct_4']);
  assert.equal(a.sent + b.sent, 4);
  assert.ok(db.events.every((e) => e.body.mail_owed === undefined), 'a mail is still marked owed');
});

test('mailRetryClaim3778 M4. a claim younger than 30 minutes is skipped without a write; exactly 30 minutes or older is taken', async () => {
  db.events = [owedFirst(1, { claimed_at: iso(NOW - 10 * MIN) }), owedFirst(2, { claimed_at: iso(NOW - 30 * MIN) }), owedFirst(3, { claimed_at: iso(NOW - 30 * MIN + 1) })];
  assert.deepEqual(await run(), { checked: 3, sent: 1, failed: 0, gaveUp: 0 });
  assert.deepEqual(sends(), ['send:first:acct_2']);
  assert.deepEqual(db.writes.map((w) => w.hash), ['hash_2', 'hash_2'], 'a skipped mail was written');
  assert.ok(db.writes[0].filters.includes(`eq:body->mail_owed->>claimed_at:${iso(NOW - 30 * MIN)}`), 'the claim does not name the claim time it saw');
  assert.equal(owedOf('hash_1')?.claimed_at, iso(NOW - 10 * MIN), 'the young claim was changed'); assert.equal(owedOf('hash_3')?.claimed_at, iso(NOW - 30 * MIN + 1));
});

test('mailRetryClaim3778 M5a. the mark was cleared by another run after this one read it: the claim is lost, nothing is sent', async () => {
  db.events = [owedFirst(1)];
  db.interfere = (ev) => { const { mail_owed: _gone, ...rest } = ev.body; void _gone; ev.body = rest; };
  assert.deepEqual(await run(), { checked: 1, sent: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(sends(), [], 'a mail another run had sent was sent again'); assert.deepEqual(db.log, ['claim:hash_1']);
  assert.equal(db.writes[0].matched, 0, 'CONTROL: the claim matched no row');
});

test('mailRetryClaim3778 M5b. the attempt count moved after this one read it: the claim is lost (from none, and from a number)', async () => {
  db.events = [owedFirst(1)];
  db.interfere = (ev) => { (ev.body.mail_owed as Record<string, unknown>).attempts = 1; };
  assert.deepEqual(await run(), { checked: 1, sent: 0, failed: 0, gaveUp: 0 }); assert.deepEqual(sends(), [], 'from none');
  db.events = [owedFirst(2, { attempts: 2 })]; db.log = []; db.writes = [];
  db.interfere = (ev) => { (ev.body.mail_owed as Record<string, unknown>).attempts = 3; };
  assert.deepEqual(await run(), { checked: 1, sent: 0, failed: 0, gaveUp: 0 }); assert.deepEqual(sends(), [], 'from a number');
  assert.equal(db.writes[0].matched, 0, 'CONTROL: the claim matched no row');
});

test('mailRetryClaim3778 M5c. another run claimed it after this one read it: the claim is lost', async () => {
  db.events = [owedFirst(1)];
  db.interfere = (ev) => { (ev.body.mail_owed as Record<string, unknown>).claimed_at = iso(NOW - MIN); };
  assert.deepEqual(await run(), { checked: 1, sent: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(sends(), [], 'a mail another run had claimed was sent');
  assert.equal(db.writes[0].matched, 0, 'CONTROL: the claim matched no row');
});

test('mailRetryClaim3778 M6a. a field written to the row after the batch read is kept by the claim and by the clearing', async () => {
  db.events = [owedFirst(1)];
  db.afterBatchRead = () => { db.events[0].body.added = 'late'; };
  assert.deepEqual(await run(), { checked: 1, sent: 1, failed: 0, gaveUp: 0 });
  assert.equal(db.writes[0].body.added, 'late', 'the claim wrote the body of the batch read');
  assert.deepEqual(db.events[0].body, { payment_failed_at: FAILED_AT, note: 'n1', added: 'late' });
});

test('mailRetryClaim3778 M6b. the mark was replaced by another kind after the batch read: no claim is tried and nothing is sent', async () => {
  db.events = [owedFirst(1)];
  db.afterBatchRead = () => { db.events[0].body.mail_owed = { kind: 'pro_waiting', email: 'other@example.test', why: 'no_account', paymentId: 'pay_9' }; };
  assert.deepEqual(await run(), { checked: 1, sent: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(db.log, [], `something was written or sent: ${JSON.stringify(db.log)}`);
});

test('mailRetryClaim3778 M7. a send that fails leaves the mail owed with attempts + 1 and no claim time; the next run sends it', async () => {
  for (const mode of ['false', 'throws'] as const) {
    db.events = [owedFirst(1), owedFirst(2, { attempts: 3 })]; db.log = []; db.writes = []; db.sendResult = mode;
    assert.deepEqual(await run(), { checked: 2, sent: 0, failed: 2, gaveUp: 0 }, mode);
    assert.deepEqual(owedOf('hash_1'), { kind: 'payment_failed', account_id: 'acct_1', attempts: 1 }, `${mode}: the first mail (no claim time, one try)`);
    assert.deepEqual(owedOf('hash_2'), { kind: 'payment_failed', account_id: 'acct_2', attempts: 4 }, `${mode}: the second mail (no claim time, four tries)`);
    assert.equal(db.events[0].body.note, 'n1', `${mode}: another field was lost`);
    db.log = []; db.sendResult = 'ok';
    assert.deepEqual(await run(), { checked: 2, sent: 2, failed: 0, gaveUp: 0 }, `${mode}: the next run`);
    assert.deepEqual(sends(), ['send:first:acct_1', 'send:first:acct_2'], `${mode}: the next run sent`);
  }
});

test('mailRetryClaim3778 M8. the 24th failed try clears the mark and says so in the log', async () => {
  db.events = [owedFirst(1, { attempts: 23 })]; db.sendResult = 'false';
  const out = await logged(() => run());
  assert.deepEqual(out.value, { checked: 1, sent: 0, failed: 1, gaveUp: 1 });
  assert.equal(owedOf('hash_1'), undefined, 'the mark is still there');
  assert.ok(out.errors.some((e) => e.includes('MAIL STILL OWED after 24 tries') && e.includes('kind=payment_failed') && e.includes('row=hash_1')), JSON.stringify(out.errors));
});

test('mailRetryClaim3778 M9. a mail that is no longer true is cleared, not claimed and not sent', async () => {
  db.events = [owedFirst(1)]; db.subs.acct_1 = '2027-01-30T00:00:00.000Z';   // the period moved well past the failure
  assert.deepEqual(await run(), { checked: 1, sent: 0, failed: 0, gaveUp: 0 });
  assert.deepEqual(db.log, ['clear:hash_1']);
});

test('mailRetryClaim3778 M10. markMailOwed still sets and clears one mark and keeps the other fields', async () => {
  db.events = [{ payload_hash: 'hash_x', received_at: iso(NOW), body: { keep: 1 } }];
  assert.equal(await markMailOwed(client, 'hash_x', { kind: 'payment_failed', account_id: 'acct_x' }), true);
  assert.deepEqual(db.events[0].body, { keep: 1, mail_owed: { kind: 'payment_failed', account_id: 'acct_x' } });
  assert.equal(await markMailOwed(client, 'hash_x', null), true);
  assert.deepEqual(db.events[0].body, { keep: 1 });
  assert.equal(await markMailOwed(client, 'hash_missing', null), false, 'a row that is not there is false');
});
