/* QA (1 Jan): after an account is deleted, only the payment record stays (#3778, PM answers of 31 Dec, item 4). The REAL functions of lib/accountDeletionScrub.ts run against a FAKE database client that holds rows, applies the filters it is given, and records every statement it receives. No database, no network.
 *   W1  withoutEmail: the address is taken out of any stored value in any case, every occurrence, nested; the replacement is "[deleted account]"
 *   W2  withoutEmail: dots and plus signs in the address are literal; another address is left alone; an empty address, a null or a missing value change nothing (same value back, changed false)
 *   S1  scrub, trial fingerprint: first_user_id of the deleted account becomes null and nothing else is written; other accounts' rows and rows already null are untouched
 *   S2  scrub, audit rows: only rows about the deleted account, only those that name the address (any case), only the detail is written, per row by id; staff address column untouched
 *   S3  scrub, no address known (null, undefined, empty): no statement reaches the audit table; the other two steps still run
 *   S4  scrub, membership links: the account id becomes null and every other field stays; another account's link and every payment delivery or pending claim row stay exactly as they were
 *   S5  scrub, a stop still owed: the link is only marked (account_deleted true), the account id and the owed stop stay; a null stop_owed counts as none
 *   S6  scrub never deletes anything and touches only the three tables (fingerprints, audit log, payment events)
 *   S7  scrub, a failed step does not stop the others and is reported by name (error answer or thrown); it never throws
 *   H1  hourly, links of deleted accounts: marked links without an owed stop lose the account id and the mark (JSON null stop_owed counts as none); owed stops, live links and other events stay; the count is returned
 *   H2  hourly, a stop that became owed between the read and the write is not touched (the write carries the same guard)
 *   H3  hourly, sign-up IP rows: older than 24 h deleted, exactly 24 h kept, newer kept; the cutoff in the statement is now minus 24 h; the count is returned
 *   H4  hourly, pending claims: older than 365 days deleted, exactly 365 days kept, newer kept; only the pending-claim event; payment deliveries and links of any age stay
 *   H5  hourly, a failed step is null in the answer and logged, the others still run (error answer or thrown)
 *   H6  hourly, nothing to age out: zero counts, no deletion
 *   C1  the constants the migration and the code share: event names, 365 days, the sign-up log name
 * WHAT IT CANNOT PROVE: real PostgREST behaviour for a JSON path filter on a real database (the stand-in reads body->>x as text and a JSON null as SQL null, as PostgREST does), the hourly job actually firing, or the held data file running on a real database (wiring and file text are in deletionScrubWiring4.test.mts). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ageOutPersonalRows, scrubAfterDeletion, withoutEmailAddresses } from '../lib/accountDeletionScrub.ts';
import { T } from '../lib/tables.ts';
import { WHOP_CLAIM_DAYS, WHOP_MEMBERSHIP_EVENT, WHOP_PENDING_CLAIM_EVENT } from '../lib/whopGrant.ts';

type Row = Record<string, unknown>;
type Filter = { op: 'eq' | 'is' | 'lt' | 'lte'; col: string; val: unknown };
type Stmt = { table: string; op: 'select' | 'update' | 'delete'; payload: Row | null; filters: Filter[]; returning: string | null };
type Opts = {
  fail?: (s: Stmt) => string | null;   // an error ANSWER (the client's { error })
  boom?: (s: Stmt) => string | null;   // a THROWN error
  before?: (s: Stmt, tables: Map<string, Row[]>) => void;   // runs just before a statement is applied
};

/* THE STAND-IN. Rows per table; select / update / delete with eq, is, lt, lte filters; `col->>key` reads a key of a JSON column as TEXT, and a missing key or a JSON null as SQL null (PostgREST). Every statement is recorded as it is run. */
function fakeDb(seed: Record<string, Row[]>, opts: Opts = {}) {
  const tables = new Map<string, Row[]>(Object.entries(seed).map(([k, v]) => [k, structuredClone(v)] as [string, Row[]]));
  const log: Stmt[] = [];
  const valueOf = (row: Row, col: string): unknown => {
    const m = /^(\w+)->>(\w+)$/.exec(col);
    if (!m) return row[col] ?? null;
    const obj = row[m[1]] as Record<string, unknown> | null | undefined;
    const v = obj ? obj[m[2]] : undefined;
    return v === undefined || v === null ? null : String(v);
  };
  const matches = (row: Row, f: Filter): boolean => {
    const v = valueOf(row, f.col);
    if (f.op === 'is') return v === null;
    if (v === null) return false;
    if (f.op === 'eq') return String(v) === String(f.val);
    const a = Date.parse(String(v)), b = Date.parse(String(f.val));
    return f.op === 'lt' ? a < b : a <= b;
  };
  const project = (row: Row, cols: string | null): Row => {
    if (!cols || cols === '*') return structuredClone(row);
    const out: Row = {};
    for (const c of cols.split(',').map((x) => x.trim())) out[c] = structuredClone(row[c]);
    return out;
  };
  const run = (s: Stmt) => {
    log.push({ ...s, payload: s.payload ? structuredClone(s.payload) : null, filters: s.filters.map((f) => ({ ...f })) });
    opts.before?.(s, tables);
    const boom = opts.boom?.(s); if (boom) throw new Error(boom);
    const err = opts.fail?.(s); if (err) return { data: null, error: { message: err } };
    const rows = tables.get(s.table) ?? [];
    const hit = rows.filter((r) => s.filters.every((f) => matches(r, f)));
    if (s.op === 'update') { for (const r of hit) Object.assign(r, structuredClone(s.payload)); }
    if (s.op === 'delete') tables.set(s.table, rows.filter((r) => !hit.includes(r)));
    return { data: s.op === 'select' || s.returning ? hit.map((r) => project(r, s.returning)) : null, error: null };
  };
  const from = (table: string) => {
    const s: Stmt = { table, op: 'select', payload: null, filters: [], returning: null };
    const b: Record<string, unknown> = {};
    const add = (op: Filter['op']) => (col: string, val: unknown) => { s.filters.push({ op, col, val }); return b; };
    b.select = (cols?: string) => { s.returning = cols ?? '*'; return b; };
    b.update = (payload: Row) => { s.op = 'update'; s.payload = payload; return b; };
    b.delete = () => { s.op = 'delete'; return b; };
    b.eq = add('eq'); b.is = add('is'); b.lt = add('lt'); b.lte = add('lte');
    b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => new Promise((ok) => ok(run(s))).then(res, rej);
    return b;
  };
  return { db: { from } as never, tables, log, rows: (name: string): Row[] => structuredClone(tables.get(name) ?? []) };
}

