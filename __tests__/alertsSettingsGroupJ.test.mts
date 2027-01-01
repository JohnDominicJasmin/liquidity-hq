/* QA, group J (alerts page and settings). Stub tests: the page's own functions are cut out of the source and run against a stub server; nothing is rendered, nothing is sent.
 *   J1  "Clear all" on the alert coins, then Undo: the coins are on again on the server (so they are still on after a reload)
 *   J2  "Sign out of all devices": a failed call (rejects, says false, or returns an error) stays on Settings and says so; a call that worked goes to /login; a failed global sign-out does not drop this device's stored session
 *   J3  delete a price alert and add another within the Undo time: the deleted alert is not in the list again, and at 50 alerts the add is accepted
 *   J4  "Remove oldest and add" with a failing add keeps the oldest alert (on the server and in the list); with a working add it replaces it
 *   J5  a signed-in person opening an expired email-change link ends on Settings with something that carries the sentence (not a silent redirect)
 * NOT unit-testable (needs a browser): the sentence itself rendered on Settings (J5 pins the redirect only), that the pending-change notice ("open the link we sent") is hidden for a dead link (it depends on how the fix marks the link; nothing to run before it exists), the Undo toast timing, and a real reload after J1.
 * The page functions run with React's closures modelled as written: a handler made in one render sees that render's `muted` (J1). A name the page uses that the stubs do not know raises "unexpected dependency", so a fix that renames something needs the stub list updated. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { appPath } from './_appPath.mts';
import { putBack } from '../lib/undoRestore.ts';
import { forceSignOut } from '../lib/authSession.ts';
import { isExpiredLink } from '../lib/authErrors.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp, from = 0): string => {
  const m = re.exec(src.slice(from)); assert.ok(m, `not found: ${re}`);
  const base = from + m!.index;
  let start = base + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(base, i + 1);
};
/** Free names resolve from `stubs`; any other `setXxx` is a no-op recorder; any other unknown name that is not a JS global throws when used. */
function scopeOf(stubs: Record<string, unknown>, calls?: { name: string; args: unknown[] }[]) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => {
      if (typeof k === 'symbol') return undefined;
      if (k in t) return t[k];
      if (/^set[A-Z]/.test(k)) return (...args: unknown[]) => { calls?.push({ name: k, args }); };
      return () => { throw new Error(`unexpected dependency ${k}`); };
    },
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

const PAGE = read(appPath('app/alerts/page.tsx'));
const CMS = read('components/CoinMultiSelect.tsx');
const SETTINGS = read(appPath('app/settings/page.tsx'));

