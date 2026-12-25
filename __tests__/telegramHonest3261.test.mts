/* QA: PR #3261 (Telegram alert honesty). The real route functions are CUT out of app/api/telegram/alert/route.ts and run against a small stand-in world (same method as offSiteMessages2734): the source of the rule is what runs.
 *   F1-F4  checkFearGreed: each recipient's own level (Settings), one message per shared level, a per-chat cooldown, the value's own date, neutral wording     F5 defaults and the thresholds read
 *   S1-S2  Sentiment Extremes fires only at the heavy bands (+0.05% / -0.03%, a 65% share), funding says per 8 h        W1 whale and news carry the event time; a trade with no time never leaks a raw token
 *   L1     the old literals are gone from the route source and the new fragments are registered     C1 the connected message     G1 the Settings copy     M1 the held migration 20261214zu
 * The squeeze / daily summary / whale / news bodies themselves are pinned in offSiteMessages2734 (re-anchored for this PR).
 * WHAT THIS CANNOT PROVE: a real Telegram send or the cron loop; the ko / zh / ru / ar / vi / pt-BR / tr / es / id drafts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as nodeModule from 'node:module';
import { readFng } from '../lib/fng.ts';
import { TG_PHRASES } from '../lib/telegramPhrases.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const ALERT = 'app/api/telegram/alert/route.ts';
function cut(rel: string, name: string): string {
  const src = read(rel); const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.ES2022, true); let found: string | null = null;
  const visit = (n: import('typescript').Node) => { if (found) return; if (ts.isFunctionDeclaration(n) && n.name?.text === name) found = n.getText(sf); else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name) found = 'const ' + n.getText(sf); else ts.forEachChild(n, visit); };
  visit(sf); assert.ok(found, `CONTROL: ${name} was not found in ${rel}`); return stripTypeScriptTypes(found!);
}
function build<T>(rel: string, name: string, deps: string[], env: Record<string, unknown>): T {
  const code = [...deps.map((d) => cut(rel, d)), cut(rel, name)].join('\n'); const keys = Object.keys(env);
  return new Function(...keys, `${code}\nreturn ${name};`)(...keys.map((k) => env[k])) as T;
}
const STAMP = 'Sent 12:00';
type Rec = { userId: string; chatId: string };
type Th = { fngFear: number; fngGreed: number };

/* ── Fear & Greed ── */
async function fng(val: number, opts: { recipients: Rec[]; th?: Record<string, Partial<Th>>; muted?: Record<string, string[]>; cool?: Set<string>; ts?: string | null; cls?: string | null; fail?: Set<string> }) {
  const sent: Array<{ to: unknown; text: string }> = []; const cool = opts.cool ?? new Set<string>();
  const body = { data: [{ value: String(val), value_classification: opts.cls === undefined ? 'Fear' : opts.cls, ...(opts.ts === null ? {} : { timestamp: opts.ts ?? '1781136000' }) }] };
  const DEFAULT_THRESHOLDS = cut(ALERT, 'DEFAULT_THRESHOLDS');
  const fn = build<(token: string, rec: Rec[], muted: Map<string, Set<string>>, stamp: string, th: Map<string, Th>) => Promise<string[]>>(ALERT, 'checkFearGreed', ['isMutedFor', 'DEFAULT_THRESHOLDS', 'CD'], {
    readFng, fetch: async () => ({ ok: true, json: async () => body }), onCooldown: (k: string) => cool.has(k), markSent: (k: string) => { cool.add(k); },
    tg: async (_t: string, to: unknown, text: string) => { sent.push({ to, text }); return { sent: opts.fail?.has(String(to)) ? 0 : 1 }; }, FNGData: undefined,
  });
  void DEFAULT_THRESHOLDS;
  const th = new Map(Object.entries(opts.th ?? {}).map(([u, v]) => [u, { fngFear: 15, fngGreed: 85, ...v }] as const));
  const muted = new Map(Object.entries(opts.muted ?? {}).map(([u, k]) => [u, new Set(k)] as const));
  const fired = await fn('tok', opts.recipients, muted, STAMP, th as Map<string, Th>);
  return { sent, fired, cool };
}
const A: Rec = { userId: 'a', chatId: '101' }, B: Rec = { userId: 'b', chatId: '102' }, C: Rec = { userId: 'c', chatId: '103' };

