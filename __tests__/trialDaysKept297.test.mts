/* QA (1 Jan): the trial days a first payment keeps (#3778, row 297, PM order of 31 Dec item 2). Stand-ins only: fake database clients, made-up ids, fixed clocks.
 *   A1  migration 20261231j shape: not applied yet, a PROD block then a DEV block, each BEGIN..COMMIT, additive (one column, one new function), grants only to the service role
 *   A2  the new function: six arguments, returns outcome / period_end / trial_added_seconds, same settings as the old one; the DEV block is the PROD block with lhq_dev_
 *   A3  the body: the admin-grant refusal first, the row locked before it is read, the one condition for the added time, the three writes that use it, the answer
 *   A4  the condition run (translated word for word from the SQL text): inside the trial and no paid period running adds trial_end - payment time; never more than 14 days; before the trial began, at its end, after it, and with a paid period running add nothing; a second payment adds nothing
 *   A5  the old function lhq_extend_subscription (and the lhq_dev_ twin) is still defined once, by 20261106b, with its two-column answer, and no other migration defines it
 *   B1  lib/extendSubscription.ts: the new name is called first with the six named arguments; a positive trial_added_seconds comes back as trialAddedSeconds
 *   B2  the old name is called when the new one is missing (PGRST202, 42883, or the message), with the same arguments; its answer has no trialAddedSeconds
 *   B3  both missing is "unavailable"; any other error is "error" with no second call; an error from the old name is "error"
 *   B4  trialAddedSeconds only for a positive number (0, null, negative, a string, absent: none)
 *   B5  the answers: admin_grant, no row, an end that is missing or not a date, an unknown outcome
 *   B6  the dev site calls the lhq_dev_ names; the names and the argument names equal the ones the migration creates
 *   B7  isMissingFunction table
 *   C1  /upgrade trial line (cut out of the page and RUN): two or more whole days: the "days left" line with the number rounded down; exactly one whole day: the "1 day" line; under one day: the old end-date line; not a trial or no end: no line
 *   C2  /upgrade wiring: the line is the Pro card's trial line (data-testid upgrade-trial-line) and uses the server clock
 *   C3  /upgrade signed-out line: only when !loading && !user (condition cut out and RUN), one place, after the plans, not in the coming-soon branch; it reads UPGRADE_GATE_TRIAL_LINE with the 14 of TRIAL_DAYS (the key UPGRADE_NEW_ACCOUNT_TRIAL_LINE and its held label file are gone)
 *   D1  Settings line (cut out of the page and RUN): role pro with an end date and trialAddedSeconds of a whole day or more; one day reads the singular, the date is the plan end
 *   D2  Settings wiring: the line has data-testid sub-trial-days-added; /api/subscription reads trial_added_seconds for a Pro account only, and a failed read is "none"
 *   E1  the English texts of the four new keys (exact), registered, in both default files, equal to the held label file's rows (PROD and DEV), with the same placeholders in ko / zh / ru; the signed-out line's text and the removed key
 * WHAT IT CANNOT PROVE: that the SQL runs (no database here: the condition is translated and run, the rest is read as text), that the fake client answers like the real one, the page as drawn, or what a payment provider sends. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { trialDaysLeft } from '../lib/trialDays.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* ───────────── the migration, read as text ───────────── */
const MIG_FILE = '20261231j_extend_subscription_keep_trial.sql';
const mig = read(`supabase/migrations/${MIG_FILE}`);
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
/** one line, one case, no space inside brackets: so a piece of SQL can be written the way it reads */
const norm = (s: string) => noComments(s).replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim().toLowerCase();
const has = (block: string, piece: string) => block.includes(norm(piece));
const p0 = mig.indexOf('-- ===================== PROD'); const d0 = mig.indexOf('-- ===================== DEV');
assert.ok(p0 > 0 && d0 > p0, 'CONTROL: the PROD / DEV markers of the migration were not found');
const PROD = norm(mig.slice(p0, d0)); const DEV = norm(mig.slice(d0));
const DEV_AS_PROD = DEV.replace(/lhq_dev_/g, 'lhq_');
const NEW_FN = 'lhq_extend_subscription_keep_trial'; const NEW_FN_DEV = 'lhq_dev_extend_subscription_keep_trial';
const ARGS_SQL = 'p_user_id uuid, p_months int, p_days int, p_plan text, p_provider text, p_now timestamptz';
const ARG_NAMES = ['p_user_id', 'p_months', 'p_days', 'p_plan', 'p_provider', 'p_now'];

