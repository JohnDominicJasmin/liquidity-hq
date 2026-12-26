/* #2455: the Telegram link no longer binds a chat by itself. THE REAL /api/telegram/webhook ROUTE runs (and setup-webhook) with a stand-in network: the link-code and settings tables, the Auth admin lookup and the Telegram API, whose every call is recorded.
 *   L1  /start CODE only LOOKS the code up: nothing is linked, the code is not spent, the chat is told a MASKED address (mi***@example.com) and gets a Confirm button
 *   L2  an unknown, expired or used code gets one identical "expired or already used" message (the route cannot be used to probe which codes exist), and no button
 *   L3  Confirm links THIS chat to the code's account and spends the code; a second Confirm (a double tap or a redelivery) says "Connected", never "expired"
 *   L4  a failed save PUTS THE CODE BACK and says so, so Confirm can be pressed again
 *   L5  a Confirm for an expired code, or from a chat that is not linked, says expired; a callback with other data does nothing
 *   S1  /stop clears ONLY the chat it is sent from, and answers
 *   S2  the route answers 200 whatever happens inside (a throwing Telegram call, a malformed body), 401 without the secret header, and refuses (401) when the secret env is unset
 *   W1  setup-webhook refuses (500) when the webhook secret is not set and never calls setWebhook; with it, setWebhook carries secret_token
 * WHAT IT CANNOT PROVE: that Telegram really redelivers or that the real inline keyboard renders. */
import test, { beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
process.env.TELEGRAM_BOT_TOKEN = 'qa-bot-token'; process.env.TELEGRAM_WEBHOOK_SECRET = 'qa-webhook-secret';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';

type Code = { code: string; user_id: string; used_at: string | null; expires_at: string };
type Setting = { user_id: string; telegram_chat_id: string | null; language?: string | null };
const subs = new Map<string, Record<string, unknown>>(); let failSubs = false, failSettings = false;
let webhookInfo: Record<string, unknown> | null = null;   /* #3239: the plan read behind the Connected reply */
const db = { codes: new Map<string, Code>(), settings: new Map<string, Setting>(), emails: new Map<string, string>(), tg: [] as { method: string; body: Record<string, unknown> }[], failUpsert: false, tgThrows: false, dbThrows: false, tgCalls: [] as string[], stray: [] as string[] };
const reset = () => { db.codes.clear(); db.settings.clear(); db.emails.clear(); db.tg = []; db.failUpsert = false; db.tgThrows = false; db.dbThrows = false; db.stray = []; db.emails.set(U1, 'michael@example.test'); db.emails.set(U2, 'sam@example.test'); };
const code = (c: string, over: Partial<Code> = {}) => db.codes.set(c, { code: c, user_id: U1, used_at: null, expires_at: new Date(Date.now() + 3_600_000).toISOString(), ...over });
const filt = (u: URL, k: string) => { const v = u.searchParams.get(k); return v === null ? null : v; };

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.telegram.org') {
    const method = url.pathname.split('/').pop()!; const body = req.method === 'POST' ? JSON.parse(await req.text() || '{}') : {};
    db.tg.push({ method, body }); if (db.tgThrows) throw new Error('telegram down');
    if (method === 'getWebhookInfo' && webhookInfo) return json(200, { ok: true, result: webhookInfo });   /* #3240: what Telegram reports about the registered webhook */
    return json(200, { ok: true, result: true });
  }
  if (url.origin !== SUPABASE) { db.stray.push(url.host); throw new Error(`stray request ${req.method} ${req.url}`); }
  const p = url.pathname; const one = (row: unknown) => ((req.headers.get('accept') ?? '').includes('vnd.pgrst.object') ? (row == null ? json(406, { code: 'PGRST116', message: 'no rows', details: '', hint: '' }) : json(200, row)) : json(200, row == null ? [] : [row]));
  if (p.startsWith('/auth/v1/admin/users/')) { const id = p.split('/').pop()!; const e = db.emails.get(id); return e ? json(200, { id, email: e }) : json(404, { message: 'User not found' }); }
  if (db.dbThrows && p.endsWith('telegram_link_codes')) throw new Error('stand-in: network down');
  if (p.endsWith('telegram_link_codes')) {
    const c = db.codes.get((filt(url, 'code') ?? '').replace(/^eq\./, ''));
    const live = c && c.used_at === null && Date.parse(c.expires_at) > Date.now();
    if (req.method === 'GET') { const anyState = url.searchParams.get('used_at') === null; /* #3239: the account of a code can be read whatever its state (select user_id where code) */ return one((anyState ? c : live) ? { user_id: c!.user_id } : null); }
    if (req.method === 'PATCH') {
      const body = JSON.parse(await req.text()) as Partial<Code>;
      if (body.used_at === null) { if (c) c.used_at = null; return one(c ? { user_id: c.user_id } : null); }   // the "put it back" write
      if (!live) return one(null);
      c!.used_at = body.used_at ?? new Date().toISOString(); return one({ user_id: c!.user_id });
    }
  }
  if (p.endsWith('user_subscriptions') && req.method === 'GET') { if (failSubs) return json(500, { code: 'XX000', message: 'stand-in: plan read failed' }); const u = (filt(url, 'user_id') ?? '').replace(/^eq[.]/, ''); const row = subs.get(u); return json(200, row ? [{ user_id: u, ...row }] : []); }
  if (failSettings && p.endsWith('user_settings')) return json(500, { code: 'XX000', message: 'stand-in: settings read failed' });
  if (p.endsWith('user_settings')) {
    if (req.method === 'GET' && filt(url, 'user_id') !== null && filt(url, 'telegram_chat_id') === null) {   /* #2482: the read of THIS account's own current chat before a re-link: user_id=eq.<id>, select=telegram_chat_id */
      const want = (filt(url, 'user_id') ?? '').replace(/^eq\./, ''); const row = db.settings.get(want); return one(row ? { telegram_chat_id: row.telegram_chat_id } : null);
    }
    if (req.method === 'GET') { const chat = (filt(url, 'telegram_chat_id') ?? '').replace(/^eq\./, ''); return json(200, [...db.settings.values()].filter((s) => s.telegram_chat_id === chat && (() => { const m = (filt(url, 'user_id') ?? '').match(/^eq[.](.*)$/); return !m || s.user_id === m[1]; })() /* #3239: the read may also carry user_id=eq.<account> */).map((s) => ({ user_id: s.user_id, language: s.language ?? null }))); }
    if (req.method === 'PATCH') {                                                  // /stop: clears the chat id where telegram_chat_id = this chat
      const chat = (filt(url, 'telegram_chat_id') ?? '').replace(/^eq\./, ''); const notUser = (filt(url, 'user_id') ?? '').replace(/^neq\./, '');   /* #2484: the filter may carry user_id=neq.<id> (clear OTHER accounts only) and select=user_id (answer the rows it cleared) */
      const cleared: { user_id: string }[] = []; for (const s of db.settings.values()) if (s.telegram_chat_id === chat && (!notUser || s.user_id !== notUser)) { s.telegram_chat_id = null; cleared.push({ user_id: s.user_id }); }
      /* #3581: the route now reads the answer's status for /stop, and PostgREST answers a PATCH with 204 and NO body; a Response with status 204 may not carry one, so the stand-in sends none. */
      return url.searchParams.get('select') ? json(200, cleared) : new Response(null, { status: 204 });
    }
    if (req.method === 'POST') {                                                   // the upsert
      if (db.failUpsert) return json(500, { code: 'XX000', message: 'stand-in: write failed', details: '', hint: '' });
      const b = JSON.parse(await req.text()) as Setting; db.settings.set(b.user_id, { user_id: b.user_id, telegram_chat_id: b.telegram_chat_id }); return new Response(null, { status: 201 });
    }
  }
  return json(200, []);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const { POST: WEBHOOK } = await import('../app/api/telegram/webhook/route.ts');
