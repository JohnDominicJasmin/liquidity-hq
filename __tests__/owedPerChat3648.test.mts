/* QA, #3648 row 187 (owed per chat): a signal or headline that reached ONE chat used to be marked done for everyone, so a chat whose send failed never got it. The route's own source is cut out and run (the same way offSiteMessages2734 does): the REAL tg() over a stub fetch, the REAL owed ledger, the REAL hydrate and persist over a fake app_config, and the REAL checkNews with the real ledger.
 *   O1 tg(): notReceived is the chats that SURELY did not get it: Telegram's refusal (a 400), a throw where every attempt failed before the request left (fetch failed with ENOTFOUND); a timeout or an abort is in NEITHER list (it may have been delivered); a dead chat (blocked bot) is never owed; delivered lists the chats that got it
 *   O2 the ledger: owedChats null for none, expired or empty; a chat is dropped on its 6th failed attempt (the first send plus 5 retries); an empty list or a past limit adds nothing; the limit only moves later; a delivery takes the chat off; clearOwedKey removes the signal
 *   O3 the news flow (real checkNews): A delivered and B refused: A gets it once; the next run sends it to B alone; the run after sends nothing. With B timing out (delivery unknown): B is NOT owed, the next run sends nothing. A chat that refuses every time is dropped after 6 failed attempts. Nothing twice: A never gets it again
 *   O4 restart: persisted after run 1, the in-memory ledger cleared, hydrated: run 2 still sends to B alone; the stored row holds only chat ids, keys, times and counts, only non-expired entries; an entry at or past the attempt limit, a non-numeric count or a malformed row is not loaded
 *   O5 wiring: the EMA and structure flows ask the ledger (owedKey names, until = the signal's own age limit, `only` hands the send to the owed chats alone), an aged-out EMA signal clears its entry, flushSignals sends to a recipient only if its chat is in `only`
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as nodeModule from 'node:module';
import { classifyNews, isBreaking } from '../lib/classify.ts';
import { isDeadChatReason } from '../lib/telegramDeadChat.ts';
import { typeMuteKeyboard } from '../lib/alertTypeMute.ts';
import { localizeTelegram, localizeKeyboard, tgKeep } from '../lib/telegramI18n.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ALERT = 'app/api/telegram/alert/route.ts';
const SRC = read(ALERT);

function cut(rel: string, name: string): string {
  const src = read(rel); const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.ES2022, true); let found: string | null = null;
  const visit = (n: import('typescript').Node) => {
    if (found) return;
    if (ts.isFunctionDeclaration(n) && n.name?.text === name) found = n.getText(sf);
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name) found = 'const ' + n.getText(sf);
    else ts.forEachChild(n, visit);
  };
  visit(sf); assert.ok(found, `CONTROL: ${name} was not found in ${rel}`);
  return stripTypeScriptTypes(found!);
}
function build<T>(name: string, deps: string[], env: Record<string, unknown>): T {
  const code = [...deps.map((d) => cut(ALERT, d)), cut(ALERT, name)].join('\n'); const keys = Object.keys(env);
  return new Function(...keys, `${code}\nreturn ${name};`)(...keys.map((k) => env[k])) as T;
}

/* ── the REAL tg() over a stub Telegram ── */
type Answer = { status: number; body?: unknown } | 'timeout' | 'prefail' | 'agg' | 'aggmixed' | 'single' | 'reset' | 'empty';
function world(answer: (chat: string) => Answer, retryDelay: (attempt: number) => number | null = () => null) {
  const sentTo: string[] = []; const revoked: string[] = []; const attempts: Record<string, number> = {}; const tally = { paused: false, ok: 0, failed: 0, reasons: new Set<string>() };
  const fakeFetch = async (_url: string, init: RequestInit) => {
    const chat = String((JSON.parse(String(init.body)) as { chat_id: string }).chat_id); const a = answer(chat); attempts[chat] = (attempts[chat] ?? 0) + 1;
    /* ROW 347: what Node's fetch throws when api.telegram.org has two addresses and none connects (AggregateError holding one error per address), and the single-address and reset shapes */
    const inner = (code: string, syscall: string) => Object.assign(new Error(`${syscall} ${code}`), { code, syscall });
    const failed = (cause: unknown) => { const e = new TypeError('fetch failed'); (e as Error & { cause: unknown }).cause = cause; return e; };
    if (a === 'agg') throw failed(Object.assign(new AggregateError([inner('ETIMEDOUT', 'connect'), inner('ENETUNREACH', 'connect')], ''), { code: 'ETIMEDOUT' }));
    if (a === 'aggmixed') throw failed(Object.assign(new AggregateError([inner('ETIMEDOUT', 'connect'), inner('ECONNRESET', 'read')], ''), { code: 'ETIMEDOUT' }));
    if (a === 'empty') throw failed(Object.assign(new AggregateError([], ''), { code: 'ETIMEDOUT' }));
    if (a === 'single') throw failed(inner('ETIMEDOUT', 'connect'));
    if (a === 'reset') throw failed(inner('ECONNRESET', 'read'));
    if (a === 'timeout') { const e = new Error('The operation was aborted due to timeout'); e.name = 'TimeoutError'; throw e; }
    if (a === 'prefail') { const e = new TypeError('fetch failed'); (e as Error & { cause: unknown }).cause = { code: 'ENOTFOUND' }; throw e; }
    if (a.status >= 200 && a.status < 300) sentTo.push(chat);
    return new Response(JSON.stringify(a.body ?? { ok: a.status < 300 }), { status: a.status });
  };
  const tg = build<(token: string, chatId: string | string[], text: string) => Promise<{ sent: number; failed: number; delivered: string[]; notReceived: string[] }>>('tg', ['PRE_SEND_CODES', 'failedBeforeSend', 'sendWithRetry', 'sendErrorReason', 'tgSend'], {   /* ROW 354: tg is the gate, tgSend the old body */
    sendAllowed: () => true, trackSend: (p: unknown) => p, fetch: fakeFetch, isFeatureEnabled: async () => true, sendTally: tally, CHAT_TZ: new Map(), CHAT_LANG: new Map(), TG_LABELS: new Map(), TIME_TOKEN: '__ALERT_TIME__', ALERT_AT_RE: /__ALERT_AT_(\d+)__/g, alertTimeIn: () => '12:00', localizeTelegram, localizeKeyboard,
    tgRetryDelayMs: retryDelay, healthError: (e: unknown) => String(e), isDeadChatReason, noteChatRevoked: (c: string) => revoked.push(c), getSupabaseAdmin: () => ({ from: () => ({ update: () => ({ in: async () => ({ error: null }) }) }) }), T: { user_settings: 'user_settings' },
  });
  return { tg, sentTo, revoked, tally, attempts };
}

