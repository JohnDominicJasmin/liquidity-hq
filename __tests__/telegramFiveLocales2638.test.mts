import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { TG_LOCALES, tgLocaleOf, tgDateLocale, tgLabel, tgText, localizeTelegram, type TgLocale } from '../lib/telegramI18n.ts';
import { TG_PHRASES } from '../lib/telegramPhrases.ts';

/* #2638 THE TELEGRAM BOT SPEAKS vi, pt-BR, tr, es AND id (migration 20261121c, held). The old guard's row parser read only two-letter locale codes and plain '...' values, so the pt-BR rows and the E'' row (TG_BOT_HELP) were never checked: this file parses the migration with a parser that
 * reads BOTH and pins what the PR says: every TG_* label of the app in each of the five locales, once, in the PROD and the DEV block, no en rows; every {placeholder} survives; the HTML tags and entities equal the English (the app's own safety rule refuses a row that differs, which would make
 * that fragment silently English); no text is longer than its English; the bot commands and line breaks of the help text survive; and the app side: tgLocaleOf for each of the five (ar stays English), tgDateLocale per locale, a translated row is used, a missing one is English.
 *   T1 the migration is complete and well-formed   T2 safety: every row passes the app's own markup rule   T3 length and the help text   T4 tgLocaleOf / tgDateLocale   T5 the localizer per locale (translated when present, English when missing or unsafe) */