const { GET: SETUP, POST: SETUP_POST } = (await import('../app/api/telegram/setup-webhook/route.ts')) as { GET?: (r: NextRequest) => Promise<Response>; POST?: (r: NextRequest) => Promise<Response> };
let ip = 0;
const send = (update: unknown, secret: string | null = 'qa-webhook-secret') => WEBHOOK(new NextRequest('http://localhost/api/telegram/webhook', {
  method: 'POST', body: typeof update === 'string' ? update : JSON.stringify(update), headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.9.0.${++ip}`, ...(secret ? { 'x-telegram-bot-api-secret-token': secret } : {}) },
}));
const start = (chat: number, text: string) => ({ message: { chat: { id: chat }, text } });
const confirm = (chat: number, data: string) => ({ callback_query: { id: 'cb1', data, message: { chat: { id: chat }, message_id: 7 } } });
const sent = (method = 'sendMessage') => db.tg.filter((t) => t.method === method).map((t) => t.body);
const textOf = (b: Record<string, unknown>) => String(b.text ?? '');
beforeEach(reset);

test('L1. /start CODE only LOOKS the code up: nothing linked, code not spent, a MASKED address is named, a Confirm button carries the code', async () => {
  code('ABCDEFGH23');
  const r = await send(start(555, '/start abcdefgh23'));
  assert.equal(r.status, 200); assert.equal(db.settings.size, 0, 'the chat was linked by the link alone (a forwarded link would link a stranger)'); assert.equal(db.codes.get('ABCDEFGH23')!.used_at, null, 'the code was spent by a lookup');
  const [msg] = sent(); assert.ok(msg, 'the chat was told nothing');
  assert.match(textOf(msg), /mi\*\*\*@example\.test/, 'the account is not named in masked form'); assert.doesNotMatch(textOf(msg), /michael@example\.test/, 'the full address was disclosed to whoever opened the link');
  assert.deepEqual((msg.reply_markup as { inline_keyboard: { text: string; callback_data: string }[][] }).inline_keyboard[0][0], { text: 'Confirm', callback_data: 'link:ABCDEFGH23' });
});
test('L2. an unknown, expired or already-used code gets the SAME message and no button (no probing which codes exist)', async () => {
  code('UUUUUUUU22', { used_at: new Date().toISOString() }); code('DDDDDDDD22', { expires_at: new Date(Date.now() - 1000).toISOString() });
  const texts: string[] = [];
  for (const c of ['NNNNNNNN22', 'UUUUUUUU22', 'DDDDDDDD22']) { db.tg = []; await send(start(555, `/start ${c}`)); const [m] = sent(); texts.push(textOf(m)); assert.equal(m.reply_markup, undefined, `${c}: a button was offered`); }
  assert.equal(new Set(texts).size, 1, 'the three cases answer differently: the route can be used to probe codes'); assert.match(texts[0], /expired or was already used/);
  assert.equal(db.settings.size, 0);
});
test('L3. Confirm links THIS chat to the code\'s account and spends the code; a second Confirm (double tap / redelivery) says Connected, never expired', async () => {
  code('ABCDEFGH23');
  await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(db.settings.get(U1)?.telegram_chat_id, '555', 'Confirm did not link the chat'); assert.notEqual(db.codes.get('ABCDEFGH23')!.used_at, null, 'the code was not spent');
  assert.match(textOf(sent().at(-1)!), /Connected/);
  db.tg = []; const r = await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(r.status, 200); assert.match(textOf(sent().at(-1)!), /Connected/, 'a redelivered Confirm told a linked user the link had expired'); assert.doesNotMatch(textOf(sent().at(-1)!), /expired/);
  assert.equal(db.settings.get(U1)?.telegram_chat_id, '555');
});
test('L3b. a DIFFERENT chat pressing Confirm for a spent code is told it expired and is not linked', async () => {
  code('ABCDEFGH23'); await send(confirm(555, 'link:ABCDEFGH23')); db.tg = [];
  await send(confirm(777, 'link:ABCDEFGH23'));
  assert.match(textOf(sent().at(-1)!), /expired or was already used/); assert.equal([...db.settings.values()].some((s) => s.telegram_chat_id === '777'), false, 'a second chat was linked with a spent code');
});
test('L4. a FAILED save puts the code back (Confirm can be pressed again) and says so; the retry then links', async () => {
  code('ABCDEFGH23'); db.failUpsert = true;
  await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(db.codes.get('ABCDEFGH23')!.used_at, null, 'the code stayed burned after a failed save: the user cannot retry'); assert.equal(db.settings.size, 0);
  assert.match(textOf(sent().at(-1)!), /Could not finish connecting/); assert.ok(sent('answerCallbackQuery').length >= 1);
  db.failUpsert = false; db.tg = []; await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(db.settings.get(U1)?.telegram_chat_id, '555'); assert.match(textOf(sent().at(-1)!), /Connected/);
});
test('L5. an expired code on Confirm says expired; a callback with other data does nothing but answer', async () => {
  code('DDDDDDDD22', { expires_at: new Date(Date.now() - 1000).toISOString() });
  await send(confirm(555, 'link:OLD')); assert.match(textOf(sent().at(-1)!), /expired or was already used/); assert.equal(db.settings.size, 0);
  db.tg = []; await send(confirm(555, 'something:else')); assert.equal(sent().length, 0, 'an unrelated callback produced a message'); assert.equal(sent('answerCallbackQuery').length, 1);
});

test('S1. /stop clears ONLY the chat it is sent from, and answers', async () => {
  db.settings.set(U1, { user_id: U1, telegram_chat_id: '555' }); db.settings.set(U2, { user_id: U2, telegram_chat_id: '777' });
  await send(start(555, '/stop'));
  assert.equal(db.settings.get(U1)!.telegram_chat_id, null, '/stop did not unlink the chat'); assert.equal(db.settings.get(U2)!.telegram_chat_id, '777', '/stop unlinked ANOTHER chat');
  assert.match(textOf(sent().at(-1)!), /Disconnected/);
  db.tg = []; await send(start(555, '/stop@LiquidityHQBot')); assert.match(textOf(sent().at(-1)!), /Disconnected/, '/stop@Bot is not understood');
});
test('R1. (#3581 S2) /stop whose write fails says so: it never answers "Disconnected" and the chat stays linked; once the write works it answers Disconnected', async () => {
  db.settings.set(U1, { user_id: U1, telegram_chat_id: '555' }); failSettings = true;
  await send(start(555, '/stop'));
  const said = textOf(sent().at(-1)!); assert.match(said, /Could not save that\. Try again\./); assert.doesNotMatch(said, /Disconnected/, 'a failed write was reported as a disconnect');
  failSettings = false; db.tg = []; await send(start(555, '/stop')); assert.match(textOf(sent().at(-1)!), /Disconnected/); assert.equal(db.settings.get(U1)!.telegram_chat_id, null);
});
test('R2. (#3581 S3) a link lookup or a Confirm claim that fails is told as a failure, never as an expired link, and the code still works afterwards', async () => {
  code('ABCDEFGH23'); db.dbThrows = true;
  await send(start(555, '/start ABCDEFGH23')); const lookup = textOf(sent().at(-1)!); assert.match(lookup, /Try again/); assert.doesNotMatch(lookup, /expired|already used/, 'a read failure was reported as an expired link'); assert.ok(!sent().some((m) => JSON.stringify(m).includes('link:ABCDEFGH23')), 'a Confirm button was offered although the lookup failed');
  db.tg = []; await send(confirm(555, 'link:ABCDEFGH23')); const claim = JSON.stringify(sent('answerCallbackQuery')) + JSON.stringify(sent()); assert.match(claim, /Could not finish connecting/); assert.doesNotMatch(claim, /expired|already used/, 'a claim failure was reported as an expired link'); assert.equal(db.settings.size, 0);
  db.dbThrows = false; db.tg = []; await send(confirm(555, 'link:ABCDEFGH23')); assert.equal(db.settings.get(U1)?.telegram_chat_id, '555', 'the code could not be used after a failed attempt');
});
test('S2. the route answers 200 whatever happens inside (a throwing Telegram, a malformed body); 401 without the secret header; 401 when the secret env is unset', async () => {
  code('ABCDEFGH23'); db.tgThrows = true;
  assert.equal((await send(start(555, '/start ABCDEFGH23'))).status, 200, 'a Telegram failure became a non-2xx: Telegram redelivers and the second pass says expired');
  assert.equal((await send('not json {')).status, 200);
  db.tgThrows = false; db.dbThrows = true;
  assert.equal((await send(start(555, '/start ABCDEFGH23'))).status, 200, 'a database failure inside the handler became a non-2xx (Telegram redelivers it)'); assert.equal((await send(confirm(555, 'link:ABCDEFGH23'))).status, 200);
  db.dbThrows = false;
  assert.equal((await send(start(555, '/start ABCDEFGH23'), null)).status, 401); assert.equal((await send(start(555, '/start ABCDEFGH23'), 'wrong')).status, 401);
  const saved = process.env.TELEGRAM_WEBHOOK_SECRET; delete process.env.TELEGRAM_WEBHOOK_SECRET;
  try { assert.equal((await send(start(555, '/start ABCDEFGH23'), 'qa-webhook-secret')).status, 401, 'an unset secret did not fail closed'); } finally { process.env.TELEGRAM_WEBHOOK_SECRET = saved; }
});

test('W1. setup-webhook refuses to register without the secret (never calls setWebhook); with it, setWebhook carries secret_token', async () => {
  const fn = SETUP ?? SETUP_POST; assert.ok(fn, 'CONTROL: the route exports neither GET nor POST');
  const req = () => new NextRequest('http://localhost/api/telegram/setup-webhook', { method: SETUP ? 'GET' : 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET ?? '', authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` } });
  process.env.CRON_SECRET = 'qa-cron'; const saved = process.env.TELEGRAM_WEBHOOK_SECRET; delete process.env.TELEGRAM_WEBHOOK_SECRET;
  /* RE-ANCHORED for #3240: setup-webhook acts only on the production host (or a host with TELEGRAM_BOT_OWN=1), so this pin runs as the production host. */
  const savedUrl = process.env.NEXT_PUBLIC_APP_URL; process.env.NEXT_PUBLIC_APP_URL = 'https://liquidity-hq.com';
  try {
    const r = await fn!(new NextRequest('http://localhost/api/telegram/setup-webhook', { method: SETUP ? 'GET' : 'POST', headers: { 'x-cron-secret': 'qa-cron' } }));
    assert.equal(db.tg.some((t) => t.method === 'setWebhook'), false, 'setWebhook was called without a secret_token'); assert.ok(r.status === 500 || r.status === 401 || r.status === 403, `status ${r.status}`);
    process.env.TELEGRAM_WEBHOOK_SECRET = 'qa-webhook-secret'; db.tg = [];
    const ok = await fn!(new NextRequest('http://localhost/api/telegram/setup-webhook', { method: SETUP ? 'GET' : 'POST', headers: { 'x-cron-secret': 'qa-cron' } }));
    void req; void ok;
    const set = db.tg.find((t) => t.method === 'setWebhook'); assert.ok(set, 'CONTROL: with the secret set the route never registered the webhook, so the secret_token below was not measured'); assert.equal(set!.body.secret_token, 'qa-webhook-secret', 'setWebhook does not carry the secret_token');
  } finally { if (saved) process.env.TELEGRAM_WEBHOOK_SECRET = saved; else delete process.env.TELEGRAM_WEBHOOK_SECRET; if (savedUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL; else process.env.NEXT_PUBLIC_APP_URL = savedUrl; }
});

