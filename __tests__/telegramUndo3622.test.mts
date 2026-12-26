/* QA: #3622 "the disconnect is sent at the confirm, and Undo puts the link back on the server" (row 116, PM 2026-12-26; cells written from the PR text, "What QA asserts").
 * Real source is transpiled and run (typescript transpileModule), the route with a fake database that RECORDS every call (table, operation, .eq/.neq/.is filters, patch) and answers from a script.
 *   M1 a sealed value opens with the same key and gives back the account, the chat and the updated_at
 *   M2 it is null with another key, after 60 s, with one changed character, for junk and non-strings, and when SUPABASE_SERVICE_ROLE_KEY is unset (seal gives null too)
 *   M3 the chat id does not appear in the value, raw or base64-decoded
 *   M4 a value is spent on its first use; M5 the revoked / linked notes
 *   D1 DELETE: the clear carries .eq('telegram_chat_id', <chat read>) when a chat was read     D2 restore only with a chat and a cleared row (null without a chat or without a key)
 *   D3 DELETE: 409 CHANGED when the conditional update changed no row                          D4 401 without a token
 *   P1 PATCH 401 without a token     P2 409 for a value that does not open (no database call)     P3 409 for another account's value     P4 the UPDATE carries user_id, telegram_chat_id '' and updated_at
 *   P5 409 when it changed no row, { ok: true } when one     P6 a value works once     P7 a chat revoked since the value was made is not restored (no UPDATE)
 *   P11 a body over the 4 KB cap is 413, no database call (final head)     P8 a chat held by another account is not restored     P9 a database error on that check is "not restorable"     P10 a /stop that lands during the write is taken back
 *   W1 the webhook notes a revoked chat before AND after /stop's clear, and the kicked / left clear and the confirm; the alert run notes its dead chats
 *   G1..G5 the page: the DELETE goes out in the same handler as undo.start, before any timer; the commit sends nothing; keepalive only on the DELETE; Undo awaits the DELETE before its PATCH; a failed PATCH shows the label and keeps the mask
 *   U1-U5 (#3643) a value is sealed and opened only by the running copy, after its first 120 s (RESTORE_START_MARGIN_MS); the process start is the real one (uptime), not the import
 *   L1 the new label exists in the keys, the English defaults and the migration (five languages, upserts only) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';
import ts from 'typescript';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const transpile = (rel: string) => ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const load = (rel: string, mocks: Record<string, unknown>) => {
  const m: { exports: Record<string, unknown> } = { exports: {} };
  new Function('exports', 'module', 'require', transpile(rel))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`unmocked require ${id} in ${rel}`); });
  return m.exports;
};

process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa-test-service-role-key-3622';
/* RE-ANCHORED for #3643: a value is sealed only after the first RESTORE_START_MARGIN_MS of the process. These cells use their own made-up clocks (1,000,000 ms and so on), so the process is set to have started at 0: the start margin is not what they test (U1-U5 do, with an explicit start). */
(globalThis as { __lhqProcessStartedAt?: number }).__lhqProcessStartedAt = 0;
const UID = '11111111-2222-4333-8444-555555555555';
const UID2 = '99999999-2222-4333-8444-555555555555';
const CHAT = '-1001234567890123';
const T0 = '2026-12-26T10:00:00.000Z';

type Restore = {
  sealRestore: (c: { userId: string; chatId: string; updatedAt: string }, env?: Record<string, string | undefined>, nowMs?: number, startedAt?: number) => string | null;
  openRestore: (v: unknown, env?: Record<string, string | undefined>, nowMs?: number, startedAt?: number) => { userId: string; chatId: string; updatedAt: string; exp: number; nonce: string; issuedAt: number } | null;
  spendRestore: (c: { nonce: string; exp: number }, nowMs?: number) => boolean;
  noteChatRevoked: (id: string | number, nowMs?: number) => void; chatRevokedSince: (id: string, since: number) => boolean;
  noteChatLinked: (id: string | number, user: string, nowMs?: number) => void; chatLinkedToSince: (id: string, user: string, since: number) => boolean;
  RESTORE_TTL_MS: number; RESTORE_START_MARGIN_MS: number; PROCESS_STARTED_AT: number; fromRunningCopy: (issuedAt: number, startedAt?: number) => boolean;
};
const R = load('lib/telegramRestore.ts', { 'node:crypto': nodeCrypto }) as unknown as Restore;
const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'qa-test-service-role-key-3622' };

