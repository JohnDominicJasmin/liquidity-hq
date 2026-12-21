/* QA: PR #3445 (142y), the label UPGRADE_PURCHASE_PENDING_LATE and the migration that delivers it (supabase/migrations/20261221a, held by PM).
 *   M1 the English row of the PROD block and of the DEV block equals the shipped default (en and rest): the page shows the same words before and after the migration
 *   M2 both blocks carry all five languages (en, ko, zh, ru, ar), each different from English, each naming Pro and no address
 *   M3 the English line names no email address and no "support", and sends the buyer to Settings
 * NOT covered here: applying the migration to a database (PM's step). The runner spec upgrade-pending-late puts the DEV English row into the LOCAL table and shows the page with it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sql = read('supabase/migrations/20261221a_labels_upgrade_other_email_steps.sql');
const prod = sql.slice(sql.indexOf('===================== PROD'), sql.indexOf('===================== DEV')), dev = sql.slice(sql.indexOf('===================== DEV'));
const rows = (b: string) => new Map([...b.matchAll(/\('UPGRADE_PURCHASE_PENDING_LATE','([a-z]{2})','((?:[^']|'')*)'\)/g)].map((m) => [m[1], m[2].replace(/''/g, "'")]));
const EN = (JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>).UPGRADE_PURCHASE_PENDING_LATE, REST = (JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>).UPGRADE_PURCHASE_PENDING_LATE;

test('M1. the migration\'s English row is the shipped default, in PROD and in DEV', () => {
  assert.ok(prod.length > 100 && dev.length > 100, 'CONTROL: a block was not found');
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) assert.equal(rows(b).get('en'), EN, `${name}: the English row differs from labelDefaults.en.json`);
  assert.equal(REST, EN, 'labelDefaults.rest.json differs from labelDefaults.en.json');
});

test('M2. five languages in each block, each its own text, each naming Pro and no address', () => {
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
    const r = rows(b); assert.deepEqual([...r.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: languages`);
    for (const [l, v] of r) { assert.ok(/Pro/.test(v), `${name} ${l}: does not name Pro`); assert.ok(!/@|support/i.test(v), `${name} ${l}: names an address or support`); if (l !== 'en') assert.notEqual(v, EN, `${name} ${l}: left in English`); }
  }
  assert.deepEqual([...rows(prod).entries()].sort(), [...rows(dev).entries()].sort(), 'PROD and DEV blocks differ');
});

test('M3. the English line sends the buyer to Settings and names no address and no support', () => {
  assert.match(EN, /Settings/); assert.match(EN, /another email/i); assert.ok(!/@|support|contact/i.test(EN), EN);
});
