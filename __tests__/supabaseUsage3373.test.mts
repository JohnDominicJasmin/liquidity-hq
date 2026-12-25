/* QA: PR #3373 (a daily check emails the owner at 70% of a Supabase limit). The REAL parsing, threshold, reader and route, over stand-in Supabase answers.
 *   U1  parseOrgUsage: usage over a free limit becomes a row with its fraction; a metric with no positive limit is left out; a shape that is not the expected one is null (a PROBLEM, never "all fine")
 *   U2  rowsOverThreshold: 70% counts (inclusive), 69% does not, biggest first
 *   U3  formatUsage: byte metrics in GB, others as a whole number
 *   U4  parseRequestCount accepts a list of counts (summed), one count, and gives null for anything else
 *   U5  readSupabaseUsage never throws: a refusal, a network failure and an unknown shape each become a spoken problem; the token is never in any problem text
 *   U6  the route is cron-only (401 without or with a wrong secret, and without any secret set) and needs NO token (#3508): with the secret and no token it still runs
 * WHAT THIS CANNOT PROVE: Supabase's real, undocumented usage endpoint, and the email arriving. */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { parseOrgUsage, rowsOverThreshold, formatUsage, parseRequestCount, readSupabaseUsage, USAGE_ALARM_FRACTION } from '@/lib/supabaseUsage';
import { GET } from '../app/api/usage-alarm/route.ts';