/* ---------- the route, with a recording fake database ---------- */
type Call = { table: string; op: 'select' | 'update'; patch?: Record<string, unknown>; eq: Array<[string, unknown]>; neq: Array<[string, unknown]>; is: Array<[string, unknown]> };
function fakeAdmin(respond: (c: Call) => { data?: unknown; error?: unknown }) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const c: Call = { table, op: 'select', eq: [], neq: [], is: [] };
    const run = () => { calls.push(c); return Promise.resolve(respond(c)); };
    const b: Record<string, unknown> = {
      select: () => b, update: (p: Record<string, unknown>) => { c.op = 'update'; c.patch = p; return b; },
      eq: (k: string, v: unknown) => { c.eq.push([k, v]); return b; }, neq: (k: string, v: unknown) => { c.neq.push([k, v]); return b; }, is: (k: string, v: unknown) => { c.is.push([k, v]); return b; },
      limit: () => b, maybeSingle: () => run(), then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej),
    };
    return b;
  };
  return { admin: { from }, calls };
}
let ADMIN: ReturnType<typeof fakeAdmin>['admin'] = fakeAdmin(() => ({})).admin;
const json = (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 });
const ROUTE = load('app/api/telegram/link-code/route.ts', {
  'next/server': { NextRequest: class {}, NextResponse: { json } },
  '@/lib/apiError': { apiError: (_t: string, e: unknown) => ({ body: { error: 'server' }, status: 500, e }) },
  '@/lib/supabase-admin': { getSupabaseAdmin: () => ADMIN },
  '@/lib/rateLimit': { rateLimit: () => true },
  '@/lib/tables': { T: { user_settings: 'user_settings', telegram_link_codes: 'telegram_link_codes' } },
  '@/lib/telegramLinkCode': { makeLinkCode: () => 'ABCDEFGHJK' },
  '@/lib/authUser': { fetchAuthUser: async (t: string) => (t === 'good' ? { id: UID } : t === 'other' ? { id: UID2 } : null) },
  '@/lib/bearerToken': { bearerToken: (h: Headers) => h.get('authorization')?.replace(/^Bearer /, '') || null },
  '@/lib/entitlements': { getEntitlementStatus: async () => ({ status: 'entitled' }) },
  '@/lib/telegramRestore': R,
  '@/lib/requestBody': load('lib/requestBody.ts', {}),
}) as { DELETE: (r: unknown) => Promise<{ body: Record<string, unknown>; status: number }>; PATCH: (r: unknown) => Promise<{ body: Record<string, unknown>; status: number }> };
const req = (token: string | null, body?: unknown) => new Request('http://x/api/telegram/link-code', { method: body === undefined ? 'DELETE' : 'PATCH', headers: token ? { authorization: `Bearer ${token}` } : {}, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });

/** a DELETE as the page sends it, against a row that holds `chat` and answers the clear with `clearedAt` */
async function disconnect(token = 'good', chat = CHAT, clearedAt: string | null = T0) {
  const f = fakeAdmin((c) => {
    if (c.table === 'user_settings' && c.op === 'select') return { data: { telegram_chat_id: chat } };
    if (c.table === 'user_settings' && c.op === 'update') return { data: clearedAt ? [{ updated_at: clearedAt }] : [] };
    return { data: null, error: null };
  });
  ADMIN = f.admin;
  const r = await ROUTE.DELETE(req(token));
  return { r, calls: f.calls };
}
const restoreOf = (r: { body: Record<string, unknown> }) => r.body.restore as string;
/** a PATCH against a row that answers the guard as scripted; returns the calls so a test can say "no UPDATE was made" */
async function putBack(value: unknown, opts: { token?: string | null; others?: unknown; othersError?: unknown; rows?: unknown[]; onUpdate?: () => void } = {}) {
  const f = fakeAdmin((c) => {
    if (c.op === 'select') return { data: opts.others ?? [], error: opts.othersError };
    opts.onUpdate?.();
    return { data: opts.rows ?? [{ user_id: UID, updated_at: '2026-12-26T10:00:05.000Z' }] };
  });
  ADMIN = f.admin;
  const r = await ROUTE.PATCH(req(opts.token === undefined ? 'good' : opts.token, { restore: value }));
  return { r, calls: f.calls, updates: f.calls.filter((c) => c.op === 'update') };
}

test('M1. a sealed value opens with the same key and gives back the account, the chat and the updated_at', () => {
  const v = R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, ENV, 1_000_000)!;
  assert.equal(typeof v, 'string', 'CONTROL: a value is made');
  const c = R.openRestore(v, ENV, 1_000_001)!;
  assert.ok(c, 'the value does not open with the key that sealed it');
  assert.deepEqual([c.userId, c.chatId, c.updatedAt, c.exp, c.issuedAt], [UID, CHAT, T0, 1_000_000 + R.RESTORE_TTL_MS, 1_000_000]);
});

test('M2. null with another key, after 60 s, with one changed character, for junk or non-strings, and without a key (seal gives null too)', () => {
  const v = R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, ENV, 5_000_000)!;
  assert.ok(R.openRestore(v, ENV, 5_000_000 + R.RESTORE_TTL_MS), 'CONTROL: still open at exactly 60 s');
  assert.equal(R.openRestore(v, { SUPABASE_SERVICE_ROLE_KEY: 'another-key' }, 5_000_001), null, 'opens with ANOTHER key');
  assert.equal(R.openRestore(v, ENV, 5_000_000 + R.RESTORE_TTL_MS + 1), null, 'opens after 60 s');
  const i = Math.floor(v.length / 2); const flipped = v.slice(0, i) + (v[i] === 'A' ? 'B' : 'A') + v.slice(i + 1);
  assert.equal(R.openRestore(flipped, ENV, 5_000_001), null, 'opens with one character changed');
  for (const junk of ['', 'not a value', '%%%%', 'A'.repeat(2000), null, undefined, 42, {}, ['x']]) assert.equal(R.openRestore(junk, ENV, 5_000_001), null, `junk ${String(junk).slice(0, 12)} opens`);
  assert.equal(R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, {}, 5_000_000), null, 'a value is made without a key');
  assert.equal(R.openRestore(v, {}, 5_000_001), null, 'a value opens without a key');
});

test('M3. the chat id does not appear in the value, raw or base64-decoded', () => {
  const v = R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, ENV, 6_000_000)!;
  assert.ok(!v.includes(CHAT), 'the chat id is in the value as written');
  assert.ok(!Buffer.from(v, 'base64url').toString('latin1').includes(CHAT), 'the chat id is in the base64-decoded bytes');
  assert.ok(!Buffer.from(v, 'base64url').toString('latin1').includes(T0), 'the updated_at is readable in the decoded bytes');
});

test('M4. a value is spent on its first use only', () => {
  const v = R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, ENV, 7_000_000)!; const c = R.openRestore(v, ENV, 7_000_001)!;
  assert.equal(R.spendRestore(c, 7_000_002), true, 'the first use is refused');
  assert.equal(R.spendRestore(c, 7_000_003), false, 'a second use of the same value is allowed');
});

