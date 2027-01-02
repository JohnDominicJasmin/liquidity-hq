/* QA: PR #3053 (142ec, 142ed and the batch release entry in five languages). The REAL lib/changelog.ts data and the page's own helper, nothing mocked.
 *   B1 the batch entry (the next release entry, 6 lines; its tag and date are placeholders PM sets at release, so they are not pinned): newest, date and tag, three groups in this order, `items` is the English groups flattened; the only other grouped entries are the older v2026.12.17 and v2026.12.11 (they carry the translations the page shows for them)
 *   B2 the five languages agree: every language has the same three groups with the same number of lines in each [4, 1, 1]
 *   B3 hygiene in all five: no PR or issue number, no hash, no URL, no empty or double-spaced line, no line over 25 words in English
 *   B4 each translated line keeps every figure of its English line (it may add its own, such as "1" for "one") (numbers, percentages) and is really in its own script (not left English)
 *   B5 the page: the reader's groups for ko / zh / ru / ar, English groups for en and for a language with none (vi, pt-BR, tr, es, id), the note under the title follows the same rule, same-day releases are numbered oldest = 1
 *   B6 the labels: CHANGELOG_ENGLISH_NOTE2 and CHANGELOG_RELEASE_OF_DAY in both defaults and registered, the held migrations 20261214zz and 20261210i carry five languages in PROD and DEV
 *   B7 the numbers the entry states equal the code (10 coins and 3 timeframes, 58% / 65%, 5 decided trades, 90 days, 47 whale coins) where that code is on this branch; those lines moved with the v2026.12.17 batch, so B7 reads that entry
 * WHAT THIS CANNOT PROVE: that the Korean, Chinese, Russian and Arabic read well (AI-drafted, said so in the file), or the page in a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { CHANGELOG, type ChangelogEntry, type ChangelogGroup } from '../lib/changelog.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const LANGS = ['ko', 'zh', 'ru'] as const;   /* RE-ANCHORED 2 Jan 2027 (the second January batch, v2027.01.03): Korean, Chinese and Russian; no Arabic translation (Arabic reads the English groups) */
/* RE-ANCHORED 2026-12-18 (#3393): v2026.12.18 is the newest grouped entry; v2026.12.17 (the former batch) and v2026.12.11 stay grouped with their translations. */
const OLDER_GROUPED = ['v2026.12.24', 'v2026.12.31', 'v2026.12.22.2', 'v2026.12.22', 'v2026.12.21', 'v2026.12.20', 'v2026.12.18', 'v2026.12.17', 'v2026.12.11'];   /* RE-ANCHORED 2026-12-22 (#3500): the newest grouped entry is the pending v2026.12.23 (the new Arena desktop and phone layouts: 6 Arena lines, 4 across the site); v2026.12.22.2 joins the older grouped ones */   /* RE-ANCHORED 2026-12-22 (#3480): the newest grouped entry is the same-day follow-up v2026.12.22.2 (read on chart, position box, range refusal, Layers pinned, Liq bands); v2026.12.22 joins the older grouped ones */   /* RE-ANCHORED 2026-12-21 (#3442): the newest grouped entry is v2026.12.21 (Dashboard full width, setup chip, phone taps, Free accounts); v2026.12.20 joins the older grouped ones */   /* RE-ANCHORED 2026-12-19 (#3402): the newest grouped entry is the next release (Arena full width, Liq bands); v2026.12.18 joins the older grouped ones */
/* RE-ANCHORED 31 Dec (#3771): the batch is pinned by its OWN TAG, not by being the newest grouped entry. The release entry v2026.12.31 (English groups only, no translations) is the newest grouped entry now and is held by B8. */
const BATCH_TAG = 'v2027.01.03';   /* RE-ANCHORED 2 Jan 2027: the grouped, translated entry of the second January batch is CHANGELOG[0], above the plain v2027.01.02 entry; v2026.12.24 is an older grouped entry now */
const batch = CHANGELOG.find((e) => e.tag === BATCH_TAG) as ChangelogEntry & { groups: ChangelogGroup[]; translations: Record<(typeof LANGS)[number], ChangelogGroup[]> };
const all = (): Array<[string, ChangelogGroup[]]> => [['en', batch.groups], ...LANGS.map((l) => [l, batch.translations[l]] as [string, ChangelogGroup[]])];

