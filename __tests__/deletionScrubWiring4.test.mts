/* QA (1 Jan): after an account is deleted, only the payment record stays (#3778, PM answers of 31 Dec, item 4): WHERE the scrub runs, and the HELD data file. The behaviour of the functions is in deletionScrubItem4.test.mts. The held data file is TEXT here: it is not run anywhere.
 *   R1  the delete route calls scrubAfterDeletion once, with the account id and email, AFTER the account is deleted, the sweep and the second cost-log detach, BEFORE the answer; a failed step is reported by name (apiError) and never changes the answer
 *   R2  the hourly job calls ageOutPersonalRows(db) once, after the two billing checks, inside the same time limit, directly after the limit check
 *   M1  20261231i: each section (PROD, DEV) is one count query first, then two DELETE and three UPDATE statements; every one has a WHERE; no DROP, TRUNCATE, ALTER or INSERT; the header says it is not applied and is run by hand
 *   M2  20261231i: PROD touches only lhq_ tables, DEV only lhq_dev_ tables (the sign-up IP log is lhq_signup_ip_log in both)
 *   M3  20261231i: the windows are the code's (24 hours, WHOP_CLAIM_DAYS = 365 days) and the events are the code's event names
 *   M4  20261231i: the count query counts exactly what each of the five statements changes (the same WHERE text), under the five names
 *   M5  20261231i: what each statement writes is only what the code writes (fingerprint: first_user_id only; links: account_id to JSON null, never a link with a stop owed; audit: detail only)
 *   M6  20261231i: the address pattern in the audit statement, RUN in JS on sample text, takes out every address and leaves JSON valid; the guard pattern matches text with an address and not without
 * WHAT IT CANNOT PROVE: that the SQL runs on a real database (PM runs it by hand: the counts of step 1 are the check), or what Postgres does with the pattern beyond what the same pattern does in JS. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WHOP_CLAIM_DAYS, WHOP_MEMBERSHIP_EVENT, WHOP_PENDING_CLAIM_EVENT } from '../lib/whopGrant.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ROUTE = read('app/api/account/delete/route.ts');
const HOURLY = read('app/api/ai-refunds/retry/route.ts');
const SQL = read('supabase/migrations/20261231i_data_after_deletion_cleanup.sql');

const at = (text: string, needle: string, what: string): number => { const i = text.indexOf(needle); assert.ok(i >= 0, `CONTROL: ${what} not found`); return i; };
const count = (text: string, needle: string) => text.split(needle).length - 1;

test('deletionScrubWiring4 R1. the delete route runs the scrub once, after the account and the sweep, before the answer; failed steps are reported, not thrown', () => {
  assert.ok(ROUTE.includes("import { scrubAfterDeletion } from '@/lib/accountDeletionScrub';"), 'the route imports the scrub');
  assert.equal(count(ROUTE, 'await scrubAfterDeletion('), 1, 'exactly one call');
  const iDelete = at(ROUTE, 'await db.auth.admin.deleteUser(user.id)', 'the account deletion');
  const iSweep = at(ROUTE, 'for (const table of SWEEP) {', 'the sweep');
  const iDetach2 = at(ROUTE, "const { error: logErr2 } = await db.from(T.ai_call_log).update({ user_id: null }).eq('user_id', user.id);", 'the second cost-log detach');
  const iScrub = at(ROUTE, 'await scrubAfterDeletion(db, user.id, user.email)', 'the scrub call with the account id and email');
  const iAnswer = at(ROUTE, "return NextResponse.json({ deleted: true });", 'the success answer');
  assert.ok(iDelete < iSweep && iSweep < iDetach2 && iDetach2 < iScrub && iScrub < iAnswer, 'order: delete the account, sweep, detach the cost log, scrub, answer');
  const line = ROUTE.slice(iScrub - 30, ROUTE.indexOf('\n', iScrub));
  assert.ok(line.includes('for (const step of await scrubAfterDeletion(db, user.id, user.email)) apiError('), 'each returned step goes to apiError');
  assert.ok(line.includes('`left behind: ${step} for deleted account ${logId(user.id)}`'), 'the report names the step and the account by its log id, never the address');
  assert.equal(line.includes('user.email}'), false, 'the report line does not print the address');
  const between = ROUTE.slice(iScrub, iAnswer);
  assert.equal(/\breturn\b/.test(between.replace(/return NextResponse\.json\(\{ deleted: true \}\);/, '')), false, 'nothing between the scrub and the answer can return early');
});

test('deletionScrubWiring4 R2. the hourly job ages the rows out once, after the billing checks, inside its time limit', () => {
  assert.ok(HOURLY.includes("import { ageOutPersonalRows } from '@/lib/accountDeletionScrub';"), 'the job imports it');
  assert.equal(count(HOURLY, 'await ageOutPersonalRows('), 1);
  const iStops = at(HOURLY, 'await retryOwedStops(db', 'the owed-stop retry');
  const iGuard = at(HOURLY, 'if (Date.now() < startBefore) {', 'the time-limit check before the age-out');
  const iAge = at(HOURLY, 'const aged = await ageOutPersonalRows(db);', 'the age-out call');
  const iAnswer = at(HOURLY, 'return NextResponse.json({ checked:', 'the final answer');
  assert.ok(iStops < iGuard && iGuard < iAge && iAge < iAnswer, 'order: billing checks, limit check, age-out, answer');
  assert.equal(HOURLY.slice(iGuard + 'if (Date.now() < startBefore) {'.length, iAge).trim(), '', 'the age-out is the first thing inside the limit check');
  assert.ok(HOURLY.includes('const startBefore = started + 10_000;'), 'CONTROL: the limit is the one the billing checks use');
});

/* ================= the held data file ================= */

