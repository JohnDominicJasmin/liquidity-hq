/* THE MONTHLY AI POOL, IN THE REAL DATABASE (QA, 28 Dec; #1630 "AI limit for free and trial users together: $100 a calendar month (UTC); paying members are never stopped by it"). The unit cells (aiSpendCap.test.mts M1-M8)
 * run the decision over a stand-in that re-implements the SQL, so the SQL itself was never run. This runs migration 20261227d's DEV block (the trigger that marks each new ledger row paying or not, and the function
 * lhq_ai_spend_unpaid_since) on the runner's throwaway LOCAL database and measures it with throwaway accounts. Local stack only; every row it writes is removed at the end. Prints "[AIPOOLSQL] ..." lines.
 *   Q1  a new ledger row is marked paying exactly when its account is Pro with a paid period not over (or no end date, an admin grant) within the 48 h grace: Pro, grace, admin = paying; free, lapsed past the grace, no row = not; a scheduled job's row (no account) is unmarked
 *   Q2  the pool sums only rows that were NOT paying: free + lapsed count, paying + grace + admin do not, a scheduled job's row never counts
 *   Q3  every kind of AI call counts: one row of each call type the app records (quick, deep, chat, chat_search, briefing, onchain and the rest), all from a free account, all in the sum
 *   Q4  a member whose Pro ends mid-month: the rows written while paying never count, the rows written after the paid time and grace are over do
 *   Q5  rows written before the migration (no paying mark): they count when their account is not paying NOW; a paying member's old rows never count
 *   Q6  the month window: a row one millisecond before the 1st 00:00 UTC is out, a row at exactly 00:00 is in (p_since is the month start)
 *   Q7  unmeasured rows (no cost) are counted by type for the estimate: a chat_search row in null_search, any other type in null_other, a paying member's unmeasured row in neither */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql } from './_pay3583';

const say = (s: string) => console.log(`[AIPOOLSQL] ${s}`);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 600_000 });   /* in file order, one worker; a red cell does not skip the next */
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });

const MONTH = '2099-03-01T00:00:00Z'; const IN_MONTH = '2099-03-15T12:00:00Z';
const stamp = Date.now().toString(16).padStart(12, '0').slice(-12);
const uid = (n: number) => `a1000000-0000-4000-8000-${stamp.slice(0, 10)}${String(n).padStart(2, '0')}`;
const U = { pay: uid(1), free: uid(2), lapsed: uid(3), grace: uid(4), admin: uid(5), none: uid(6), mid: uid(7) };
const LOG = `${P}ai_call_log`; const SUBS = `${P}user_subscriptions`;
const callTypes = (): string[] => { const src = readFileSync('lib/aiCost.ts', 'utf8'); const m = src.match(/AI_CALL_TYPES\s*=\s*\[([\s\S]*?)\]/); return m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : []; };
const sql = (q: string) => { const r = psql(q); if (!r.ok) throw new Error(`psql failed: ${r.err.slice(0, 300)}`); return r.out; };
const pool = (since = MONTH) => { const o = sql(`select cost||'|'||null_search||'|'||null_other from public.lhq_ai_spend_unpaid_since('${since}')`).split('|'); return { cost: Number(o[0]), nullSearch: Number(o[1]), nullOther: Number(o[2]) }; };
const row = (user: string | null, type: string, cost: number | null, at = IN_MONTH) => sql(`insert into ${LOG} (user_id, call_type, model, cost_usd, cost_source, created_at) values (${user ? `'${user}'` : 'null'}, '${type}', 'qa-model', ${cost === null ? 'null' : cost}, 'xai', '${at}')`);
const paying = (user: string | null) => sql(`select coalesce(paying::text,'null') from ${LOG} where ${user ? `user_id = '${user}'` : 'user_id is null'} and created_at = '${IN_MONTH}' order by id desc limit 1`);

test.afterAll(() => {
  try { sql(`delete from ${LOG} where model = 'qa-model'`); sql(`delete from auth.users where id in (${Object.values(U).map((u) => `'${u}'`).join(',')})`); } catch (e) { say(`cleanup: ${String(e).slice(0, 120)}`); }
});