/* ── #2484: ONE CHAT, ONE ACCOUNT. Confirming proves control of THIS chat, so any OTHER account holding it loses the link; the stand-in honours user_id=neq and select=user_id ─────────────────────────────────────── */

const press = (chat: number, data: string) => send({ callback_query: { id: 'cb9', data, message: { chat: { id: chat, type: 'private' }, message_id: 7 } } });
const doneText = () => sent('editMessageText').map(textOf).concat(sent('sendMessage').map(textOf)).join(' | ');

test('O1. a chat already linked to ANOTHER account: Confirm links the confirming account, clears the other one, and tells the chat', async () => {
  code('ABCDEFGH23'); db.settings.set(U2, { user_id: U2, telegram_chat_id: '555' });
  await press(555, 'link:ABCDEFGH23');
  assert.equal(db.settings.get(U1)?.telegram_chat_id, '555', 'the confirming account must be linked (a clear that ignored neq would strip it too)');
  assert.equal(db.settings.get(U2)?.telegram_chat_id, null, 'the other account must lose the chat');
  assert.match(doneText(), /linked to another LiquidityHQ account, which no longer receives alerts here/);
});

test('O2. nobody else held the chat: linked, and the message does NOT claim another account was displaced', async () => {
  code('ABCDEFGH23'); db.settings.set(U2, { user_id: U2, telegram_chat_id: '999' });
  await press(555, 'link:ABCDEFGH23');
  assert.equal(db.settings.get(U1)?.telegram_chat_id, '555');
  assert.equal(db.settings.get(U2)?.telegram_chat_id, '999', 'an account on a DIFFERENT chat must be left alone');
  assert.doesNotMatch(doneText(), /another LiquidityHQ account/);
});

