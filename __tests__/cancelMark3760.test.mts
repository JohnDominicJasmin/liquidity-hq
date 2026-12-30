/* QA (31 Dec): BB1 (#3760), a cancelled plan ends at its paid end; a failed renewal keeps its 48 h. The writer (lib/whopGrant.ts syncCancelMark) and the reader (lib/paidPeriod.ts planKindOfRow) RUN against a FAKE database client: no database, no network.
 *   M1  one membership cancelled: the mark is written TRUE, and the plan ends at its paid end (pro before it, free right after: no 48 h)
 *   M2  cancel, then resume: the mark is written FALSE, the 48 h stay (pro 1 h after the end, free past 48 h)
 *   M3  two memberships, one still renewing: FALSE      M4  no membership link (hand-given or crypto Pro): FALSE
 *   M5  a failed renewal: the link says nothing about cancelling, the mark stays false, the 48 h stay
 *   M6  a renewal after a resumed cancel: every link false again: FALSE (the writer follows the links, never the old mark)
 *   M7  an unreadable mark: the links cannot be read (error): FALSE written, never TRUE; a row whose mark is missing, null or unreadable keeps the 48 h
 *   M8  the one plan read: every plan read selects cancel_at_period_end (PLAN_ROW_COLUMNS); a failed write is reported, never thrown
 * WHAT IT CANNOT PROVE: the column on the dev database (that is the second run, once 20261230p is applied there), Whop's real events, the page and Telegram around the rule. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { syncCancelMark } from '../lib/whopGrant.ts';
import { planKindOfRow, PLAN_ROW_COLUMNS, PAID_GRACE_MS } from '../lib/paidPeriod.ts';

type Link = { resource_id: string; body: { account_id: string; cancel_at_period_end?: boolean } };
function fakeClient(links: Link[] | 'error', writeError = false) {
  const writes: Array<Record<string, unknown>> = [];
  const client = { from: (_table: string) => {
    let isUpdate = false;
    const b: Record<string, unknown> = {};
    const chain = () => b;
    for (const m of ['select', 'eq', 'order', 'limit']) b[m] = chain;
    b.update = (o: Record<string, unknown>) => { isUpdate = true; writes.push(o); return b; };
    b.then = (res: (v: unknown) => unknown) => res(isUpdate ? { error: writeError ? { message: 'stand-in write failure' } : null } : links === 'error' ? { data: null, error: { message: 'stand-in read failure' } } : { data: links, error: null });
    return b;
  } };
  return { client: client as never, writes };
}
const link = (id: string, cancel: boolean): Link => ({ resource_id: id, body: { account_id: 'a1', cancel_at_period_end: cancel } });
const END = Date.UTC(2026, 11, 31, 12, 0), H = 3_600_000;
const row = (mark: boolean | null | undefined) => ({ role: 'pro', current_period_end: new Date(END).toISOString(), cancel_at_period_end: mark });
const mark = async (links: Link[] | 'error', writeError = false) => { const f = fakeClient(links, writeError); await syncCancelMark(f.client, 'a1'); return f.writes; };

test('M1. one membership cancelled: TRUE, and the plan ends at its paid end', async () => {
  assert.deepEqual(await mark([link('m1', true)]), [{ cancel_at_period_end: true }]);
  assert.equal(planKindOfRow(row(true), END - H), 'pro', 'the paid time that is left is kept'); assert.equal(planKindOfRow(row(true), END + 1 * 60_000), 'free', 'right after the paid end: no 48 h');
});
test('M2. cancel then resume: FALSE, the 48 h stay', async () => {
  assert.deepEqual(await mark([link('m1', false)]), [{ cancel_at_period_end: false }]);
  assert.equal(planKindOfRow(row(false), END + H), 'pro'); assert.equal(planKindOfRow(row(false), END + PAID_GRACE_MS - H), 'pro'); assert.equal(planKindOfRow(row(false), END + PAID_GRACE_MS + H), 'free', 'past the 48 h');
});
test('M3. two memberships, one still renewing: FALSE', async () => { assert.deepEqual(await mark([link('m1', true), link('m2', false)]), [{ cancel_at_period_end: false }]); assert.deepEqual(await mark([link('m1', true), link('m2', true)]), [{ cancel_at_period_end: true }], 'CONTROL: both cancelled is TRUE'); });
test('M4. no membership link: FALSE', async () => { assert.deepEqual(await mark([]), [{ cancel_at_period_end: false }]); });
test('M5. a failed renewal: the 48 h stay', async () => {
  assert.deepEqual(await mark([link('m1', false)]), [{ cancel_at_period_end: false }], 'a failed renewal is not a cancel: the link is not marked');
  assert.equal(planKindOfRow(row(false), END + 30 * H), 'pro', '30 h after the end the grace still holds');
});
test('M6. a renewal after a resumed cancel: the mark is false again', async () => {
  assert.deepEqual(await mark([link('m1', true)]), [{ cancel_at_period_end: true }]); assert.deepEqual(await mark([link('m1', false)]), [{ cancel_at_period_end: false }], 'the writer follows the links, never the old mark');
});
test('M7. an unreadable mark keeps the 48 h', async () => {
  assert.deepEqual(await mark('error'), [{ cancel_at_period_end: false }], 'links that cannot be read write false, never true');
  for (const m of [null, undefined]) assert.equal(planKindOfRow(row(m), END + H), 'pro', `a missing mark (${m}) keeps the 48 h`);
  assert.equal(planKindOfRow({ role: 'pro', current_period_end: new Date(END).toISOString(), cancel_at_period_end: 'yes' as never }, END + H), 'pro', 'a mark that is not a boolean true is not a cancel');
});
test('M8. every plan read selects the mark; a failed write is reported, not thrown', async () => {
  assert.ok(PLAN_ROW_COLUMNS.split(',').map((s) => s.trim()).includes('cancel_at_period_end'), PLAN_ROW_COLUMNS);
  const orig = console.error; const seen: string[] = []; console.error = (...a: unknown[]) => { seen.push(a.join(' ')); };
  try { await assert.doesNotReject(mark([link('m1', true)], true)); } finally { console.error = orig; }
  assert.ok(seen.some((s) => /cancel mark not written/.test(s)), 'the failed write is reported');
});