test('O1. tg(): notReceived is the chats that surely did not get it', async () => {
  const w = world((c) => c === 'A' ? { status: 200 } : c === 'B' ? { status: 400, body: { description: 'Bad Request: message is too long' } } : c === 'C' ? 'prefail' : c === 'D' ? 'timeout' : c === 'E' ? { status: 403, body: { description: 'Forbidden: bot was blocked by the user' } } : { status: 500 });
  const r = await w.tg('tok', ['A', 'B', 'C', 'D', 'E', 'F'], 'Hello');
  assert.deepEqual([...r.delivered].sort(), ['A'], 'only A got it'); assert.deepEqual([...r.notReceived].sort(), ['B', 'C', 'F'], 'B (Telegram refused), C (every attempt failed before the request left) and F (a 500) are owed');
  assert.equal(r.notReceived.includes('D'), false, 'a timeout may have been delivered: never owed'); assert.equal(r.delivered.includes('D'), false, 'and not counted delivered'); assert.equal(r.notReceived.includes('E'), false, 'a blocked bot is a dead chat: never owed'); assert.deepEqual(w.revoked, ['E'], 'the dead chat is noted as gone');
  assert.equal(r.sent, 1); assert.equal(r.failed, 5);
});

/* ── the REAL ledger, hydrate and persist ── */
function ledger(db: { row: unknown }, nowRef: { t: number }) {
  const env = { getSupabaseAdmin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.row === undefined ? null : { value: db.row } }) }) }), upsert: async (r: { value: unknown }) => { db.row = r.value; return { error: null }; } }) }), T: { app_config: 'app_config' }, Date: Object.assign(function () { /* never constructed */ }, { now: () => nowRef.t }) };
  const code = ['OWED_MAX_ATTEMPTS', 'owedLedger', 'owedChats', 'addOwed', 'clearOwed', 'clearOwedKey'].map((n) => cut(ALERT, n)).join('\n') + '\nlet owedHydrated = false;\n' + cut(ALERT, 'hydrateOwed') + '\n' + cut(ALERT, 'persistOwed');
  const keys = Object.keys(env);
  return new Function(...keys, `${code}\nreturn { OWED_MAX_ATTEMPTS, owedLedger, owedChats, addOwed, clearOwed, clearOwedKey, hydrateOwed, persistOwed };`)(...keys.map((k) => (env as Record<string, unknown>)[k])) as {
    OWED_MAX_ATTEMPTS: number; owedLedger: Map<string, { chats: Map<string, number>; until: number }>; owedChats: (k: string) => ReadonlySet<string> | null; addOwed: (k: string, c: readonly string[], u: number) => void; clearOwed: (k: string, c: readonly string[]) => void; clearOwedKey: (k: string) => void; hydrateOwed: () => Promise<void>; persistOwed: () => Promise<void>;
  };
}
const T0 = Math.floor(Date.now() / 1000) * 1000;   /* the real clock, so the headline is inside the route's own 10-minute window */