/* Console errors the code writes on a failed step are captured, not printed. */
async function quiet<R>(fn: () => Promise<R>): Promise<{ out: R; errors: string[] }> {
  const orig = console.error; const errors: string[] = [];
  console.error = (...a: unknown[]) => { errors.push(a.map(String).join(' ')); };
  try { return { out: await fn(), errors }; } finally { console.error = orig; }
}

const A = 'acct_a', B = 'acct_b';
const EMAIL = 'sam.quill+t@example.test';   // the address on the deleted account, as the auth service holds it
const FP = T.whop_webhook_events.replace(/whop_webhook_events$/, 'trial_fingerprints');
const AUDIT = T.admin_audit_log, EV = T.whop_webhook_events, IP = 'lhq_signup_ip_log';
const NOW = new Date('2026-12-31T12:00:00.000Z');
const H24 = 24 * 3_600_000, D365 = 365 * 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const filterOf = (s: Stmt, col: string) => s.filters.filter((f) => f.col === col);
const failOn = (table: string, op: Stmt['op'], msg: string) => (s: Stmt) => (s.table === table && s.op === op ? msg : null);

const link = (hash: string, account: string, extra: Row = {}): Row => ({ payload_hash: hash, event: WHOP_MEMBERSHIP_EVENT, received_at: '2026-06-01T00:00:00.000Z', body: { account_id: account, membership_id: `mem_${hash}`, plan_id: 'plan_x', status: 'active', ...extra } });
const delivery = (hash: string, account: string): Row => ({ payload_hash: hash, event: 'lhq.payment', received_at: '2020-01-01T00:00:00.000Z', body: { account_id: account, payer_email: 'payer@example.test', amount: 5, membership_id: 'mem_pay' } });
const claim = (hash: string, receivedAt: string, event: string = WHOP_PENDING_CLAIM_EVENT): Row => ({ payload_hash: hash, event, received_at: receivedAt, body: { payer_email: 'payer@example.test', plan_id: 'plan_x' } });