const GB = 1024 ** 3;
const saved = { cron: process.env.CRON_SECRET, tok: process.env.SUPABASE_MGMT_TOKEN };
afterEach(() => { if (saved.cron === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved.cron; if (saved.tok === undefined) delete process.env.SUPABASE_MGMT_TOKEN; else process.env.SUPABASE_MGMT_TOKEN = saved.tok; });

test('U1. parseOrgUsage turns usage into rows, skips unlimited metrics, and refuses an unknown shape', () => {
  const rows = parseOrgUsage('Org', { usages: [
    { metric: 'EGRESS', usage: 5.96 * GB, pricing_free_units: 5 * GB },
    { metric: 'DATABASE_SIZE', usage: 0.2 * GB, free_units: 0.5 * GB },
    { metric: 'FUNCTION_INVOCATIONS', usage: 10, pricing_free_units: 0 },
    { metric: 'COMPUTE_HOURS', usage: 3 },
    { metric: 'BROKEN', usage: 'lots' },
  ] })!;
  assert.deepEqual(rows.map((r) => r.metric), ['EGRESS', 'DATABASE_SIZE'], 'a metric with no positive limit must be left out, a non-number usage ignored');
  assert.ok(Math.abs(rows[0].fraction - 1.192) < 0.001, 'the fraction is usage over the limit');
  assert.equal(rows[0].org, 'Org');
  for (const shape of [null, undefined, {}, { usages: 'x' }, { usages: [] }, { usages: [{ nope: 1 }] }, [], 'text']) assert.equal(parseOrgUsage('Org', shape), null, `a shape this was not written for must be null, got rows for ${JSON.stringify(shape)}`);
});

test('U2. 70% and above is over the line, 69% is not, biggest first', () => {
  const mk = (metric: string, f: number) => ({ org: 'o', metric, usage: f * 100, limit: 100, fraction: f });
  const over = rowsOverThreshold([mk('A', 0.69), mk('B', 0.7), mk('C', 1.2), mk('D', 0.5)]);
  assert.deepEqual(over.map((r) => r.metric), ['C', 'B']);
  assert.equal(USAGE_ALARM_FRACTION, 0.7, 'the alarm line changed (the owner asked for 70%)');
});

test('U3. byte metrics read in GB, the rest as plain numbers', () => {
  assert.equal(formatUsage('EGRESS', 5.96 * GB), '5.96 GB');
  assert.equal(formatUsage('DATABASE_SIZE', 0.5 * GB), '0.50 GB');
  assert.equal(formatUsage('MONTHLY_ACTIVE_USERS', 12345), '12,345');
});

test('U4. a request count is read from a list (summed), one object, or is null', () => {
  assert.equal(parseRequestCount({ result: [{ count: 5 }, { count: 7 }, { nope: 1 }] }), 12);
  assert.equal(parseRequestCount({ result: { count: 9 } }), 9);
  assert.equal(parseRequestCount({ count: 4 }), 4);
  for (const bad of [null, {}, { result: [] }, { result: [{ count: 'x' }] }, 'text']) assert.equal(parseRequestCount(bad), null);
});

type Reply = { ok: boolean; status: number; body?: unknown; throws?: boolean };
const fetcher = (routes: Record<string, Reply>) => async (url: string, init: { headers: Record<string, string> }) => {
  assert.match(init.headers.Authorization, /^Bearer /, 'the call carries the token');
  const hit = Object.entries(routes).sort((x, y) => y[0].length - x[0].length).find(([p]) => url.includes(p)); /* the most specific path wins */
  const r = hit ? hit[1] : { ok: false, status: 404 };
  if (r.throws) throw new Error('socket hang up with SECRET-TOKEN-123 in it');
  return { ok: r.ok, status: r.status, json: async () => r.body };
};

test('U5. the reader never throws; every failure is a spoken problem; the token is never in one', async () => {
  const TOKEN = 'SECRET-TOKEN-123';
  const good = await readSupabaseUsage(TOKEN, fetcher({
    '/v1/organizations': { ok: true, status: 200, body: [{ slug: 'acme', name: 'Acme' }] },
    '/usage': { ok: true, status: 200, body: { usages: [{ metric: 'EGRESS', usage: 4 * GB, pricing_free_units: 5 * GB }] } },
    '/v1/projects': { ok: true, status: 200, body: [{ ref: 'abc', name: 'Dev' }] },
    'api-requests-count': { ok: true, status: 200, body: { result: [{ count: 42 }] } },
  }) as never);
  assert.equal(good.problems.length, 0); assert.equal(good.rows.length, 1); assert.deepEqual(good.requests, [{ ref: 'abc', name: 'Dev', count: 42 }]);

  const refused = await readSupabaseUsage(TOKEN, fetcher({ '/v1/organizations': { ok: false, status: 401 }, '/v1/projects': { ok: false, status: 401 } }) as never);
  assert.equal(refused.rows.length, 0); assert.ok(refused.problems.some((p) => /organisation list could not be read \(HTTP 401\)/.test(p)));

  const noAnswer = await readSupabaseUsage(TOKEN, fetcher({ '/v1/organizations': { ok: true, status: 200, throws: true } }) as never);
  assert.ok(noAnswer.problems.some((p) => /no answer/.test(p)), 'a network failure must be said, not swallowed');

  const odd = await readSupabaseUsage(TOKEN, fetcher({ '/v1/organizations': { ok: true, status: 200, body: [{ slug: 'acme' }] }, '/usage': { ok: true, status: 200, body: { surprise: true } }, '/v1/projects': { ok: true, status: 200, body: [] } }) as never);
  assert.ok(odd.problems.some((p) => /shape this check does not know/.test(p)), 'an unknown shape must be a problem, not a quiet pass');

  const none = await readSupabaseUsage(TOKEN, fetcher({ '/v1/organizations': { ok: true, status: 200, body: [] }, '/v1/projects': { ok: true, status: 200, body: [] } }) as never);
  assert.ok(none.problems.some((p) => /sees no organisation/.test(p)));

  for (const r of [good, refused, noAnswer, odd, none]) assert.ok(!JSON.stringify(r).includes(TOKEN), 'the token leaked into the reading');
});

test('U6. the route is cron-only and needs no token', async () => {
  const ask = (secret?: string) => GET(new NextRequest('https://liquidity-hq.com/api/usage-alarm', { headers: secret ? { 'x-cron-secret': secret } : {} }));
  delete process.env.CRON_SECRET; delete process.env.SUPABASE_MGMT_TOKEN;
  assert.equal((await ask('anything')).status, 401, 'with no secret configured the route must refuse everyone');
  process.env.CRON_SECRET = 'right-secret';
  assert.equal((await ask()).status, 401); assert.equal((await ask('wrong-secret')).status, 401);
  const e = console.warn, er = console.error; console.warn = () => {}; console.error = () => {};
  let ok: Response; try { ok = await ask('right-secret'); } finally { console.warn = e; console.error = er; }
  assert.equal(ok.status, 200, 'with the secret and NO token the route must run, not refuse');
  const body = await ok.json() as { ok: boolean; skipped?: string };
  assert.ok(body.ok && body.skipped === undefined, 'it no longer skips for a missing token');
});
