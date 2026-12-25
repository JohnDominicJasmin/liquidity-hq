/* #3583 DIRECT WRITE (runner, local database): THE SIGNED-IN ROLE CAN ONLY READ ITS MUTED ALERTS (migration 20261225c, part 2: `revoke all ... from authenticated; grant select`). A customer's own token (fixture A) goes straight at the REST endpoint of the table, the way
 * a customer could from a browser console, while POST /api/alert-prefs (the server client, service role) still saves and a "reload" (GET /api/alert-prefs) shows the saved switch. Nothing is left behind: the probe rows are removed with the service key at the end.
 *   X1  a direct INSERT, UPDATE and DELETE on the account's own muted_alerts rows are refused (HTTP 401 or 403, "permission denied"); the row is unchanged (read with the service key)      X2  a direct SELECT of the account's own rows works (RLS: select-only)
 *   X3  POST /api/alert-prefs { key, muted } still works and GET /api/alert-prefs lists it (the switches still save and survive a reload); the key is removed again
 * Red on dev (the grant is ALL for the signed-in role there until 20261225c), green once the DEV block is applied. Local stack only. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, FIXTURES, SUPABASE_URL } from './_auth';
import { ANON, KEY, LOCAL, LOCAL_ONLY_REASON, P, rest, tokenOf } from './_pay3583';

test.describe('Direct write to muted_alerts (local stack)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
  test.describe.configure({ timeout: 180_000, retries: 0 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });

  test('X1 to X3', async ({}, ti) => {
    const base = String(ti.project.use.baseURL ?? '').replace(/\/$/, ''); expect(base, 'no base URL').not.toBe('');
    const id = FIXTURES.aId; expect(id, 'the id of account A').not.toBe('');
    const { access_token } = await tokenOf('a');
    const own = { apikey: ANON, Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
    const direct = (path: string, init: RequestInit) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...own, ...(init.headers as Record<string, string> | undefined) } });
    const KEY1 = 'qa_direct_write_probe', KEY2 = 'qa_direct_write_probe_2';
    const service = async () => ((await (await rest(`${P}muted_alerts?user_id=eq.${id}&key=in.(${KEY1},${KEY2})&select=key`)).json()) as Array<{ key: string }>).map((r) => r.key).sort();
    await rest(`${P}muted_alerts?user_id=eq.${id}&key=in.(${KEY1},${KEY2})`, { method: 'DELETE' });
    try {
      /* the probe row is written by the SERVER side (service key), the way /api/alert-prefs writes it */
      expect((await rest(`${P}muted_alerts`, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: id, key: KEY1 }) })).ok, 'the probe row could not be written with the service key').toBe(true);
      const ins = await direct(`${P}muted_alerts`, { method: 'POST', body: JSON.stringify({ user_id: id, key: KEY2 }) });
      const upd = await direct(`${P}muted_alerts?user_id=eq.${id}&key=eq.${KEY1}`, { method: 'PATCH', body: JSON.stringify({ key: KEY2 }) });
      const del = await direct(`${P}muted_alerts?user_id=eq.${id}&key=eq.${KEY1}`, { method: 'DELETE' });
      console.log(`[X1] direct insert ${ins.status}, update ${upd.status}, delete ${del.status}; rows now (service read): ${JSON.stringify(await service())}`);
      for (const [what, r] of [['insert', ins], ['update', upd], ['delete', del]] as const) expect([401, 403], `a direct ${what} with the customer's own token answered ${r.status}, it must be refused (permission denied)`).toContain(r.status);
      expect(await service(), 'a refused direct write changed the rows').toEqual([KEY1]);
      const sel = await direct(`${P}muted_alerts?user_id=eq.${id}&key=eq.${KEY1}&select=key`, { method: 'GET' });
      const rows = (await sel.json()) as Array<{ key: string }>;
      console.log(`[X2] direct select ${sel.status}: ${JSON.stringify(rows)}`);
      expect(sel.status, 'reading its own rows must work').toBe(200); expect(rows.map((r) => r.key), 'the account cannot read its own muted alert').toEqual([KEY1]);
      /* the server route still saves, and a "reload" shows it */
      const api = (method: string, body?: unknown) => fetch(`${base}/api/alert-prefs`, { method, headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const post = await api('POST', { key: KEY2, muted: true });
      const got = (await (await api('GET')).json()) as { muted?: string[] };
      console.log(`[X3] POST /api/alert-prefs ${post.status}; GET lists ${JSON.stringify((got.muted ?? []).filter((k) => k.startsWith('qa_')))}`);
      expect(post.status, 'POST /api/alert-prefs no longer works').toBe(200);
      expect(got.muted ?? [], 'the saved switch is not there after a reload').toContain(KEY2);
      expect((await api('POST', { key: KEY2, muted: false })).status, 'the switch could not be turned back').toBe(200);
    } finally { await rest(`${P}muted_alerts?user_id=eq.${id}&key=in.(${KEY1},${KEY2})`, { method: 'DELETE' }); }
  });
});