test('O3. a FAILED save strips nobody: the other account keeps its link (the clear runs only after the new link is written)', async () => {
  code('ABCDEFGH23'); db.settings.set(U2, { user_id: U2, telegram_chat_id: '555' }); db.failUpsert = true;
  await press(555, 'link:ABCDEFGH23');
  assert.equal(db.settings.get(U2)?.telegram_chat_id, '555', 'the other account was stripped although the new link was never written');
  assert.notEqual(db.settings.get(U1)?.telegram_chat_id, '555');
});

/* ── #2482: a re-link from a NEW chat tells the OLD chat it was replaced ──────────────────────────────────────────────────────────────────────────────────────────── */

const toChat = (chat: number) => db.tg.filter((t) => t.method === 'sendMessage' && Number(t.body.chat_id) === chat).map((t) => textOf(t.body));

test('Q1. re-linking from a NEW chat sends the OLD chat one "disconnected" message and links the new one', async () => {
  code('ABCDEFGH23'); db.settings.set(U1, { user_id: U1, telegram_chat_id: '444' });
  await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(db.settings.get(U1)?.telegram_chat_id, '555');
  const told = toChat(444); assert.equal(told.length, 1, `the old chat should get exactly one message, got ${told.length}`);
  assert.match(told[0], /disconnected/); assert.match(told[0], /different chat/);
});