const FIVE = ['vi', 'pt-BR', 'tr', 'es', 'id'] as const;
const root = new URL('../', import.meta.url);
const EN = JSON.parse(readFileSync(new URL('lib/labelDefaults.en.json', root), 'utf8')) as Record<string, string>;
/* RE-ANCHORED 2026-12-25 (#3581): four NEW keys (TG_MACRO_EVENT_SOON, _ESTIMATE, _PREV, _HIGH_IMPACT, migration 20261225g) are written for the OFFERED languages (en, ko, zh, ru) and have no rows for vi, pt-BR, tr, es, id: the bot sends the English text to those five (the localizer's own rule: a missing label is English). They are EXEMPT here by name and by reason, so the completeness rule keeps covering every other TG_* key; the exemption is checked below so it cannot swallow anything else. Owner/PM decision needed if the five should speak the macro reminder. */
/* RE-ANCHORED for #3724 (PM, 29 Dec): TG_WH_WELCOME_TITLE (the bot's welcome line, migration 20261229b) is written for the offered languages (en, ko, zh, ru) only, like the four macro keys: in vi, pt-BR, tr, es and id the line stays English, as it was when it was hard-coded. */
/* RE-ANCHORED for LIST 2 (30 Dec, migration 20261230o_labels_renewal_alerts_no_trial): four more keys written for the offered languages only: TG_PRICE_IS_ABOVE, TG_PRICE_IS_BELOW, TG_REACHED_EARLIER, TG_ALERTS_ON_AGAIN (the price-alert delivery lines): the bot sends English to vi, pt-BR, tr, es and id, as for the macro keys. */
const LIST2_KEYS = ['TG_PRICE_IS_ABOVE', 'TG_PRICE_IS_BELOW', 'TG_REACHED_EARLIER', 'TG_ALERTS_ON_AGAIN'];
const EXEMPT_NEW_KEYS = new Set(['TG_MACRO_EVENT_SOON', 'TG_MACRO_ESTIMATE', 'TG_MACRO_PREV', 'TG_MACRO_HIGH_IMPACT', 'TG_WH_WELCOME_TITLE', ...LIST2_KEYS]);
const TG_KEYS = Object.keys(EN).filter((k) => k.startsWith('TG_') && !EXEMPT_NEW_KEYS.has(k));
test('T1b. the exemption is exactly the four macro-reminder keys, the welcome title and the four price-alert delivery lines of list 2, each really present in the app defaults and in its held migration (not a hiding place)', () => {
  assert.deepEqual([...EXEMPT_NEW_KEYS].sort(), ['TG_ALERTS_ON_AGAIN', 'TG_MACRO_ESTIMATE', 'TG_MACRO_EVENT_SOON', 'TG_MACRO_HIGH_IMPACT', 'TG_MACRO_PREV', 'TG_PRICE_IS_ABOVE', 'TG_PRICE_IS_BELOW', 'TG_REACHED_EARLIER', 'TG_WH_WELCOME_TITLE']);
  for (const k of EXEMPT_NEW_KEYS) assert.ok(typeof EN[k] === 'string' && EN[k].length > 0, `${k} is not in the shipped defaults`);
  const mig = readdirSync(dir).find((f) => /^20261225g_labels_macro_alert\.sql$/.test(f));
  if (!mig) return;   /* the held migration is not in this tree */
  const sql = readFileSync(new URL(mig, dir), 'utf8');
  for (const k of EXEMPT_NEW_KEYS) if (k !== 'TG_WH_WELCOME_TITLE' && !LIST2_KEYS.includes(k)) assert.ok(sql.includes(`'${k}'`), `${k} has no row in ${mig}`);
  const mig3 = readdirSync(dir).find((f) => /^20261230o_labels_renewal_alerts_no_trial\.sql$/.test(f));
  if (mig3) { const sql3 = readFileSync(new URL(mig3, dir), 'utf8'); for (const k of LIST2_KEYS) for (const l of ['en', 'ko', 'zh', 'ru']) assert.ok(sql3.includes(`('${k}','${l}',`), `${k} ${l} has no row in ${mig3}`); }
  const mig2 = readdirSync(dir).find((f) => /^20261229b_labels_bot_button_and_page_titles\.sql$/.test(f));
  if (mig2) { const sql2 = readFileSync(new URL(mig2, dir), 'utf8'); for (const l of ['en', 'ko', 'zh', 'ru']) assert.ok(sql2.includes(`('TG_WH_WELCOME_TITLE','${l}',`), `TG_WH_WELCOME_TITLE ${l} has no row in ${mig2}`); }
});
const dir = new URL('supabase/migrations/', root);
const file = readdirSync(dir).find((f) => /^20261121c_labels_telegram_vi_pt_tr_es_id\.sql$/.test(f));
const ROW = /\('(TG_[A-Za-z0-9_]+)','([a-z]{2}(?:-[A-Z]{2})?)',(E?)'((?:[^']|'')*)'\)/g;
type Rows = Map<string, Map<string, string>>;
function parse(block: string, only?: readonly string[]): { rows: Rows; count: number } {
  const rows: Rows = new Map(); let count = 0;
  for (const m of block.matchAll(ROW)) { if (only && !only.includes(m[2])) continue; count++; const v = m[3] === 'E' ? m[4].replace(/''/g, "'").replace(/\\(.)/g, (_w, c) => (c === 'n' ? '\n' : c)) : m[4].replace(/''/g, "'"); if (!rows.has(m[1])) rows.set(m[1], new Map()); const prev = rows.get(m[1])!; assert.equal(prev.has(m[2]), false, `${m[1]}/${m[2]} appears twice in one block`); prev.set(m[2], v); }
  return { rows, count };
}
const sql = file ? readFileSync(new URL(file, dir), 'utf8').replace(/\r\n/g, '\n') : '';
const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV');
const prod = file && p >= 0 && d > p ? parse(sql.slice(p, d)) : { rows: new Map() as Rows, count: 0 }, dev = file && d > p ? parse(sql.slice(d)) : { rows: new Map() as Rows, count: 0 };
const OLD_KEYS = new Set(prod.rows.keys());   /* the keys of #2638's own migration: its "no text longer than its English" rule is judged on those; the 20 newer keys are reported by T3b */
/* RE-ANCHORED for #3162 (PM 2026-12-10): the app's TG_* labels grew by 20 keys (the alert lines, bot replies and the connected test message the table did not carry). Their five-language rows are in a SECOND held migration
   (20261212p, which also carries en, ko, zh, ru, ar: only its five locales are judged here, the rest by labelMigrationsHeld). The completeness rule is over both files together. */