/* A world with one deleted account (A) and one other account (B). */
function world(): Record<string, Row[]> {
  return {
    [FP]: [{ id: 1, hash: 'hash_a', first_user_id: A }, { id: 2, hash: 'hash_b', first_user_id: B }, { id: 3, hash: 'hash_c', first_user_id: null }],
    [AUDIT]: [
      { id: 1, target_user_id: A, actor_email: 'staff@example.test', detail: { note: 'asked by Sam.Quill+T@Example.test', list: ['SAM.QUILL+T@EXAMPLE.TEST', 'other@example.test'], n: 3 } },
      { id: 2, target_user_id: A, actor_email: 'staff@example.test', detail: { note: 'no address here' } },
      { id: 3, target_user_id: A, actor_email: 'staff@example.test', detail: null },
      { id: 4, target_user_id: B, actor_email: 'staff@example.test', detail: { note: 'sam.quill+t@example.test' } },
      { id: 5, target_user_id: A, actor_email: 'staff@example.test', detail: 'plain text for sam.quill+t@example.test' },
    ],
    [EV]: [
      link('h1', A), link('h2', A, { stop_owed: { attempts: 1 } }), link('h3', B), link('h4', A, { stop_owed: null }),
      delivery('p1', A), claim('c1', '2026-01-01T00:00:00.000Z'),
    ],
  };
}

/* ================= withoutEmail ================= */

test('deletionScrubItem4 W1. the address goes in any case, every occurrence, nested, in a string detail too', () => {
  const r = withoutEmailAddresses({ note: 'asked by Sam.Quill+T@Example.test', list: ['SAM.QUILL+T@EXAMPLE.TEST', 'other@example.test', 'again sam.quill+t@example.test and sam.quill+t@example.test'], n: 3 }, EMAIL);
  assert.equal(r.changed, true);
  assert.deepEqual(r.value, { note: 'asked by [deleted account]', list: ['[deleted account]', '[deleted account]', 'again [deleted account] and [deleted account]'], n: 3 });   // #3778 follow-up: EVERY address goes, the account's own first
  const s = withoutEmailAddresses('plain text for SAM.QUILL+T@example.test', EMAIL);
  assert.deepEqual(s, { value: 'plain text for [deleted account]', changed: true });
});

test('deletionScrubItem4 W2. the account\'s own address goes whole even when the pattern does not cover it; with no address known the pattern still takes every address; text with no address, a null and a missing value change nothing', () => {
  const plain = { note: 'no address here', n: 1 };
  const r = withoutEmailAddresses(plain, EMAIL); assert.equal(r.changed, false); assert.equal(r.value, plain, 'the same value comes back when nothing changed');
  assert.deepEqual(withoutEmailAddresses({ note: 'sam.quill+t@example.test' }, ''), { value: { note: '[deleted account]' }, changed: true }, 'an empty known address: the pattern still removes it');
  assert.deepEqual(withoutEmailAddresses({ note: 'other@example.test and sam.quill+t@example.test' }, EMAIL), { value: { note: '[deleted account] and [deleted account]' }, changed: true }, 'another address goes too');
  assert.deepEqual(withoutEmailAddresses("asked by o'brien@example.test", "o'brien@example.test"), { value: 'asked by [deleted account]', changed: true }, 'an address with an apostrophe goes whole (the pattern alone would leave o\' in front)');
  assert.deepEqual(withoutEmailAddresses(null, EMAIL), { value: null, changed: false }); assert.deepEqual(withoutEmailAddresses(undefined, EMAIL), { value: undefined, changed: false });
});

