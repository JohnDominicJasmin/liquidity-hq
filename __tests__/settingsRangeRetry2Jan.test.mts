/* fix/settings-range-retry-only-when-the-column-is-missing (Dev 974bf4952, PM 2 Jan 2027): the settings save tries again WITHOUT the account range only when the database says the column or its grant is missing
 * (PGRST204, 42703, 42501). Any other failure of the write is an error (500) with NO second write, so a failure that would pass on the second try no longer saves everything but the range while the answer says "saved".
 * THE REAL ROUTE RUNS: PATCH from app/api/settings/route.ts with a bearer token against an in-memory PostgREST stand-in (auth user, the settings row, the upsert with a scripted answer per call).
 *   S1  an unrelated failure of the write (any other code): 500, exactly ONE write, nothing saved
 *   S2  PGRST204 / 42703 / 42501: saved without the range: 200, exactly TWO writes, the second carries the other fields and no account_range (and no stamp for it), accepted leaves the range out, rejected names it
 *   S3  CONTROL: a write that works: one write, the range accepted and sent (the stand-in sees the range when it is there)
 *   S4  CONTROL: the second write failing too (after a missing column): its error is the one reported (500)
 * What it cannot prove: what a real database answers for a missing grant (the three codes are the ones named in the route). */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const SUPABASE = 'http://supabase.invalid';
const ME = '77777777-7777-4777-8777-777777777777';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const T = (n: string) => (process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_') + n;
const db = { writes: [] as Array<Record<string, unknown>>, answers: [] as Array<{ code: string; message: string } | null>, row: { user_id: ME, field_updated_at: {} } as Record<string, unknown>,
  reset(answers: Array<{ code: string; message: string } | null>) { this.writes = []; this.answers = answers; this.row = { user_id: ME, field_updated_at: {} }; } };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const p = url.pathname; const obj = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
  if (p === '/auth/v1/user') return (req.headers.get('authorization') ?? '').endsWith('tok_me') ? json(200, { id: ME, aud: 'authenticated', email: 'me@example.test' }) : json(401, { message: 'bad jwt' });
  if (p === `/rest/v1/${T('user_settings')}` && req.method === 'POST') {
    const body = JSON.parse(await req.text()) as Record<string, unknown>; db.writes.push(body);
    const answer = db.answers.shift() ?? null;
    if (answer) return json(answer.code === 'PGRST204' ? 400 : 500, answer);
    db.row = { ...db.row, ...body }; return new Response(null, { status: 201 });
  }
  if (p === `/rest/v1/${T('user_settings')}` && (req.method === 'GET' || req.method === 'HEAD')) return obj ? json(200, db.row) : json(200, [db.row]);
  throw new Error(`stand-in does not know ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standInFetch = globalThis.fetch;
beforeEach(() => { assert.equal(globalThis.fetch, standInFetch, 'the fetch stand-in is not installed: this run measures nothing about the route (#1683)'); });

process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
const { PATCH } = await import('../app/api/settings/route.ts');
const save = async (body: unknown) => { const r = await PATCH(new NextRequest('http://localhost/api/settings', { method: 'PATCH', headers: { authorization: 'Bearer tok_me', 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: (await r.json().catch(() => ({}))) as { accepted?: string[]; rejected?: string[]; ok?: boolean } }; };
const BODY = { account_range: '5k25k', risk_pct: 2 };

test('S3. CONTROL: a write that works sends the range once and answers it accepted', async () => {
  db.reset([null]); const r = await save(BODY);
  assert.equal(r.status, 200); assert.equal(db.writes.length, 1, 'one write'); assert.equal(db.writes[0].account_range, '5k25k', 'the range was sent'); assert.deepEqual([...(r.body.accepted ?? [])].sort(), ['account_range', 'risk_pct']); assert.deepEqual(r.body.rejected ?? [], []);
});

test('S1. an unrelated failure of the write is an error with NO second write', async () => {
  for (const code of ['XX000', '40001', '57014', '23505', '']) {
    db.reset([{ code, message: 'boom' }, null]); const r = await save(BODY);
    assert.equal(r.status, 500, `code "${code}": the save is an error (it answered ${r.status})`); assert.equal(db.writes.length, 1, `code "${code}": a second write was tried (the unrelated failure would have passed on it and saved everything but the range)`);
    assert.equal(db.row.risk_pct, undefined, `code "${code}": nothing was saved`);
  }
});

test('S2. a missing column or grant: saved without the range, in rejected, two writes', async () => {
  for (const code of ['PGRST204', '42703', '42501']) {
    db.reset([{ code, message: 'no such column' }, null]); const r = await save(BODY);
    assert.equal(r.status, 200, `code ${code}: saved`); assert.equal(db.writes.length, 2, `code ${code}: a second write without the range`);
    assert.equal(db.writes[0].account_range, '5k25k', 'the first write carried the range'); assert.ok(!('account_range' in db.writes[1]), `code ${code}: the second write still carries the range`);
    assert.ok(!('account_range' in ((db.writes[1].field_updated_at ?? {}) as object)), `code ${code}: the second write stamps the range`); assert.equal(db.writes[1].risk_pct, 2, 'the other field is saved');
    assert.deepEqual(r.body.accepted, ['risk_pct'], `code ${code}: accepted must not name the range`); assert.ok((r.body.rejected ?? []).includes('account_range'), `code ${code}: the range is in rejected (the page reads it as not saved)`);
  }
});

test('S4. CONTROL: the second write failing too reports its own error', async () => {
  db.reset([{ code: 'PGRST204', message: 'no such column' }, { code: 'XX000', message: 'boom again' }]); const r = await save(BODY);
  assert.equal(r.status, 500); assert.equal(db.writes.length, 2);
});