const sub = (id: string, role: string, end: string | null) => sql(`insert into ${SUBS} (user_id, role, current_period_end) values ('${id}', '${role}', ${end ? `now() + interval '${end}'` : 'null'}) on conflict (user_id) do update set role = excluded.role, current_period_end = excluded.current_period_end`);
const clear = () => sql(`delete from ${LOG} where model = 'qa-model'`);
test.beforeAll(() => {
  const dev = readFileSync('supabase/migrations/20261227d_ai_free_monthly_pool.sql', 'utf8').replace(/\r\n/g, '\n'); const at = dev.indexOf('===== DEV');
  expect(at, 'the migration has a DEV block').toBeGreaterThan(0);
  sql(dev.slice(dev.indexOf('\n', at) + 1));   /* the DEV block: the column, the trigger, the function (idempotent) */
  clear();
  for (const [name, id] of Object.entries(U)) sql(`insert into auth.users (id, aud, role, email) values ('${id}', 'authenticated', 'authenticated', 'qa-pool-${name}-${stamp}@example.test') on conflict (id) do nothing`);
  sub(U.pay, 'pro', '10 days'); sub(U.free, 'free', null); sub(U.lapsed, 'pro', '-10 days'); sub(U.grace, 'pro', '-1 day'); sub(U.admin, 'pro', null); sub(U.mid, 'pro', '10 days');
  sql(`delete from ${SUBS} where user_id = '${U.none}'`);
});
test.beforeEach(() => { clear(); });

test('Q1. a new ledger row is marked paying exactly when its account is Pro with paid time left (or no end date) within the 48 h grace; a scheduled job\'s row is unmarked', () => {
  for (const [name, id] of Object.entries(U)) if (name !== 'mid') row(id, 'quick', 1);
  row(null, 'quick', 1);
  const marks = Object.fromEntries(Object.entries(U).filter(([n]) => n !== 'mid').map(([n, id]) => [n, paying(id)])); const job = paying(null);
  say(`Q1 paying marks: ${JSON.stringify(marks)}; scheduled job: ${job}`);
  expect(marks, 'Q1').toEqual({ pay: 'true', free: 'false', lapsed: 'false', grace: 'true', admin: 'true', none: 'false' }); expect(job, 'Q1 a scheduled job row is unmarked').toBe('null');
});

test('Q2. the pool sums only rows that were NOT paying: free, lapsed and no-subscription count; paying, grace, admin and a scheduled job do not', () => {
  for (const [name, id] of Object.entries(U)) if (name !== 'mid') row(id, 'quick', 1);
  row(null, 'quick', 1);
  const q2 = pool(); say(`Q2 pool cost ${q2.cost}`); expect(q2.cost, 'Q2: free + lapsed + no-subscription rows only (3)').toBeCloseTo(3, 6);
});

test('Q3. every kind of AI call counts: one row of each call type from a free account, all in the sum', () => {
  const types = callTypes(); expect(types.length, 'the call types were read from lib/aiCost.ts').toBeGreaterThan(8); for (const t of types) row(U.free, t, 2);
  const q3 = pool(); say(`Q3 ${types.length} call types (${types.join(', ')}), pool cost ${q3.cost}`); expect(q3.cost, 'Q3: every type counts').toBeCloseTo(types.length * 2, 6);
});

test('Q4. a member whose Pro ends mid-month: the rows written while paying never count, the row written after the paid time and grace are over does', () => {
  sub(U.mid, 'pro', '10 days'); row(U.mid, 'deep', 5); row(U.mid, 'deep', 5);
  sub(U.mid, 'pro', '-5 days'); row(U.mid, 'deep', 7);
  const q4 = pool(); say(`Q4 pool cost ${q4.cost} (7 expected)`); expect(q4.cost, 'Q4: only the row written after the end').toBeCloseTo(7, 6);
  sub(U.mid, 'pro', '10 days');
});

test('Q5. rows written before the migration (no paying mark): they count when their account is not paying NOW; a paying member\'s old rows and a job\'s never', () => {
  row(U.pay, 'quick', 11); row(U.free, 'quick', 13); row(U.lapsed, 'quick', 17); row(null, 'quick', 19);
  sql(`update ${LOG} set paying = null where model = 'qa-model'`);
  const q5 = pool(); say(`Q5 unmarked rows: pool cost ${q5.cost} (30 expected)`); expect(q5.cost, 'Q5').toBeCloseTo(30, 6);
});

test('Q6. the month window: a row one millisecond before the 1st 00:00 UTC is out, a row at exactly 00:00 is in', () => {
  row(U.free, 'quick', 1, '2099-02-28T23:59:59.999Z'); row(U.free, 'quick', 10, '2099-03-01T00:00:00.000Z');
  const q6 = pool('2099-03-01T00:00:00Z'); say(`Q6 month window: pool cost ${q6.cost} (10 expected)`); expect(q6.cost, 'Q6').toBeCloseTo(10, 6);
});

test('Q7. unmeasured rows are counted by type for the estimate: chat_search in null_search, any other type in null_other, a paying member\'s in neither', () => {
  row(U.free, 'chat_search', null); row(U.free, 'quick', null); row(U.free, 'deep', null); row(U.pay, 'chat_search', null);
  const q7 = pool(); say(`Q7 unmeasured rows: ${JSON.stringify(q7)}`); expect(q7.nullSearch, 'Q7: one chat_search row').toBe(1); expect(q7.nullOther, 'Q7: two other rows').toBe(2); expect(q7.cost).toBeCloseTo(0, 6);
});