test('deletionScrubItem4 W3. the DECODED value is walked: an address after a line break or a quote, and one in an object key or an array, goes and the value stays valid', () => {
  const v = { note: 'line one\nsam.quill+t@example.test', quoted: 'said "sam.quill+t@example.test"', 'key sam.quill+t@example.test': 'x', list: [['nested@example.test']] };
  const r = withoutEmailAddresses(v, EMAIL); assert.equal(r.changed, true);
  assert.deepEqual(r.value, { note: 'line one\n[deleted account]', quoted: 'said "[deleted account]"', 'key [deleted account]': 'x', list: [['[deleted account]']] });
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(r.value)), 'the result is still a value that can be stored');
});

/* ================= scrubAfterDeletion ================= */

test('deletionScrubItem4 S1. the trial fingerprint stops naming the account: only first_user_id is written, only for that account', async () => {
  const f = fakeDb(world());
  const failed = await scrubAfterDeletion(f.db, A, EMAIL);
  assert.deepEqual(failed, []);
  assert.deepEqual(f.rows(FP), [{ id: 1, hash: 'hash_a', first_user_id: null }, { id: 2, hash: 'hash_b', first_user_id: B }, { id: 3, hash: 'hash_c', first_user_id: null }]);
  const up = f.log.filter((s) => s.table === FP);
  assert.equal(up.length, 1, 'one statement on the fingerprint table');
  assert.equal(up[0].op, 'update');
  assert.deepEqual(up[0].payload, { first_user_id: null }, 'nothing but first_user_id is written (the keyed hash stays)');
  assert.deepEqual(up[0].filters, [{ op: 'eq', col: 'first_user_id', val: A }]);
});

test('deletionScrubItem4 S2. audit rows: only this account\'s rows that name the address change, each by id, detail only', async () => {
  const f = fakeDb(world());
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), []);
  const rows = f.rows(AUDIT);
  assert.deepEqual(rows[0].detail, { note: 'asked by [deleted account]', list: ['[deleted account]', '[deleted account]'], n: 3 });
  assert.deepEqual(rows[1].detail, { note: 'no address here' });
  assert.equal(rows[2].detail, null);
  assert.deepEqual(rows[3].detail, { note: 'sam.quill+t@example.test' }, 'another account\'s row is not read or written');
  assert.equal(rows[4].detail, 'plain text for [deleted account]');
  for (const r of rows) assert.equal(r.actor_email, 'staff@example.test', 'the staff address column is never written');
  const selects = f.log.filter((s) => s.table === AUDIT && s.op === 'select');
  assert.equal(selects.length, 1);
  assert.deepEqual(selects[0].filters, [{ op: 'eq', col: 'target_user_id', val: A }]);
  const updates = f.log.filter((s) => s.table === AUDIT && s.op === 'update');
  assert.deepEqual(updates.map((s) => filterOf(s, 'id')[0]?.val), [1, 5], 'only the two rows that name the address are written, each by its id');
  for (const u of updates) assert.deepEqual(Object.keys(u.payload ?? {}), ['detail']);
});

test('deletionScrubItem4 S3. with no address known the audit rows are STILL read and every address in them goes (an address from before an email change); the other steps still run', async () => {
  for (const email of [null, undefined, '']) {
    const f = fakeDb(world());
    assert.deepEqual(await scrubAfterDeletion(f.db, A, email), []);
    assert.equal(f.log.filter((s) => s.table === AUDIT && s.op === 'select').length, 1, `the audit rows are read for email ${JSON.stringify(email)}`);
    assert.deepEqual(f.log.filter((s) => s.table === AUDIT && s.op === 'update').map((s) => filterOf(s, 'id')[0]?.val), [1, 5], 'the rows that hold an address are written, each by its id');
    assert.deepEqual(f.rows(AUDIT)[0].detail, { note: 'asked by [deleted account]', list: ['[deleted account]', '[deleted account]'], n: 3 });
    assert.deepEqual(f.rows(AUDIT)[3].detail, { note: 'sam.quill+t@example.test' }, 'another account\'s row is not touched');
    assert.equal(f.rows(FP)[0].first_user_id, null, 'the fingerprint step still ran');
    assert.equal((f.rows(EV)[0].body as Row).account_id, null, 'the link step still ran');
  }
});