const parts = SQL.split('-- ===================== DEV =====================');
test('deletionScrubWiring4 M0. CONTROL: the file has a PROD section and a DEV section', () => {
  assert.equal(parts.length, 2, 'one DEV marker');
  assert.ok(parts[0].includes('-- ===================== PROD ====================='), 'the PROD marker');
});
const statements = (part: string): string[] => part.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
const PROD = statements(parts[0] ?? ''), DEV = statements(parts[1] ?? '');
const verb = (s: string) => s.split(' ')[0].toLowerCase();

test('deletionScrubWiring4 M1. each section is the count query, then two DELETE and three UPDATE statements, each with a WHERE; nothing else', () => {
  for (const [name, list] of [['PROD', PROD], ['DEV', DEV]] as const) {
    assert.equal(list.length, 6, `${name}: six statements`);
    assert.equal(verb(list[0]), 'select', `${name}: the count query is first`);
    assert.deepEqual(list.slice(1).map(verb), ['delete', 'delete', 'update', 'update', 'update'], `${name}: two DELETE then three UPDATE`);
    for (const s of list.slice(1)) assert.ok(/ where /.test(s), `${name}: a statement without a WHERE: ${s.slice(0, 60)}`);
    for (const s of list) assert.equal(/\b(drop|truncate|alter|insert|grant|create)\b/i.test(s), false, `${name}: only select, delete and update: ${s.slice(0, 60)}`);
  }
  assert.ok(SQL.includes('NOT YET APPLIED TO ANY DATABASE'), 'the header says it is not applied');
  assert.ok(SQL.includes('PM RUNS THIS BY HAND, NOT THE DEPLOY'), 'the header says who runs it');
});

test('deletionScrubWiring4 M2. PROD touches only lhq_ tables and DEV only lhq_dev_ tables; the sign-up IP log has one name in both', () => {
  const names = (list: string[]) => [...new Set(list.flatMap((s) => [...s.matchAll(/public\.(lhq_\w+)/g)].map((m) => m[1])))].sort();
  assert.deepEqual(names(PROD), ['lhq_admin_audit_log', 'lhq_signup_ip_log', 'lhq_trial_fingerprints', 'lhq_whop_webhook_events']);
  assert.deepEqual(names(DEV), ['lhq_dev_admin_audit_log', 'lhq_dev_trial_fingerprints', 'lhq_dev_whop_webhook_events', 'lhq_signup_ip_log']);
});