test('F1. each account\'s own fear level drives its alert: level 25 and a value of 22 alerts, level 15 does not, a muted account gets none; the message says "Your alert: at or below N" and the value\'s own date', async () => {
  const r = await fng(22, { recipients: [A, B, C], th: { a: { fngFear: 25 }, b: { fngFear: 15 }, c: { fngFear: 25 } }, muted: { c: ['fear_greed'] } });
  /* RE-ANCHORED for #3581 (Q9): one tg() call per chat, so `to` is the chat id itself; the rule (own level, muted gets none, wording, date) is unchanged. */
  assert.equal(r.sent.length, 1, JSON.stringify(r.sent)); assert.deepEqual(r.sent[0].to, '101');
  const t = r.sent[0].text;
  assert.ok(t.includes('Fear &amp; Greed: 22') && t.includes('Classification: <b>Fear</b>') && t.includes('Your alert: at or below 25\n') && t.includes('Value of: 2026-06-11 (UTC)\n'), t);
  assert.ok(/pessimism, not as a timing signal/.test(t) && !/peak pessimism|euphoria|Extreme Fear|Extreme Greed/.test(t), 'the wording names a peak or an extreme again: ' + t);
  assert.deepEqual(r.fired, ['Fear & Greed fear (22)']);
});

test('F2. at a value of 14 both levels alert, each in its own message to its own chat, once; a repeat run sends nothing (per-chat cooldown)', async () => {
  const cool = new Set<string>(); const th = { a: { fngFear: 25 }, b: { fngFear: 15 } };
  const first = await fng(14, { recipients: [A, B], th, cool }); assert.equal(first.sent.length, 2); assert.deepEqual(first.sent.map((s) => s.to), ['101', '102']);
  assert.ok(first.sent[0].text.includes('Your alert: at or below 25') && first.sent[1].text.includes('Your alert: at or below 15'));
  assert.deepEqual([...cool].sort(), ['fng_fear_101', 'fng_fear_102'], 'the cooldown is per chat');
  const again = await fng(14, { recipients: [A, B], th, cool }); assert.equal(again.sent.length, 0, 'a second run must not send again');
});

test('F3. one person\'s level cannot burn another\'s alert: A fires at 22 (level 25), then B (level 25 too but a different chat) is not on cooldown; two accounts sharing a level each get the same message separately', async () => {
  const cool = new Set<string>(['fng_fear_101']);
  const r = await fng(22, { recipients: [A, B], th: { a: { fngFear: 25 }, b: { fngFear: 25 } }, cool });
  assert.equal(r.sent.length, 1); assert.deepEqual(r.sent[0].to, '102', 'A is on cooldown, B still gets its alert');
  /* two accounts at the same level now get the SAME text in two messages (one per chat, so each chat is marked only when its own send worked) */
  const shared = await fng(22, { recipients: [A, B], th: { a: { fngFear: 25 }, b: { fngFear: 25 } } }); assert.deepEqual(shared.sent.map((s) => s.to), ['101', '102'], 'recipients who share a level each get their own message'); assert.equal(shared.sent[0].text, shared.sent[1].text);
});

test('F6. (#3581 Q9) a chat is on cooldown only when its own send reached it: a failed chat is not marked and is sent again on the next run; the chat that received it is marked and not sent again', async () => {
  const cool = new Set<string>(); const th = { a: { fngFear: 25 }, b: { fngFear: 25 } };
  const first = await fng(22, { recipients: [A, B], th, cool, fail: new Set(['101']) });
  assert.deepEqual(first.sent.map((s) => s.to), ['101', '102'], 'both were tried'); assert.deepEqual([...cool], ['fng_fear_102'], 'only the chat that received it is marked');
  const second = await fng(22, { recipients: [A, B], th, cool }); assert.deepEqual(second.sent.map((s) => s.to), ['101'], 'the failed chat is tried again, the reached one is not');
  assert.deepEqual([...cool].sort(), ['fng_fear_101', 'fng_fear_102']);
  const none = await fng(22, { recipients: [A], th, cool: new Set<string>(), fail: new Set(['101']) }); assert.deepEqual([...none.cool], [], 'a send that reached nobody marks nothing');
});

test('F4. greed is the mirror (default 85, "at or above"), the default levels are 15 and 85, and the optional lines are left out when the source sent no date or no wording', async () => {
  const g = await fng(90, { recipients: [A], cls: 'Extreme Greed' }); assert.equal(g.sent.length, 1);
  assert.ok(g.sent[0].text.includes('Your alert: at or above 85') && g.sent[0].text.includes('Classification: <b>Extreme Greed</b>') && /optimism, not as a timing signal/.test(g.sent[0].text) && !/euphoria/.test(g.sent[0].text), g.sent[0].text);
  assert.equal((await fng(80, { recipients: [A] })).sent.length, 0, '80 is below the default 85'); assert.equal((await fng(80, { recipients: [A], th: { a: { fngGreed: 75 } } })).sent.length, 1, 'a level of 75 alerts at 80');
  assert.equal((await fng(16, { recipients: [A] })).sent.length, 0, '16 is above the default 15'); assert.equal((await fng(15, { recipients: [A] })).sent.length, 1, '15 is at the default level');
  const bare = await fng(10, { recipients: [A], ts: null, cls: null }); assert.ok(!bare.sent[0].text.includes('Value of:') && !bare.sent[0].text.includes('Classification:'), bare.sent[0].text);
});