test('deletionScrubItem4 S3b. an OLDER address of the account (not the one it was deleted with) goes too, and one row that throws does not stop the next', async () => {
  const w = world(); w[AUDIT].push({ id: 6, target_user_id: A, actor_email: 'staff@example.test', detail: { note: 'changed from old.address@example.test to the new one' } });
  let f = fakeDb(w); assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), []);
  assert.deepEqual(f.rows(AUDIT)[5].detail, { note: 'changed from [deleted account] to the new one' }, 'an older address of the same account is taken out');
  f = fakeDb(w, { boom: (s) => (s.table === AUDIT && s.op === 'update' && filterOf(s, 'id')[0]?.val === 1 ? 'stand-in crash' : null) });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['audit row (stand-in crash)']);
  assert.equal(f.rows(AUDIT)[4].detail, 'plain text for [deleted account]', 'the next row was still scrubbed'); assert.deepEqual(f.rows(AUDIT)[5].detail, { note: 'changed from [deleted account] to the new one' });
});

test('deletionScrubItem4 S4. a membership link keeps everything but the account id; other rows of the payment record stay exactly as they were', async () => {
  const f = fakeDb(world());
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), []);
  const ev = f.rows(EV);
  assert.deepEqual(ev[0].body, { account_id: null, membership_id: 'mem_h1', plan_id: 'plan_x', status: 'active' }, 'the plan and its state stay, the account id is null');
  assert.equal('account_deleted' in (ev[0].body as Row), false, 'no mark when nothing is owed');
  assert.deepEqual(ev[3].body, { account_id: null, membership_id: 'mem_h4', plan_id: 'plan_x', status: 'active', stop_owed: null }, 'a JSON null stop_owed is none: cleared like a plain link');
  const seed = world()[EV];
  assert.deepEqual(ev[2], seed[2], 'another account\'s link is untouched');
  assert.deepEqual(ev[4], seed[4], 'a payment delivery naming the account (with the payer address) is untouched: it is the payment record');
  assert.deepEqual(ev[5], seed[5], 'a pending claim is untouched here');
  for (const s of f.log.filter((x) => x.table === EV && x.op === 'update')) {
    assert.deepEqual(filterOf(s, 'body->>account_id').map((x) => x.val), [A], 'every write is limited to this account\'s id');
    assert.equal(filterOf(s, 'payload_hash').length, 1, 'and to one row by its hash');
  }
});

test('deletionScrubItem4 S5. a stop still owed: the link is only marked, the account id and the owed stop stay', async () => {
  const f = fakeDb(world());
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), []);
  const ev = f.rows(EV);
  assert.deepEqual(ev[1].body, { account_id: A, membership_id: 'mem_h2', plan_id: 'plan_x', status: 'active', stop_owed: { attempts: 1 }, account_deleted: true });
  const g = fakeDb({ [EV]: [link('t1', A, { stop_owed: true }), link('t2', A, { stop_owed: { attempts: 5, sent: true } })] });
  assert.deepEqual(await scrubAfterDeletion(g.db, A, EMAIL), []);
  for (const r of g.rows(EV)) { const b = r.body as Row; assert.equal(b.account_deleted, true); assert.equal(b.account_id, A); assert.ok(b.stop_owed); }
});

test('deletionScrubItem4 S6. the scrub deletes nothing and reaches only the three tables of the record', async () => {
  const f = fakeDb(world());
  await scrubAfterDeletion(f.db, A, EMAIL);
  assert.equal(f.log.filter((s) => s.op === 'delete').length, 0, 'no delete');
  assert.deepEqual([...new Set(f.log.map((s) => s.table))].sort(), [AUDIT, EV, FP].sort());
  assert.equal(f.rows(EV).length, world()[EV].length, 'every payment event row is still there');
});