/* ───────────── J1 ───────────── */
test('J1. Clear all coins, then Undo: the coins are on again on the server', () => {
  const onChange = /onChange=\{(next => \{[\s\S]*?\n {12}\})\}\s*\n\s*previewCount=\{7\}/.exec(PAGE)?.[1];
  assert.ok(onChange, 'CONTROL: the coin selector handler was not found on the page');
  const clearAll = cut(CMS, /const clearAll = \(\) => \{/);
  const COINS = ['btc', 'eth', 'sol', 'xrp', 'doge', 'ada'];
  const server = new Set(['coin:xrp', 'coin:doge', 'coin:ada']); // muted on the server: btc, eth, sol are on
  const before = new Set(server);
  const toggleCoin = (c: string) => { const k = `coin:${c}`; if (server.has(k)) server.delete(k); else server.add(k); };
  /* the handler as one render made it: it sees that render's muted */
  const handlerOf = (snapshot: Set<string>) => run<(n: string[]) => void>(`${strip(`const h = ${onChange};`)}\nreturn h;`, scopeOf({ COINS, muted: snapshot, toggleCoin, mutedRef: { current: server } }));
  const render0 = handlerOf(new Set(server));
  const onNow = COINS.filter((c) => !server.has(`coin:${c}`));
  assert.deepEqual(onNow, ['btc', 'eth', 'sol']);
  let restore: (() => void) | null = null;
  const press = run<() => void>(`${strip(clearAll)}\nreturn clearAll;`, scopeOf({ value: onNow, onChange: render0, undo: { start: (_c: unknown, r: () => void) => { restore = r; } }, onChangeRef: { current: render0 } }));
  press();
  assert.deepEqual(COINS.filter((c) => !server.has(`coin:${c}`)), [], 'CONTROL: Clear all did not turn the coins off');
  assert.ok(restore, 'CONTROL: Clear all did not offer an Undo');
  (restore as unknown as () => void)();
  assert.deepEqual([...server].sort(), [...before].sort(), `after Undo the coins on are [${COINS.filter((c) => !server.has(`coin:${c}`)).join(', ')}] instead of [btc, eth, sol]`);
});

/* ───────────── J2 ───────────── */
test('J2a. Sign out of all devices: a failed call stays on Settings and says so; a call that worked goes to /login', async () => {
  const at = SETTINGS.indexOf('await signOutAllDevices()');
  assert.ok(at > 0, 'CONTROL: the handler was not found');
  const handler = cut(SETTINGS, /onClick=\{async \(\) => \{/, SETTINGS.lastIndexOf('onClick={async () => {', at)).replace(/^onClick=\{/, '');
  const modes: [string, () => Promise<unknown>, boolean][] = [
    ['rejects', async () => { throw new Error('network'); }, false], ['returns false', async () => false, false], ['returns an error', async () => new Error('failed'), false],
    ['returns true', async () => true, true], ['returns null', async () => null, true],
  ];
  const wrong: string[] = [];
  for (const [name, call, works] of modes) {
    const calls: { name: string; args: unknown[] }[] = []; const nav: string[] = [];
    const h = run<() => Promise<void>>(`${strip(`const h = ${handler};`)}\nreturn h;`, scopeOf({ signingOut: false, track: { signOut() {} }, signOutAllDevices: call, t: (k: string) => k, window: { location: { assign: (u: string) => { nav.push(u); } } } }, calls));
    await h().catch(() => {});
    const said = calls.some((c) => !['setSigningOut', 'setConfirmAll'].includes(c.name) && c.args.some((a) => a === true || (typeof a === 'string' && a.length > 0)));
    if (works) { if (!nav.includes('/login')) wrong.push(`${name}: did not go to /login`); }
    else { if (nav.includes('/login')) wrong.push(`${name}: went to /login`); if (!said) wrong.push(`${name}: no sentence was set`); }
  }
  assert.deepEqual(wrong, []);
});

test('J2b. a failed global sign-out does not remove this device\'s stored session', async () => {
  const store = new Map([['sb-abcdefghijklmnop-auth-token', '{"a":1}']]);
  const stub = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }, key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: new Proxy(stub, { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: (_t, k) => (store.has(String(k)) ? { enumerable: true, configurable: true, value: store.get(String(k)) } : undefined) }), configurable: true, writable: true });
  try {
    const error = await forceSignOut({ auth: { signOut: async () => ({ error: new Error('server said no') }) } } as never, { scope: 'global' });
    assert.ok(error, 'CONTROL: the failure was not returned');
    assert.equal(store.size, 1, 'the stored session was removed although the other devices were not signed out');
  } finally { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete (globalThis as Record<string, unknown>).localStorage; }
});

/* ───────────── J3, J4 ───────────── */
type Alert = { id: number; coin: string; target_price: number; direction: string; label: string; created_at: string };
function world(n: number, opts: { failPost?: boolean; failRestore?: boolean; failDelete?: boolean; slowDelete?: boolean } = {}) {
  let releaseDelete: () => void = () => {}; const deleteGate = new Promise<void>((res) => { releaseDelete = res; });
  const server = { removed: new Map<number, Alert>(), calls: [] as string[], list: Array.from({ length: n }, (_, i): Alert => ({ id: i + 1, coin: 'btc', target_price: 100 + i, direction: 'above', label: '', created_at: new Date(Date.UTC(2030, 0, 1, 0, i)).toISOString() })), next: 1000 };
  const state = { priceAlerts: [...server.list] as Alert[], paAtLimit: false, paError: '' };
  let failedOnce = false; // only the first add fails
  const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
  const fetchStub = async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    if (method === 'POST') {
      if (opts.failPost && !failedOnce) { failedOnce = true; return reply(500, {}); }
      if (server.list.length >= 50) return reply(409, { error: 'ALERT_LIMIT' });
      const b = init?.body ? JSON.parse(init.body) as Partial<Alert> : {}; server.list.push({ id: server.next++, coin: b.coin ?? 'btc', target_price: b.target_price ?? 5, direction: b.direction ?? 'above', label: '', created_at: new Date().toISOString() }); return reply(200, { ok: true });
    }
    if (method === 'DELETE') { server.calls.push('DELETE'); if (opts.slowDelete) await deleteGate; if (opts.failDelete) return reply(500, {}); const id = Number(/id=(\d+)/.exec(url)?.[1]); const gone = server.list.find((a) => a.id === id); if (gone) server.removed.set(id, gone); server.list = server.list.filter((a) => a.id !== id); return reply(200, { ok: true }); }
    /* #3625: the Undo asks the server to put the alert back: PATCH { restore: true } answers 409 ALERT_LIMIT at the cap and 409 NOT_RESTORABLE for a row that is not removed */
    if (method === 'PATCH') { server.calls.push('PATCH'); if (opts.failRestore) return reply(500, {}); const id = Number(/id=(\d+)/.exec(url)?.[1]); if (server.list.length >= 50) return reply(409, { ok: false, error: 'ALERT_LIMIT' }); const back = server.removed.get(id); if (!back) return reply(409, { ok: false, error: 'NOT_RESTORABLE' }); server.removed.delete(id); server.list.push(back); return reply(200, { ok: true }); }
    return reply(200, { alerts: server.list });
  };
  let pending: { commit: () => unknown; restore: () => void } | null = null;
  const flush = async () => { const p = pending; pending = null; if (p) await p.commit(); };
  const undo = new Proxy({ start: (commit: () => unknown, restore: () => void) => { const p = pending; pending = { commit, restore }; if (p) void p.commit(); }, undoNow: () => { const p = pending; pending = null; p?.restore(); } } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : (typeof k === 'string' ? flush : undefined)),
  });
  const oldestExpr = /const oldestAlert = (.*);\n/.exec(PAGE)?.[1] ?? '';
  const stubs: Record<string, unknown> = {
    undo, putBack, fetch: fetchStub, getAuthToken: async () => 'token', deadlineSignal: () => undefined, alertErrorText: (_t: unknown, _s: number, e?: string, fb?: string) => e ?? fb, reportShownHttp() {}, shownStatusOf: () => null, track: { alertCreated() {} }, t: (k: string) => k,
    useCallback: (f: unknown) => f, window: { dispatchEvent() {} }, authLoading: false, signedIn: true, paFailTickRef: { current: 0 }, paPrice: '5', paCoin: 'btc', paDir: 'above', paLabel: '', ALERT_LIMIT: 50,
    setPriceAlerts: (v: unknown) => { state.priceAlerts = typeof v === 'function' ? (v as (p: Alert[]) => Alert[])(state.priceAlerts) : (v as Alert[]); },
    setPaAtLimit: (v: boolean) => { state.paAtLimit = v; }, setPaError: (v: string) => { state.paError = v; },
  };
  Object.defineProperty(stubs, 'priceAlerts', { get: () => state.priceAlerts });
  Object.defineProperty(stubs, 'oldestAlert', { get: () => new Function('priceAlerts', `return ${oldestExpr};`)(state.priceAlerts) });
  const load = `${strip(cut(PAGE, /const loadPriceAlerts = useCallback\(async \(\) => \{/) + ', []);')}`;
  const fns = ['const deletePriceAlert = \\(id: number\\) => \\{', 'const restorePriceAlert = async \\(id: number, sent: Promise<boolean>, putItBack: \\(\\) => void\\) => \\{', 'const removePriceAlert = async \\(id: number, putItBack: \\(\\) => void\\): Promise<boolean> => \\{', 'const addPriceAlert = async \\(\\) => \\{', 'const removeOldestAndAdd = async \\(\\) => \\{']
    .map((re) => strip(cut(PAGE, new RegExp(re)))).join('\n');
  const api = run<{ deletePriceAlert: (id: number) => void; addPriceAlert: () => Promise<void>; removeOldestAndAdd: () => Promise<void> }>(`${load}\n${fns}\nreturn { deletePriceAlert, addPriceAlert, removeOldestAndAdd };`, scopeOf(stubs));
  return { server, state, flush, undo: undo as unknown as { undoNow: () => void }, releaseDelete: () => releaseDelete(), ...api };
}