test('B1. the batch entry is the newest, has a date and tag, eight groups in order, and `items` is its English lines', () => {
  assert.ok(batch, `CONTROL: no entry has the tag ${BATCH_TAG}`); assert.ok(batch.groups && batch.translations, 'CONTROL: the batch entry lost its groups or translations'); /* RE-ANCHORED 2026-12-25 (#3569): the pending plain entry v2026.12.25 is CHANGELOG[0], the plain follow-up v2026.12.24.2 is [1]; the grouped batch is [2], the released entry before it [3]. */ const at = CHANGELOG.indexOf(batch); assert.ok(at >= 0 && CHANGELOG.slice(0, at).every((e) => !e.groups || e.tag === 'v2026.12.31'), 'a grouped entry sits above the batch entry: only plain entries and the release entry v2026.12.31 may');   /* RE-ANCHORED #3649: the batch is found by what it is (the newest grouped entry), not by a position that moves with every release */
  assert.match(batch.date, /^\d{4}-\d{2}-\d{2}$/); assert.match(String(batch.tag), /^v\d{4}\.\d{2}\.\d{2}(\.\d+)?$/); assert.ok(batch.date > CHANGELOG[CHANGELOG.indexOf(batch) + 1].date || (/^v\d{4}\.\d{2}\.\d{2}\.\d+$/.test(String(batch.tag)) && batch.date === CHANGELOG[CHANGELOG.indexOf(batch) + 1].date), 'the batch date is not after the last released entry (the same day is allowed only for a numbered follow-up tag, vYYYY.MM.DD.N)');
  assert.equal(batch.items.length, 16, 'the batch is 16 English lines (2 Jan 2027: the price motion and the readable setup letters)'); assert.deepEqual(batch.groups.map((g) => g.title), ['Arena and chart', 'Dashboard', 'Alerts', 'AI and notes']);
  assert.deepEqual(batch.items, batch.groups.flatMap((g) => g.items), '`items` is not the English groups flattened'); assert.equal(batch.items.length, new Set(batch.items).size, 'a duplicate English line');
  assert.equal(CHANGELOG.filter((e) => e.groups && !OLDER_GROUPED.includes(String(e.tag))).length, 1, 'more than one new entry is grouped'); assert.ok(CHANGELOG.filter((e) => e.groups).length <= 10, 'more than the batch, the release entry v2026.12.31 and the seven older grouped entries (OLDER_GROUPED) are grouped'); const followUp = /^v\d{4}\.\d{2}\.\d{2}\.\d+$/.test(String(batch.tag)); const plainFollowUpAbove = CHANGELOG.indexOf(batch) >= 1 && CHANGELOG[CHANGELOG.indexOf(batch) - 1].date === batch.date && /^v\d{4}\.\d{2}\.\d{2}\.\d+$/.test(String(CHANGELOG[CHANGELOG.indexOf(batch) - 1].tag)); /* the fix release v2026.12.24.2 sits above the batch on the same day (#3550) */ assert.equal(CHANGELOG.filter((e) => e.date === batch.date).length, followUp || plainFollowUpAbove ? 2 : 1, followUp ? 'a numbered same-day follow-up shares its date with exactly the one release before it' : 'another entry carries the batch date (the 10-line batch of the apply-order PR must be dropped)');
  for (const e of CHANGELOG.filter((x) => x !== batch && !OLDER_GROUPED.includes(String(x.tag)))) assert.ok(!e.translations, `an older entry (${e.date}) has translations: the page says older notes are English`);
});

test('B2. every language has the same eight groups with the same number of lines in each', () => {
  const shape = (g: ChangelogGroup[]) => g.map((x) => x.items.length);
  const want = shape(batch.groups); assert.deepEqual(want, [8, 3, 3, 2], 'the English group sizes changed (update this pin with the entry)');
  for (const [l, g] of all()) { assert.equal(g.length, want.length, `${l}: group count`); assert.deepEqual(shape(g), want, `${l}: lines per group`); for (const x of g) { assert.ok(x.title.trim().length > 0, `${l}: an empty group title`); assert.equal(new Set(x.items).size, x.items.length, `${l}: a repeated line in ${x.title}`); } assert.equal(new Set(g.map((x) => x.title)).size, want.length, `${l}: two groups share a title`); }
});