test('deletionScrubItem4 S7. a failed step does not stop the others, and is named in the answer (error answer or thrown)', async () => {
  const allElse = (f: ReturnType<typeof fakeDb>, skip: 'fp' | 'audit' | 'links' | 'none') => {
    if (skip !== 'fp') assert.equal(f.rows(FP)[0].first_user_id, null, 'the fingerprint step ran');
    if (skip !== 'audit') assert.equal(f.rows(AUDIT)[4].detail, 'plain text for [deleted account]', 'the audit step ran');
    if (skip !== 'links') assert.equal((f.rows(EV)[0].body as Row).account_id, null, 'the link step ran');
  };
  // an error answer on each step
  let f = fakeDb(world(), { fail: failOn(FP, 'update', 'stand-in refusal') });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['trial fingerprint (stand-in refusal)']);
  allElse(f, 'fp'); assert.equal(f.rows(FP)[0].first_user_id, A, 'the refused write left the row');
  f = fakeDb(world(), { fail: failOn(AUDIT, 'select', 'stand-in refusal') });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['audit read (stand-in refusal)']);
  allElse(f, 'audit');
  f = fakeDb(world(), { fail: (s) => (s.table === AUDIT && s.op === 'update' && filterOf(s, 'id')[0]?.val === 1 ? 'stand-in refusal' : null) });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['audit row (stand-in refusal)']);
  assert.equal(f.rows(AUDIT)[4].detail, 'plain text for [deleted account]', 'the next audit row was still written');
  allElse(f, 'none');
  f = fakeDb(world(), { fail: failOn(EV, 'select', 'stand-in refusal') });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['membership links read (stand-in refusal)']);
  allElse(f, 'links');
  f = fakeDb(world(), { fail: (s) => (s.table === EV && s.op === 'update' && filterOf(s, 'payload_hash')[0]?.val === 'h1' ? 'stand-in refusal' : null) });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['membership link (stand-in refusal)']);
  assert.equal((f.rows(EV)[1].body as Row).account_deleted, true, 'the next link was still handled');
  assert.equal((f.rows(EV)[3].body as Row).account_id, null);
  // thrown errors
  f = fakeDb(world(), { boom: failOn(FP, 'update', 'stand-in crash') });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['trial fingerprint (stand-in crash)']); allElse(f, 'fp');
  f = fakeDb(world(), { boom: failOn(AUDIT, 'select', 'stand-in crash') });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['audit (stand-in crash)']); allElse(f, 'audit');
  f = fakeDb(world(), { boom: failOn(EV, 'select', 'stand-in crash') });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['membership links (stand-in crash)']); allElse(f, 'links');
  // all three at once: three names, no throw
  const threeRefusals = (s: Stmt): string | null => {
    if (s.table === FP && s.op === 'update') return 'one';
    if (s.table === AUDIT && s.op === 'select') return 'two';
    if (s.table === EV && s.op === 'select') return 'three';
    return null;
  };
  f = fakeDb(world(), { fail: threeRefusals });
  assert.deepEqual(await scrubAfterDeletion(f.db, A, EMAIL), ['trial fingerprint (one)', 'audit read (two)', 'membership links read (three)']);
});

/* ================= ageOutPersonalRows ================= */

