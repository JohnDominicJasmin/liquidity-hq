/* Shared helpers for the #3583 runner specs (pay3583-*.spec.ts): the LOCAL stack only. Nothing here can touch the dev or the production project: every spec skips unless the app points at 127.0.0.1 / localhost and holds the local service key (same gate as
 * payment-failed-banner-local.spec.ts). Not a spec. */
import { spawnSync } from 'node:child_process';
import { FIXTURES, SUPABASE_URL } from './_auth';

export const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
export const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE_URL.replace(/\/$/, ''));
export const P = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_';
export const LOCAL_ONLY_REASON = 'local stack only: the app must point at 127.0.0.1 / localhost and hold the local service key (it never writes to the dev or production project)';
export const DB_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

const admin = () => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' });
/** the local REST endpoint with the service key */
export const rest = (path: string, init?: RequestInit) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...admin(), ...(init?.headers as Record<string, string> | undefined) } });
/** a password sign-in on the local Auth: the session a customer's browser would hold */
export async function signIn(email: string, password: string): Promise<{ access_token: string; refresh_token: string; user: { id: string; email: string } }> {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const j = (await r.json()) as { access_token?: string; refresh_token?: string; user?: { id: string; email: string } };
  if (!j.access_token || !j.refresh_token || !j.user) throw new Error(`sign-in as ${email.replace(/^[^@]*/, '***')} failed: HTTP ${r.status}`);
  return j as never;
}
export const tokenOf = async (who: 'a' | 'b') => (who === 'a' ? signIn(FIXTURES.aEmail, FIXTURES.aPassword) : signIn(FIXTURES.bEmail, FIXTURES.bPassword));
/** one statement on the LOCAL database (psql is on the runner, as the label migrations use it); returns the first column of each row */
export function psql(sql: string): { ok: boolean; out: string; err: string } {
  const r = spawnSync('psql', [DB_URL, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', sql], { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '') + (r.error ? String(r.error.message) : '') };
}
export const claims = (token: string): Record<string, unknown> => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as Record<string, unknown>;