test('deletionScrubWiring4 M3. the windows and event names are the code\'s', () => {
  for (const [name, list] of [['PROD', PROD], ['DEV', DEV]] as const) {
    assert.ok(list[1].includes(" created_at < now() - interval '24 hours'"), `${name}: the sign-up IP rows go after 24 hours`);
    assert.ok(list[2].includes(` event = '${WHOP_PENDING_CLAIM_EVENT}' and received_at < now() - interval '${WHOP_CLAIM_DAYS} days'`), `${name}: pending claims go after ${WHOP_CLAIM_DAYS} days`);
    assert.ok(list[4].includes(` w.event = '${WHOP_MEMBERSHIP_EVENT}' `), `${name}: the links statement reads the membership event`);
  }
});

test('deletionScrubWiring4 M4. the count query counts exactly what each statement changes (the same WHERE text)', () => {
  for (const [name, list] of [['PROD', PROD], ['DEV', DEV]] as const) {
    for (const alias of ['ip_rows_old', 'claims_past_window', 'fingerprints_naming_deleted', 'links_naming_deleted', 'audit_rows_with_an_address_for_deleted']) assert.ok(list[0].includes(` as ${alias}`), `${name}: count ${alias}`);
    for (const s of list.slice(1)) {
      const where = s.slice(s.indexOf(' where ') + 7);
      assert.ok(list[0].includes(where), `${name}: the count query lacks the WHERE of: ${s.slice(0, 60)}`);
    }
  }
});

test('deletionScrubWiring4 M5. each statement writes only what the code writes', () => {
  for (const [name, list] of [['PROD', PROD], ['DEV', DEV]] as const) {
    assert.match(list[3], /^update public\.lhq_(dev_)?trial_fingerprints f set first_user_id = null where /, `${name}: the fingerprint statement writes first_user_id = null and nothing else`);
    assert.ok(list[4].includes(" set body = jsonb_set(w.body, '{account_id}', 'null'::jsonb) where "), `${name}: the links statement sets account_id to JSON null inside the body`);
    assert.ok(list[4].includes(" and w.body->>'stop_owed' is null "), `${name}: a link with a stop owed is never touched`);
    assert.ok(list[4].includes(" w.body->>'account_id' is not null "), `${name}: only a link that still names an account`);
    assert.match(list[5], /^update public\.lhq_(dev_)?admin_audit_log a set detail = regexp_replace\(/, `${name}: the audit statement writes detail only`);
    assert.ok(list[3].includes('not exists (select 1 from auth.users u where u.id = f.first_user_id)'), `${name}: only an account that no longer exists (fingerprints)`);
    assert.ok(list[4].includes('not exists (select 1 from auth.users u where u.id::text = w.body->>\'account_id\')'), `${name}: only an account that no longer exists (links)`);
    assert.ok(list[5].includes('not exists (select 1 from auth.users u where u.id = a.target_user_id)') && list[5].includes('a.target_user_id is not null'), `${name}: only rows about an account that no longer exists (audit)`);
  }
});

test('deletionScrubWiring4 M6. the address pattern takes out every address and leaves valid JSON; the guard finds text with an address and not without', () => {
  const rep = /regexp_replace\(a\.detail::text, '([^']+)', '\[deleted account\]', 'g'\)::jsonb/.exec(PROD[5]);
  const guard = /a\.detail::text ~\* '([^']+)'/.exec(PROD[5]);
  assert.ok(rep && guard, 'CONTROL: the replace pattern and the guard pattern are in the audit statement');
  const replacer = new RegExp(rep[1], 'g'), guarder = new RegExp(guard[1], 'i');
  const withAddress = JSON.stringify({ note: 'asked by Sam@Example.test and staff@example.org', n: 3, list: ['no address here'] });
  const out = withAddress.replace(replacer, '[deleted account]');
  assert.deepEqual(JSON.parse(out), { note: 'asked by [deleted account] and [deleted account]', n: 3, list: ['no address here'] });
  assert.equal(guarder.test(withAddress), true, 'the guard matches text with an address');
  assert.equal(guarder.test(JSON.stringify({ note: 'nothing to remove', n: 3 })), false, 'the guard does not match text without one');
  assert.equal(guarder.test(JSON.stringify({ note: 'UPPER@EXAMPLE.TEST' })), true, 'the guard is case-blind');
});