test('deletionScrubItem4 H1. links of deleted accounts: the account id and the mark go once no stop is owed; owed stops, live links and other events stay', async () => {
  const mk = (hash: string, body: Row, event: string = WHOP_MEMBERSHIP_EVENT): Row => ({ payload_hash: hash, event, received_at: '2026-06-01T00:00:00.000Z', body });
  const seed = [
    mk('l1', { account_deleted: true, account_id: A, membership_id: 'mem_1', plan_id: 'plan_x' }),
    mk('l2', { account_deleted: true, account_id: A, stop_owed: { attempts: 1 } }),
    mk('l3', { account_deleted: true, account_id: A, stop_owed: null, membership_id: 'mem_3' }),
    mk('l4', { account_id: B, membership_id: 'mem_4' }),
    mk('l5', { account_deleted: true, account_id: A }, 'lhq.payment'),
    mk('l6', { account_deleted: false, account_id: A }),
  ];
  const f = fakeDb({ [EV]: seed, [IP]: [] });
  const { out } = await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.equal(out.links, 2);
  const ev = f.rows(EV);
  assert.deepEqual(ev[0].body, { account_id: null, membership_id: 'mem_1', plan_id: 'plan_x' }, 'the mark is gone, the account id is null, the rest stays');
  assert.deepEqual(ev[2].body, { account_id: null, membership_id: 'mem_3', stop_owed: null }, 'a JSON null stop_owed counts as none');
  for (const i of [1, 3, 4, 5]) assert.deepEqual(ev[i], seed[i], `row ${i + 1} is untouched`);
  const sel = f.log.find((s) => s.table === EV && s.op === 'select');
  assert.ok(sel, 'the links are read');
  assert.deepEqual(sel.filters, [{ op: 'eq', col: 'event', val: WHOP_MEMBERSHIP_EVENT }, { op: 'eq', col: 'body->>account_deleted', val: 'true' }, { op: 'is', col: 'body->>stop_owed', val: null }]);
});

test('deletionScrubItem4 H2. a stop that became owed between the read and the write is not touched', async () => {
  const seed: Row[] = [{ payload_hash: 'r1', event: WHOP_MEMBERSHIP_EVENT, received_at: '2026-06-01T00:00:00.000Z', body: { account_deleted: true, account_id: A, membership_id: 'mem_r' } }];
  const f = fakeDb({ [EV]: seed, [IP]: [] }, { before: (s, tables) => {
    if (s.table === EV && s.op === 'update') ((tables.get(EV) ?? [])[0].body as Row).stop_owed = { attempts: 1 };   // the stop became owed after the read
  } });
  await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.deepEqual(f.rows(EV)[0].body, { account_deleted: true, account_id: A, membership_id: 'mem_r', stop_owed: { attempts: 1 } }, 'the row keeps its account id and its mark');
  const w = f.log.find((s) => s.table === EV && s.op === 'update');
  assert.ok(w, 'a write was tried');
  assert.deepEqual(w.filters.find((x) => x.col === 'body->>stop_owed'), { op: 'is', col: 'body->>stop_owed', val: null }, 'the write carries the no-stop guard itself');
});

test('deletionScrubItem4 H3. sign-up IP rows: older than 24 h go, exactly 24 h stays, newer stays; the cutoff is now minus 24 h', async () => {
  const row = (id: number, at: number): Row => ({ id, created_at: iso(at), ip: `192.0.2.${id}` });
  const f = fakeDb({ [IP]: [row(1, NOW.getTime() - H24 - 1), row(2, NOW.getTime() - H24), row(3, NOW.getTime() - H24 + 1), row(4, NOW.getTime() - 60_000), row(5, NOW.getTime() - 40 * H24)], [EV]: [] });
  const { out } = await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.equal(out.ipRows, 2, 'two rows deleted');
  assert.deepEqual(f.rows(IP).map((r) => r.id), [2, 3, 4], 'the row at exactly 24 h and the newer ones stay');
  const d = f.log.find((s) => s.table === IP && s.op === 'delete');
  assert.ok(d);
  assert.deepEqual(d.filters, [{ op: 'lt', col: 'created_at', val: iso(NOW.getTime() - H24) }]);
});