test('F5. the stored defaults are 15 and 85 and the thresholds read carries the two columns, falling back when a value is not a number', () => {
  const r = strip(read(ALERT));
  assert.ok(r.includes('antiChopEnabled: false, fngFear: 15, fngGreed: 85 }'), 'the default levels changed'); assert.ok(r.includes('anti_chop_enabled, fng_fear, fng_greed'), 'the thresholds read does not select the two columns');
  assert.ok(r.includes("fngFear: typeof row.fng_fear === 'number' ? row.fng_fear : DEFAULT_THRESHOLDS.fngFear") && r.includes("fngGreed: typeof row.fng_greed === 'number' ? row.fng_greed : DEFAULT_THRESHOLDS.fngGreed"), 'a non-number must fall back to the default');
  assert.ok(r.includes('checkFearGreed(token, recipients, mutedByUser, stamp, thresholdsByUser)'), 'the check is not handed the users\' thresholds');
});

/* ── Sentiment Extremes ── */
async function sentiment(fngVal: number, fr: number, long: number) {
  const sent: string[] = [];
  const fn = build<(token: string, rec: Rec[], muted: Map<string, Set<string>>, stamp: string, frMap: Record<string, number | null>, skip: unknown) => Promise<string[]>>(ALERT, 'checkSentimentExtremes', ['isMutedFor', 'recipientChatIds', 'noteSkip', 'CD'], {
    readFng, fundingBandOf: (r: number) => { const p = r * 100; return p >= 0.05 ? 'heavyPos' : p >= 0.02 ? 'mildPos' : p <= -0.03 ? 'heavyNeg' : p < -0.005 ? 'mildNeg' : 'neutral'; }, SHARE_EDGES: { mild: 0.58, heavy: 0.65 }, onCooldown: () => false, markSent: () => {},
    fetch: async () => ({ ok: true, json: async () => ({ data: [{ value: String(fngVal), value_classification: 'x' }] }) }),
    exchangeFetch: async () => ({ ok: true, json: async () => [{ longAccount: String(long) }] }), tg: async (_t: string, _to: unknown, text: string) => { sent.push(text); return { sent: 1 }; },
  });
  const fired = await fn('tok', [{ userId: 'u', chatId: '1' }], new Map(), STAMP, { btc: fr }, {}); return { sent, fired };
}
test('S1. Sentiment Extremes fires only at the HEAVY bands: F&G 80 + funding +0.04% + 62% long is not an alert; +0.05% and 65% is, and the funding line says per 8 h', async () => {
  assert.equal((await sentiment(80, 0.0004, 0.62)).sent.length, 0, 'the old +0.04% and 60% still fire it');
  assert.equal((await sentiment(80, 0.0005, 0.64)).sent.length, 0, 'a 64% share is not heavy'); assert.equal((await sentiment(80, 0.0004, 0.70)).sent.length, 0, '+0.04% is not heavy');
  const hit = await sentiment(80, 0.0005, 0.65); assert.equal(hit.sent.length, 1); assert.ok(hit.sent[0].includes('BTC funding: <b>+0.0500%</b> per 8 h - longs paying shorts'), hit.sent[0]);
});
test('S2. the bullish side mirrors it: F&G 20 + funding -0.03% + a 65% short share fires, "per 8 h"; -0.02% or a 60% short share does not', async () => {
  assert.equal((await sentiment(20, -0.0002, 0.30)).sent.length, 0, '-0.02% is not heavy'); assert.equal((await sentiment(20, -0.0003, 0.40)).sent.length, 0, 'a 60% short share is not heavy');
  const hit = await sentiment(20, -0.0003, 0.35); assert.equal(hit.sent.length, 1); assert.ok(hit.sent[0].includes('BTC FR: <b>-0.0300%</b> per 8 h - Shorts paying'), hit.sent[0]);
});