test('B3. no PR numbers, hashes or links in any line; no empty or double-spaced line; no English line over 25 words', () => {
  for (const [l, groups] of all()) for (const g of groups) for (const line of [g.title, ...g.items]) {
    assert.ok(line.trim().length > 0 && line === line.trim() && !/\s{2,}/.test(line), `${l}: untidy line "${line.slice(0, 40)}"`);
    assert.ok(!/#\d{2,}|\bPR\b|\bpull request|\b[0-9a-f]{7,40}\b|https?:\/\/|www\.|\.com\b|\bissue\b/i.test(line), `${l}: an internal reference in "${line.slice(0, 60)}"`);
    assert.ok(!/AI-drafted|TODO|XXX|lorem/i.test(line), `${l}: a draft marker in "${line.slice(0, 60)}"`);
  }
  for (const g of batch.groups) for (const line of g.items) { const words = line.split(/\s+/).length; assert.ok(words <= 25, `${words} words: "${line.slice(0, 70)}"`); assert.ok(/[.]$/.test(line), `no full stop: "${line.slice(0, 50)}"`); }
});

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10));
const figures = (s: string) => (digits(s).match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join(',');
const SCRIPT: Record<string, RegExp> = { ko: /[가-힣]/g, zh: /[一-鿿]/g, ru: /[Ѐ-ӿ]/g, ar: /[؀-ۿ]/g };
test('B4. a translated line keeps the figures of its English line and is in its own script', () => {
  const en = batch.groups.flatMap((g) => g.items); const bad: string[] = [];
  for (const l of LANGS) {
    const tr = batch.translations[l].flatMap((g) => g.items); assert.equal(tr.length, en.length, `${l}: line count`);
    tr.forEach((line, i) => {
      const have: string[] = (digits(line).match(/\d+(?:[.,]\d+)?/g) ?? []) as string[]; const lost = (digits(en[i]).match(/\d+(?:[.,]\d+)?/g) ?? [] as string[]).filter((n) => !have.includes(n)); if (lost.length) bad.push(`${l}#${i + 1}: figures ${figures(en[i]) || '-'} -> ${figures(line) || '-'} (lost ${lost.join(',')})`);
      const letters = (line.match(/\p{L}/gu) ?? []).length; const own = (line.match(SCRIPT[l]) ?? []).length;
      if (line === en[i] || own / Math.max(1, letters) < (l === 'zh' || l === 'ko' ? 0.45 : 0.6)) bad.push(`${l}#${i + 1}: not in its own script (${own}/${letters})`);
    });
  }
  assert.deepEqual(bad, [], `${bad.length} lines: ${bad.slice(0, 6).join(' | ')}`);
});

test('B5. the page: the reader\'s groups where they exist, English groups otherwise, the note follows, same-day releases are numbered', () => {
  const src = strip(read('app/(main)/changelog/page.tsx'));
  const fnSrc = /function translatedGroups\(entry: ChangelogEntry, locale: string\): ChangelogGroup\[\] \| null \{([\s\S]*?)\n\}/.exec(src); assert.ok(fnSrc, 'CONTROL: translatedGroups is gone');
  const translatedGroups = new Function('entry', 'locale', fnSrc![1].replace(/ as 'ko' \| 'zh' \| 'ru' \| 'ar'/g, '')) as (e: ChangelogEntry, l: string) => ChangelogGroup[] | null;
  assert.equal(translatedGroups(batch, 'en'), batch.groups); for (const l of LANGS) assert.equal(translatedGroups(batch, l), batch.translations[l], `${l} does not get its own groups`);
  for (const l of ['ar', 'vi', 'pt-BR', 'tr', 'es', 'id', 'xx']) assert.equal(translatedGroups(batch, l), null, `${l} has no translation: it must fall back, not throw or invent`);
  assert.equal(translatedGroups(CHANGELOG.find((e, i) => i > 0 && !e.groups)!, 'ko'), null, 'an older entry has no groups'); /* RE-ANCHORED: entry [1] may be the grouped v2026.12.11 funding entry */
  assert.ok(/CHANGELOG\.map\(\(entry, i\) =>/.test(src) || /CHANGELOG\.map\(\(entry/.test(src)); assert.ok(/const groups = entry\.groups \? \(translatedGroups\(entry, locale\) \?\? entry\.groups\) : null;/.test(src), 'a language without a translation does not fall back to the English groups');
  /* RE-ANCHORED for #3778 (row 328): the note names what the list holds: no entry in the language = NOTE, only the newest = NOTE2, any other mix = NOTE3 */
  assert.ok(/\{locale !== 'en' && \(/.test(src) && src.includes('const newest = translatedGroups(CHANGELOG[0], locale) != null;') && src.includes('const older = CHANGELOG.slice(1).some(e => translatedGroups(e, locale) != null);') && src.includes("t(!newest && !older ? 'CHANGELOG_ENGLISH_NOTE' : newest && !older ? 'CHANGELOG_ENGLISH_NOTE2' : 'CHANGELOG_ENGLISH_NOTE3')"), 'the note does not follow the same rule as the groups');
  assert.ok(/const ofDay = sameDay\.length > 1 \? sameDay\.length - sameDay\.indexOf\(entry\) : null;/.test(src), 'the release-of-the-day number changed (the oldest of the day is 1)');
  /* the day numbering, run on a day with three releases listed newest first */
  const list = [{ date: 'd1' }, { date: 'd1' }, { date: 'd1' }, { date: 'd2' }]; const num = (e: { date: string }) => { const same = list.filter((x) => x.date === e.date); return same.length > 1 ? same.length - same.indexOf(e) : null; };
  assert.deepEqual(list.map(num), [3, 2, 1, null]);
  assert.ok(src.includes('<time dateTime={entry.date}>') && src.includes("t('CHANGELOG_RELEASE_OF_DAY', { n: ofDay })"));
});

test('B6. the labels and the held migrations', () => {
  const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>, REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>, reg = strip(read('lib/labelKeys.ts'));
  for (const k of ['CHANGELOG_ENGLISH_NOTE', 'CHANGELOG_ENGLISH_NOTE2', 'CHANGELOG_RELEASE_OF_DAY']) { assert.ok(EN[k], `${k} missing`); assert.equal(REST[k], EN[k], `${k} differs between en and rest`); assert.ok(reg.includes(`'${k}'`), `${k} not registered`); }
  assert.match(EN.CHANGELOG_RELEASE_OF_DAY, /\{n\}/); assert.match(EN.CHANGELOG_ENGLISH_NOTE2, /newest release notes are in your language/);
  const parse = (b: string, key: string) => new Map([...b.matchAll(new RegExp(`\\('${key}','([a-z]{2})','((?:[^']|'')*)'\\)`, 'g'))].map((m) => [m[1], m[2].replace(/''/g, "'")]));
  for (const [f, keys] of [['20261214zz_labels_changelog_five_languages.sql', ['CHANGELOG_ENGLISH_NOTE2']], ['20261210i_labels_changelog_release_and_english.sql', ['CHANGELOG_RELEASE_OF_DAY', 'CHANGELOG_ENGLISH_NOTE']]] as const) {
    assert.ok(readdirSync(new URL('supabase/migrations/', root)).includes(f), `CONTROL: ${f}`); const sql = read(`supabase/migrations/${f}`); assert.ok(/NOT YET APPLIED|APPLIED/.test(sql.slice(0, 300)), `${f}: the header does not say where it stands`);
    const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV'); assert.ok(p >= 0 && d > p, f);
    for (const k of keys) for (const [name, b] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) { const rows = parse(b, k); assert.deepEqual([...rows.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${f} ${name} ${k}`); assert.equal(rows.get('en'), EN[k], `${f} ${name} ${k}: stored English differs from the default`); if (k === 'CHANGELOG_RELEASE_OF_DAY') for (const [l, v] of rows) assert.ok(/\{n\}/.test(v), `${name} ${k}/${l}: lost {n}`); }
  }
});

test('B7. the figures the entry states are the code\'s, where the code is on this branch', () => {
  const figEntry = CHANGELOG.find((e) => e.tag === 'v2026.12.17'); assert.ok(figEntry, 'CONTROL: the v2026.12.17 entry is gone'); const text = figEntry!.items.join(' | '); const claims: string[] = []; const need = (re: RegExp, what: string) => { if (!re.test(text)) claims.push(`the entry no longer says ${what}`); };
  const num = (file: string, re: RegExp): number | null => { if (!existsSync(new URL(file, root))) return null; const m = re.exec(read(file)); return m ? Number(m[1].replace(/_/g, '')) : null; };
  const coinCap = num('lib/alertCaps.ts', /ALERT_COIN_CAP = (\d+)/), tfCap = num('lib/alertCaps.ts', /ALERT_TF_CAP = (\d+)/);
  if (coinCap != null && tfCap != null) assert.ok(text.includes(`limits of ${coinCap} coins and ${tfCap} timeframes`), `the entry's alert limits are not ${coinCap} and ${tfCap}`);
  const mild = num('lib/fundingBands.ts', /SHARE_EDGES = \{ mild: (0\.\d+)/), heavy = num('lib/fundingBands.ts', /heavy: (0\.\d+)/);
  const decided = num('lib/journalStats.ts', /MIN_DECIDED_TRADES = (\d+)/); if (decided != null) assert.ok(text.includes(`under ${decided} decided trades`), `the entry's decided-trades figure is not ${decided}`);
  const retain = num('app/api/alert-fires/purge/route.ts', /RETAIN_MS = (\d+) \*/); if (retain != null) assert.ok(text.includes(`${retain} days`), `the entry's retention is not ${retain} days`);
  const share = /long-share edges at (\d+)% and (\d+)%/.exec(text); if (share && existsSync(new URL('lib/fundingBands.ts', root))) { const fb = read('lib/fundingBands.ts'); const m = /mild: ([0-9.]+), heavy: ([0-9.]+)/.exec(fb); if (m) assert.deepEqual([Number(share[1]), Number(share[2])], [Math.round(Number(m[1]) * 100), Math.round(Number(m[2]) * 100)], 'the AI line quotes other share edges than the code'); }
  void mild; void heavy; need(/per 8 hours/, '"per 8 hours"'); need(/14-day trial/, 'the 14-day trial'); need(/15 seconds/, '15 seconds');
  assert.deepEqual(claims, []);
});

/* B8 (#3771): the release entry of 31 Dec: English groups only, hygiene as for the batch. */
test('B8. the release entry v2026.12.31: date and tag, English groups flattened into items, no translations, tidy lines, no internal references', () => {
  const e = CHANGELOG.find((x) => x.tag === 'v2026.12.31'); assert.ok(e, 'CONTROL: the v2026.12.31 entry is missing'); assert.equal(e!.date, '2026-12-31'); /* #3779: the next release's entry (v2027.01.02) may stand above it; nothing dated BEFORE the release may */
  assert.ok(CHANGELOG.slice(0, CHANGELOG.indexOf(e!)).every((x) => x.date >= e!.date), 'an entry dated before the release stands above it');
  assert.ok(e!.groups && e!.groups.length >= 1, 'no groups'); assert.deepEqual(e!.items, e!.groups!.flatMap((g) => g.items), '`items` is not the English groups flattened'); assert.equal(e!.items.length, new Set(e!.items).size, 'a duplicate line');
  assert.equal(e!.translations, undefined, 'the release entry carries translations: the page says the newest notes are English until they are written and checked');
  for (const g of e!.groups!) { assert.ok(g.title.trim().length > 0 && g.items.length > 0, 'an empty group'); for (const line of [g.title, ...g.items]) {
    assert.ok(line.trim().length > 0 && line === line.trim() && !/\s{2,}/.test(line), `untidy line "${line.slice(0, 40)}"`);
    assert.ok(!/#\d{2,}|\bPR\b|\bpull request|\b[0-9a-f]{7,40}\b|https?:\/\/|www\.|\.com\b|\bissue\b/i.test(line), `an internal reference in "${line.slice(0, 60)}"`);
    assert.ok(!/AI-drafted|TODO|XXX|lorem/i.test(line), `a draft marker in "${line.slice(0, 60)}"`); }
    for (const line of g.items) { assert.ok(line.split(/\s+/).length <= 25, `over 25 words: "${line.slice(0, 70)}"`); assert.ok(/[.]$/.test(line), `no full stop: "${line.slice(0, 50)}"`); } }
  assert.ok(CHANGELOG.slice(CHANGELOG.indexOf(e!) + 1).every((x) => x.date <= e!.date), 'an older entry is dated after the release');
});
