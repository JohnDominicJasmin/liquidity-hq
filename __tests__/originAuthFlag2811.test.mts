/* QA: PR #2811 (#1632 owner item 22) and PR #2869 (owner item #110). /api/health can say whether the origin check setting is present, a yes or no and never the value,
 * and only to a caller who sends the cron secret in the x-cron-secret header. The public answer has no such key. The REAL route runs; the database is a stand-in. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const SUPABASE = 'http://supabase.invalid';
const CRON = 'qa_fixture_cron_secret_not_real';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa_fixture_service_role_key_not_real'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'qa_fixture_anon_key_not_real';
process.env.CRON_SECRET = CRON;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  if (new URL(req.url).origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  return new Response('[{"id":1}]', { status: 200, headers: { 'content-type': 'application/json', 'content-range': '0-0/1' } });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; delete process.env.ORIGIN_AUTH_SECRET; delete process.env.CRON_SECRET; });

const routeP = import('../app/api/health/route.ts');
const call = async (headers: Record<string, string> = {}, query = '') => {
  const res = await (await routeP).GET(new NextRequest(`http://localhost/api/health${query}`, { headers }));
  const text = await res.text();
  return { text, body: JSON.parse(text) as Record<string, unknown> };
};
const authed = () => call({ 'x-cron-secret': CRON });
const VALUE = 'qa-origin-value-7f3c9a';
const PUBLIC_KEYS = ['alerting_ok', 'checked_at', 'data_age', 'data_not_seen', 'db_age_ms', 'db_checked_at', 'db_ms', 'db_size', 'exchanges', 'ok'];

test('with the header: unset and empty read false, set reads true, and the value is never in the answer', async () => {
  delete process.env.ORIGIN_AUTH_SECRET;
  assert.equal((await authed()).body.originAuthConfigured, false, 'unset');
  process.env.ORIGIN_AUTH_SECRET = '';
  assert.equal((await authed()).body.originAuthConfigured, false, 'empty');
  process.env.ORIGIN_AUTH_SECRET = VALUE;
  const set = await authed();
  assert.equal(set.body.originAuthConfigured, true); assert.equal(set.body.ok, true);
  assert.ok(!set.text.includes(VALUE) && !set.text.includes(VALUE.slice(-6)), 'the value is in the answer');
});

for (const [name, headers, query] of [
  ['no header', {}, ''],
  ['a wrong header of the same length', { 'x-cron-secret': 'x'.repeat(CRON.length) }, ''],
  ['an empty header', { 'x-cron-secret': '' }, ''],
  ['the right secret as ?secret=', {}, `?secret=${CRON}`],
] as const) {
  test(`public answer with ${name}: no originAuthConfigured key, whether the setting is set or not, and the other fields stay`, async () => {
    for (const value of [undefined, VALUE]) {
      if (value === undefined) delete process.env.ORIGIN_AUTH_SECRET; else process.env.ORIGIN_AUTH_SECRET = value;
      const answer = await call({ ...headers }, query);
      assert.ok(!answer.text.includes('originAuthConfigured'), `the key is public (${value === undefined ? 'unset' : 'set'})`);
      assert.deepEqual(Object.keys(answer.body).sort(), PUBLIC_KEYS);
      /* #3536: alerting_ok is the ONE new public field, and it is only true, false or null: no name of a mail sender, no cause, no count, no time. */
      assert.ok(answer.body.alerting_ok === true || answer.body.alerting_ok === false || answer.body.alerting_ok === null, `alerting_ok is not true, false or null: ${JSON.stringify(answer.body.alerting_ok)}`);
      assert.match(JSON.stringify(answer.body.alerting_ok), /^(true|false|null)$/);
      assert.equal(answer.body.ok, true);
    }
  });
}

test('a server with no cron secret gives nobody the key', async () => {
  delete process.env.CRON_SECRET;
  try {
    for (const headers of [{}, { 'x-cron-secret': '' }, { 'x-cron-secret': CRON }] as Record<string, string>[]) assert.ok(!(await call(headers)).text.includes('originAuthConfigured'));
  } finally { process.env.CRON_SECRET = CRON; }
});