test('trialDaysKept297 A1. migration 20261231j: not applied, PROD then DEV, each in one transaction, additive, service role only', () => {
  assert.match(mig.split('\n')[0], /^-- NOT YET APPLIED/, 'the held migration lost its NOT YET APPLIED header line');
  for (const [name, b] of [['PROD', PROD], ['DEV', DEV]] as const) {
    assert.ok(b.startsWith('begin; ') && b.endsWith(' commit;'), `${name}: the block is not begin; ... commit;`);
    assert.equal((b.match(/create or replace function/g) ?? []).length, 1, `${name}: not exactly one function created`);
    assert.equal((b.match(/alter table/g) ?? []).length, 1, `${name}: not exactly one alter table`);
    assert.ok(has(b, `alter table public.${name === 'PROD' ? 'lhq_user_subscriptions' : 'lhq_dev_user_subscriptions'} add column if not exists trial_added_seconds integer;`), `${name}: the one column is not added as nullable "if not exists"`);
    assert.equal(/\b(drop|delete|truncate)\b/.test(b), false, `${name}: a drop, delete or truncate is in the block`);
    assert.equal(/alter function/.test(b), false, `${name}: an existing function is altered`);
    const fn = name === 'PROD' ? NEW_FN : NEW_FN_DEV;
    const sig = `public.${fn}(uuid, int, int, text, text, timestamptz)`;
    for (const who of ['public', 'anon', 'authenticated']) assert.ok(has(b, `revoke all on function ${sig} from ${who};`), `${name}: not revoked from ${who}`);
    assert.ok(has(b, `grant execute on function ${sig} to service_role;`), `${name}: not granted to the service role`);
    assert.equal((b.match(/grant execute/g) ?? []).length, 1, `${name}: a second grant`);
  }
  assert.ok(PROD.indexOf(NEW_FN) >= 0 && DEV.indexOf(NEW_FN_DEV) >= 0 && !/lhq_dev_/.test(PROD), 'the first block is not PROD, or the second is not DEV');
});

test('trialDaysKept297 A2. the new function: six arguments, three answers, the old settings; DEV is PROD with lhq_dev_', () => {
  for (const [name, b, fn] of [['PROD', PROD, NEW_FN], ['DEV', DEV, NEW_FN_DEV]] as const) {
    const sig = `create or replace function public.${fn}(${ARGS_SQL}) returns table (outcome text, period_end timestamptz, trial_added_seconds integer) language plpgsql security definer set search_path to 'public' set timezone to 'UTC' as $function$`;
    assert.ok(has(b, sig), `${name}: the function header is not "six arguments, returns outcome / period_end / trial_added_seconds, security definer, search_path public, timezone UTC"`);
  }
  assert.equal(DEV_AS_PROD, PROD, 'the DEV block is not the PROD block with lhq_dev_ in the names');
});

const BONUS_IF = /if (v_trial is not null and .*?) then v_bonus := (.*?); end if;/;
test('trialDaysKept297 A3. the body: admin grant first, row locked before it is read, one condition for the added time, the writes that use it', () => {
  for (const [name, b] of [['PROD', PROD], ['DEV', DEV_AS_PROD]] as const) {
    assert.ok(has(b, `if exists (select 1 from lhq_user_subscriptions where user_id = p_user_id and role = 'pro' and current_period_end is null and billing_provider is null) then return query select 'admin_grant'::text, null::timestamptz, null::integer; return; end if;`), `${name}: the admin-grant refusal changed`);
    assert.ok(has(b, 'select s.current_period_end, s.trial_ends_at into v_end, v_trial from lhq_user_subscriptions s where s.user_id = p_user_id for update;'), `${name}: the row is not locked while it is read`);
    assert.ok(has(b, "v_bonus interval := interval '0';"), `${name}: the added time does not start at zero`);
    const m = BONUS_IF.exec(b);
    assert.ok(m, `${name}: CONTROL: the if that sets the added time was not found`);
    assert.equal(m![1], "v_trial is not null and v_trial > p_now and p_now >= v_trial - interval '14 days' and (v_end is null or v_end <= p_now)", `${name}: the condition for the added time changed`);
    assert.equal(m![2], 'v_trial - p_now', `${name}: the added time is not (trial end - payment time)`);
    assert.ok(b.indexOf("'admin_grant'::text") < b.indexOf('for update') && b.indexOf('for update') < b.indexOf('v_bonus := ') && b.indexOf('v_bonus := ') < b.indexOf('insert into'), `${name}: the order admin grant, lock, condition, write changed`);
    assert.ok(has(b, "values (p_user_id, 'pro', lhq_add_period(p_now, p_months, p_days), p_provider, p_plan, p_now)"), `${name}: a first row is not the plain period (no added time)`);
    assert.ok(has(b, 'current_period_end = lhq_add_period(greatest(coalesce(s.current_period_end, p_now), p_now), p_months, p_days) + v_bonus'), `${name}: the added time is not put after the paid period`);
    assert.ok(has(b, "trial_ends_at = case when v_bonus > interval '0' then p_now else s.trial_ends_at end"), `${name}: the trial does not end at the payment when time is added`);
    assert.ok(has(b, "trial_added_seconds = case when v_bonus > interval '0' then extract(epoch from v_bonus)::integer else s.trial_added_seconds end"), `${name}: the added seconds are not stored only when time is added`);
    assert.ok(has(b, "returning 'granted'::text, s.current_period_end, extract(epoch from v_bonus)::integer;"), `${name}: the answer is not granted / period end / this grant's added seconds`);
  }
});

