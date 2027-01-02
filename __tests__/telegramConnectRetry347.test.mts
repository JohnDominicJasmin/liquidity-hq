/* QA (1 Jan): row 347, Telegram sends that fail at connection level (#3783; live 30 and 31 Dec: "fetch failed" with no retry, an alert 5 to 10 minutes late). The route's own source is cut out and RUN over a stand-in Telegram (the same way owedPerChat3648 does).
 *   R1  what is retried: when Node tries both addresses of api.telegram.org and EVERY inner error failed in connect (AggregateError), or one address failed in connect, the send is retried (three attempts) and the chat is owed; a mix with an error after the connection, an empty list, a reset, a timeout stay final (one attempt, in NEITHER list: delivery unknown)
 *   R2  the recorded reason names the cause (its code and each address's code), never an address, a chat id or the token
 *   R3  the cron line carries " why=" with those reasons only when something failed; a healthy line is unchanged
 *   R4  Node waits 2 s for one address before it tries the next (instrumentation.ts), not the default 250 ms
 * Each cell is proven by a planted fault. WHAT IT CANNOT PROVE: that Telegram's real network does what the stand-in does; the lateness of a real alert. */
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
import { isDeadChatReason } from '../lib/telegramDeadChat.ts';
import { formatAlertTally } from '../lib/alertTally.ts';
import { localizeTelegram, localizeKeyboard } from '../lib/telegramI18n.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ALERT = 'app/api/telegram/alert/route.ts';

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
  const tg = build<(token: string, chatId: string | string[], text: string) => Promise<{ sent: number; failed: number; delivered: string[]; notReceived: string[] }>>('tg', ['PRE_SEND_CODES', 'failedBeforeSend', 'sendWithRetry', 'sendErrorReason', 'tgSend'], {
    sendAllowed: () => true, trackSend: (p: unknown) => p, fetch: fakeFetch, isFeatureEnabled: async () => true, sendTally: tally, CHAT_TZ: new Map(), CHAT_LANG: new Map(), TG_LABELS: new Map(), TIME_TOKEN: '__ALERT_TIME__', ALERT_AT_RE: /__ALERT_AT_(\d+)__/g, alertTimeIn: () => '12:00', localizeTelegram, localizeKeyboard,
    tgRetryDelayMs: retryDelay, healthError: (e: unknown) => String(e), isDeadChatReason, noteChatRevoked: (c: string) => revoked.push(c), getSupabaseAdmin: () => ({ from: () => ({ update: () => ({ in: async () => ({ error: null }) }) }) }), T: { user_settings: 'user_settings' },
  });
  return { tg, sentTo, revoked, tally, attempts };
}


const FAIL_KINDS: Array<[string, Answer, number, boolean]> = [   /* [name, what the send throws, attempts that followed, owed] */
  ['both addresses failed in connect', 'agg', 3, true], ['one address failed in connect', 'single', 3, true], ['a bare "fetch failed" with the old pre-send code', 'prefail', 3, true],
  ['one address failed in connect, the other after the connection', 'aggmixed', 1, false], ['an empty list of address errors', 'empty', 1, false], ['a reset after the connection', 'reset', 1, false], ['a timeout', 'timeout', 1, false],
];
test('R1. connection-level failures are retried and owed; anything after the connection stays final, in neither list', async () => {
  for (const [name, kind, attempts, owed] of FAIL_KINDS) {
    const w = world((c) => (c === 'B' ? kind : { status: 200 }), (attempt) => (attempt < 3 ? 0 : null));
    const r = await w.tg('tok', ['A', 'B'], 'Hello');
    assert.equal(w.attempts.B, attempts, `${name}: attempts`); assert.deepEqual(r.delivered, ['A'], `${name}: only A got it`);
    assert.deepEqual(r.notReceived, owed ? ['B'] : [], `${name}: ${owed ? 'B is owed' : 'B is in neither list (delivery unknown)'}`); assert.equal(r.failed, 1, `${name}: counted failed`);
  }
});

test('R2. the reason names the cause and holds no address, chat id or token', async () => {
  const w = world((c) => (c === 'B' ? 'agg' : { status: 200 }), () => null); await w.tg('SECRET-TOKEN', ['A', 'B'], 'Hello');
  assert.deepEqual([...w.tally.reasons], ['TypeError: fetch failed (ETIMEDOUT: ETIMEDOUT, ENETUNREACH)'], 'the reason names the code and each address\'s code');
  for (const [name, kind, text] of [['a single address', 'single', 'TypeError: fetch failed (ETIMEDOUT)'], ['a reset', 'reset', 'TypeError: fetch failed (ECONNRESET)']] as const) {
    const x = world((c) => (c === 'B' ? kind : { status: 200 }), () => null); await x.tg('SECRET-TOKEN', ['A', 'B'], 'Hello'); assert.deepEqual([...x.tally.reasons], [text], name);
  }
  for (const reason of [...w.tally.reasons]) assert.ok(!/SECRET-TOKEN|\bB\b.*chat|api\.telegram\.org|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(reason), `the reason holds a secret or an address: ${reason}`);
});

test('R3. the cron line says why when something failed, and is unchanged when nothing did', () => {
  const run = { fired: ['ema_1h'], queued: 1, eligible: 1, sent: 1, failed: 1, recipients: 2 };
  assert.match(formatAlertTally({ ...run, failReasons: ['TypeError: fetch failed (ETIMEDOUT: ETIMEDOUT, ENETUNREACH)'] }), / why=TypeError: fetch failed \(ETIMEDOUT: ETIMEDOUT, ENETUNREACH\)$/, 'the line names the cause');
  assert.match(formatAlertTally({ ...run, failReasons: ['a', 'b'] }), / why=a; b$/, 'several reasons are joined');
  const quiet = formatAlertTally({ ...run, failed: 0 }); assert.equal(quiet.includes('why='), false, 'a healthy line has no why'); assert.equal(formatAlertTally({ ...run, failed: 0, failReasons: ['x'] }).includes('why='), false, 'no why without a failure');
  assert.equal(formatAlertTally({ ...run, failReasons: [] }).includes('why='), false, 'an empty list adds nothing');
});

test('R4. Node waits 2 s for one address before it tries the next, for every outgoing connection of the process', () => {
  const src = read('instrumentation.ts'); assert.match(src, /const \{ setDefaultAutoSelectFamilyAttemptTimeout \} = await import\('node:net'\);\s*setDefaultAutoSelectFamilyAttemptTimeout\(2_000\);/, 'the attempt timeout is not set to 2 s at start-up');
});