test('O2. the ledger: attempts, limits, delivery, expiry', () => {
  const now = { t: T0 }; const L = ledger({ row: undefined }, now); assert.equal(L.OWED_MAX_ATTEMPTS, 6);
  assert.equal(L.owedChats('k'), null, 'nothing owed'); L.addOwed('k', [], T0 + 1000); assert.equal(L.owedChats('k'), null, 'an empty list adds nothing'); L.addOwed('k', ['B'], T0 - 1); assert.equal(L.owedChats('k'), null, 'a limit in the past adds nothing');
  L.addOwed('k', ['B', 'C'], T0 + 60_000); assert.deepEqual([...L.owedChats('k')!].sort(), ['B', 'C']); L.clearOwed('k', ['B']); assert.deepEqual([...L.owedChats('k')!], ['C'], 'a delivery takes the chat off'); L.clearOwed('k', ['C']); assert.equal(L.owedChats('k'), null, 'the signal is gone when nobody is owed'); assert.equal(L.owedLedger.has('k'), false);
  for (let i = 1; i <= 4; i++) L.addOwed('d', ['X'], T0 + 60_000); assert.deepEqual([...L.owedChats('d')!], ['X'], 'after 4 failed attempts the chat is still owed'); L.addOwed('d', ['X'], T0 + 60_000); assert.deepEqual([...L.owedChats('d')!], ['X'], '5 failed attempts: still owed (the first send plus 4 retries)'); L.addOwed('d', ['X'], T0 + 60_000); assert.equal(L.owedChats('d'), null, 'the 6th failed attempt drops it');
  L.addOwed('m', ['A'], T0 + 60_000); L.addOwed('m', ['A'], T0 + 10_000); assert.equal(L.owedLedger.get('m')!.until, T0 + 60_000, 'the limit only moves later'); L.addOwed('m', ['A'], T0 + 90_000); assert.equal(L.owedLedger.get('m')!.until, T0 + 90_000);
  L.addOwed('e', ['A'], T0 + 1_000); now.t = T0 + 2_000; assert.equal(L.owedChats('e'), null, 'an expired entry is not owed'); L.addOwed('z', ['A'], T0 + 10_000_000); L.clearOwedKey('z'); assert.equal(L.owedChats('z'), null, 'clearOwedKey removes the signal');
});

/* ── the REAL checkNews with the real ledger ── */
function newsWorld(opts: { answers: Array<(chats: string[]) => { delivered: string[]; notReceived: string[] }>; db?: { row: unknown }; now?: { t: number }; ledger?: ReturnType<typeof ledger>; tgImpl?: (token: string, to: string[], ...rest: unknown[]) => Promise<unknown> }) {
  const sentCalls: string[][] = []; const marks = new Set<string>(); const nowSec = Math.floor(T0 / 1000); const db = opts.db ?? { row: undefined }; const L = opts.ledger ?? ledger(db, opts.now ?? { t: T0 }); let call = 0;
  const HEAD = 'Major exchange hack drains $50M as withdrawals halted';
  const fn = build<(token: string, recipients: unknown[], muted: Map<string, Set<string>>, stamp: string) => Promise<string[]>>('checkNews', ['escapeHtml', 'isMutedFor', 'recipientChatIds', 'alertAtToken', 'CD'], {
    tgKeep, classifyNews, isBreaking, onCooldown: (k: string) => marks.has(k), markSent: (k: string) => { marks.add(k); }, owedChats: L.owedChats, addOwed: L.addOwed, clearOwed: L.clearOwed, clearOwedKey: L.clearOwedKey, FINNHUB_KEY: 'k',
    fetch: async (url: string) => url.includes('category=crypto') ? { ok: true, json: async () => [{ id: 777001, headline: HEAD, source: 'Reuters', datetime: nowSec }] } : { ok: false, json: async () => [] },
    tg: opts.tgImpl ? (async (t: string, to: string[], ...rest: unknown[]) => { sentCalls.push([...to]); return opts.tgImpl!(t, to, ...rest); }) : async (_t: string, to: string[]) => { sentCalls.push([...to]); const r = (opts.answers[call++] ?? opts.answers[opts.answers.length - 1])(to); return { sent: r.delivered.length, failed: r.notReceived.length, ...r }; },
  });
  return { run: () => fn('tok', [{ userId: 'u1', chatId: 'A' }, { userId: 'u2', chatId: 'B' }], new Map(), 'Sent 12:00'), sentCalls, L, db, marks };
}
const ok = (chats: string[]) => ({ delivered: chats, notReceived: [] as string[] });
const bFails = (chats: string[]) => ({ delivered: chats.filter((c) => c !== 'B'), notReceived: chats.filter((c) => c === 'B') });
const bUnknown = (chats: string[]) => ({ delivered: chats.filter((c) => c !== 'B'), notReceived: [] as string[] });