test('J3a. at 50 alerts, deleting one and adding another within the Undo time is accepted', async () => {
  const w = world(50);
  w.deletePriceAlert(1);
  await w.addPriceAlert();
  assert.equal(w.state.paAtLimit, false, 'the add was refused as over the limit although one alert was deleted');
  await w.flush();
  assert.ok(w.server.list.some((a) => a.id >= 1000), 'the new alert is not on the server');
  assert.ok(!w.server.list.some((a) => a.id === 1), 'the deleted alert is still on the server');
});

test('J3b. a deleted alert is not in the list again after another is added within the Undo time', async () => {
  const w = world(5);
  w.deletePriceAlert(2);
  await w.addPriceAlert();
  assert.ok(!w.state.priceAlerts.some((a) => a.id === 2), 'the deleted alert is back in the list');
  await w.flush();
  assert.ok(!w.server.list.some((a) => a.id === 2), 'the deleted alert is still on the server');
  assert.ok(w.server.list.some((a) => a.id >= 1000), 'the new alert is not on the server');
});

test('J4a. CONTROL: Remove oldest and add with a working add replaces the oldest alert', async () => {
  const w = world(50);
  await w.removeOldestAndAdd();
  await w.flush();
  assert.equal(w.server.list.length, 50); assert.ok(!w.server.list.some((a) => a.id === 1)); assert.ok(w.server.list.some((a) => a.id >= 1000));
});