test('Q2. confirming from the SAME chat (a redelivery, or re-confirming) tells nobody; a first-ever link tells nobody', async () => {
  code('ABCDEFGH23'); db.settings.set(U1, { user_id: U1, telegram_chat_id: '555' });
  await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(toChat(555).filter((t) => /disconnected/.test(t)).length, 0, 'the confirming chat was told it was disconnected');
  reset(); code('ABCDEFGH23');
  await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(db.tg.filter((t) => t.method === 'sendMessage' && /disconnected/.test(textOf(t.body))).length, 0, 'a first link told someone it was disconnected');
});

test('Q3. a failed save tells the old chat NOTHING (it is still linked), and a dead old chat (Telegram throws) never turns the finished link into an error', async () => {
  code('ABCDEFGH23'); db.settings.set(U1, { user_id: U1, telegram_chat_id: '444' }); db.failUpsert = true;
  await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(toChat(444).length, 0, 'the old chat was told it was replaced although the new link was never saved');
  reset(); code('ABCDEFGH23'); db.settings.set(U1, { user_id: U1, telegram_chat_id: '444' }); db.tgThrows = true;
  const r = await send(confirm(555, 'link:ABCDEFGH23'));
  assert.equal(r.status, 200, 'a failing send to the old chat must never fail the route');
  assert.equal(db.settings.get(U1)?.telegram_chat_id, '555', 'the link must stand');
});

