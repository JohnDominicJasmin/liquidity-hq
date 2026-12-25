import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/* D (payments and access), the staff role: giving a staff role to an EXISTING account whose email is not confirmed is refused with a plain sentence, and a confirmed one works.
 * The REAL handler (POST /api/ops/team) runs; the owner gate, the database client, the audit writer and the mail are stood in for (an in-memory user list and an admin table), so nothing is created, written or sent anywhere.
 *   T1 an existing unconfirmed account: refused, a plain sentence (not empty, not a code, not "undefined"), no admin row written, no mail
 *   T2 an existing confirmed account: added as staff (control for T1)      T3 a new account is created pre-confirmed (the route's own behaviour, unchanged) */
type W = { users: Array<{ id: string; email: string; email_confirmed_at: string | null }>; admins: Map<string, Record<string, unknown>>; mail: unknown[]; created: unknown[] };
const w = ((globalThis as unknown as { __staffW?: W }).__staffW ??= { users: [], admins: new Map(), mail: [], created: [] } as W);
const stubs: Record<string, string> = {
  '@/lib/admin-auth': `export const withOwner = (h) => (req, ...rest) => h(req, { user: { id: 'owner-1', email: 'owner@example.test' }, token: 't', role: 'owner' }, ...rest);`,
  '@/lib/adminAudit': `export async function writeAdminAudit() { return true; }`,
  '@/lib/email': `export async function sendAdminAddedEmail(a) { globalThis.__staffW.mail.push(a); return true; }`,
  '@/lib/apiError': `export function apiError() { return new Response(JSON.stringify({ error: 'x' }), { status: 500 }); }`,
  '@/lib/supabase-admin': `const W = () => globalThis.__staffW;
    export function getSupabaseAdmin() { return {
      auth: { admin: {
        listUsers: async () => ({ data: { users: W().users }, error: null }),
        createUser: async (a) => { const u = { id: 'new-' + W().users.length, email: a.email, email_confirmed_at: a.email_confirm ? '2026-01-01T00:00:00Z' : null }; W().users.push(u); W().created.push(a); return { data: { user: u }, error: null }; },
      } },
      from: () => { const q = { _id: null, select() { return q; }, eq(c, v) { q._id = v; return q; }, maybeSingle: async () => ({ data: W().admins.get(q._id) ?? null, error: null }),
        upsert: async (row) => { W().admins.set(row.user_id, row); return { error: null }; } }; return q; } }; }`,
};
register('data:text/javascript,' + encodeURIComponent(`
  const stubs = ${JSON.stringify(stubs)};
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){}', shortCircuit: true };
    if (stubs[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
    return next(specifier, context);
  }`));
const { POST } = await import('../app/api/ops/team/route.ts') as unknown as { POST: (r: Request) => Promise<Response> };
const add = async (email: string) => { const res = await POST(new Request('http://localhost/api/ops/team', { method: 'POST', body: JSON.stringify({ email, password: 'a-long-enough-password', role: 'staff' }) })); return { status: res.status, body: (await res.json()) as Record<string, unknown> }; };
beforeEach(() => { w.users = []; w.admins = new Map(); w.mail = []; w.created = []; });

test('T1. an existing account with an unconfirmed email is refused with a plain sentence, and nothing is written or sent', async () => {
  w.users.push({ id: 'u-unconfirmed', email: 'person@example.test', email_confirmed_at: null });
  const r = await add('person@example.test');
  assert.ok(r.status >= 400 && r.status < 500, `expected a refusal (4xx), got ${r.status} ${JSON.stringify(r.body)}`);
  const sentence = String(r.body.error ?? ''); assert.ok(sentence.length >= 20 && /\s/.test(sentence) && !/undefined|null|\[object/i.test(sentence), `the refusal must be a plain sentence, got "${sentence}"`);
  assert.equal(w.admins.size, 0, 'a staff row was written for an unconfirmed account'); assert.deepEqual(w.mail, [], 'a message was sent for a refused account');
});
test('T2. an existing account with a confirmed email is added as staff', async () => {
  w.users.push({ id: 'u-confirmed', email: 'person@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' });
  const r = await add('person@example.test'); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(w.admins.get('u-confirmed')?.role, 'staff'); assert.equal(r.body.passwordSet, false, 'an existing account keeps its own password');
});
test('T3. an email with no account yet is created pre-confirmed and added', async () => {
  const r = await add('fresh@example.test'); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(w.created.length, 1); assert.equal(w.users[0].email_confirmed_at !== null, true); assert.equal(r.body.passwordSet, true);
});
