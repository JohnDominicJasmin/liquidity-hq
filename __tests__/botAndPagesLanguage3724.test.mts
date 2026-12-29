/* QA: #3724 "the bot names the Connect Telegram button in your language, and four more English leftovers" (PM's list, items 1 to 5). The unit asserts of the PR's "How to test" (1 to 5); no browser, no database.
 *   L1  the five bot texts (TG_BOT_NOT_LINKED, TG_WH_WELCOME_BODY, TG_WH_DISCONNECTED, TG_WH_LINK_EXPIRED, TG_WH_UNBLOCKED) in ko, zh and ru each contain that language's ALERTS_CONNECT_TELEGRAM_TITLE, read from the same rows (every label migration, later files win: what the database will hold once the new file is applied); a later change of the button text fails this until the bot follows
 *   L2  the migration is what its header says: 28 rows (7 keys x en, ko, ru, zh), PROD and DEV block hold the same rows, each value's md5 is the header's, the same {placeholders} in every language, the en rows of the four bot messages are unchanged (equal to the shipped defaults), every key registered
 *   L3  the welcome line: localizeTelegram of the REAL welcome text (cut from the webhook route) gives the ko / zh / ru line for the title and leaves the rest; English is byte-identical; a language with no row (vi) keeps the English
 *   L4  a sign-in error the app does not know: friendlyAuthError(x, t) === t('AUTH_ERR_UNKNOWN') (t called once, with that key); without t the English line; scrubAuthMessage takes out the address, the link, the token and the number; in the browser only the scrubbed text goes to monitoring, once, as "auth error not mapped: ..."; on the server nothing is sent
 *   L5  the Settings loading screen uses COMMON_LOADING, not a hard-coded "Loading…"
 * (The tab-title cells are in tabTitles2827; the known sign-in messages in localizedStrings2738 A1.)
 * NOT PROVEN HERE: that the rows are applied, how ko / zh / ru read, the real Telegram delivery, Sentry's own handling. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { register } from 'node:module';
import { localizeTelegram } from '../lib/telegramI18n.ts';
import { friendlyAuthError, scrubAuthMessage } from '../lib/authErrors.ts';

const sentry: string[] = [];
(globalThis as unknown as { __qaSentry: string[] }).__qaSentry = sentry;
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureMessage(m,o){globalThis.__qaSentry.push(JSON.stringify([m,o]))};export function captureException(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const DIR = new URL('../supabase/migrations/', import.meta.url);
const ROW = /\(\s*'([A-Z0-9_]+)'\s*,\s*'(en|ko|ru|zh|ar)'\s*,\s*(?:E)?'((?:[^']|'')*)'\s*\)/g;
const NEW = '20261229b_labels_bot_button_and_page_titles.sql';
/** every label migration in file order, a later row for the same key and language wins: the table once the new file is applied */
const table = new Map<string, string>();
for (const f of readdirSync(DIR).filter((x) => /labels.*\.sql$/i.test(x)).sort()) for (const m of read(`supabase/migrations/${f}`).matchAll(ROW)) table.set(`${m[1]}|${m[2]}`, m[3].replace(/''/g, "'"));
const val = (k: string, l: string) => table.get(`${k}|${l}`);
const newSql = read(`supabase/migrations/${NEW}`);
const newRows = [...newSql.matchAll(ROW)].map((m) => ({ key: m[1], loc: m[2], v: m[3].replace(/''/g, "'") }));

/* ── L1 ── */
/* THE BUTTON TEXT: ko and zh have rows in the repo's migrations; the ru row is in the database only (no migration of this repo holds it; the live /api/labels?locale=ru says "Подключить Telegram"), so ru is read from what the new migration's header says the Alerts page shows, and the header is trusted only because its ko and zh values equal the rows. */
const head = /ALERTS_CONNECT_TELEGRAM_TITLE: ko (.+?), zh (.+?), ru (.+?)\);/.exec(newSql);
const BUTTON: Record<string, string | undefined> = { ko: val('ALERTS_CONNECT_TELEGRAM_TITLE', 'ko'), zh: val('ALERTS_CONNECT_TELEGRAM_TITLE', 'zh'), ru: val('ALERTS_CONNECT_TELEGRAM_TITLE', 'ru') ?? head?.[3] };
test('L1. the five bot texts name the button as the Alerts page does, in ko, zh and ru', () => {
  const bad: string[] = [];
  for (const k of ['TG_BOT_NOT_LINKED', 'TG_WH_WELCOME_BODY', 'TG_WH_DISCONNECTED', 'TG_WH_LINK_EXPIRED', 'TG_WH_UNBLOCKED']) for (const l of ['ko', 'zh', 'ru']) {
    const button = BUTTON[l], text = val(k, l);
    if (!button) { bad.push(`${l}: no ALERTS_CONNECT_TELEGRAM_TITLE row`); continue; }
    if (!text) { bad.push(`${k} ${l}: no row`); continue; }
    if (!text.includes(button)) bad.push(`${k} ${l}: "${text.slice(0, 60)}" does not contain "${button}"`);
  }
  assert.deepEqual(bad, []);
  assert.ok(head && head[1] === BUTTON.ko && head[2] === BUTTON.zh, 'CONTROL: the migration header\'s ko and zh button texts equal the rows (so its ru text can be trusted)');
  assert.deepEqual(['ko', 'zh', 'ru'].map((l) => BUTTON[l]), ['텔레그램 연결', '连接 Telegram', 'Подключить Telegram'], 'CONTROL: the button texts are the ones the PR names');
  assert.ok(!(val('TG_BOT_NOT_LINKED', 'ko') ?? '').includes('Connect Telegram'), 'CONTROL: the old English button name is gone from the ko text');
});