/* ── event times ── */
test('W1. whale and news alerts carry the event time as the recipient-zone token; a trade with NO time must not put a raw token or "NaN" into the message', () => {
  const r = strip(read(ALERT));
  assert.equal((r.match(/Time: \$\{alertAtToken\(/g) ?? []).length, 4, 'both whale venues (buy and sell) must carry the trade time'); assert.ok(r.includes('Published: ${alertAtToken(item.datetime * 1000)}'), 'the news alert has no Published line');
  assert.ok(r.includes('Number.isFinite(item.datetime) && item.datetime > 0 ?'), 'the Published line is not guarded against a missing time');
  /* A whale trade whose time were missing would print "Time: __ALERT_AT_NaN__", which the recipient-zone replacement (digits only) never matches. It cannot reach the chat on Bybit: the trade list is filtered by `Number(t.time) >= since`, which is false for a missing time. Pinned so the filter stays. (Binance aggTrades always carry T and are requested from startTime.) */
  assert.ok(r.includes('.filter(t => Number(t.time) >= since)'), 'the Bybit trades are no longer filtered by their own time: a trade with no time would print a raw __ALERT_AT_NaN__ token');
  assert.ok(r.includes('startTime=${since}'), 'the Binance trades are no longer requested from the window start');
});

test('L1. the old literals are gone from the route and the new fragments are registered with their English defaults', () => {
  const r = strip(read(ALERT));
  for (const old of [/Whale (BUY|SELL) Detected/, /Rapid (Pump|Dump)/, /DISTRIBUTION DETECTED/, /Distribution Detected/, /sellers dominating/, /buyers absorbing the dip/, /Overbought zone on/, /Oversold zone on/, /peak pessimism/, /euphoria/]) assert.doesNotMatch(r, old, String(old));
  for (const now of ['Large ${side} trade', 'Large BUY trade', 'Large SELL trade', 'Rapid ${pct > 0 ? \'Rise\' : \'Fall\'}', 'POSSIBLE DISTRIBUTION', 'Possible distribution - Score', 'Net taker volume: <b>selling</b> over the same hour', 'Net taker volume: <b>buying</b> over the same hour', 'Reached your overbought level', 'Reached your oversold level', 'Taker buys (2 h)', 'Volume: ${ex.volRatio.toFixed(1)}x average']) assert.ok(r.includes(now), `the route does not say "${now}"`);
  const phrases = new Set(TG_PHRASES.map(([k]) => k as string)); for (const k of ['TG_PER_8H', 'TG_L_TIME', 'TG_L_PUBLISHED', 'TG_L_VALUE_OF', 'TG_L_ALERT_LOW', 'TG_L_ALERT_HIGH', 'TG_FNG_TITLE', 'TG_FNG_FEAR_LINE2', 'TG_FNG_GREED_LINE2', 'TG_WHALE_BUY_TRADE', 'TG_WHALE_SELL_TRADE', 'TG_CVD_NET_SELL_LINE', 'TG_CVD_NET_BUY_LINE', 'TG_DIST_POSSIBLE', 'TG_DIST_POSSIBLE_TITLE', 'TG_RAPID_RISE', 'TG_RAPID_FALL', 'TG_RSI_OB_LINE2', 'TG_RSI_OS_LINE2', 'TG_L_TAKER_2H', 'TG_DS_TAKER_BUYS', 'TG_DS_X_AVG_VOLUME', 'TG_TEST_WORKING2']) { assert.ok(phrases.has(k), `${k} is not in TG_PHRASES: the localizer would leave it English`); assert.ok(EN[k], `${k} has no English default`); }
  assert.equal(EN.TG_PER_8H.trim(), 'per 8 h');
});

test('C1. the "LiquidityHQ connected!" message is stamped in the reader\'s own zone (UTC, said so, when none is saved) and no longer lists alerts that do not exist', () => {
  const t = strip(read('app/api/telegram/test/route.ts'));
  assert.ok(t.includes(".select('telegram_chat_id, language, timezone')") && t.includes('timeZoneName: \'short\''), 'the zone is not read or named'); assert.ok(t.includes('What reaches you depends on the switches on your Alerts page.'), 'the connected text changed');
  assert.ok(t.includes("replace(/ UTC$/, '')") && /UTC`/.test(t), 'a missing or bad zone must say UTC once, not twice');
  for (const stale of ['Funding rate extremes', 'Whale trades, open interest spikes', 'Price level alerts, and a daily summary']) assert.ok(!t.includes(stale), `the stale list is back: ${stale}`);
  assert.ok(!/<i>⏰ \$\{now\} UTC<\/i>/.test(t), 'the stamp still appends a fixed UTC');
});

test('G1. the Settings copy: the push line, the note on which thresholds apply where, and the funding trigger label that says it is for Arena page alerts', () => {
  const s = strip(read('app/(main)/settings/page.tsx')); for (const k of ['SETTINGS_NOTIF_DESC2', 'SETTINGS_NOTIF_NOTE2']) assert.ok(s.includes(`t('${k}')`), `${k} is not printed`);
  assert.equal((s.match(/SETTINGS_FIELD_FUNDING_TRIGGER3/g) ?? []).length, 2, 'the funding label and its aria-label must both use the new key'); assert.ok(!/SETTINGS_FIELD_FUNDING_TRIGGER2'|SETTINGS_NOTIF_DESC'|SETTINGS_NOTIF_NOTE'/.test(s), 'an old Settings key is printed again');
  assert.ok(/signal alerts reach you even when the tab is closed/i.test(EN.SETTINGS_NOTIF_DESC2), EN.SETTINGS_NOTIF_DESC2);
  assert.ok(/RSI and Squeeze\/Flush thresholds apply to push and Telegram/.test(EN.SETTINGS_NOTIF_NOTE2) && /Fear & Greed levels apply to Telegram and to alerts shown on the Arena page/.test(EN.SETTINGS_NOTIF_NOTE2) && /funding trigger applies only to alerts shown while the Arena page is open/.test(EN.SETTINGS_NOTIF_NOTE2), EN.SETTINGS_NOTIF_NOTE2);
  assert.equal(EN.SETTINGS_FIELD_FUNDING_TRIGGER3, 'Funding rate trigger (Arena page alerts)');
});

test('M1. the held migration 20261214zu: 23 bot fragments in ten locales (en, ko, zh, ru, ar, vi, pt-BR, tr, es, id) and 3 Settings sentences in five, both blocks, the English row equal to the default', () => {
  const sql = read('supabase/migrations/20261214zu_labels_telegram_honest.sql'); assert.match(sql, /NOT YET APPLIED/);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p, 'PROD and DEV blocks');
  const TG = ['TG_PER_8H', 'TG_DS_TAKER_BUYS', 'TG_DS_X_AVG_VOLUME', 'TG_L_TAKER_2H', 'TG_L_TIME', 'TG_L_PUBLISHED', 'TG_L_VALUE_OF', 'TG_L_ALERT_LOW', 'TG_L_ALERT_HIGH', 'TG_FNG_TITLE', 'TG_FNG_FEAR_LINE2', 'TG_FNG_GREED_LINE2', 'TG_WHALE_BUY_TRADE', 'TG_WHALE_SELL_TRADE', 'TG_CVD_NET_SELL_LINE', 'TG_CVD_NET_BUY_LINE', 'TG_DIST_POSSIBLE', 'TG_DIST_POSSIBLE_TITLE', 'TG_RAPID_RISE', 'TG_RAPID_FALL', 'TG_RSI_OB_LINE2', 'TG_RSI_OS_LINE2', 'TG_TEST_WORKING2'];
  const SET = ['SETTINGS_NOTIF_DESC2', 'SETTINGS_NOTIF_NOTE2', 'SETTINGS_FIELD_FUNDING_TRIGGER3']; assert.equal(TG.length, 23);
  for (const [name, block] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
    const rowOf = (key: string, loc: string) => { const head = `('${key}','${loc}',`; const i = block.indexOf(head); if (i < 0) return undefined; let j = i + head.length; if (block[j] === 'E') j++; j++; const from = j; for (; j < block.length; j++) { if (block[j] === "'" && block[j + 1] === "'") { j++; continue; } if (block[j] === "'" && block[j + 1] === ')') break; } return block.slice(from, j).replace(/''/g, "'"); };
    for (const k of TG) for (const loc of ['en', 'ko', 'zh', 'ru', 'ar', 'vi', 'pt-BR', 'tr', 'es', 'id']) assert.ok(rowOf(k, loc), `${name} ${k} ${loc}: no row`);
    for (const k of SET) for (const loc of ['en', 'ko', 'zh', 'ru', 'ar']) assert.ok(rowOf(k, loc), `${name} ${k} ${loc}: no row`);
    for (const k of [...TG, ...SET]) { assert.equal(rowOf(k, 'en'), EN[k], `${name} ${k}: the English row is not the default`); const ph = (s: string) => (s.match(/[{]\w+[}]/g) ?? []).sort().join(','); for (const loc of ['ko', 'zh', 'ru', 'ar']) assert.equal(ph(rowOf(k, loc)!), ph(EN[k]), `${name} ${k} ${loc}: a {placeholder} was lost or changed`); }
  }
  for (const k of [...TG, ...SET]) assert.ok(read('lib/labelKeys.ts').includes(k), `${k} is not registered`);
});