test('O3. news: A delivered and B refused: A gets it once, the next run sends B alone, the run after nothing', async () => {
  const w = newsWorld({ answers: [bFails, ok, ok] });
  const r1 = await w.run(); assert.equal(r1.length, 1, 'CONTROL: run 1 sent the headline'); assert.deepEqual(w.sentCalls[0].sort(), ['A', 'B'], 'run 1: both chats');
  await w.run(); assert.deepEqual(w.sentCalls[1], ['B'], 'run 2: B alone (A has it)'); await w.run(); assert.equal(w.sentCalls.length, 2, 'run 3 sends nothing: nobody is owed');
  assert.equal(w.sentCalls.flat().filter((c) => c === 'A').length, 1, 'A received it exactly once');
});

test('O3c. (row 347, case A) two chats get the same alert in one pass: one connects, the other fails in connect on all three attempts; the next pass sends to the second alone, and the first does not get it again', async () => {
  let bUp = false; const w = world((c) => (c === 'B' && !bUp ? 'agg' : { status: 200 }), (attempt) => (attempt < 3 ? 0 : null));
  const n = newsWorld({ answers: [], tgImpl: (token, to) => w.tg(token, to as string[], 'headline') });
  const r1 = await n.run(); assert.equal(r1.length, 1, 'CONTROL: pass 1 sent the headline'); assert.deepEqual([...n.sentCalls[0]].sort(), ['A', 'B'], 'pass 1: both chats');
  assert.equal(w.attempts.B, 3, 'B failed in connect three times (the send was retried, then given up)'); assert.deepEqual(w.sentTo, ['A'], 'only A got it');
  bUp = true; await n.run(); assert.deepEqual(n.sentCalls[1], ['B'], 'pass 2: the chat that did not get it, alone'); assert.deepEqual([...w.sentTo].sort(), ['A', 'B'], 'B got it now');
  await n.run(); assert.equal(n.sentCalls.length, 2, 'pass 3 sends nothing: nobody is owed'); assert.equal(w.sentTo.filter((c) => c === 'A').length, 1, 'A received it exactly once');
});