/* ── L2 ── */
test('L2. the migration: 28 rows, both blocks equal, md5 as the header lists, same placeholders, en unchanged, keys registered', () => {
  const keys = [...new Set(newRows.map((r) => r.key))]; assert.equal(keys.length, 7, `keys: ${keys.join(',')}`);
  const perKey = new Map<string, Map<string, number>>(); for (const r of newRows) { const m = perKey.get(r.key) ?? perKey.set(r.key, new Map()).get(r.key)!; m.set(r.loc, (m.get(r.loc) ?? 0) + 1); }
  for (const k of keys) for (const l of ['en', 'ko', 'ru', 'zh']) assert.equal(perKey.get(k)!.get(l), 2, `${k} ${l}: not exactly once in the PROD block and once in the DEV block`);
  assert.equal(newRows.length, 28 * 2, `rows in the file: ${newRows.length} (28 per block)`);
  const first = new Map<string, string>(); for (const r of newRows) { const id = `${r.key}|${r.loc}`; if (first.has(id)) assert.equal(first.get(id), r.v, `${id}: the PROD and the DEV block differ`); else first.set(id, r.v); }
  const listed = new Map<string, string>(); for (const m of newSql.matchAll(/^--\s+([A-Z0-9_]+) (en|ko|ru|zh) ([0-9a-f]{32})\s*$/gm)) listed.set(`${m[1]}|${m[2]}`, m[3]);
  assert.equal(listed.size, 28, `md5 lines in the header: ${listed.size}`);
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const keysTs = read('lib/labelKeys.ts'); const ph = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');
  const wrong: string[] = [];
  for (const k of keys) {
    for (const l of ['en', 'ko', 'ru', 'zh']) { const v = first.get(`${k}|${l}`)!; if (createHash('md5').update(v, 'utf8').digest('hex') !== listed.get(`${k}|${l}`)) wrong.push(`${k} ${l}: md5`); if (ph(v) !== ph(first.get(`${k}|en`)!)) wrong.push(`${k} ${l}: placeholders`); }
    if (en[k] !== first.get(`${k}|en`)) wrong.push(`${k}: the en default differs from the en row`);
    if (!keysTs.includes(`'${k}'`)) wrong.push(`${k}: not in labelKeys`);
  }
  for (const k of ['TG_BOT_NOT_LINKED', 'TG_WH_WELCOME_BODY', 'TG_WH_DISCONNECTED', 'TG_WH_LINK_EXPIRED']) if (!keys.includes(k)) wrong.push(`${k}: not among the 7 keys`);
  assert.deepEqual(wrong, []);
});

/* ── L3 ── */
test('L3. the welcome line: the title is localized as a whole line, the rest and English stay', () => {
  const route = read('app/api/telegram/webhook/route.ts'); const m = /`(👋 Welcome to <b>LiquidityHQ<\/b>!\\n\\n)` \+/.exec(route); assert.ok(m, 'the welcome title is not in the webhook route as the PR says');
  const title = '👋 Welcome to <b>LiquidityHQ</b>!'; const msg = `${title}\n\nTo link this chat, open Alerts in the app and press Connect Telegram.`;
  const labelsFor = (l: string) => { const o: Record<string, string> = {}; for (const [id, v] of table) if (id.endsWith(`|${l}`) && id.startsWith('TG_')) o[id.split('|')[0]] = v; return o; };
  assert.equal(localizeTelegram(msg, 'en', labelsFor('en')), msg, 'English is not byte-identical');
  for (const l of ['ko', 'zh', 'ru'] as const) {
    const want = val('TG_WH_WELCOME_TITLE', l)!; assert.ok(want && want !== title, `${l}: no localized title`);
    const out = localizeTelegram(msg, l, labelsFor(l)); assert.ok(out.startsWith(want), `${l}: the title line is not the ${l} row: "${out.slice(0, 50)}"`); assert.ok(out.endsWith('press Connect Telegram.'), `${l}: the rest of the message changed (it is a whole-line match)`);
  }
  assert.equal(localizeTelegram(msg, 'vi', labelsFor('vi')), msg, 'a language with no row keeps the English line');
  assert.equal(localizeTelegram(`Say: ${title}`, 'ko', labelsFor('ko')), `Say: ${title}`, 'a whole-line match must not rewrite the title inside another line');
});

