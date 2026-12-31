import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readdirSync as __readdirSync, readFileSync as __readFileSync } from 'node:fs';
/* #3778: an older held label file's English row is judged by the NEWEST migration that carries that key (a later held file may rewrite it on purpose): the English the database will end up with must equal the shipped default */
const laterEn = (key: string): string | undefined => { const dir = new URL('../supabase/migrations/', import.meta.url); let found: string | undefined; for (const f of __readdirSync(dir).sort()) { const sql = __readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n'); const m = new RegExp(`\\('${key}','en','((?:[^']|'')*)'\\)`).exec(sql); if (m) found = m[1].replace(/''/g, "'"); } return found; };

/* #2323, then #2967: /privacy must say what is true about deleting an account. It used to be "if you ASK us" (there was no control); Settings now has one, so the retention and
   rights paragraphs say you delete it yourself, in the English default and in the migration's five locales, both projects. */
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const RETENTION = 'PRIVACY_SECTION_DATA_RETENTION_BODY';
const RIGHTS = 'PRIVACY_SECTION_YOUR_RIGHTS_BODY';
const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const sql = read('supabase/migrations/20261208o_labels_delete_account.sql');
const devAt = sql.indexOf('= DEV =');
const sqlY = read('supabase/migrations/20261208y_labels_download_data.sql');   // the rights paragraph's LAST row (it follows 20261208o)
const devAtY = sqlY.indexOf('= DEV =');
const rows = (block: string, key: string) => Object.fromEntries([...block.matchAll(new RegExp(`\\('${key}','([a-z]{2})','((?:[^']|'')*)'\\)`, 'g'))].map((m) => [m[1], m[2].replace(/''/g, "'")]));
const LOCALES = ['ar', 'en', 'ko', 'ru', 'zh'];

test('P1. the English text says you delete it yourself in Settings, names what is kept, and no longer says to ask us', () => {
  assert.match(en[RETENTION], /You can delete your account yourself in Settings/);
  assert.doesNotMatch(en[RETENTION], /ask us to delete/i);
  assert.match(en[RETENTION], /tax law/); assert.match(en[RETENTION], /fingerprint of the email address/);
  /* RE-ANCHORED for #3204: Download my data ships in the same group, so the rights paragraph names both (row in 20261208y). */
  assert.match(en[RIGHTS], /You can download your data and delete your account yourself in Settings/);
  assert.match(en[RIGHTS], /within 30 days/);
});

test('P2. the migration has both keys for en, ko, zh, ru and ar in BOTH blocks, with the same text', () => {
  assert.ok(devAt > 0, 'CONTROL: the DEV block was found');
  for (const key of [RETENTION, RIGHTS]) {
    const prod = rows(sql.slice(0, devAt), key); const dev = rows(sql.slice(devAt), key);
    assert.deepEqual(Object.keys(prod).sort(), LOCALES, key); assert.deepEqual(Object.keys(dev).sort(), LOCALES, key);
    for (const l of LOCALES) { assert.ok(prod[l].length > 60, `${key} ${l} is empty or tiny`); assert.equal(prod[l], dev[l], `${key} ${l}: prod and dev differ`); }
    for (const l of ['ko', 'zh', 'ru', 'ar']) assert.notEqual(prod[l], prod.en, `${key} ${l} is a copy of English`);
  }
});

test('P3. the migration English rows equal the shipped English defaults (a stale database row would keep the old sentence on screen)', () => {
  assert.equal(laterEn(RETENTION) ?? rows(sql.slice(0, devAt), RETENTION).en, en[RETENTION], RETENTION);   // a later held file (20261231g) rewrites it
  assert.ok(devAtY > 0, 'CONTROL: the DEV block of 20261208y was found');
  assert.equal(rows(sqlY.slice(0, devAtY), RIGHTS).en, en[RIGHTS], RIGHTS);   // the later migration decides what the database holds
  assert.equal(rows(sqlY.slice(devAtY), RIGHTS).en, en[RIGHTS], `${RIGHTS} (DEV block)`);
  for (const l of ['ko', 'zh', 'ru', 'ar']) assert.equal(rows(sqlY.slice(0, devAtY), RIGHTS)[l], rows(sqlY.slice(devAtY), RIGHTS)[l], `${RIGHTS} ${l}: prod and dev differ in 20261208y`);
});

test('P4. the migration is not destructive', () => {
  assert.doesNotMatch(sql, /\bdelete\s+from\b|\bdrop\s+table\b|\btruncate\b/i);
});

test('P5. the promise has a control behind it: Settings offers the delete and the server route exists', () => {
  assert.match(read('app/(main)/settings/page.tsx'), /<DeleteAccount\b/);
  assert.match(read('app/api/account/delete/route.ts'), /export async function POST/);
});