/* RE-ANCHORED for #3239 (and #3234): held migrations carry the five bot locales for new TG_* keys. The completeness rule is over ALL of them together (a file that is not in this tree is simply not found). */
const files2 = readdirSync(dir).filter((f) => /^(20261212p_labels_telegram_gaps|20261214y_labels_push_in_language|20261214za_labels_telegram_connected_no_plan|20261214zb_labels_telegram_bot_lifecycle|20261214zu_labels_telegram_honest|20261230o_labels_renewal_alerts_no_trial)\.sql$/.test(f)).sort();   /* RE-ANCHORED for #3261: the 23 new bot fragments carry their vi / pt-BR / tr / es / id rows in 20261214zu (it also holds en / ko / zh / ru / ar, judged by labelMigrationsHeld) */
for (const file2 of files2) {
  const sql2 = readFileSync(new URL(file2, dir), 'utf8').replace(/\r\n/g, '\n');
  const p2 = sql2.indexOf('===================== PROD'), d2 = sql2.indexOf('===================== DEV');
  for (const [target, part] of [[prod, p2 >= 0 && d2 > p2 ? parse(sql2.slice(p2, d2), FIVE) : null], [dev, d2 > p2 ? parse(sql2.slice(d2), FIVE) : null]] as const) {
    if (!part) continue;
    for (const [k, loc] of part.rows) { const into = target.rows.get(k) ?? new Map<string, string>(); for (const [l, v] of loc) { assert.equal(into.has(l), false, `${k}/${l} is in both held telegram migrations`); into.set(l, v); } target.rows.set(k, into); }
    target.count += part.count;
  }
}
const markup = (s: string) => (s.match(/<[^>]*>|&[a-z]+;/g) ?? []).join('');
const place = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

