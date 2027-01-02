/* ROW 391 (PM, 2 Jan 2027): the settings status says "ready" only once an account read has ANSWERED. THE REAL SettingsProvider (components/SettingsProvider.tsx) runs here in the small hooks runtime of __tests__/_hooksRuntime.mts; only four modules are stand-ins (__tests__/_settingsLoader.mjs): the signed-in user, the database client (every read is a promise THE TEST answers, in the order it says), the session token and the provider element's props (the context value the provider hands out). The network (fetch) is the test's too: a save is recorded, answered with the route's own reply shape ({ accepted, rejected, settings }).
 *   T1  the first account read is slow (held); a focus re-read starts (refresh()); the visitor edits something (update({ default_tf: '1h' })); the re-read's answer is thrown away: the status is NOT ready (it says loading); a THIRD read starts; once it answers the status is ready and the settings are the account's own row (its coin and strategy); the only save is the visitor's edit { default_tf, knownAsOf }.
 *   T2  the third read FAILS: the status is error, and it was never ready on the way.
 *   C1  counter: the first read fails: error, not ready.   C2  counter: a new account without a row: ready with the defaults.   C3  counter: a change of account starts over: loading until THAT account's read answers.
 * The statuses are recorded at EVERY render, so "never ready" means never. CONTROL: the harness is shown to see what it should (T0: the provider element is read, a read is pending, the save stub answers). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mount, flush } from './_hooksRuntime.mts';

type Deferred = { resolve: (v: { data: Record<string, unknown> | null; error: { message: string } | null }) => void; reject: (e: unknown) => void; table: string };
const reads: Deferred[] = []; const saves: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
const store = new Map<string, string>();
const USER_A = '11111111-1111-4111-8111-111111111111', USER_B = '22222222-2222-4222-8222-222222222222';
let signedIn: { id: string } | null = { id: USER_A };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const G = globalThis as unknown as Record<string, unknown>;
G.__SP = {
  auth: () => ({ user: signedIn, loading: false }),
  token: () => (signedIn ? `${b64({ alg: 'none' })}.${b64({ sub: signedIn.id })}.x` : null),
  sb: () => ({ from: (table: string) => { const q = { select: () => q, eq: () => q, maybeSingle: () => new Promise((resolve, reject) => { reads.push({ resolve: resolve as Deferred['resolve'], reject, table }); }) }; return q; } }),
  last: null as { value: Record<string, unknown> } | null,
};
const localStorageStub = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } };
G.localStorage = localStorageStub; G.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, hidden: false, cookie: '' };
G.window = { addEventListener() {}, removeEventListener() {}, localStorage: localStorageStub, location: { pathname: '/', search: '' }, innerWidth: 1280 };
G.fetch = async (url: string, init?: { method?: string; body?: string }) => {
  const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {}; saves.push({ url: String(url), method: init?.method ?? 'GET', body });
  const accepted = Object.keys(body).filter((k) => k !== 'knownAsOf');
  return { ok: true, status: 200, json: async () => ({ accepted, rejected: [], settings: null }) };
};
register(new URL('./_settingsLoader.mjs', import.meta.url));
const { default: SettingsProvider } = await import('../components/SettingsProvider.tsx') as { default: (p: { children: null }) => unknown };

const ROW = { user_id: USER_A, default_coin: 'eth', default_tf: '4h', arena_strategy: 'ema_stack', field_updated_at: {} };
const value = () => (G.__SP as { last: { value: Record<string, unknown> } }).last.value;
const status = () => value().settingsLoadStatus as string;
const settings = () => value().settings as Record<string, unknown>;
function start() {
  reads.length = 0; saves.length = 0; store.clear(); signedIn = { id: USER_A };
  const seen: string[] = []; const h = mount(() => { const r = SettingsProvider({ children: null }); seen.push(status()); return r; });
  return { h, seen };
}
/** answer every read still pending, then stop the provider (its timers must not keep the test process alive) */
async function finish(h: { unmount: () => void }) { for (const r of reads.splice(0)) r.resolve({ data: { ...ROW, user_id: signedIn?.id ?? USER_A }, error: null }); await flush(); h.unmount(); }
const answer = async (i: number, v: { data: Record<string, unknown> | null; error: { message: string } | null }) => { reads[i].resolve(v); await flush(); };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