test('O3d. (row 347, the signal path, PM gap 1) one Buy signal to two chats through the REAL flushSignals over the real tg() and ledger: B fails in connect three times; the next pass inside the age limit sends to B alone, the pass after nothing; past the age limit B gets nothing', async () => {
  const TFMS = 3_600_000, CONFIRMED = T0 - 60_000, UNTIL = CONFIRMED + 3 * TFMS, KEY = 'ema:btc_1h_df:123';
  const recipients = [{ userId: 'u1', chatId: 'A' }, { userId: 'u2', chatId: 'B' }];
  const pass = async (clocks: number[]) => {
    const now = { t: T0 }; const L = ledger({ row: undefined }, now); let bUp = false; let seen: number | null = null;
    const w = world((c) => (c === 'B' && !bUp ? 'agg' : { status: 200 }), (attempt) => (attempt < 3 ? 0 : null));
    const flush = build<(token: string, recipients: unknown[], muted: Map<string, Set<string>>, thr: Map<string, unknown>, stamp: string, queue: unknown[]) => Promise<number>>('flushSignals', ['isEligibleFor', 'isMutedFor', 'entryMuteKeys', 'passesThreshold', 'DEFAULT_THRESHOLDS', 'LABELS'], {
      COIN_LABELS: { btc: 'BTC' }, structureTfForRuleKey: () => null, isStructureEnabled: () => true, onCooldown: () => false, markSent: () => undefined, typeMuteKeyboard,
      tg: (token: string, chat: string | string[], text: string) => w.tg(token, chat, text), clearOwed: L.clearOwed, addOwed: L.addOwed });
    /* the caller's lines (checkEma): seen and still owed -> only the owed chats; seen and nobody owed -> nothing; older than 3 candles -> seen, entry forgotten, nothing sent */
    const run = async (clock: number): Promise<{ queued: number }> => {
      now.t = clock; const owedTo = seen === 123 ? L.owedChats(KEY) : null;
      if (seen === 123 && !owedTo) return { queued: 0 };
      if (clock - CONFIRMED > 3 * TFMS) { seen = 123; L.clearOwedKey(KEY); return { queued: 0 }; }
      const entry = { coin: 'btc', title: 'BUY Signal (1h)', body: 'BUY BTC', name: 'BTC BUY signal (1h)', dir: 'long' as const, ruleKey: 'ema_signal', antiChopMode: false, onSent: () => { seen = 123; }, owed: { key: KEY, until: UNTIL, ...(owedTo ? { only: owedTo } : {}) } };
      await flush('tok', recipients, new Map(), new Map(), 'Sent 12:00', [entry]); return { queued: 1 };
    };
    const out: Array<{ queued: number; sentTo: string[]; attemptsB: number }> = [];
    for (const [i, clock] of clocks.entries()) { if (i === 1) bUp = true; const before = w.sentTo.length; const r = await run(clock); out.push({ queued: r.queued, sentTo: w.sentTo.slice(before), attemptsB: w.attempts.B ?? 0 }); }
    return { out, L, w };
  };
  const a = await pass([T0, T0 + 120_000, T0 + 240_000]);
  assert.deepEqual(a.out[0].sentTo, ['A'], 'pass 1: A got it'); assert.equal(a.out[0].attemptsB, 3, 'pass 1: B failed in connect three times'); assert.deepEqual([...(a.L.owedChats(KEY) ?? [])], [], 'CONTROL: after pass 3 nobody is owed');
  assert.deepEqual(a.out[1].sentTo, ['B'], 'pass 2, inside the age limit: B alone, A not again'); assert.equal(a.out[1].queued, 1);
  assert.equal(a.out[2].queued, 0, 'pass 3: nothing is queued'); assert.deepEqual(a.out[2].sentTo, [], 'pass 3: nothing is sent'); assert.equal(a.w.sentTo.filter((c) => c === 'A').length, 1, 'A received it exactly once');
  const late = await pass([T0, T0 + 3.5 * TFMS]); assert.deepEqual(late.out[0].sentTo, ['A'], 'CONTROL: pass 1 as before'); assert.deepEqual(late.out[1].sentTo, [], 'past the signal\'s age limit B gets nothing: a late Buy is worse than none'); assert.equal(late.out[1].queued, 0); assert.equal(late.L.owedChats(KEY), null, 'and nothing stays owed');
});

test('O3b. news: a timeout is not owed; a chat that refuses every time is dropped after 6 failed attempts; nothing twice', async () => {
  const w = newsWorld({ answers: [bUnknown, ok] }); await w.run(); assert.deepEqual(w.sentCalls[0].sort(), ['A', 'B']); await w.run(); await w.run(); assert.equal(w.sentCalls.length, 1, 'B timed out (delivery unknown): NOT owed, the next runs send nothing');
  const x = newsWorld({ answers: [bFails] }); for (let i = 0; i < 9; i++) await x.run(); assert.equal(x.sentCalls.length, 6, 'the first send plus 5 owed retries, then it stops'); assert.deepEqual(x.sentCalls.slice(1).map((c) => c.join()), ['B', 'B', 'B', 'B', 'B'], 'each retry goes to B alone'); assert.equal(x.sentCalls.flat().filter((c) => c === 'A').length, 1, 'A received it once');
});