test('M5. a revoked chat and a bot link are remembered for the value\'s life and no longer', () => {
  R.noteChatRevoked('555001', 9_000_000);
  assert.equal(R.chatRevokedSince('555001', 8_999_999), true, 'a note made after the value is not seen');
  assert.equal(R.chatRevokedSince('555001', 9_000_000), true, 'a note made in the same millisecond as the value is not seen');
  assert.equal(R.chatRevokedSince('555001', 9_000_001), false, 'a note made BEFORE the value refuses it');
  R.noteChatLinked('555002', UID.toUpperCase(), 9_000_000);
  assert.equal(R.chatLinkedToSince('555002', UID, 8_999_999), true, 'the bot link of this account is not seen (case-insensitive)');
  assert.equal(R.chatLinkedToSince('555002', UID2, 8_999_999), false, 'another account is told the chat is its own');
  R.noteChatRevoked('555003', 1_000);   // old note
  R.noteChatRevoked('555004', 9_000_000 + R.RESTORE_TTL_MS + 5);   // prunes notes older than the value's life
  assert.equal(R.chatRevokedSince('555003', 0), false, 'a note older than 60 s is kept for ever');
});

test('D1. DELETE: the clear carries .eq(telegram_chat_id, <the chat read>) and the account', async () => {
  const { r, calls } = await disconnect();
  assert.equal(r.status, 200, 'CONTROL: the disconnect answers');
  const upd = calls.find((c) => c.table === 'user_settings' && c.op === 'update')!;
  assert.ok(upd.eq.some(([k, v]) => k === 'telegram_chat_id' && v === CHAT), `the clear is not conditional on the chat read: ${JSON.stringify(upd.eq)}`);
  assert.ok(upd.eq.some(([k, v]) => k === 'user_id' && v === UID), 'the clear is not for the caller');
  assert.equal(upd.patch!.telegram_chat_id, '', 'the clear does not empty the chat');
});

test('D2. DELETE: restore only with a chat and a cleared row; null without a chat or without the key', async () => {
  const { r } = await disconnect();
  assert.equal(r.body.ok, true); const c = R.openRestore(restoreOf(r), ENV)!;
  assert.ok(c && c.chatId === CHAT && c.updatedAt === T0 && c.userId === UID, 'the restore does not name the chat the DELETE removed and the updated_at it wrote');
  const none = await disconnect('good', '', T0);
  assert.equal(none.r.status, 200); assert.equal(none.r.body.restore, null, 'a restore is handed out although no chat was linked');
  const saved = process.env.SUPABASE_SERVICE_ROLE_KEY; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try { const nokey = await disconnect(); assert.equal(nokey.r.body.ok, true, 'the disconnect fails without a key'); assert.equal(nokey.r.body.restore, null, 'a restore is handed out without a key'); }
  finally { process.env.SUPABASE_SERVICE_ROLE_KEY = saved; }
});

test('D3. DELETE: 409 CHANGED when the conditional update changed no row', async () => {
  const { r } = await disconnect('good', CHAT, null);
  assert.equal(r.status, 409, `answers ${r.status} although nothing was cleared`); assert.equal(r.body.error, 'CHANGED'); assert.notEqual(r.body.ok, true);
});

test('D4. DELETE: 401 without a token and for a token Auth does not know', async () => {
  ADMIN = fakeAdmin(() => ({})).admin;
  assert.equal((await ROUTE.DELETE(req(null))).status, 401); assert.equal((await ROUTE.DELETE(req('nobody'))).status, 401);
});

test('P1. PATCH: 401 without a token', async () => {
  const { r, calls } = await putBack('x', { token: null });
  assert.equal(r.status, 401); assert.equal(calls.length, 0, 'the database is asked without a token');
});

test('P2. PATCH: 409 for a value that does not open, and no database call', async () => {
  const { r, calls } = await putBack('definitely-not-a-sealed-value');
  assert.equal(r.status, 409); assert.equal(r.body.error, 'NOT_RESTORABLE'); assert.equal(calls.length, 0, 'the database is asked for a value that does not open');
});

test('P3. PATCH: 409 for another account\'s value', async () => {
  const d = await disconnect('other'); const v = restoreOf(d.r);
  assert.ok(R.openRestore(v, ENV)!.userId === UID2, 'CONTROL: the value is the other account\'s');
  const { r, updates } = await putBack(v);
  assert.equal(r.status, 409, 'another account\'s value is accepted'); assert.equal(updates.length, 0, 'another account\'s row is written');
});