test('T0. CONTROL: the harness sees what it should: the provider element is read, the first account read is pending, a save is answered in the route\'s shape', async () => {
  const { h } = start(); await flush();
  assert.ok((G.__SP as { last: unknown }).last, 'the provider element was not read');
  assert.equal(reads.length, 1, 'the sign-in read is pending'); assert.equal(reads[0].table, 'lhq_user_settings');
  assert.equal(status(), 'loading', 'the status is loading while the first read is held');
  assert.equal(typeof value().refresh, 'function'); assert.equal(typeof value().update, 'function');
  await finish(h);
});

test('T1. first read slow, a focus re-read starts, the visitor edits, the re-read\'s answer is thrown away: loading, a third read, then ready with the account\'s own row; the only save is the edit', async () => {
  const { h, seen } = start(); await flush();
  assert.equal(reads.length, 1); assert.equal(status(), 'loading');
  const refreshed = (value().refresh as () => Promise<boolean>)(); await flush();
  assert.equal(reads.length, 2, 'the focus re-read started');
  (value().update as (p: Record<string, unknown>) => void)({ default_tf: '1h' }); await flush();
  await answer(1, { data: { ...ROW }, error: null });   // the re-read's answer arrives AFTER the edit: it is thrown away
  assert.equal(status(), 'loading', 'an answer that was thrown away must not make the status ready (the Arena would seed from the defaults)');
  assert.equal(reads.length, 3, 'a THIRD read starts (the account is read once more)');
  assert.equal(seen.includes('ready'), false, `the status was ready at some render: ${JSON.stringify(seen)}`);
  await answer(2, { data: { ...ROW }, error: null });
  assert.equal(status(), 'ready', 'ready once an account read has answered');
  assert.equal(settings().default_coin, 'eth', "the account's own coin"); assert.equal(settings().arena_strategy, 'ema_stack', "the account's own strategy");
  await refreshed.catch(() => undefined);
  await sleep(1000); await flush();   // the visitor's edit is saved by its own 800 ms timer
  await answer(0, { data: { ...ROW }, error: null });   // the slow first read finally answers: still ready, same row
  assert.equal(status(), 'ready');
  const patches = saves.filter((s) => s.method === 'PATCH');
  assert.equal(patches.length, 1, `the only save is the visitor's edit, got ${JSON.stringify(patches.map((p) => Object.keys(p.body)))}`);
  assert.deepEqual(Object.keys(patches[0].body).sort(), ['default_tf', 'knownAsOf'], 'the save carries only the edit and knownAsOf');
  assert.equal(patches[0].body.default_tf, '1h');
  await finish(h);
});

test('T2. the third read fails: error, and the status was never ready on the way', async () => {
  const { h, seen } = start(); await flush();
  void (value().refresh as () => Promise<boolean>)(); await flush();
  (value().update as (p: Record<string, unknown>) => void)({ default_tf: '1h' }); await flush();
  await answer(1, { data: { ...ROW }, error: null });
  assert.equal(reads.length, 3); assert.equal(status(), 'loading');
  await answer(2, { data: null, error: { message: 'read failed' } });
  assert.equal(status(), 'error', 'a failed third read is error, never ready');
  assert.equal(seen.includes('ready'), false, `the status was ready at some render: ${JSON.stringify(seen)}`);
  await sleep(1000); await flush(); await finish(h);
});

test('C1. counter: the first read fails: error, not ready', async () => {
  const { h, seen } = start(); await flush();
  await answer(0, { data: null, error: { message: 'read failed' } });
  assert.equal(status(), 'error'); assert.equal(seen.includes('ready'), false, `ready at some render: ${JSON.stringify(seen)}`);
  await finish(h);
});

test('C2. counter: a new account without a row: ready, with the defaults', async () => {
  const { h } = start(); await flush();
  await answer(0, { data: null, error: null });
  assert.equal(status(), 'ready'); assert.notEqual(settings().default_coin, 'eth', 'no row: not another account\'s values');
  await finish(h);
});

test('C3. counter: a change of account starts over: loading until THAT account\'s read has answered', async () => {
  const { h } = start(); await flush();
  await answer(0, { data: { ...ROW }, error: null }); assert.equal(status(), 'ready');
  signedIn = { id: USER_B }; h.rerender(); await flush();
  assert.equal(status(), 'loading', 'another account has not been read yet'); assert.equal(reads.length, 2, 'its read started (the first account\'s read is the first entry)');
  await answer(1, { data: { ...ROW, user_id: USER_B, default_coin: 'sol' }, error: null });
  assert.equal(status(), 'ready'); assert.equal(settings().default_coin, 'sol');
  await finish(h);
});

