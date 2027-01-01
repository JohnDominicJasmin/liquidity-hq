/* Q9 (#3581 review, rule written by Dev): THE ALERT SEND PATH STARTS A COOLDOWN ONLY FOR THE CHATS THAT RECEIVED THE MESSAGE.
 * WHAT RUNS: the REAL `tg` and `flushSignals` of app/api/telegram/alert/route.ts, cut out of the source and run together, with the network stood in for at `sendWithRetry` (chat cA is refused, chat cB lands) and the cooldown ledger recorded. Nothing here names a result field of `tg`, so a fix may carry the per-chat outcome however it likes.
 * THE CLAIM: two people share one message (same coin, same rule). Chat A's send fails, chat B's lands. Only B's per-recipient cooldown key is started: A did not receive the alert and must get its next one. Control: both land, both are started; neither lands, none is started.
 * Red on dev today: `startCooldowns(elig, userIds)` runs for EVERY user of the group whenever one chat got the message (`r.sent > 0`).
 * If the route is rewritten so that a function cannot be cut out, the cell stops with CONTROL "re-point". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `CONTROL re-point: not found: ${re}`);
  let i = m!.index + m![0].length - 1, d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
function scopeOf(stubs: Record<string, unknown>) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }),
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

const ROUTE = read('app/api/telegram/alert/route.ts');
/* ROW 354: `tg` is a small gate (no new send past the pass's deadline, the send tracked) in front of the old body, now `tgSend`: both are cut out */
const TG = `${cut(ROUTE, /function tg\([^)]*\): Promise<SendResult> \{/)}\n${cut(ROUTE, /async function tgSend\([^)]*\): Promise<SendResult> \{/)}`;
const FLUSH = cut(ROUTE, /async function flushSignals\([\s\S]*?\): Promise<number> \{/);
const entry = () => ({ coin: 'btc', ruleKey: 'rsi', dir: 'long', title: 'RSI overbought', body: 'BTC RSI is 78', cooldown: { key: 'rsi_ob_btc', ms: 4 * 3_600_000 }, onSent() {} });

async function flush(lands: Record<string, boolean>) {
  const marked: string[] = [];
  let ce: unknown;
  const fn = run<(...a: unknown[]) => Promise<number>>(`${strip(`${TG}\n${FLUSH}`)}\nreturn flushSignals;`, scopeOf({
    sendAllowed: () => true, trackSend: (p: unknown) => p, isFeatureEnabled: async () => true, sendTally: { ok: 0, failed: 0, paused: false, reasons: new Set<string>() }, CHAT_TZ: new Map(), CHAT_LANG: new Map(), TG_LABELS: new Map(),
    localizeTelegram: (t: string) => t, localizeKeyboard: () => undefined, alertTimeIn: () => '', TIME_TOKEN: '\u0000T\u0000', ALERT_AT_RE: /\u0000never\u0000/, healthError: String, isDeadChatReason: () => false,
    getSupabaseAdmin: () => ({ from: () => ({ update: () => ({ in: async () => ({ error: null }) }) }) }), T: { user_settings: 'user_settings' },
    sendWithRetry: async (_token: string, id: string) => (lands[id] ? { ok: true, status: 200, json: async () => ({}) } : { ok: false, status: 500, json: async () => ({ description: 'down' }) }),
    LABELS: { btc: 'BTC' }, isEligibleFor: () => true, passesThreshold: () => true, onCooldown: () => false, markSent: (k: string) => { marked.push(k); }, typeMuteKeyboard: () => ({ inline_keyboard: [] }),
    Date, Promise, Map, Set, console: { error() {}, warn() {}, log() {} },
  }));
  try { await fn('tok', [{ userId: 'uA', chatId: 'cA' }, { userId: 'uB', chatId: 'cB' }], new Map(), new Map(), 'stamp', [entry()]); } catch (e) { ce = e; }
  if (ce instanceof Error && /unexpected dependency/.test(ce.message)) assert.fail(`CONTROL re-point: ${ce.message}`);
  if (ce) throw ce;
  return marked.sort();
}

test('Q9a. CONTROL: both chats receive the alert: both people start their cooldown', async () => {
  assert.deepEqual(await flush({ cA: true, cB: true }), ['rsi_ob_btc:uA', 'rsi_ob_btc:uB']);
});
test('Q9b. CONTROL: neither chat receives it: no cooldown starts', async () => {
  assert.deepEqual(await flush({ cA: false, cB: false }), []);
});
test('Q9. chat A fails, chat B lands: only B starts a cooldown (A did not receive the alert and must get its next one)', async () => {
  const marked = await flush({ cA: false, cB: true });
  assert.deepEqual(marked, ['rsi_ob_btc:uB'], `the cooldown was started for ${marked.join(', ')}: chat A did not receive the alert and lost its next one`);
});