test('deletionScrubItem4 H4. pending claims: older than 365 days go, exactly 365 days stays; payment deliveries and links stay at any age', async () => {
  const cut = NOW.getTime() - D365;
  const seed: Row[] = [
    claim('k1', iso(cut - 1)), claim('k2', iso(cut)), claim('k3', iso(cut + 1)), claim('k4', iso(NOW.getTime() - 30 * 86_400_000)), claim('k5', iso(cut - 900 * 86_400_000)),
    { ...delivery('d1', A), received_at: iso(cut - 5 * 86_400_000) },
    { ...link('m1', A), received_at: iso(cut - 5 * 86_400_000) },
    claim('k6', iso(cut - 5 * 86_400_000), 'lhq.something_else'),
  ];
  const f = fakeDb({ [EV]: seed, [IP]: [] });
  const { out } = await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.equal(out.staleClaims, 2);
  assert.deepEqual(f.rows(EV).map((r) => r.payload_hash), ['k2', 'k3', 'k4', 'd1', 'm1', 'k6']);
  const d = f.log.find((s) => s.table === EV && s.op === 'delete');
  assert.ok(d);
  assert.deepEqual(d.filters, [{ op: 'eq', col: 'event', val: WHOP_PENDING_CLAIM_EVENT }, { op: 'lt', col: 'received_at', val: iso(cut) }]);
});

test('deletionScrubItem4 H5. a failed step is null in the answer and logged; the other steps still run', async () => {
  const mk = (): Record<string, Row[]> => ({
    [IP]: [{ id: 1, created_at: iso(NOW.getTime() - 2 * H24) }],
    [EV]: [claim('k1', iso(NOW.getTime() - D365 - 1000)), { payload_hash: 'l1', event: WHOP_MEMBERSHIP_EVENT, received_at: '2026-06-01T00:00:00.000Z', body: { account_deleted: true, account_id: A } }],
  });
  // sign-up log delete refused
  let f = fakeDb(mk(), { fail: failOn(IP, 'delete', 'stand-in refusal') });
  let r = await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.deepEqual(r.out, { ipRows: null, staleClaims: 1, links: 1 });
  assert.ok(r.errors.some((e) => e.includes('[age-out] sign-up IP log: stand-in refusal')), `logged: ${r.errors.join(' | ')}`);
  assert.equal(f.rows(IP).length, 1);
  // pending claims delete thrown
  f = fakeDb(mk(), { boom: (s) => (s.table === EV && s.op === 'delete' ? 'stand-in crash' : null) });
  r = await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.deepEqual(r.out, { ipRows: 1, staleClaims: null, links: 1 });
  assert.ok(r.errors.some((e) => e.includes('[age-out] pending claims: stand-in crash')), `logged: ${r.errors.join(' | ')}`);
  // links read refused
  f = fakeDb(mk(), { fail: (s) => (s.table === EV && s.op === 'select' ? 'stand-in refusal' : null) });
  r = await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.deepEqual(r.out, { ipRows: 1, staleClaims: 1, links: null });
  assert.ok(r.errors.some((e) => e.includes('stand-in refusal')), `logged: ${r.errors.join(' | ')}`);
  assert.deepEqual((f.rows(EV).find((x) => x.payload_hash === 'l1')?.body as Row), { account_deleted: true, account_id: A }, 'an unread link is left as it was');
});

test('deletionScrubItem4 H6. with nothing to age out the counts are zero and nothing is deleted', async () => {
  const f = fakeDb({ [IP]: [{ id: 1, created_at: iso(NOW.getTime() - 3_600_000) }], [EV]: [link('m1', A), delivery('d1', A), claim('k1', iso(NOW.getTime() - 86_400_000))] });
  const { out, errors } = await quiet(() => ageOutPersonalRows(f.db, NOW));
  assert.deepEqual(out, { ipRows: 0, staleClaims: 0, links: 0 });
  assert.deepEqual(errors, []);
  assert.equal(f.rows(IP).length, 1); assert.equal(f.rows(EV).length, 3);
});

/* ================= shared constants ================= */

test('deletionScrubItem4 C1. the names and windows the code and the held data file share', () => {
  assert.equal(WHOP_MEMBERSHIP_EVENT, 'lhq.membership');
  assert.equal(WHOP_PENDING_CLAIM_EVENT, 'lhq.pending_claim');
  assert.equal(WHOP_CLAIM_DAYS, 365);
  assert.match(FP, /^lhq_(dev_)?trial_fingerprints$/, 'the fingerprint table is the prefixed trial_fingerprints');
  assert.match(AUDIT, /^lhq_(dev_)?admin_audit_log$/);
  assert.match(EV, /^lhq_(dev_)?whop_webhook_events$/);
});