/* T3 / T4 (PM, 2 Jan 2027; with dev's "an unsaved change is sent again"): a change left over from before a reload sits in this browser's unconfirmed set with the server time the device knew when it was made. */
const UNC = (u: string) => `lhq_settings_unconfirmed_v1:${u}`, ASOF = (u: string) => `lhq_settings_unconfirmed_asof_v1:${u}`;
const OLD_KNOWN = '2027-01-01T00:00:00.000Z', ROW_NOW = '2027-01-02T09:00:00.000Z';
const leftOver = (tf: string) => { store.set(UNC(USER_A), JSON.stringify({ default_tf: tf })); store.set(ASOF(USER_A), JSON.stringify({ default_tf: OLD_KNOWN })); };
const startSeeded = (tf: string) => { reads.length = 0; saves.length = 0; store.clear(); signedIn = { id: USER_A }; leftOver(tf); const seen: string[] = []; const h = mount(() => { const r = SettingsProvider({ children: null }); seen.push(status()); return r; }); return { h, seen }; };
const ROW_NEWER = { ...ROW, default_tf: '4h', field_updated_at: { default_tf: ROW_NOW } };

test('T3. a change left over from before a reload is saved exactly once, with the time the device knew when it was made', async () => {
  const { h } = startSeeded('1h'); await flush();
  assert.equal(reads.length, 1); await answer(0, { data: { ...ROW_NEWER }, error: null });
  await sleep(1200); await flush();
  const patches = saves.filter((s) => s.method === 'PATCH');
  assert.equal(patches.length, 1, `the left-over change is saved exactly once, got ${JSON.stringify(patches.map((p) => p.body))}`);
  assert.equal(patches[0].body.default_tf, '1h');
  assert.deepEqual(patches[0].body.knownAsOf, { default_tf: OLD_KNOWN }, 'it carries the OLD known time (not the time of the read just made)');
  assert.equal(settings().default_tf, '1h', 'the screen keeps the visitor\'s own value');
  await finish(h);
});

test('T4. the same key edited again after the reload gives ONE save, with the newer value', async () => {
  const { h } = startSeeded('1h'); await flush();
  (value().update as (p: Record<string, unknown>) => void)({ default_tf: '30m' }); await flush();   // the visitor changes it again before the read has answered
  await answer(0, { data: { ...ROW_NEWER }, error: null });
  await sleep(1400); await flush();
  const patches = saves.filter((s) => s.method === 'PATCH');
  assert.equal(patches.length, 1, `one save, got ${JSON.stringify(patches.map((p) => p.body))}`);
  assert.equal(patches[0].body.default_tf, '30m', 'the newer value is the one saved, never the left-over one');
  /* WHY THE TIME OF THE READ JUST MADE (PM, 2 Jan 2027): an edit made on this page before the first read waits for that read (readGateRef, Q3) and goes out with the time it has just learned: the existing rule for every early edit, so the customer's newest edit wins over an older change from another device. Only a change nobody touched again after the reload (T3) goes out with its OLD time. */
  assert.deepEqual(patches[0].body.knownAsOf, { default_tf: ROW_NOW }, 'the edit goes out with the time of the read just made');
  assert.equal(settings().default_tf, '30m');
  await finish(h);
});

test('T5. a left-over key plus an edit of a DIFFERENT key: each key is saved exactly once', async () => {
  const { h } = startSeeded('1h'); await flush();
  (value().update as (p: Record<string, unknown>) => void)({ default_coin: 'sol' }); await flush();
  await answer(0, { data: { ...ROW_NEWER }, error: null });
  await sleep(1400); await flush();
  const patches = saves.filter((s) => s.method === 'PATCH'); const count = (k: string) => patches.filter((p) => k in p.body).length;
  assert.equal(count('default_tf'), 1, `the left-over key default_tf is saved exactly once, got ${JSON.stringify(patches.map((p) => p.body))}`);
  assert.equal(count('default_coin'), 1, `the edited key default_coin is saved exactly once, got ${JSON.stringify(patches.map((p) => p.body))}`);
  const tf = patches.find((p) => 'default_tf' in p.body)!; assert.equal(tf.body.default_tf, '1h'); assert.deepEqual((tf.body.knownAsOf as Record<string, string>).default_tf, OLD_KNOWN);
  assert.equal(patches.find((p) => 'default_coin' in p.body)!.body.default_coin, 'sol');
  await finish(h);
});