/* ── L4 ── */
const EN_UNKNOWN = 'That did not work. Try again in a moment, or sign in again.';
test('L4a. an unknown sign-in error: the label through t (called once), the English line without it, never the provider\'s text', () => {
  const calls: string[] = []; const t = (k: string) => { calls.push(k); return `<${k}>`; };
  assert.equal(friendlyAuthError('something unrelated', t), '<AUTH_ERR_UNKNOWN>'); assert.deepEqual(calls, ['AUTH_ERR_UNKNOWN']);
  assert.equal(friendlyAuthError('something unrelated'), EN_UNKNOWN);
  assert.equal(friendlyAuthError('Provider says: internal id 99887766', (k: string) => `<${k}>`), '<AUTH_ERR_UNKNOWN>');
  assert.equal(val('AUTH_ERR_UNKNOWN', 'en'), EN_UNKNOWN, 'the en row says the same text');
  for (const l of ['ko', 'zh', 'ru']) assert.ok(val('AUTH_ERR_UNKNOWN', l) && !/[A-Za-z]{4,}/.test(val('AUTH_ERR_UNKNOWN', l)!), `${l}: the unknown-error line is missing or English`);
});
test('L4b. scrubAuthMessage takes out the address, the link, the token and the number, and cuts to 200', () => {
  const raw = 'User a.b@c.com token eyJhbGciOiJIUzI1NiIsInR5cCI6 at https://x.y/z 1234567';
  const clean = scrubAuthMessage(raw);
  for (const bad of ['@', 'eyJ', 'https', '1234567', 'a.b']) assert.equal(clean.includes(bad), false, `"${bad}" is still in: ${clean}`);
  assert.ok(clean.includes('<email>') && clean.includes('<link>') && clean.includes('<token>') && clean.includes('<number>'), clean);
  assert.equal(scrubAuthMessage('x'.repeat(500)).length <= 200, true);
  assert.equal(scrubAuthMessage('plain short message'), 'plain short message', 'a harmless message is kept as it is');
});
test('L4c. an unknown error goes to monitoring scrubbed, once, in the browser only', async () => {
  const w = globalThis as unknown as { window?: unknown };
  sentry.length = 0; delete w.window;
  friendlyAuthError('server side b@c.com odd', (k: string) => k); await new Promise((r) => setTimeout(r, 30)); assert.equal(sentry.length, 0, 'the server sent something to monitoring');
  w.window = {};
  try {
    friendlyAuthError('Oops for z.q@mail.org with token eyJhbGciOiJIUzI1NiIsInR5cCI6 and 1234567', (k: string) => k); await new Promise((r) => setTimeout(r, 60));
    assert.equal(sentry.length, 1, `monitoring got ${sentry.length} messages`); const [msg, opts] = JSON.parse(sentry[0]) as [string, { level?: string }];
    assert.ok(msg.startsWith('auth error not mapped: '), msg); for (const bad of ['@', 'eyJ', '1234567', 'z.q']) assert.equal(msg.includes(bad), false, `"${bad}" reached monitoring: ${msg}`);
    assert.equal(opts.level, 'warning');
    sentry.length = 0; friendlyAuthError('Invalid login credentials', (k: string) => k); await new Promise((r) => setTimeout(r, 30)); assert.equal(sentry.length, 0, 'a known message was sent to monitoring');
  } finally { delete w.window; }
});

/* ── L5 ── */
test('L5. the Settings loading screen reads COMMON_LOADING and keeps no hard-coded "Loading…"', () => {
  const page = read('app/(main)/settings/page.tsx');
  assert.match(page, /<LoadingState message=\{t\('COMMON_LOADING'\)\} fullPage \/>/); assert.doesNotMatch(page, /message="Loading…?"|message=\{'Loading…?'\}|>Loading…</, 'a hard-coded Loading is still there');
});
