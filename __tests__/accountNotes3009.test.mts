/* QA: PR #3009 (142ao): journal theses and trading rules are saved to the account (table lhq_journal_notes, hook lib/useAccountNotes.ts).
 * N1-N3 run the real joinById / adoptIntoAccount against a stand-in browser store; S1-S6 pin the meeting rules from the hook's source (it is a React hook: no renderer here); M1-M2 read the SQL.
 * WHAT THIS CANNOT PROVE: a real second device, the table's policies on a real database, or a failed save on screen (browser cells on the PR). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { joinById, adoptIntoAccount } from '../lib/useAccountNotes.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const HOOK = read('lib/useAccountNotes.ts');
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } } });
const n = (id: string, extra = '') => ({ id, extra });

test('N1. joinById keeps this browser first, adds only what the account has extra, never doubles, never mutates', () => {
  const local = [n('b'), n('a')]; const remote = [n('a', 'remote'), n('c')];
  const out = joinById(local, remote);
  assert.deepEqual(out.map((x) => x.id), ['b', 'a', 'c']);
  assert.equal(out.find((x) => x.id === 'a')!.extra, '', 'the account copy replaced this browser copy of the same id');
  assert.equal(local.length, 2); assert.equal(remote.length, 2);
  assert.deepEqual(joinById([], remote).map((x) => x.id), ['a', 'c']); assert.deepEqual(joinById(local, []).map((x) => x.id), ['b', 'a']);
});

test('N2. adoptIntoAccount joins entries into this browser copy, marks it unsent and not synced', () => {
  store.clear(); store.set('lhq_notes_synced_rules:u1', '1');
  store.set('lhq_trading_rules:u1', JSON.stringify([n('x')]));
  adoptIntoAccount('rules', 'lhq_trading_rules', 'u1', [n('x', 'dup'), n('y')]);
  assert.deepEqual(JSON.parse(store.get('lhq_trading_rules:u1')!).map((e: { id: string }) => e.id), ['x', 'y']);
  assert.equal(store.get('lhq_notes_unsent_rules:u1'), '1'); assert.equal(store.has('lhq_notes_synced_rules:u1'), false, 'the synced mark stayed, so the account list would win and drop the adopted entries');
});

test('N3. adopting nothing changes nothing', () => {
  store.clear(); adoptIntoAccount('theses', 'lhq_theses', 'u2', []);
  assert.equal(store.size, 0);
});

const at = (s: string) => { const i = HOOK.indexOf(s); assert.ok(i >= 0, `not found: ${s}`); return i; };
const syncBody = HOOK.slice(at('const sync = useCallback('), at('useEffect(() => {'));

test('S1. a failed READ writes nothing over the account: the error branch returns before ready is set and before any push', () => {
  const err = syncBody.indexOf('if (error) {'), ready = syncBody.indexOf('ready.current = true;'), firstPush = syncBody.indexOf('await push(forUser);');
  assert.ok(err > 0 && ready > err && firstPush > ready, 'the read error is not handled before anything is written');
  assert.match(syncBody.slice(err, ready), /return;/, 'the error branch does not return');
});

test('S2. nothing unsent here: the account list wins and replaces the cache', () => {
  assert.match(syncBody, /if \(remote && !unsent\) \{\s*show\(remote\);\s*writeAccountItem\(cacheName, forUser, JSON\.stringify\(remote\)\);/);
});

test('S3. a browser that never synced JOINS both lists by id; one that did and has unsent edits sends its own', () => {
  assert.match(syncBody, /if \(remote && !synced\) \{\s*const joined = joinById\(latest\.current, remote\);/);
  const joinAt = syncBody.indexOf('if (remote && !synced)'), pushAt = syncBody.indexOf('await push(forUser);', joinAt);
  assert.ok(pushAt > joinAt, 'the joined list is not sent up afterwards');
});

test('S4. no row yet and nothing here and nothing unsent: nothing is written', () => {
  assert.match(syncBody, /if \(!remote && latest\.current\.length === 0 && !unsent\) return;/);
});

test('S5. before the account has been read a save asks sync to decide; after it, it pushes', () => {
  assert.match(HOOK, /if \(ready\.current\) void push\(forUser\); else void sync\(forUser\);/);
  assert.equal((HOOK.match(/if \(ready\.current\) void push\(forUser\); else void sync\(forUser\);/g) ?? []).length, 2, 'save and retry must both follow the rule');
});

test('S6. a slow older write cannot clear a newer one: the sent mark and the failure line follow only the newest write of the same owner', () => {
  const push = HOOK.slice(at('const push = useCallback('), at('const sync = useCallback('));
  assert.match(push, /const mine = \+\+writes\.current;/);
  assert.match(push, /if \(owner\.current !== forUser \|\| mine !== writes\.current\) return;/);
  assert.ok(push.indexOf('if (owner.current !== forUser || mine !== writes.current) return;') < push.indexOf("setFlag(flag('unsent', kind, forUser), false)"), 'the mark is cleared before the staleness check');
  assert.match(HOOK, /onConflict: 'user_id,kind'/, 'the write is not one row per account and list');
});

const sqlOf = (f: string) => read(`supabase/migrations/${f}`);
const prodBlock = (sql: string) => sql.slice(0, sql.indexOf('= DEV ='));
test('M1. the table: own rows only, no anonymous access, a size cap, removed with the account (PROD block)', () => {
  const sql = prodBlock(sqlOf('20261209p_journal_notes.sql'));
  assert.match(sql, /primary key \(user_id, kind\)/); assert.match(sql, /references auth\.users \(id\) on delete cascade/);
  assert.match(sql, /alter table lhq_journal_notes enable row level security;/);
  assert.match(sql, /revoke all on lhq_journal_notes from public, anon, authenticated;/);
  assert.match(sql, /create policy journal_notes_own on lhq_journal_notes for all to authenticated\s+using \(user_id = \(select auth\.uid\(\)\)\) with check \(user_id = \(select auth\.uid\(\)\)\);/);
  assert.match(sql, /octet_length\(data::text\) <= 300000/);
  assert.doesNotMatch(sql, /to anon|to public|using \(true\)/i);
});

test('M2. the DEV block is the same table under the dev name, and a later migration lets the Playbook stars in (plays) without opening anything else', () => {
  const sql = sqlOf('20261209p_journal_notes.sql'); const dev = sql.slice(sql.indexOf('= DEV ='));
  assert.match(dev, /lhq_dev_journal_notes/); assert.match(dev, /enable row level security/); assert.match(dev, /to authenticated/); assert.doesNotMatch(dev, /to anon/i);
  const later = readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter((f) => /journal_notes_plays/.test(f));
  assert.equal(later.length, 1, 'CONTROL: the plays migration is missing: starred plays would fail the kind check');
  assert.match(sqlOf(later[0]), /kind in \('theses', 'rules', 'plays'\)/);
});