test('trialDaysKept297 A4. the condition for the added time, translated word for word from the SQL and run', () => {
  const m = BONUS_IF.exec(PROD); assert.ok(m, 'CONTROL: the if that sets the added time was not found');
  const js = m![1].replace(/ is not null/g, ' !== null').replace(/ is null/g, ' === null').replace(/ and /g, ' && ').replace(/ or /g, ' || ').replace(/interval '14 days'/g, '14 * 86400000');
  assert.equal(/interval|\bis\b|\band\b|\bor\b/.test(js), false, `CONTROL: part of the SQL condition was not translated: ${js}`);
  const cond = new Function('v_trial', 'v_end', 'p_now', `return (${js});`) as (t: number | null, e: number | null, n: number) => boolean;
  const bonus = new Function('v_trial', 'p_now', `return (${m![2]});`) as (t: number, n: number) => number;
  const D = 86_400_000; const T = Date.UTC(2027, 0, 20, 12);
  /* [label, trial end, paid period end, payment time, expected added ms or null for none] */
  const cases: Array<[string, number | null, number | null, number, number | null]> = [
    ['inside the trial, nothing paid', T, null, T - 5 * D, 5 * D],
    ['trial day 1 (14 days left)', T, null, T - 14 * D, 14 * D],
    ['one ms before the trial began', T, null, T - 14 * D - 1, null],
    ['one ms before the trial ends', T, null, T - 1, 1],
    ['at the trial end', T, null, T, null],
    ['after the trial', T, null, T + 3 * D, null],
    ['a paid period still running (ends 1 ms after the payment)', T, T - 5 * D + 1, T - 5 * D, null],
    ['a paid period that ends exactly at the payment', T, T - 5 * D, T - 5 * D, 5 * D],
    ['a paid period that ended before the payment', T, T - 9 * D, T - 5 * D, 5 * D],
    ['no trial date', null, null, T - 5 * D, null],
    ['a second payment, the trial already moved to the first payment (a day later)', T - 5 * D, null, T - 4 * D, null],
    ['a second payment at the same instant as the first', T - 5 * D, null, T - 5 * D, null],
  ];
  for (const [label, trial, end, now, want] of cases) {
    const got = cond(trial, end, now) ? bonus(trial as number, now) : null;
    assert.equal(got, want, `${label}: added ${got === null ? 'nothing' : `${got / D} days`}, expected ${want === null ? 'nothing' : `${want / D} days`}`);
  }
  /* sweep: whatever the payment time, nothing added is ever more than 14 days or less than nothing */
  let inside = 0;
  for (let now = T - 20 * D; now <= T + 2 * D; now += 6 * 3_600_000) {
    if (cond(T, null, now)) { inside += 1; const b = bonus(T, now); assert.ok(b > 0 && b <= 14 * D, `added ${b / D} days for a payment ${(T - now) / D} days before the trial end`); }
  }
  assert.ok(inside > 40, `CONTROL: the sweep found ${inside} payments inside the trial`);
});