test('P4. PATCH: the UPDATE carries the caller, an empty chat and the updated_at of the DELETE, and puts the chat back', async () => {
  const v = restoreOf((await disconnect()).r);
  const { r, updates } = await putBack(v);
  assert.equal(updates.length, 1, 'CONTROL: one UPDATE'); const u = updates[0];
  assert.deepEqual(r.body, { ok: true });
  assert.equal(u.patch!.telegram_chat_id, CHAT, 'the chat is not put back');
  assert.ok(u.eq.some(([k, x]) => k === 'user_id' && x === UID), `no .eq(user_id, caller): ${JSON.stringify(u.eq)}`);
  assert.ok(u.eq.some(([k, x]) => k === 'telegram_chat_id' && x === ''), `no .eq(telegram_chat_id, ''): ${JSON.stringify(u.eq)}`);
  assert.ok(u.eq.some(([k, x]) => k === 'updated_at' && x === T0), `no .eq(updated_at, the DELETE's): ${JSON.stringify(u.eq)}`);
});

test('P5. PATCH: 409 when the UPDATE changed no row', async () => {
  const v = restoreOf((await disconnect()).r);
  const { r } = await putBack(v, { rows: [] });
  assert.equal(r.status, 409, 'a restore that changed nothing is answered ok'); assert.equal(r.body.error, 'NOT_RESTORABLE');
});

test('P6. PATCH: a value works once', async () => {
  const v = restoreOf((await disconnect()).r);
  assert.equal((await putBack(v)).r.status, 200, 'CONTROL: the first use works');
  const second = await putBack(v);
  assert.equal(second.r.status, 409, 'the same value is accepted a second time'); assert.equal(second.updates.length, 0, 'the second use writes');
});

test('P7. PATCH: a chat revoked since the value was made is not restored (no UPDATE)', async () => {
  const v = restoreOf((await disconnect("good", "-1007000000000007")).r);
  R.noteChatRevoked("-1007000000000007", Date.now() + 5);
  const { r, updates } = await putBack(v);
  assert.equal(r.status, 409, 'a chat that said /stop is put back'); assert.equal(updates.length, 0, 'the row is written for a revoked chat');
});

test('P8. PATCH: a chat held by another account is not restored (no UPDATE)', async () => {
  const v = restoreOf((await disconnect("good", "-1008000000000008")).r);
  const { r, updates, calls } = await putBack(v, { others: [{ user_id: UID2 }] });
  assert.ok(calls.some((c) => c.op === 'select' && c.eq.some(([k, x]) => k === 'telegram_chat_id' && x === "-1008000000000008") && c.neq.some(([k, x]) => k === 'user_id' && x === UID)), 'CONTROL: the other-holder check asks for this chat and not this account');
  assert.equal(r.status, 409); assert.equal(updates.length, 0, 'two accounts end up on one chat');
});

test('P9. PATCH: a database error on the other-holder check is "not restorable" (not known = not restored)', async () => {
  const v = restoreOf((await disconnect()).r);
  const { r, updates } = await putBack(v, { othersError: { message: 'db down' } });
  assert.equal(r.status, 409); assert.equal(updates.length, 0, 'the row is written although the check failed');
});

test('P10. PATCH: a /stop that lands during the write is taken back, and the answer is 409', async () => {
  const v = restoreOf((await disconnect("good", "-1010000000000010")).r);
  let n = 0;
  const { r, updates } = await putBack(v, { onUpdate: () => { if (++n === 1) R.noteChatRevoked("-1010000000000010", Date.now() + 5); } });
  assert.equal(r.status, 409, 'the restore is answered ok although the chat was revoked while it ran');
  assert.ok(updates.length >= 2, `the restore was not taken back (${updates.length} UPDATE)`);
  assert.equal(updates[1].patch!.telegram_chat_id, '', 'the take-back does not empty the chat'); assert.ok(updates[1].eq.some(([k, x]) => k === 'telegram_chat_id' && x === '-1010000000000010'), 'the take-back is not for this chat');
});

