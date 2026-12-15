/* QA: PR #3075. A page older than the server shows "A newer version is ready." with an Update now button; the line has its own key so the older held migration's text for the old key stays true.
 *   U1  the page reads ONLY the new key (3 places: the stale-line test, the QA force switch, the refusal), the old key is no longer read, the line and the button are tied: readStale is "the line is on screen"
 *   U2  Update now: written note first, loop mark second, reload last; the button exists only while the stale line shows; the QA switch is off on a production build
 *   U3  the keys: both in both defaults files and registered; the new text is "A newer version is ready."; the held migration 20261210u writes the new key in five languages (PROD = DEV, English equal to the default) and does not write the old key
 * WHAT THIS CANNOT PROVE: the button drawn (QA's picture, forced with the QA switch) or the reload on a real stale page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appPath } from './_appPath.mts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/^[ \t]*\/\/.*$/gm, '').replace(/[ \t]\/\/ .*$/gm, '');
const PAGE = strip(read(appPath('app/arena/page.tsx'))); const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;

test('U1. only the new key is read, in three places; the old one is not', () => {
  assert.equal([...PAGE.matchAll(/t\('ARENA_READ_STALE_CLIENT2'\)/g)].length, 3, 'the new key is not read in exactly three places');
  assert.equal(/t\('ARENA_READ_STALE_CLIENT'\)/.test(PAGE), false, 'the old key is still read');
  assert.ok(/const readStale = readError !== '' && readError === t\('ARENA_READ_STALE_CLIENT2'\);/.test(PAGE), 'readStale is not "the stale line is on screen"');
});

test('U2. Update now writes the note and the loop mark before it reloads; the button follows the line; the QA switch is not in production', () => {
  const u = PAGE.slice(PAGE.indexOf('const updateNow = () => {'), PAGE.indexOf('const updateNow = () => {') + 520);
  const note = u.indexOf('sessionStorage.setItem(STALE_RERUN_KEY'), mark = u.indexOf('sessionStorage.setItem(STALE_RELOADED_KEY'), reload = u.indexOf('window.location.reload()');
  assert.ok(note > 0 && mark > note && reload > mark, 'order: note, loop mark, reload');
  assert.ok(/readStale &&/.test(PAGE) && /onClick=\{updateNow\}/.test(PAGE), 'the Update now button is not shown only with the stale line');
  assert.ok(/if \(process\.env\.NEXT_PUBLIC_APP_ENV === 'prod'\) return;/.test(PAGE) && /__LHQ_QA_FORCE_ARENA_STALE__/.test(PAGE), 'the QA switch is not fenced from production');
});

test('U3. keys and the held migration 20261210u', () => {
  assert.equal(EN.ARENA_READ_STALE_CLIENT2, 'A newer version is ready.'); assert.equal(REST.ARENA_READ_STALE_CLIENT2, EN.ARENA_READ_STALE_CLIENT2, 'the two defaults files differ'); assert.equal(REST.ARENA_READ_STALE_CLIENT, EN.ARENA_READ_STALE_CLIENT, 'the old key differs between the files');
  const keys = read('lib/labelKeys.ts'); assert.ok(keys.includes("'ARENA_READ_STALE_CLIENT2'") && keys.includes("'ARENA_READ_STALE_CLIENT'"), 'a key is not registered');
  const sql = read('supabase/migrations/20261210u_labels_arena_update_now.sql'); assert.match(sql, /NOT YET APPLIED/);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p);
  for (const [name, b] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
    const rows = [...b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)]; const mine = rows.filter((r) => r[1] === 'ARENA_READ_STALE_CLIENT2');
    assert.deepEqual(mine.map((r) => r[2]).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: locales`); assert.equal(mine.find((r) => r[2] === 'en')![3].replace(/''/g, "'"), EN.ARENA_READ_STALE_CLIENT2, `${name}: English differs from the default`);
    assert.equal(rows.some((r) => r[1] === 'ARENA_READ_STALE_CLIENT'), false, `${name}: the migration still writes the old key`);
  }
});