test('O4. restart: the ledger is stored, cleared in memory, hydrated, and run 2 still sends to B alone; the stored row holds only what it must; bad rows are not loaded', async () => {
  const db: { row: unknown } = { row: undefined }; const now = { t: T0 }; const w1 = newsWorld({ answers: [bFails], db, now }); await w1.run(); await w1.L.persistOwed();
  const row = db.row as Record<string, { chats: Record<string, number>; until: number }>; const keys = Object.keys(row); assert.deepEqual(keys, ['news:777001'], 'one signal key'); assert.deepEqual(Object.keys(row[keys[0]]).sort(), ['chats', 'until'], 'chats and a time only'); assert.deepEqual(row[keys[0]].chats, { B: 1 }, 'a chat id and its failed-attempt count'); assert.ok(row[keys[0]].until > T0, 'the limit');
  const L2 = ledger(db, now); await L2.hydrateOwed(); assert.deepEqual([...L2.owedChats('news:777001')!], ['B'], 'after a restart B is still owed'); const w2 = newsWorld({ answers: [ok], db, now, ledger: L2 }); w2.marks.add('news_777001'); await w2.run(); assert.deepEqual(w2.sentCalls[0], ['B'], 'run 2 sends to B alone');
  const L3 = ledger({ row: { good: { chats: { B: 2 }, until: T0 + 60_000 }, expired: { chats: { B: 1 }, until: T0 - 1 }, tooMany: { chats: { B: 6 }, until: T0 + 60_000 }, nan: { chats: { B: 'x' }, until: T0 + 60_000 }, arr: { chats: ['B'], until: T0 + 60_000 }, noUntil: { chats: { B: 1 } } } }, now); await L3.hydrateOwed();
  assert.deepEqual([...L3.owedLedger.keys()], ['good'], 'only the good entry is loaded'); assert.equal(L3.owedLedger.get('good')!.chats.get('B'), 2, 'with its count');
  const L4 = ledger({ row: undefined }, now); L4.addOwed('live', ['B'], T0 + 60_000); L4.addOwed('old', ['B'], T0 + 1_000); now.t = T0 + 5_000; const db4: { row: unknown } = { row: undefined }; const L5 = ledger(db4, now); L5.addOwed('live2', ['B'], T0 + 60_000); L5.owedLedger.set('old2', { chats: new Map([['B', 1]]), until: T0 + 1_000 }); await L5.persistOwed(); assert.deepEqual(Object.keys(db4.row as object), ['live2'], 'only non-expired entries are written');
  now.t = T0;
});

test('O5. wiring: EMA and structure ask the ledger with the signal\'s own age limit, an aged-out EMA signal clears its entry, flushSignals honours `only`', () => {
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  assert.match(code, /const owedKey = `ema:\$\{dedupKey\}:\$\{latest\.timestamp\}`;/); assert.match(code, /const owedTo = emaSignalLastTs\.get\(dedupKey\) === latest\.timestamp \? owedChats\(owedKey\) : null;/); assert.match(code, /if \(emaSignalLastTs\.get\(dedupKey\) === latest\.timestamp && !owedTo\) continue;/, 'a seen EMA signal is skipped unless a chat is owed it');
  assert.match(code, /owed: \{ key: owedKey, until: confirmedAt \+ 3 \* \(TF_MS\[tf\] \?\? 0\), \.\.\.\(owedTo \? \{ only: owedTo \} : \{\}\) \}/, 'the EMA limit is the confirmation candle plus 3 candles'); assert.match(code, /emaSignalLastTs\.set\(dedupKey, latest\.timestamp\); clearOwedKey\(owedKey\); continue;/, 'an aged-out EMA signal clears its entry');
  assert.match(code, /const owedKey = `structure:\$\{dedupKey\}:\$\{latest\.timestamp\}`;/); assert.match(code, /if \(structureLastTs\.get\(dedupKey\) === latest\.timestamp && !owedTo\) return;/); assert.match(code, /owed: \{ key: owedKey, until: latest\.timestamp \+ barMs \* \(STRUCTURE_MAX_AGE_BARS \+ 2\), \.\.\.\(owedTo \? \{ only: owedTo \} : \{\}\) \}/, 'the structure limit is the break plus its age limit');
  assert.match(code, /&& \(!e\.owed\?\.only \|\| e\.owed\.only\.has\(r\.chatId\)\)\);/, 'flushSignals sends an owed signal to the owed chats alone'); assert.match(code, /for \(const e of elig\) if \(e\.owed\) \{ clearOwed\(e\.owed\.key, t\.delivered \?\? \[\]\); addOwed\(e\.owed\.key, t\.notReceived \?\? \[\], e\.owed\.until\); \}/, 'after each send: delivered chats leave, refused chats are owed until the limit');
  assert.match(code, /await hydrateOwed\(\);/); assert.match(code, /await persistOwed\(\);/, 'the ledger is read at the start of a run and written after the seen marks');
});