test('trialDaysKept297 A5. the old function is untouched: still defined once, by 20261106b, with its two-column answer; this file does not define it', () => {
  const old = norm(read('supabase/migrations/20261106b_extend_subscription_atomically.sql'));
  for (const fn of ['lhq_extend_subscription', 'lhq_dev_extend_subscription']) {
    assert.ok(has(old, `create or replace function public.${fn}(${ARGS_SQL}) returns table (outcome text, period_end timestamptz) language plpgsql security definer`), `${fn}: the six-argument function of 20261106b changed`);
    assert.ok(has(old, `grant execute on function public.${fn}(uuid, int, int, text, text, timestamptz) to service_role;`), `${fn}: no longer granted to the service role`);
  }
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const definers = readdirSync(dir).filter((f) => f.endsWith('.sql')).filter((f) => /create\s+(or\s+replace\s+)?function\s+public\.lhq_(dev_)?extend_subscription\s*\(/i.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(definers, ['20261106b_extend_subscription_atomically.sql'], 'a migration other than 20261106b defines the old function');
});

/* ───────────── lib/extendSubscription.ts, run with a fake database client ───────────── */
type Mod = typeof import('../lib/extendSubscription.ts');
type Reply = { data?: unknown; error?: { code?: string | null; message?: string | null } | null };
type Call = { fn: string; args: Record<string, unknown> };
let loads = 0;
async function load(env: 'dev' | 'prod'): Promise<Mod> {
  const prev = process.env.NEXT_PUBLIC_APP_ENV; process.env.NEXT_PUBLIC_APP_ENV = env;
  try { return (await import(`../lib/extendSubscription.ts?trial297=${++loads}`)) as Mod; } finally { if (prev === undefined) delete process.env.NEXT_PUBLIC_APP_ENV; else process.env.NEXT_PUBLIC_APP_ENV = prev; }
}
function fakeDb(replies: Reply[]) {
  const calls: Call[] = []; let i = 0;
  const sb = { rpc: async (fn: string, args: Record<string, unknown>) => { calls.push({ fn, args }); const r = replies[Math.min(i, replies.length - 1)] as Reply; i += 1; return { data: r.data ?? null, error: r.error ?? null }; } };
  return { calls, sb: sb as never };
}
const NOW = new Date('2027-01-10T12:00:00.000Z'); const END = '2027-02-10T12:00:00.000Z';
const ask = { userId: 'acct_a', add: { months: 1 }, plan: 'monthly', provider: 'whop' as const, now: NOW };
const MISSING = { code: 'PGRST202', message: 'schema cache miss' };   // the code alone says missing: the message matches none of the message patterns
const row = (extra: Record<string, unknown> = {}) => ({ data: [{ outcome: 'granted', period_end: END, ...extra }] });

test('trialDaysKept297 B1. the new function is called first, with the six named arguments; the added seconds come back', async () => {
  const { extendSubscription } = await load('prod');
  const { calls, sb } = fakeDb([row({ trial_added_seconds: 259_200 })]);
  const r = await extendSubscription(sb, ask);
  assert.equal(calls.length, 1, 'more than one call');
  assert.equal(calls[0].fn, NEW_FN);
  assert.deepEqual(calls[0].args, { p_user_id: 'acct_a', p_months: 1, p_days: 0, p_plan: 'monthly', p_provider: 'whop', p_now: '2027-01-10T12:00:00.000Z' });
  assert.deepEqual(r, { kind: 'granted', periodEnd: new Date(END), trialAddedSeconds: 259_200 });
  const d = fakeDb([row()]); await extendSubscription(d.sb, { ...ask, add: { days: 14 }, plan: null });
  assert.deepEqual(d.calls[0].args, { p_user_id: 'acct_a', p_months: 0, p_days: 14, p_plan: null, p_provider: 'whop', p_now: '2027-01-10T12:00:00.000Z' }, 'a days-only grant with no plan');
});

test('trialDaysKept297 B2. the old function is called when the new one is missing, with the same arguments, and has no added seconds', async () => {
  const { extendSubscription } = await load('prod');
  for (const err of [MISSING, { code: '42883', message: 'nope' }, { code: null, message: 'Could not find the function public.x(uuid) in the schema cache' }, { message: 'function lhq_x(uuid) does not exist' }]) {
    const { calls, sb } = fakeDb([{ error: err }, row()]);
    const r = await extendSubscription(sb, ask);
    assert.deepEqual(calls.map((c) => c.fn), [NEW_FN, 'lhq_extend_subscription'], `missing as ${JSON.stringify(err)}: the new name, then the old name`);
    assert.deepEqual(calls[1].args, calls[0].args, 'the old function got other arguments');
    assert.deepEqual(r, { kind: 'granted', periodEnd: new Date(END) }, 'an answer from the old function carries no added seconds');
  }
});

test('trialDaysKept297 B3. both missing is unavailable; another error is an error and makes no second call; an error from the old name is an error', async () => {
  const { extendSubscription } = await load('prod');
  const both = fakeDb([{ error: MISSING }, { error: { code: '42883', message: 'no' } }]);
  assert.deepEqual(await extendSubscription(both.sb, ask), { kind: 'unavailable' }); assert.equal(both.calls.length, 2);
  for (const err of [{ code: 'XX000', message: 'boom' }, { code: null, message: 'timeout' }]) {
    const one = fakeDb([{ error: err }, row()]);
    const r = await extendSubscription(one.sb, ask);
    assert.equal(r.kind, 'error'); assert.equal((r as { err: unknown }).err, err, 'the error is passed on as it came'); assert.equal(one.calls.length, 1, 'a second call was made after an error that is not "missing"');
  }
  const second = { code: 'XX000', message: 'old boom' }; const two = fakeDb([{ error: MISSING }, { error: second }]);
  const r2 = await extendSubscription(two.sb, ask); assert.equal(r2.kind, 'error'); assert.equal((r2 as { err: unknown }).err, second); assert.equal(two.calls.length, 2);
});

test('trialDaysKept297 B4. trialAddedSeconds only for a positive number', async () => {
  const { extendSubscription } = await load('prod');
  for (const v of [0, null, -5, '86400', undefined, Number.NaN]) {
    const r = await extendSubscription(fakeDb([row({ trial_added_seconds: v })]).sb, ask);
    assert.equal(r.kind, 'granted', `${String(v)}: not granted`); assert.equal('trialAddedSeconds' in r, false, `${String(v)}: trialAddedSeconds is present`);
  }
  for (const v of [1, 86_400, 14 * 86_400]) { const r = await extendSubscription(fakeDb([row({ trial_added_seconds: v })]).sb, ask); assert.equal((r as { trialAddedSeconds?: number }).trialAddedSeconds, v); }
});

test('trialDaysKept297 B5. the answers: admin grant, no row, a missing or bad end, an unknown outcome; one row given as an object counts', async () => {
  const { extendSubscription } = await load('prod');
  assert.deepEqual(await extendSubscription(fakeDb([{ data: [{ outcome: 'admin_grant', period_end: null, trial_added_seconds: null }] }]).sb, ask), { kind: 'admin_grant' });
  for (const [label, reply] of [['no data', { data: null }], ['empty list', { data: [] }], ['no outcome', { data: [{ period_end: END }] }], ['granted without an end', { data: [{ outcome: 'granted', period_end: null }] }], ['granted with a bad end', { data: [{ outcome: 'granted', period_end: 'not a date' }] }]] as Array<[string, Reply]>) {
    assert.equal((await extendSubscription(fakeDb([reply]).sb, ask)).kind, 'error', label);
  }
  const odd = await extendSubscription(fakeDb([{ data: [{ outcome: 'weird', period_end: END }] }]).sb, ask);
  assert.equal(odd.kind, 'error'); assert.match(String(((odd as { err: unknown }).err as Error).message), /unexpected outcome: weird/);
  assert.deepEqual(await extendSubscription(fakeDb([{ data: { outcome: 'granted', period_end: END } }]).sb, ask), { kind: 'granted', periodEnd: new Date(END) }, 'a single object, not a list');
});

test('trialDaysKept297 B6. the dev site calls the lhq_dev_ names; the names and argument names are the ones the migration creates', async () => {
  const dev = await load('dev'); const d = fakeDb([{ error: MISSING }, row()]);
  await dev.extendSubscription(d.sb, ask); assert.deepEqual(d.calls.map((c) => c.fn), [NEW_FN_DEV, 'lhq_dev_extend_subscription']);
  const prod = await load('prod'); const p = fakeDb([row()]);
  await prod.extendSubscription(p.sb, ask);
  assert.deepEqual(Object.keys(p.calls[0].args), ARG_NAMES, 'the argument names the code sends');
  assert.ok(has(PROD, `${NEW_FN}(${ARGS_SQL})`) && has(DEV, `${NEW_FN_DEV}(${ARGS_SQL})`), 'the migration creates other names or other argument names than the code sends');
  const src = read('lib/extendSubscription.ts');
  assert.ok(src.includes(`const FN_KEEP_TRIAL = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? '${NEW_FN_DEV}' : '${NEW_FN}';`), 'CONTROL: the line that names the new function changed');
});

test('trialDaysKept297 B7. isMissingFunction', async () => {
  const { isMissingFunction } = await load('prod');
  for (const e of [{ code: 'PGRST202' }, { code: '42883' }, { message: 'Could not find the function a.b' }, { message: 'function x(uuid) does not exist' }]) assert.equal(isMissingFunction(e), true, JSON.stringify(e));
  for (const e of [null, undefined, {}, { code: 'XX000', message: 'boom' }, { code: '23505' }, { code: null, message: null }]) assert.equal(isMissingFunction(e), false, JSON.stringify(e));
});

/* ───────────── /upgrade ───────────── */
const upgrade = read('app/(main)/upgrade/page.tsx');
type TL = { key: string; vars?: Record<string, unknown> };
const tl = (key: string, vars?: Record<string, unknown>): TL => ({ key, vars });

test('trialDaysKept297 C1. /upgrade trial line: the badge\'s count of days left (rounded up, lib/trialDays.ts); the "1 day" line; the end date once the trial has run out; none outside a trial', () => {
  const a = upgrade.indexOf('const trialMsLeft = '); const endAt = upgrade.indexOf('const trialEnds = ', a);
  assert.ok(a > 0 && endAt > a, 'CONTROL: the days-left lines of the page were not found');
  const seg = upgrade.slice(a, upgrade.indexOf('\n', endAt));
  const at = upgrade.indexOf('trialLine={'); assert.ok(at > 0, 'CONTROL: the trialLine prop was not found');
  const raw = upgrade.slice(at + 'trialLine={'.length, upgrade.indexOf('\n', at)).trim(); assert.ok(raw.endsWith('}'), 'CONTROL: the trialLine expression does not end the line');
  const code = strip(`function f(isTrial, trialEndsAt, nowMs, locale, t) {\n${seg}\nreturn ${raw.slice(0, -1)};\n}`);
  const f = new Function('trialDaysLeft', `${code}\nreturn f;`)(trialDaysLeft) as (isTrial: boolean, end: number | null, now: number, locale: string, t: typeof tl) => TL | null;
  const D = 86_400_000; const now = Date.UTC(2027, 5, 15, 12);
  const line = (x: number) => f(true, now + x, now, 'en', tl);
  /* the SAME number as the plan badge and the trial banner: trialDaysLeft rounds UP (13.9 days reads 14, 1.5 reads 2, 0.5 reads 1) */
  for (const [x, n] of [[14 * D, 14], [13.9 * D, 14], [13 * D + 23 * 3_600_000, 14], [5 * D, 5], [2 * D, 2], [1.5 * D, 2], [2 * D - 1, 2]] as const) assert.deepEqual(line(x), tl('UPGRADE_TRIAL_DAYS_LEFT_ADDED', { n }), `${x / D} days left`);
  for (const x of [D, D - 1, 0.5 * D, 3_600_000, 1]) assert.deepEqual(line(x), tl('UPGRADE_TRIAL_DAY_LEFT_ADDED'), `${x / D} days left reads the one-day line`);
  for (const x of [0, -1000]) {
    const r = line(x); assert.equal(r?.key, 'UPGRADE_PRO_CARD_TRIAL', `${x} ms left: the end-date line`); assert.match(String(r?.vars?.date), /2027/, 'the end date is written');
  }
  assert.equal(f(false, now + 5 * D, now, 'en', tl), null, 'not a trial'); assert.equal(f(true, null, now, 'en', tl), null, 'no trial end'); assert.equal(f(true, 0, now, 'en', tl), null, 'trial end 0');
});

test('trialDaysKept297 C2. /upgrade wiring: the Pro card shows the line as upgrade-trial-line; the page counts from the server clock', () => {
  const offer = read('components/UpgradeOffer.tsx');
  assert.ok(offer.includes('{trialLine && <p className="uo-trial" data-testid="upgrade-trial-line">{trialLine}</p>}'), 'the card does not show the trial line');
  assert.ok(upgrade.includes('const nowMs = useServerNow(60_000);') && upgrade.includes('const trialMsLeft = isTrial && trialEndsAt ? trialEndsAt - nowMs : NaN;'), 'the days left are not counted from the server clock and the number the sign-in gives');
  assert.equal([...upgrade.matchAll(/trialLine=\{/g)].length, 1, 'trialLine is passed in more or fewer places than one');
});

test('trialDaysKept297 C3. /upgrade signed-out line: only for a signed-out visitor after the sign-in is read; says the first account has 14 free days; one place; after the plans; not in the coming-soon branch', () => {
  const m = /\{(!loading && !user) && <p data-testid="upgrade-new-account-trial"[^>]*>\{t\('UPGRADE_GATE_TRIAL_LINE', \{ days: String\(TRIAL_DAYS\) \}\)\}<\/p>\}/.exec(upgrade);
  assert.ok(m, 'CONTROL: the signed-out line, its condition and its key were not found as one piece');
  const show = new Function('loading', 'user', `return (${m![1]});`) as (loading: boolean, user: unknown) => boolean;
  assert.equal(show(false, null), true, 'signed out, sign-in read: shown');
  assert.equal(show(true, null), false, 'sign-in still being read: hidden'); assert.equal(show(false, { id: 'u1' }), false, 'signed in: hidden'); assert.equal(show(true, { id: 'u1' }), false);
  assert.equal([...upgrade.matchAll(/upgrade-new-account-trial/g)].length, 1, 'the line is in more or fewer places than one');
  assert.ok(read('lib/limits.ts').includes('export const TRIAL_DAYS = 14;') && /import \{ TRIAL_DAYS \} from '@\/lib\/limits';/.test(upgrade), 'the number in the line is not the 14 of TRIAL_DAYS');
  const EN0 = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.equal(EN0.UPGRADE_GATE_TRIAL_LINE.replace('{days}', '14'), 'Your first account comes with 14 days of Pro free, no card required.', 'the line the page shows for a signed-out visitor');
  const soon = upgrade.indexOf('data-testid="upgrade-coming-soon"'); assert.ok(soon > 0, 'CONTROL: the coming-soon block was not found');
  const branch = /\) : \(\s*<>\s*<UpgradeOffer\b/.exec(upgrade.slice(soon)); assert.ok(branch, 'CONTROL: the start of the plans branch was not found');
  const plans = soon + branch!.index; const at = upgrade.indexOf('data-testid="upgrade-new-account-trial"');
  assert.ok(at > plans, 'the line is inside the coming-soon branch or before the plans');
  assert.ok(at > upgrade.indexOf('trialLine={', plans) && at < upgrade.indexOf('{!nothingToSell && methodPanel', plans), 'the line is not between the plans and the pay panel');
});

/* ───────────── Settings ───────────── */
const settings = read('app/(main)/settings/page.tsx');
type SubIn = { role: string; currentPeriodEnd: string | null; trialAddedSeconds?: number | null } | null;

test('trialDaysKept297 D1. Settings line: a Pro account with a whole day or more of added trial reads the trial-days line with the plan end as its date (one line, singular for one day); otherwise the Paid until line', () => {
  const a = settings.indexOf('const trialDays = sub?.role'); const r0 = settings.indexOf("        return (\n        <Section title={t('SETTINGS_SECTION_SUBSCRIPTION')}>", a);
  assert.ok(a > 0 && r0 > a, 'CONTROL: the Settings line was not found');
  const code = strip(`function f(sub, locale, t, formatPlanDate, iso) {\n${settings.slice(a, r0)}\nreturn untilLine(iso);\n}`);
  const f = new Function(`${code}\nreturn f;`)() as (sub: SubIn, locale: string, t: typeof tl, fmt: (iso: string, loc: string) => string, iso: string) => { text: TL; testId?: string };
  const fmt = (iso: string, loc: string) => `${loc}:${iso}`; const END_DATE = '2027-02-10T12:00:00.000Z'; const date = `en:${END_DATE}`;
  const run = (role: string, secs: number | null | undefined) => f({ role, currentPeriodEnd: END_DATE, trialAddedSeconds: secs }, 'en', tl, fmt, END_DATE);
  assert.deepEqual(run('pro', 3 * 86_400), { text: tl('SETTINGS_SUB_TRIAL_DAYS_ADDED', { date, n: 3 }), testId: 'sub-trial-days-added' });
  assert.deepEqual(run('pro', 14 * 86_400), { text: tl('SETTINGS_SUB_TRIAL_DAYS_ADDED', { date, n: 14 }), testId: 'sub-trial-days-added' });
  assert.deepEqual(run('pro', 86_400), { text: tl('SETTINGS_SUB_TRIAL_DAY_ADDED', { date }), testId: 'sub-trial-days-added' }, 'exactly one day reads the singular');
  assert.deepEqual(run('pro', 172_799), { text: tl('SETTINGS_SUB_TRIAL_DAY_ADDED', { date }), testId: 'sub-trial-days-added' }, 'one day and 23 hours rounds down to one');
  for (const s of [86_399, 0, null, undefined]) assert.deepEqual(run('pro', s), { text: tl('SETTINGS_SUB_PAID_UNTIL', { date }) }, `${String(s)} seconds: the Paid until line`);
  assert.deepEqual(run('free', 5 * 86_400), { text: tl('SETTINGS_SUB_PAID_UNTIL', { date }) }, 'a Free account: the Paid until line');
  assert.deepEqual(f(null, 'en', tl, fmt, END_DATE), { text: tl('SETTINGS_SUB_PAID_UNTIL', { date }) }, 'subscription not read yet: the Paid until line');
});

test('trialDaysKept297 D2. Settings wiring: the line is sub-trial-days-added; /api/subscription sends trialAddedSeconds for a Pro account only and a failed read is none', () => {
  assert.equal([...settings.matchAll(/testId: 'sub-trial-days-added'/g)].length, 1, 'the Settings line has more or fewer places than one that names its test id');
  assert.ok(read('components/SubscriptionCancel.tsx').includes('data-testid={untilLine?.testId}') && settings.includes('data-testid={u.testId}'), 'the line is not drawn with that test id in both views of the plan');
  const route = read('app/api/subscription/route.ts');
  const at = route.indexOf('let trialAddedSeconds: number | null = null;'); assert.ok(at > 0, 'CONTROL: the trialAddedSeconds read was not found');
  const win = route.slice(at, at + 600);
  assert.ok(/^let trialAddedSeconds: number \| null = null;\n\s*if \(role === 'pro'\) \{/.test(win), 'the read is not limited to a Pro account, or does not start from none');
  assert.ok(win.includes(".select('trial_added_seconds')") && win.includes('if (!taErr && typeof'), 'the added seconds are not read on their own, or an error does not mean none');
  assert.ok(/NextResponse\.json\(\{ role, lsStatus, currentPeriodEnd, trialAddedSeconds,/.test(route), 'the answer does not carry trialAddedSeconds');
});

/* ───────────── the English texts ───────────── */
const EXPECT: Record<string, string> = {
  UPGRADE_TRIAL_DAYS_LEFT_ADDED: 'You have {n} trial days left. Pay now and the rest of your trial is added to your paid time.',
  UPGRADE_TRIAL_DAY_LEFT_ADDED: 'You have 1 trial day left. Pay now and the rest of your trial is added to your paid time.',
  SETTINGS_SUB_TRIAL_DAYS_ADDED: 'Pro until {date}, including {n} days left from your trial.',
  SETTINGS_SUB_TRIAL_DAY_ADDED: 'Pro until {date}, including 1 day left from your trial.',
};
const UNUSED = ['UPGRADE_NEW_ACCOUNT_TRIAL_LINE'];
const ROW = /\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g;
function labelRows(file: string) {
  const sql = read(`supabase/migrations/${file}`); const p = sql.indexOf('===================== PROD'); const d = sql.indexOf('===================== DEV');
  assert.ok(p >= 0 && d > p, `${file}: CONTROL: the PROD / DEV markers were not found`);
  const one = (b: string) => { const out = new Map<string, string>(); for (const m of b.matchAll(ROW)) out.set(`${m[1]}|${m[2]}`, m[3].replace(/''/g, "'")); return out; };
  return { prod: one(sql.slice(p, d)), dev: one(sql.slice(d)) };
}
const holes = (s: string) => [...new Set(s.match(/\{[a-z]+\}/g) ?? [])].sort();

test('trialDaysKept297 E1. the English texts of the four new keys: exact, registered, in both default files, equal to the held label file; same placeholders in ko / zh / ru; the removed key is gone', () => {
  const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>; const keys = read('lib/labelKeys.ts');
  const files = { '20261231k_labels_trial_days_kept.sql': ['UPGRADE_TRIAL_DAYS_LEFT_ADDED', 'UPGRADE_TRIAL_DAY_LEFT_ADDED', 'SETTINGS_SUB_TRIAL_DAYS_ADDED', 'SETTINGS_SUB_TRIAL_DAY_ADDED'] };
  for (const [k, text] of Object.entries(EXPECT)) {
    assert.equal(EN[k], text, `${k}: the English default in labelDefaults.en.json`); assert.equal(REST[k], text, `${k}: the English default in labelDefaults.rest.json`);
    assert.ok(keys.includes(`  '${k}',`), `${k}: not registered in labelKeys.ts`);
  }
  for (const [file, ks] of Object.entries(files)) {
    const { prod, dev } = labelRows(file);
    assert.equal(prod.size, ks.length * 4, `${file}: PROD rows`); assert.equal(dev.size, ks.length * 4, `${file}: DEV rows`);
    assert.deepEqual([...prod.entries()].sort(), [...dev.entries()].sort(), `${file}: PROD and DEV rows differ`);
    for (const k of ks) {
      assert.equal(prod.get(`${k}|en`), EXPECT[k], `${file}: ${k} en row is not the shipped default`);
      for (const loc of ['ko', 'zh', 'ru']) { const v = prod.get(`${k}|${loc}`); assert.ok(v && v.length > 0, `${file}: ${k} has no ${loc} row`); assert.deepEqual(holes(v!), holes(EXPECT[k]), `${file}: ${k} ${loc} has other placeholders than the English text`); }
    }
  }
  /* the first version of the signed-out line had its own key and held label file; both were removed (the page reads UPGRADE_GATE_TRIAL_LINE) */
  assert.equal(UNUSED.some((k) => k in EN || k in REST || keys.includes(k)), false, 'the removed key is still shipped or registered');
  assert.deepEqual(holes(EXPECT.UPGRADE_TRIAL_DAYS_LEFT_ADDED), ['{n}']); assert.deepEqual(holes(EXPECT.UPGRADE_TRIAL_DAY_LEFT_ADDED), []);
  assert.deepEqual(holes(EXPECT.SETTINGS_SUB_TRIAL_DAYS_ADDED), ['{date}', '{n}']); assert.deepEqual(holes(EXPECT.SETTINGS_SUB_TRIAL_DAY_ADDED), ['{date}']);
});