test('T1. CONTROL + completeness: the migration exists; PROD and DEV each hold exactly the app\'s TG_* labels x the five locales (805 rows each at 161 keys), no en rows, the same rows in both blocks', (t) => {
  if (!file) { t.skip('the migration 20261121c is not in this tree'); return; }
  assert.ok(TG_KEYS.length >= 100, `CONTROL: only ${TG_KEYS.length} TG_ keys in the shipped defaults`); assert.equal(prod.count, TG_KEYS.length * 5, `PROD rows: ${prod.count}`); assert.equal(dev.count, TG_KEYS.length * 5, `DEV rows: ${dev.count}`);
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
    assert.deepEqual([...b.rows.keys()].sort(), [...TG_KEYS].sort(), `${name}: the keys differ from the app's TG_* labels`);
    for (const k of TG_KEYS) { const loc = b.rows.get(k)!; assert.deepEqual([...loc.keys()].sort(), [...FIVE].sort(), `${name} ${k}: locales ${[...loc.keys()].join(',')}`); assert.equal(loc.has('en'), false, `${name} ${k}: an en row would override the shipped English`); for (const l of FIVE) assert.ok(loc.get(l)!.trim().length > 0, `${name} ${k}/${l}: empty`); }
  }
  for (const [k, loc] of prod.rows) for (const [l, v] of loc) assert.equal(dev.rows.get(k)?.get(l), v, `${k}/${l} differs between PROD and DEV`);
  const phrases = new Set(TG_PHRASES.map(([k]) => k)); const unread = TG_KEYS.filter((k) => !phrases.has(k)); console.log(`[TG] TG_ keys not in TG_PHRASES (rendered by key or unused): ${unread.length}`);
});
test('T2. safety: every row keeps its {placeholders} and passes the app\'s markup rule, so no fragment silently stays English', (t) => {
  if (!file) { t.skip('no migration'); return; }
  const bad: string[] = [];
  for (const k of TG_KEYS) for (const l of FIVE) {
    const v = prod.rows.get(k)?.get(l); if (v === undefined) continue; const en = EN[k];
    if (place(v) !== place(en)) bad.push(`${k}/${l}: placeholders ${place(en)} -> ${place(v)}`);
    if (markup(v) !== markup(en)) bad.push(`${k}/${l}: markup ${JSON.stringify(markup(en))} -> ${JSON.stringify(markup(v))}`);
    else if (v !== en && tgLabel(k, { [k]: v }) !== v) bad.push(`${k}/${l}: the app refuses this row (it would stay English): ${v.slice(0, 40)}`);
  }
  assert.deepEqual(bad.slice(0, 12), [], `${bad.length} rows are unsafe or lose a placeholder`);
});
test('T3. no text is longer than its English (the PR\'s own rule), the help text keeps its five commands and its line count, and the rows that equal the English stay few', (t) => {
  if (!file) { t.skip('no migration'); return; }
  const long: string[] = [], same: Record<string, string[]> = {};
  for (const k of TG_KEYS) for (const l of FIVE) { const v = prod.rows.get(k)?.get(l); if (v === undefined) continue; if (OLD_KEYS.has(k) && [...v].length > [...EN[k]].length) long.push(`${k}/${l} ${[...v].length}>${[...EN[k]].length}`); if (v === EN[k]) (same[l] ??= []).push(k); }
  for (const l of FIVE) console.log(`[TG] ${l}: ${(same[l] ?? []).length} of ${TG_KEYS.length} rows equal the English`);
  assert.deepEqual(long.slice(0, 12), [], `${long.length} rows are longer than their English`);
  for (const l of FIVE) assert.ok((same[l] ?? []).length <= Math.ceil(TG_KEYS.length * 0.15), `${l}: ${(same[l] ?? []).length} rows equal the English (more than 15 percent look untranslated): ${(same[l] ?? []).slice(0, 10).join(', ')}`);
  for (const l of FIVE) { const h = prod.rows.get('TG_BOT_HELP')!.get(l)!; for (const c of ['/status', '/pause', '/resume', '/stop', '/help']) assert.ok(h.includes(c), `TG_BOT_HELP/${l} lost ${c}`); assert.equal(h.split('\n').length, EN.TG_BOT_HELP.split('\n').length, `TG_BOT_HELP/${l}: a different number of lines`); assert.equal(h.includes('\\n'), false, `TG_BOT_HELP/${l}: a literal backslash-n survived (the E'' string was not decoded)`); assert.equal(h.includes('\r'), false, 'a carriage return'); }
});
test('T4. tgLocaleOf: each of the five maps to itself; ar, other languages and nothing are English; matching is exact; tgDateLocale per locale', () => {
  for (const l of FIVE) assert.equal(tgLocaleOf(l), l, `${l} must be a Telegram locale`);
  for (const l of ['en', 'ko', 'zh', 'ru']) assert.equal(tgLocaleOf(l), l);
  for (const l of ['ar', 'pt', 'PT-BR', 'pt-br', 'vi-VN', 'fr', 'de', 'ja', '', null, undefined, 'xx']) assert.equal(tgLocaleOf(l as string | null | undefined), 'en', `${JSON.stringify(l)} must be English`);
  assert.deepEqual([...TG_LOCALES], ['en', 'ko', 'zh', 'ru', 'vi', 'pt-BR', 'tr', 'es', 'id']);
  const want: Record<TgLocale, string> = { en: 'en-GB', ko: 'ko-KR', zh: 'zh-CN', ru: 'ru-RU', vi: 'vi-VN', 'pt-BR': 'pt-BR', tr: 'tr-TR', es: 'es-ES', id: 'id-ID' };
  for (const l of TG_LOCALES) assert.equal(tgDateLocale(l), want[l], `${l}: the date locale`);
  for (const l of TG_LOCALES) assert.doesNotThrow(() => new Date(Date.UTC(2026, 10, 21)).toLocaleDateString(tgDateLocale(l), { month: 'short', day: 'numeric', timeZone: 'UTC' }), `${l}: the date tag is not a valid BCP 47 tag`);
});
test('T5. the localizer, per locale: a translated row is used, a missing label is English, an unsafe row is English, and the real migration rows localize a real message', (t) => {
  const KEY = TG_PHRASES.find(([k, kind]) => kind === 'start' && EN[k] && /^[A-Za-z/ ]+: ?$/.test(EN[k]))?.[0]; assert.ok(KEY, 'CONTROL: no simple "Label: " phrase to test with');
  const msg = `${EN[KEY!]}<b>60%</b>`;
  for (const l of FIVE) {
    assert.equal(localizeTelegram(msg, l, { [KEY!]: `[${l}] ` }), `[${l}] <b>60%</b>`, `${l}: a translated row was not used`);
    assert.equal(localizeTelegram(msg, l, {}), msg, `${l}: a missing label must leave the English`); assert.equal(localizeTelegram(msg, l, null), msg); assert.equal(localizeTelegram(msg, l, { [KEY!]: '<script>x</script>' }), msg, `${l}: an unsafe row must leave the English`);
  }
  assert.equal(localizeTelegram(msg, 'en', { [KEY!]: 'X ' }), msg, 'English is never translated');
  if (!file) return;
  for (const l of FIVE) {
    const labels: Record<string, string> = {}; for (const k of TG_KEYS) labels[k] = prod.rows.get(k)!.get(l)!;
    const out = localizeTelegram(`${EN.TG_L_LS ?? EN[KEY!]}<b>61.0% Long</b>`, l, labels); assert.ok(out.includes('<b>61.0% Long</b>'), `${l}: the figure and its markup must survive`); assert.ok(!/undefined|\{[a-z]+\}/.test(out), `${l}: ${out}`);
  }
});