/* ═══ #3239: Telegram bot correctness ═══ */
import { isLinkCodeShape, LINK_CODE_ALPHABET, LINK_CODE_LEN } from '../lib/telegramLinkCode.ts';
import { tgLocaleFromTelegram } from '../lib/telegramI18n.ts';
const { chatLocale } = await import('../lib/telegramLabels.ts');
const PRO_SUB = { role: 'pro', trial_ends_at: null, current_period_end: new Date(Date.now() + 20 * 86400_000).toISOString(), billing_provider: 'whop' };
const buttonsOf = (b: Record<string, unknown>) => JSON.stringify((b.reply_markup as { inline_keyboard?: unknown } | undefined)?.inline_keyboard ?? []);
beforeEach(() => { subs.clear(); failSubs = false; failSettings = false; });
const CODE = 'ABCDEFGH23';
/* the webhook limits 30 updates a minute per CHAT: these tests use their own chat id (6555) so the earlier tests' traffic on 555 cannot make a reply disappear */
test('N1. isLinkCodeShape: exactly ten symbols of the link alphabet and nothing else', () => {
  assert.equal(LINK_CODE_LEN, 10); assert.ok(isLinkCodeShape(CODE)); assert.ok(isLinkCodeShape([...LINK_CODE_ALPHABET].slice(0, 10).join('')));
  for (const bad of ['', 'hello', 'ABC123', CODE + 'A', CODE.slice(0, 9), 'ABCDEFGH2I', 'ABCDEFGH20', 'ABCDEFGH2O', 'abcdefgh23', ' ABCDEFGH23', 'ABCDEFGH2-', 'ABCDEFGH2\u00e9']) assert.equal(isLinkCodeShape(bad), false, JSON.stringify(bad));
});
test('N2. tgLocaleFromTelegram: ko, zh and ru in any region or script spelling, everything else null', () => {
  for (const [c, l] of [['ko', 'ko'], ['ko-KR', 'ko'], ['zh-hans', 'zh'], ['zh-CN', 'zh'], ['zh_TW', 'zh'], ['ru-RU', 'ru'], ['RU', 'ru'], ['Ko', 'ko']] as const) assert.equal(tgLocaleFromTelegram(c), l, c);
  for (const c of ['en', 'en-US', 'de', 'ar', 'vi', 'pt-br', 'ja', '', null, undefined, 'k', 'korean', 'zhx']) assert.equal(tgLocaleFromTelegram(c as never), null, String(c));
});
test('N3. chatLocale: a saved account language wins over Telegram\'s hint; an unlinked chat or an account with none uses the hint; an unreadable database uses the hint too; no hint is English', async () => {
  db.settings.set(U1, { user_id: U1, telegram_chat_id: '501', language: 'ru' }); assert.equal(await chatLocale('501', 'ko'), 'ru', 'the hint overrode the saved language');
  assert.equal(await chatLocale('999', 'ko'), 'ko', 'an unlinked chat ignored the hint'); assert.equal(await chatLocale('999', 'en'), 'en'); assert.equal(await chatLocale('999', 'de-DE'), 'en'); assert.equal(await chatLocale('999'), 'en'); assert.equal(await chatLocale(null, 'zh-hans'), 'zh');
  db.settings.set(U2, { user_id: U2, telegram_chat_id: '502', language: null }); assert.equal(await chatLocale('502', 'zh-CN'), 'zh', 'an account with no saved language ignored the hint');
  db.settings.set(U2, { user_id: U2, telegram_chat_id: '502', language: '' }); assert.equal(await chatLocale('502', 'ru'), 'ru', 'an empty saved language counted as a language');
  failSettings = true; assert.equal(await chatLocale('501', 'ko').catch(() => 'threw'), 'ko', 'a failed read must give the hint, never throw'); failSettings = false;
});
const withAppUrl = async (fn: () => Promise<void>) => { const was = process.env.NEXT_PUBLIC_APP_URL; process.env.NEXT_PUBLIC_APP_URL = 'https://liquidity-hq.com'; try { await fn(); } finally { if (was === undefined) delete process.env.NEXT_PUBLIC_APP_URL; else process.env.NEXT_PUBLIC_APP_URL = was; } };
test('N4. Confirm: a FREE account is told its plan has no Telegram alerts and gets the Upgrade button; a Pro account gets the old line; a failed plan read gives the plain line, never a false no-plan', async () => {
  await withAppUrl(async () => {
  code(CODE); await send(confirm(6555, `link:${CODE}`)); let [m] = sent().slice(-1); assert.ok(/does not include Telegram alerts/.test(textOf(m)), textOf(m)); assert.ok(buttonsOf(m).includes('/upgrade'), 'no Upgrade button: ' + buttonsOf(m));
  reset(); subs.set(U1, PRO_SUB); code(CODE); await send(confirm(6555, `link:${CODE}`)); [m] = sent().slice(-1); assert.ok(/Alerts for your LiquidityHQ account will arrive here/.test(textOf(m)) && /\/stop/.test(textOf(m)), textOf(m)); assert.ok(!/does not include/.test(textOf(m))); assert.ok(!buttonsOf(m).includes('/upgrade'));
  reset(); failSubs = true; code(CODE); await send(confirm(6555, `link:${CODE}`)); [m] = sent().slice(-1); assert.ok(/Alerts for your LiquidityHQ account will arrive here/.test(textOf(m)), 'a failed plan read must give the plain line: ' + textOf(m)); assert.ok(!/does not include/.test(textOf(m)));
  });
});
test('N5. a stale Confirm (code already used) from a chat linked to ANOTHER account gets the expired reply; the same account\'s double tap still gets Connected', async () => {
  subs.set(U1, PRO_SUB); code(CODE, { used_at: new Date().toISOString() }); db.settings.set(U2, { user_id: U2, telegram_chat_id: '6555' });
  await send(confirm(6555, `link:${CODE}`)); let [m] = sent().slice(-1); assert.ok(/expired or was already used/.test(textOf(m)), 'a chat linked to a different account was told Connected: ' + textOf(m));
  reset(); subs.set(U1, PRO_SUB); code(CODE, { used_at: new Date().toISOString() }); db.settings.set(U1, { user_id: U1, telegram_chat_id: '6555' });
  await send(confirm(6555, `link:${CODE}`)); [m] = sent().slice(-1); assert.ok(/Connected/.test(textOf(m)) && !/expired/.test(textOf(m)), 'the double tap was told expired: ' + textOf(m));
  reset(); await send(confirm(6555, `link:${CODE}`)); [m] = sent().slice(-1); assert.ok(/expired or was already used/.test(textOf(m)), 'an unknown code with an unlinked chat must be expired');
});
test('N6. /start with something that is not a link code is the plain welcome, never the expired reply; /start with a code-shaped unknown code IS expired; /start@Bot CODE reads the code like /start CODE', async () => {
  for (const t of ['/start hello', '/start ref_12345', '/start', '/start ABC123']) { db.tg = []; await send(start(6555, t)); const [m] = sent(); assert.ok(m, `no reply to ${t}`); assert.ok(!/expired or was already used/.test(textOf(m)), `${t} was answered as an expired link`); assert.ok(!(m.reply_markup && buttonsOf(m).includes('link:')), `${t} offered a Confirm`); }
  db.tg = []; await send(start(6555, '/start NNNNNNNN22')); assert.ok(/expired or was already used/.test(textOf(sent()[0])), 'a code-shaped unknown code must be expired');
  db.tg = []; code(CODE); await send(start(6555, '/start@LiquidityHQBot ' + CODE.toLowerCase())); assert.ok(buttonsOf(sent()[0]).includes(`link:${CODE}`), 'the @Bot form did not read the code');
});

