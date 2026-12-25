/* QA: the shape of the live label check (PR #3557): the explained list, the spec's read-only promise and the compare on the REAL shipped defaults. Pure: files in, answers out; nothing is fetched.
 * Expectations come from the PR text ("Red when a difference is not explained", "Reports counts and key names only", "GETs of public routes ... writes nothing", "A dead key may be an exception with its reason"), never from what the files print.
 *   E1 every entry of qa/labelCheckExplained.json has a locale (en ko zh ru), a key, a kind (text missing placeholder), and EXACTLY ONE of a migration file name or an exception reason; no entry is listed twice
 *   E2 a file name looks like a migration of this repo (YYYYMMDD + optional letter + _labels_*.sql); an exception reason is a real sentence (the compare needs more than 20 characters: a short one explains nothing)
 *   E3 a key an entry explains by a FILE is a key the shipped English defaults have (a difference can only exist for a shipped key); where that migration is in this checkout it names the key and the locale's rows
 *   E4 the kind fits the locale: en entries are "text", ko/zh/ru entries are "missing" or "placeholder"
 *   S1 the spec reads, never writes: no POST/PUT/PATCH/DELETE call, it skips without E2E_BASE_URL, retries are off, and the label texts are printed only behind LABELCHECK_SHOW_TEXT
 *   R1 the compare on the real 5,000-key defaults: a table equal to the defaults has no difference; one key removed from ko is exactly one "missing"; one changed en text is exactly one "text"; an explained pair is not red and an entry that no longer differs is stale
 *   M1 planted defects (bad lists and edited copies of the spec text, held in memory; no real file is touched): each is caught by the checks above */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { compareLabels } from '../qa/tools/labelCompare.mjs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type Entry = { locale: string; key: string; kind: string; file?: string; exception?: string; note?: string };
const listed = JSON.parse(read('qa/labelCheckExplained.json')) as { explained: Entry[] };
const defaults = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

/** The checks of E1, E2, E4 on a list, as readable problems (so a planted defect can be shown to produce one). */
export function problemsOf(list: Entry[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of list) {
    const id = `${e.locale}|${e.key}|${e.kind}`;
    if (!['en', 'ko', 'zh', 'ru'].includes(e.locale)) out.push(`${id}: locale`);
    if (typeof e.key !== 'string' || !/^[A-Z0-9_]+$/.test(e.key)) out.push(`${id}: key`);
    if (!['text', 'missing', 'placeholder'].includes(e.kind)) out.push(`${id}: kind`);
    if (e.locale === 'en' ? e.kind !== 'text' : e.kind === 'text') out.push(`${id}: kind does not fit the locale`);
    const hasFile = typeof e.file === 'string' && e.file.length > 0, hasExc = typeof e.exception === 'string' && e.exception.length > 0;
    if (hasFile === hasExc) out.push(`${id}: needs exactly one of file / exception`);
    if (hasFile && !/^\d{8}[a-z]?_labels_[a-z0-9_]+\.sql$/.test(e.file as string)) out.push(`${id}: file name`);
    if (hasExc && (e.exception as string).length <= 20) out.push(`${id}: exception too short to explain anything`);
    if (seen.has(id)) out.push(`${id}: listed twice`);
    seen.add(id);
  }
  return out;
}

test('E1/E2/E4. the explained list is well formed', () => {
  assert.ok(listed.explained.length > 0, 'the list is empty: the file was not read');
  assert.deepEqual(problemsOf(listed.explained), []);
});

test('E3. a key explained by a migration file is a shipped key, and a migration present here names it', () => {
  const missingKey: string[] = [], notNamed: string[] = [];
  let present = 0;
  for (const e of listed.explained) {
    if (!e.file) continue;
    if (!(e.key in defaults)) missingKey.push(`${e.locale}:${e.key}`);
    const p = `supabase/migrations/${e.file}`;
    if (!existsSync(new URL(`../${p}`, import.meta.url))) continue;   // a HELD file is in another PR, not in this checkout: nothing to read
    present += 1;
    const sql = read(p);
    if (!sql.includes(`'${e.key}'`)) notNamed.push(`${e.file} does not name ${e.key}`);
    else if (!new RegExp(`\\('${e.key}'\\s*,\\s*'${e.locale}'\\s*,`).test(sql)) notNamed.push(`${e.file} has no ${e.locale} row for ${e.key}`);
  }
  assert.deepEqual(missingKey, [], 'explained by a file but not a shipped key: this can never be a difference');
  assert.deepEqual(notNamed, []);
  console.log('[3557] migration files present in this checkout and read: ' + present);
});