test('P11. PATCH: a body over the 4 KB cap is 413 and the database is not asked (final head 4c16bd6da)', async () => {
  const f = fakeAdmin(() => ({ data: [] })); ADMIN = f.admin;
  const big = await ROUTE.PATCH(req('good', JSON.stringify({ restore: 'x'.repeat(5000) })));
  assert.equal(big.status, 413, `an over-size body answers ${big.status}`); assert.equal(f.calls.length, 0, 'the database is asked for an over-size body');
  const ok = await ROUTE.PATCH(req('good', { restore: 'not-a-value' })); assert.equal(ok.status, 409, 'CONTROL: a small body is read (409, not 413)');
});

test('W1. the webhook notes a revoked chat before AND after the /stop clear, on kicked / left and on the confirm; the alert run notes its dead chats', () => {
  const hook = read('app/api/telegram/webhook/route.ts');
  const stop = hook.slice(hook.indexOf("if (/^\\/stop(@\\w+)?$/i.test(text)) {"), hook.indexOf('await say(\'Disconnected.'));
  assert.ok(stop.length > 100, 'CONTROL: the /stop block is found');
  const before = stop.indexOf('noteChatRevoked(chat.id)'), clear = stop.indexOf('.update({ telegram_chat_id: null'), after = stop.lastIndexOf('noteChatRevoked(chat.id)');
  assert.ok(before >= 0 && before < clear, '/stop does not note the chat BEFORE its clear'); assert.ok(after > clear, '/stop does not note the chat AFTER its clear');
  const kicked = hook.slice(hook.indexOf("if (status === 'kicked' || status === 'left') {"), hook.indexOf("if (status === 'member' && (was === 'kicked'"));
  assert.ok((kicked.match(/noteChatRevoked\(chat\.id\)/g) ?? []).length >= 2, 'kicked / left does not note the chat before and after its clear');
  const confirm = hook.slice(hook.indexOf('async function handleConfirm'));
  assert.ok(/noteChatLinked\(chat\.id, claimed\.user_id\)/.test(confirm), 'the confirm does not note the bot link'); assert.ok((confirm.match(/noteChatRevoked\(chat\.id\)/g) ?? []).length >= 2, 'the confirm does not note the chat before and after its write');
  const alert = read('app/api/telegram/alert/route.ts');
  assert.ok(/for \(const c of deadChats\) noteChatRevoked\(c\);[\s\S]{0,400}telegram_chat_id: null/.test(alert), 'the alert run does not note its dead chats before it clears them');
});

/* ---------- the page ---------- */
const PAGE = read('app/(main)/alerts/page.tsx');
const fnBody = (src: string, startRe: RegExp, endRe: RegExp) => { const s = src.search(startRe); assert.ok(s >= 0, `block not found: ${startRe}`); const rest = src.slice(s); const e = rest.slice(10).search(endRe); return e < 0 ? rest : rest.slice(0, e + 10); };
const SEND = fnBody(PAGE, /const sendDisconnect = async/, /\n  \/\* The Undo of the toast/);
const UNDO = fnBody(PAGE, /const undoDisconnect = async/, /\n  \/\* The sheet's Disconnect/);
const CONFIRM = fnBody(PAGE, /\n  const confirmDisconnectNow = /, /\n  \};?\n/);