/* ═══ #3240: bot lifecycle and the setup guard ═══ */
import { mayRegisterTelegramBot } from '../lib/telegramSetupGuard.ts';
const setup = SETUP ?? SETUP_POST;
const callSetup = (appUrl: string | undefined, own?: string) => { const keep = { u: process.env.NEXT_PUBLIC_APP_URL, o: process.env.TELEGRAM_BOT_OWN, c: process.env.CRON_SECRET, w: process.env.TELEGRAM_WEBHOOK_SECRET }; process.env.CRON_SECRET = 'qa-cron'; process.env.TELEGRAM_WEBHOOK_SECRET = 'qa-webhook-secret'; if (appUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL; else process.env.NEXT_PUBLIC_APP_URL = appUrl; if (own === undefined) delete process.env.TELEGRAM_BOT_OWN; else process.env.TELEGRAM_BOT_OWN = own;
  const restore = () => { for (const [k, v] of [['NEXT_PUBLIC_APP_URL', keep.u], ['TELEGRAM_BOT_OWN', keep.o], ['CRON_SECRET', keep.c], ['TELEGRAM_WEBHOOK_SECRET', keep.w]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  db.tg = []; return setup!(new NextRequest('http://localhost/api/telegram/setup-webhook', { method: SETUP ? 'GET' : 'POST', headers: { 'x-cron-secret': 'qa-cron', authorization: 'Bearer qa-cron' } })).finally(restore); };
test('S1. mayRegisterTelegramBot: the two production hosts, or any host that says it owns its bot (own === "1"); everything else, a malformed address and own "0" or empty are no', () => {
  for (const b of ['https://liquidity-hq.com', 'https://www.liquidity-hq.com', 'https://LIQUIDITY-HQ.com/path?x=1']) assert.equal(mayRegisterTelegramBot(b, undefined), true, b);
  for (const b of ['https://liquidity-hq-qa.onrender.com', 'https://liquidity-hq-staging.onrender.com', 'http://localhost:3000', 'https://evil-liquidity-hq.com', 'https://liquidity-hq.com.evil.test', 'not a url', '']) { assert.equal(mayRegisterTelegramBot(b, undefined), false, b); assert.equal(mayRegisterTelegramBot(b, '0'), false, b + ' with 0'); assert.equal(mayRegisterTelegramBot(b, ''), false, b + ' with empty'); assert.equal(mayRegisterTelegramBot(b, 'true'), false, b + ' with true'); assert.equal(mayRegisterTelegramBot(b, '1'), true, b + ' with 1'); }
});
test('S2. setup-webhook with a VALID cron secret on a qa, staging, localhost, unset or malformed address answers 403 and makes no call to Telegram at all (not even the read); on the production host, or with TELEGRAM_BOT_OWN=1, it runs', async () => {
  for (const base of ['https://liquidity-hq-qa.onrender.com', 'https://liquidity-hq-staging.onrender.com', 'http://localhost:3000', undefined, 'garbage']) { const r = await callSetup(base); assert.equal(r.status, 403, `${base}: ${r.status}`); assert.deepEqual(db.tg, [], `${base}: Telegram was called: ${db.tg.map((t) => t.method).join(',')}`); }
  const prod = await callSetup('https://liquidity-hq.com'); assert.equal(prod.status, 200); assert.ok(db.tg.some((t) => t.method === 'setWebhook'), 'the production host did not register the webhook');
  const own = await callSetup('https://liquidity-hq-qa.onrender.com', '1'); assert.equal(own.status, 200); assert.ok(db.tg.some((t) => t.method === 'setWebhook'), 'a host with its own bot did not register');
  const wrong = await callSetup('https://liquidity-hq-qa.onrender.com', '0'); assert.equal(wrong.status, 403);
});
test('S3. setWebhook carries allowed_updates (message, callback_query, my_chat_member) and the secret; the command menu is set for English without a language_code and not repeated for a language with no rows', async () => {
  await callSetup('https://liquidity-hq.com'); const set = db.tg.find((t) => t.method === 'setWebhook')!; assert.deepEqual(set.body.allowed_updates, ['message', 'callback_query', 'my_chat_member']); assert.equal(set.body.secret_token, 'qa-webhook-secret');
  const menus = db.tg.filter((t) => t.method === 'setMyCommands'); assert.equal(menus.length, 1, 'with no translated rows only the English menu is set: ' + JSON.stringify(menus.map((m) => m.body.language_code)));
  assert.equal('language_code' in menus[0].body, false, 'the English menu is the default list, with no language_code'); assert.deepEqual((menus[0].body.commands as { command: string }[]).map((c) => c.command), ['status', 'pause', 'resume', 'stop', 'help']);
});
test('S4. a webhook already registered at the right address is re-registered when Telegram reports a list of updates that lacks my_chat_member; with the full list (or none reported) it is left alone', async () => {
  const url = 'https://liquidity-hq.com/api/telegram/webhook';
  webhookInfo = { url, allowed_updates: ['message', 'callback_query'] }; await callSetup('https://liquidity-hq.com'); assert.ok(db.tg.some((t) => t.method === 'setWebhook'), 'a narrow list was not corrected');
  webhookInfo = { url, allowed_updates: ['message', 'callback_query', 'my_chat_member'] }; await callSetup('https://liquidity-hq.com'); assert.ok(!db.tg.some((t) => t.method === 'setWebhook'), 'a correct registration was redone'); assert.ok(db.tg.some((t) => t.method === 'setMyCommands'), 'the menu is still set when nothing is re-registered');
  webhookInfo = { url }; await callSetup('https://liquidity-hq.com'); assert.ok(!db.tg.some((t) => t.method === 'setWebhook'), 'an unset list means all default updates, which include my_chat_member'); webhookInfo = null;
});
const member = (chat: number, type: string, was: string, now: string) => ({ my_chat_member: { chat: { id: chat, type }, from: { language_code: 'en' }, old_chat_member: { status: was }, new_chat_member: { status: now } } });
test('S5. blocking the bot (kicked) or leaving unlinks a PRIVATE chat at once and only that chat; a group, supergroup or channel changes nothing', async () => {
  for (const [now, type, linked] of [['kicked', 'private', false], ['left', 'private', false], ['kicked', 'group', true], ['kicked', 'supergroup', true], ['left', 'channel', true]] as const) {
    reset(); db.settings.set(U1, { user_id: U1, telegram_chat_id: '6701' }); db.settings.set(U2, { user_id: U2, telegram_chat_id: '6702' });
    const r = await send(member(6701, type, 'member', now)); assert.equal(r.status, 200); assert.equal(db.settings.get(U1)?.telegram_chat_id, linked ? '6701' : null, `${now} ${type}`); assert.equal(db.settings.get(U2)?.telegram_chat_id, '6702', 'another chat was unlinked'); assert.equal(sent().length, 0, 'a block was answered');
  }
});
test('S6. unblocking (member after kicked or left) on an UNLINKED chat sends one welcome-back; on a still-linked chat nothing; a member change that is not an unblock, or in a group, sends nothing', async () => {
  reset(); await send(member(6710, 'private', 'kicked', 'member')); assert.equal(sent().length, 1, 'no welcome-back'); assert.ok(/Welcome back/.test(textOf(sent()[0])) && /not connected/.test(textOf(sent()[0])), textOf(sent()[0]));
  reset(); await send(member(6711, 'private', 'left', 'member')); assert.equal(sent().length, 1);
  reset(); db.settings.set(U1, { user_id: U1, telegram_chat_id: '6712' }); await send(member(6712, 'private', 'kicked', 'member')); assert.equal(sent().length, 0, 'a still-linked chat was told it is not connected'); assert.equal(db.settings.get(U1)?.telegram_chat_id, '6712');
  reset(); await send(member(6713, 'private', 'member', 'member')); await send(member(6713, 'private', 'administrator', 'member')); await send(member(6714, 'group', 'kicked', 'member')); assert.equal(sent().length, 0, 'something that is not an unblock in a private chat was answered');
});
