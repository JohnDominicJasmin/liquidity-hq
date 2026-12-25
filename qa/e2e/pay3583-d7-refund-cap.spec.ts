/* #3583 D7 (runner, local database): THE AI GIVE-BACK ALLOWS 20 A DAY (migration 20261225c, part 1). The 4th to the 20th failure on our side in a UTC day is given back, the 21st is not. NO AI call is made and nothing is billed: the give-back function the app calls
 * (rpc refund_ai_usage, which the server client calls in lib/aiUsage.ts refundUsageColumnOnce, restricted to the service role) is called with the local service key, 22 times, against a usage row that this spec writes for fixture A on a date in the past (2019-06-01, so it
 * can never collide with today's real row) and deletes again. After each call the row is read: the counter (quick_count) and refund_count.
 *   C0  CONTROL: the DEV block of 20261225c is on the runner database (the function body holds "< 20"); when it is not, the message says qa/localdb/apply-label-migrations.mjs did not pick the file up
 *   R1  calls 1 to 3 give back (counter down by one each, refund_count 1 to 3); call 4 gives back too (the old cap was 3: red on dev)     R2  calls 4 to 20 all give back: after 20 calls the counter is 30 - 20 = 10 and refund_count is 20
 *   R3  the 21st and 22nd call give back nothing: counter 10, refund_count 20
 * The "real route" is not driven: the routes need a real AI answer to fail, and the test sites hold no AI key. What is proven is the function the routes call. Red on dev (cap 3), green once 20261225c's DEV block is applied. Local stack only. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, FIXTURES } from './_auth';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, rest, psql } from './_pay3583';

test.describe('D7: the AI give-back cap (local stack)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
  test.describe.configure({ timeout: 240_000, retries: 0 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });

  test('C0 + R1 to R3: 22 give-backs in one day, 20 land', async () => {
    const id = FIXTURES.aId; expect(id, 'the id of account A').not.toBe('');
    const DAY = '2019-06-01';
    const def = psql("select pg_get_functiondef('public.refund_ai_usage_impl(uuid, date, text)'::regprocedure) like '%refund_count, 0) < 20%'");
    if (def.ok) expect(def.out, 'CONTROL: the runner database still has the old cap (3): the DEV block of 20261225c_functions_and_grants.sql was not applied; qa/localdb/apply-label-migrations.mjs applies the DEV block of every file from 20261223 on that names a lhq_dev_ table, and this block does').toBe('t');
    else console.log(`[D7] CONTROL skipped: psql said ${def.err.slice(0, 120)}`);
    await rest(`${P}grok_usage?user_id=eq.${id}&date=eq.${DAY}`, { method: 'DELETE' });
    const ins = await rest(`${P}grok_usage`, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: id, date: DAY, quick_count: 30, refund_count: 0 }) });
    expect(ins.ok, `the usage row could not be written: ${ins.status}`).toBe(true);
    const row = async () => ((await (await rest(`${P}grok_usage?user_id=eq.${id}&date=eq.${DAY}&select=quick_count,refund_count`)).json()) as Array<{ quick_count: number; refund_count: number }>)[0];
    const seen: Array<{ call: number; quick: number; refunds: number }> = [];
    try {
      for (let call = 1; call <= 22; call++) {
        const r = await rest('rpc/refund_ai_usage', { method: 'POST', body: JSON.stringify({ p_user_id: id, p_date: DAY, p_column: 'quick_count' }) });
        expect(r.status, `call ${call}: the give-back function answered ${r.status} ${(await r.text()).slice(0, 120)}`).toBeLessThan(300);
        const s = await row(); seen.push({ call, quick: s.quick_count, refunds: s.refund_count });
      }
      console.log(`[D7] after each call (counter, refund_count): ${seen.map((s) => `${s.call}:${s.quick}/${s.refunds}`).join(' ')}`);
      for (const s of seen.slice(0, 20)) expect([s.quick, s.refunds], `call ${s.call} (of the first 20) was not given back`).toEqual([30 - s.call, s.call]);
      for (const s of seen.slice(20)) expect([s.quick, s.refunds], `call ${s.call} (after the 20th) must give back nothing`).toEqual([10, 20]);
    } finally { await rest(`${P}grok_usage?user_id=eq.${id}&date=eq.${DAY}`, { method: 'DELETE' }); }
  });
});