test('J4b. Remove oldest and add with a failing add keeps the oldest alert', async () => {
  const w = world(50, { failPost: true });
  const oldest = w.server.list[0];
  const same = (a: Alert) => a.coin === oldest.coin && a.target_price === oldest.target_price && a.direction === oldest.direction;
  await w.removeOldestAndAdd();
  await w.flush();
  assert.ok(w.server.list.some(same), 'the oldest alert is gone from the server although the add failed');
  assert.ok(w.state.priceAlerts.some(same), 'the oldest alert is gone from the list although the add failed');
});

/* ───────────── J3c-J3g: #3625 (PM, 2026-12-26): the delete is sent at once, Undo asks the server to put the alert back ───────────── */
const tick = () => new Promise<void>((res) => setTimeout(res, 15));
test('J3c. the DELETE is sent in the same handler as the toast, before any timer (nothing waits for the Undo time)', async () => {
  const w = world(5); w.deletePriceAlert(2); await tick();
  assert.deepEqual(w.server.calls, ['DELETE'], 'the delete was not sent at once'); assert.ok(!w.state.priceAlerts.some((a) => a.id === 2), 'CONTROL: the alert is off the screen');
  const before = w.server.calls.length; await w.flush(); await tick(); assert.equal(w.server.calls.length, before, 'the toast\'s time-up step sent another request');
});
test('J3d. Undo asks the server for the alert back (PATCH restore) after the DELETE, and the alert is shown at its old place', async () => {
  const w = world(5); w.deletePriceAlert(2); await tick(); w.undo.undoNow(); await tick();
  assert.deepEqual(w.server.calls, ['DELETE', 'PATCH'], 'the Undo did not send the put-back after the delete');
  assert.deepEqual(w.state.priceAlerts.map((a) => a.id), [1, 2, 3, 4, 5], 'the alert is not back at its old place'); assert.ok(w.server.list.some((a) => a.id === 2), 'the alert is not back on the server');
});
test('J3e. Undo pressed while the DELETE is still out waits for its answer before the PATCH', async () => {
  const w = world(5, { slowDelete: true }); w.deletePriceAlert(2); await tick(); w.undo.undoNow(); await tick();
  assert.deepEqual(w.server.calls, ['DELETE'], 'the PATCH was sent before the DELETE answered');
  w.releaseDelete(); await tick(); await tick();
  assert.deepEqual(w.server.calls, ['DELETE', 'PATCH'], 'the put-back never followed the delete'); assert.ok(w.state.priceAlerts.some((a) => a.id === 2), 'the alert is not back after the late answer');
});
test('J3f. a refused put-back (the cap, or a server error) says so, and the alert stays off the screen and the server', async () => {
  const w = world(50); w.deletePriceAlert(1); await tick(); w.server.list.push({ id: 777, coin: 'eth', target_price: 9, direction: 'above', label: '', created_at: new Date().toISOString() }); w.undo.undoNow(); await tick();   // another device used the room meanwhile: 50 again
  assert.ok(w.server.calls.includes('PATCH'), 'CONTROL: the put-back was tried'); assert.equal(w.state.paError, 'ALERT_LIMIT', 'the cap answer is not shown');
  assert.ok(!w.state.priceAlerts.some((a) => a.id === 1), 'a refused put-back still shows the alert'); assert.ok(!w.server.list.some((a) => a.id === 1), 'the alert is on the server although the put-back was refused');
  const x = world(5, { failRestore: true }); x.deletePriceAlert(2); await tick(); x.undo.undoNow(); await tick();
  assert.equal(x.state.paError, 'UNDO_FAILED', 'a failed put-back does not say UNDO_FAILED'); assert.ok(!x.state.priceAlerts.some((a) => a.id === 2), 'a failed put-back shows the alert');
});
test('J3g. a refused DELETE puts the alert back with its reason, and the Undo that follows sends nothing', async () => {
  const w = world(5, { failDelete: true }); w.deletePriceAlert(2); await tick();
  assert.ok(w.state.priceAlerts.some((a) => a.id === 2), 'a refused delete leaves the alert off the screen'); assert.notEqual(w.state.paError, '', 'the refusal is not said');
  w.undo.undoNow(); await tick(); assert.ok(!w.server.calls.includes('PATCH'), 'an Undo of a delete that never happened sent a put-back');
});