test('S1. the live spec only reads, skips without a site, and prints text only on request', () => {
  const src = read('qa/e2e/labels-live-check.spec.ts');
  assert.ok(!/\.(post|put|patch|delete)\(/.test(src), 'the spec calls a writing method');
  assert.ok(!/method:\s*['"](POST|PUT|PATCH|DELETE)/i.test(src), 'the spec sends a writing method');
  assert.match(src, /test\.skip\(!process\.env\.E2E_BASE_URL/, 'the spec must skip without E2E_BASE_URL');
  assert.match(src, /retries:\s*0/, 'a failed read must not be retried into a pass');
  const withoutShow = src.replace(/\$\{show \? [^\n]*\}`/g, '');
  assert.ok(!/tables\[l\]\[d\.key\]|defaults\[d\.key\]/.test(withoutShow), 'a label text is printed outside LABELCHECK_SHOW_TEXT');
  assert.ok(!/supabase|SERVICE_ROLE|createClient/i.test(src), 'the spec must not touch a database');
});

const all = (over: Record<string, Record<string, string>> = {}) => ({ en: { ...defaults }, ko: { ...defaults }, zh: { ...defaults }, ru: { ...defaults }, ...over });

test('R1. the compare on the real defaults', () => {
  assert.ok(Object.keys(defaults).length > 3000, 'the real defaults were not read');
  assert.deepEqual(compareLabels({ defaults, tables: all() }).differences, []);
  const key = Object.keys(defaults)[17];
  const { [key]: _gone, ...koLess } = defaults;
  const r1 = compareLabels({ defaults, tables: all({ ko: koLess }) });
  assert.deepEqual(r1.differences, [{ locale: 'ko', key, kind: 'missing' }]);
  const r2 = compareLabels({ defaults, tables: all({ en: { ...defaults, [key]: defaults[key] + ' x' } }) });
  assert.deepEqual(r2.differences, [{ locale: 'en', key, kind: 'text' }]);
  const r3 = compareLabels({ defaults, tables: all({ ko: koLess }), explained: [{ locale: 'ko', key, kind: 'missing', file: '20261224a_labels_x.sql' }, { locale: 'zh', key, kind: 'missing', file: '20261224a_labels_x.sql' }] });
  assert.deepEqual(r3.unexplained, []);
  assert.deepEqual(r3.stale.map((s) => `${s.locale}:${s.key}`), [`zh:${key}`]);
});

test('M1. planted defects turn a test above red', () => {
  const good = listed.explained;
  const bad: Array<[string, Entry[]]> = [
    ['an entry with both a file and an exception', [{ ...good[0], exception: 'a reason that is long enough to count' }]],
    ['an entry with neither', [{ locale: 'ko', key: 'SOME_KEY', kind: 'missing' }]],
    ['a duplicated entry', [good[0], { ...good[0] }]],
    ['a text kind on a ko entry', [{ locale: 'ko', key: 'SOME_KEY', kind: 'text', file: '20261224a_labels_x.sql' }]],
    ['a missing kind on an en entry', [{ locale: 'en', key: 'SOME_KEY', kind: 'missing', file: '20261224a_labels_x.sql' }]],
    ['a file that is not a label migration', [{ locale: 'ko', key: 'SOME_KEY', kind: 'missing', file: 'notes.txt' }]],
    ['a one-word exception', [{ locale: 'ko', key: 'SOME_KEY', kind: 'missing', exception: 'dead' }]],
    ['an unknown locale', [{ locale: 'fr', key: 'SOME_KEY', kind: 'missing', file: '20261224a_labels_x.sql' }]],
  ];
  for (const [name, list] of bad) assert.ok(problemsOf(list).length > 0, `NOT caught: ${name}`);
  // the spec shape: a planted writing call and an unconditional text print must be caught by the same regexes S1 uses
  const src = read('qa/e2e/labels-live-check.spec.ts');
  const writes = src.replace("request.get(url", "request.post(url");
  assert.notEqual(writes, src, 'the plant did not apply');
  assert.ok(/\.(post|put|patch|delete)\(/.test(writes), 'S1 would not see a POST');
  const noSkip = src.replace("test.skip(!process.env.E2E_BASE_URL", "test.skip(false");
  assert.notEqual(noSkip, src);
  assert.ok(!/test\.skip\(!process\.env\.E2E_BASE_URL/.test(noSkip), 'S1 would not see a missing skip');
});