test('G1. the DELETE is called in the same handler as undo.start and before it; the commit step sends nothing', () => {
  assert.ok(CONFIRM.length > 80, 'CONTROL: confirmDisconnectNow is found');
  const send = CONFIRM.indexOf('sendDisconnect(chatBefore)'), start = CONFIRM.indexOf('undo.start(');
  assert.ok(send >= 0 && start >= 0 && send < start, 'the DELETE is not started before the toast timer in the confirm handler');
  const startArgs = CONFIRM.slice(start);
  const commit = startArgs.slice(startArgs.indexOf('(') + 1, startArgs.indexOf("'telegram')"));
  const first = commit.slice(0, commit.indexOf('}, ') + 1);
  assert.ok(first.length > 20, 'CONTROL: the commit callback is found'); assert.doesNotMatch(first, /fetch\(|sendDisconnect|DELETE|method:/, `the time-up step of the toast sends something: ${first.slice(0, 120)}`);
});

test('G2. keepalive is on the DELETE and on no other request of the disconnect path', () => {
  assert.match(SEND, /method: 'DELETE'/, 'CONTROL: the DELETE is in sendDisconnect'); assert.match(SEND, /keepalive: true/, 'the DELETE has no keepalive');
  assert.doesNotMatch(UNDO, /keepalive/, 'the Undo\'s PATCH uses keepalive');
});

test('G3. Undo awaits the DELETE before its PATCH', () => {
  const a = UNDO.indexOf('await req'), p = UNDO.indexOf("method: 'PATCH'");
  assert.ok(a >= 0 && p >= 0, 'CONTROL: both found'); assert.ok(a < p, 'the PATCH is sent before the DELETE has answered');
});

test('G4. a failed put-back shows ALERTS_UNDO_DISCONNECT_FAILED and does not clear the mask', () => {
  const catchBlock = UNDO.slice(UNDO.indexOf('} catch {'), UNDO.indexOf('return;', UNDO.indexOf('} catch {')));
  assert.ok(catchBlock.length > 20, 'CONTROL: the catch block is found');
  assert.match(catchBlock, /t\('ALERTS_UNDO_DISCONNECT_FAILED'\)/, 'the failed put-back does not say so'); assert.doesNotMatch(catchBlock, /setUnlinkedChatId\(null\)/, 'a failed put-back clears unlinkedChatId');
  assert.ok(UNDO.indexOf('setUnlinkedChatId(null)') < UNDO.indexOf('} catch {') && UNDO.indexOf('setUnlinkedChatId(null)') > UNDO.indexOf("method: 'PATCH'"), 'the mask is lifted only after a PATCH that worked');
});

test('G5. a failed DELETE puts the card back with ALERTS_DISCONNECT_FAILED and closes the toast only if it is still this disconnect\'s', () => {
  assert.match(SEND, /ALERTS_DISCONNECT_FAILED/, 'the failed DELETE does not say so'); assert.match(SEND, /if \(disconnectToastLiveRef\.current\) undo\.undoNow\(\)/, 'the toast is closed whoever owns it');
  assert.match(SEND, /setUnlinkedChatId\(prev => \(prev === chatBefore \? null : prev\)\)/, 'the mask is lifted for another disconnect\'s chat too');
});

test('L1. the new label is in the keys, the English defaults and a migration with five languages and upserts only', () => {
  assert.match(read('lib/labelKeys.ts'), /'ALERTS_UNDO_DISCONNECT_FAILED'/, 'not in labelKeys.ts');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; assert.ok(en.ALERTS_UNDO_DISCONNECT_FAILED && /disconnected/i.test(en.ALERTS_UNDO_DISCONNECT_FAILED), 'not in the English defaults, or it does not say it stays disconnected');
  const sql = read('supabase/migrations/20261226c_labels_telegram_undo.sql');
  for (const l of ['en', 'ko', 'zh', 'ru', 'ar']) assert.match(sql, new RegExp(`'${l}'`), `no ${l} row in the migration`);
  assert.doesNotMatch(sql, /\b(delete\s+from|drop\s|alter\s|truncate)\b/i, 'the migration is not upserts only'); assert.match(sql, /on conflict/i, 'the migration has no upsert');
});

/* ───────────── #3643: only values from the running copy ───────────── */
test('U1. a value is sealed only after the first 120 s of the process', () => {
  const START = 50_000_000; const M = R.RESTORE_START_MARGIN_MS; assert.equal(M, 120_000, 'CONTROL: the margin is the 120 s of the PR');
  const c = { userId: UID, chatId: CHAT, updatedAt: T0 };
  assert.equal(R.sealRestore(c, ENV, START, START), null, 'at the start: none'); assert.equal(R.sealRestore(c, ENV, START + M - 1, START), null, 'one millisecond inside the margin: none');
  assert.ok(R.sealRestore(c, ENV, START + M, START), 'at the end of the margin it works'); assert.ok(R.sealRestore(c, ENV, START + M + 30_000, START), 'later it works');
  assert.equal(R.fromRunningCopy(START + M - 1, START), false); assert.equal(R.fromRunningCopy(START + M, START), true); assert.equal(R.fromRunningCopy(NaN, START), false, 'no time, no value');
});
test('U2. a value sealed before the start of this copy is refused', () => {
  const OLD_START = 10_000_000; const v = R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, ENV, OLD_START + 200_000, OLD_START)!; assert.ok(v, 'CONTROL: the old copy sealed it');
  const NEW_START = OLD_START + 220_000;   // the new copy started 20 s after the old copy sealed it (a deploy)
  assert.equal(R.openRestore(v, ENV, OLD_START + 210_000, NEW_START), null, 'sealed before this copy started: refused');
  assert.ok(R.openRestore(v, ENV, OLD_START + 210_000, OLD_START), 'CONTROL: the copy that sealed it opens it');
});
test('U3. a value sealed inside the start margin is refused, one sealed after it opens', () => {
  const START = 20_000_000; const M = R.RESTORE_START_MARGIN_MS; const seal = (at: number) => R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, ENV, at, 0)!;   // sealed with a start of 0 so it exists, then judged by this copy's start
  const inside = seal(START + M - 1), after = seal(START + M);
  assert.equal(R.openRestore(inside, ENV, START + M + 5_000, START), null, 'issued inside the margin: refused'); assert.ok(R.openRestore(after, ENV, START + M + 5_000, START), 'issued at the end of the margin: opens');
  assert.equal(R.openRestore(after, ENV, START + M + R.RESTORE_TTL_MS + 1, START), null, 'CONTROL: still null after 60 s');
});
test('U4. the same value twice is refused (spent on the first use)', () => {
  const START = 30_000_000; const v = R.sealRestore({ userId: UID, chatId: CHAT, updatedAt: T0 }, ENV, START + 300_000, START)!; const c = R.openRestore(v, ENV, START + 301_000, START)!; assert.ok(c);
  assert.equal(R.spendRestore(c, START + 301_000), true, 'the first use'); assert.equal(R.spendRestore(c, START + 302_000), false, 'the second use');
});
test('U5. a process that has been up for 10 minutes and loads the file only now seals at once; one up for 5 s does not', () => {
  const g = globalThis as { __lhqProcessStartedAt?: number }; const saved = g.__lhqProcessStartedAt; const realUptime = process.uptime;
  try {
    const fresh = (uptimeS: number) => { delete g.__lhqProcessStartedAt; (process as { uptime: () => number }).uptime = () => uptimeS; return load('lib/telegramRestore.ts', { 'node:crypto': nodeCrypto }) as unknown as Restore; };
    const c = { userId: UID, chatId: CHAT, updatedAt: T0 };
    const old = fresh(600); assert.ok(Math.abs(old.PROCESS_STARTED_AT - (Date.now() - 600_000)) < 5_000, `the start is taken from the process uptime, not from the import: ${Date.now() - old.PROCESS_STARTED_AT} ms ago`);
    assert.ok(old.sealRestore(c, ENV), 'a process up for 10 minutes seals at once'); assert.ok(old.openRestore(old.sealRestore(c, ENV), ENV), 'and opens its own value');
    const young = fresh(5); assert.equal(young.sealRestore(c, ENV), null, 'a process up for 5 s seals none (the deploy window)');
  } finally { (process as { uptime: () => number }).uptime = realUptime; if (saved === undefined) delete g.__lhqProcessStartedAt; else g.__lhqProcessStartedAt = saved; }
});