/* ───────────── J5 ───────────── */
test('J5. a signed-in person opening an expired email-change link ends on Settings with the sentence carried along', async () => {
  const page = read(appPath('app/auth/callback/page.tsx'));
  const eff = cut(page, /useEffect\(\(\) => \{/);
  const body = strip(`function body() {${eff.slice(eff.indexOf('{') + 1, -1)}}`);
  const nav: string[] = [];
  const sb = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } };
  const params = new URLSearchParams('next=/settings?email=1');   // row 311: only the email-change link (next=/settings?email=1) goes to Settings
  const win = { location: { hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' } };
  const router = { replace: (u: string) => { nav.push(u); }, push: (u: string) => { nav.push(u); } };
  const f = run<() => void>(`${body}\nreturn body;`, scopeOf({ params, window: win, getSupabase: () => sb, safeNextPath: (v: string | null, d: string) => v ?? d, isExpiredLink, router, setTimeout: () => 0, fail() {} }));
  f();
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
  assert.equal(nav.length, 1, `CONTROL: expected one navigation, got ${JSON.stringify(nav)}`);
  assert.match(nav[0], /^\/settings\?.+/, `a signed-in visitor with an expired link was sent to ${nav[0]}`);
});
test('J5b. (row 311) a signed-in person opening ANY OTHER expired link (a sign-up link) goes to its own destination, not to Settings', async () => {
  const page = read(appPath('app/auth/callback/page.tsx'));
  const eff = cut(page, /useEffect\(\(\) => \{/);
  const body = strip(`function body() {${eff.slice(eff.indexOf('{') + 1, -1)}}`);
  const nav: string[] = [];
  const sb = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } };
  const params = new URLSearchParams('next=/upgrade?plan=annual');
  const win = { location: { hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' } };
  const router = { replace: (u: string) => { nav.push(u); }, push: (u: string) => { nav.push(u); } };
  const f = run<() => void>(`${body}\nreturn body;`, scopeOf({ params, window: win, getSupabase: () => sb, safeNextPath: (v: string | null, d: string) => v ?? d, isExpiredLink, router, setTimeout: () => 0, fail() {} }));
  f();
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
  assert.equal(nav.length, 1, `CONTROL: expected one navigation, got ${JSON.stringify(nav)}`);
  assert.equal(nav[0], '/upgrade?plan=annual', `a signed-in visitor with another expired link was sent to ${nav[0]}`);
});