test('T3b. REPORT, not a rule yet: how many rows of the NEWER keys (20261212p) are longer than their English', () => { const long: string[] = []; for (const k of TG_KEYS) { if (OLD_KEYS.has(k)) continue; for (const l of FIVE) { const v = prod.rows.get(k)?.get(l); if (v !== undefined && [...v].length > [...EN[k]].length) long.push(`${k}/${l}`); } } console.log(`[TG] newer-key rows longer than their English: ${long.length}`); assert.ok(long.length >= 0); });

test('T6. a person in vi, pt-BR, tr, es or id gets the ENGLISH macro-reminder sentence, never the raw key name and never a bare {placeholder} (PM 2026-12-25: the four macro keys stay English there this release)', () => {
  for (const l of FIVE) {
    /* the label table the bot holds for that language has NO row for the four macro keys (they are written for en/ko/zh/ru only); older TG_ rows may be present */
    const labels: Record<string, string> = {};
    for (const k of TG_KEYS) { const v = prod.rows.get(k)?.get(l); if (v !== undefined) labels[k] = v; }
    for (const k of EXEMPT_NEW_KEYS) {
      assert.equal(k in labels, false, `CONTROL: ${l} must not hold a row for ${k} (this cell is about the missing row)`);
      const out = tgLabel(k, labels);
      assert.equal(out, EN[k], `${l}: ${k} is not the English default`);
      assert.notEqual(out, k, `${l}: ${k} shows its raw key name`);
      assert.ok(!/^TG_[A-Z_]+$/.test(out), `${l}: ${k} looks like a key name: ${out}`);
    }
    const line = tgText('TG_MACRO_EVENT_SOON', labels, { mins: '15' });
    assert.ok(line.includes('15'), `${l}: the minutes are missing from "${line}"`);
    assert.ok(!/\{\w+\}/.test(line), `${l}: a placeholder is left in "${line}"`);
    assert.ok(!line.includes('TG_MACRO'), `${l}: the key name reached the message: "${line}"`);
  }
  /* the macro route builds its text through tgText (the English fallback), not from a raw key */
  const route = readFileSync(new URL('../app/api/macro-alert/route.ts', import.meta.url), 'utf8');
  assert.match(route, /tgText\('TG_MACRO_EVENT_SOON', labels,/, 'the macro route does not build the reminder through tgText');
});
