/* QA: PR #3286, migration 20261215d_function_settings_recorded.sql: records function settings both projects already carry. It must stay a no-op on those databases: nothing but `alter function ... set search_path | timezone`, found by NAME in schema public, safe to run twice.
 *   F1  shape: NOT YET APPLIED header; outside the two do-blocks only comments; PROD block before DEV block; each block is one `do $$ ... end $$;`
 *   F2  statements: every executed statement is `alter function %s set search_path = ...` or `set timezone = 'UTC'`; no create, drop, grant, revoke, insert, update, delete, truncate or other alter
 *   F3  lookup: each loop finds functions by name in schema public with prokind 'f' (no guessed signatures) and uses the function's own regprocedure
 *   F4  names: every PROD name is a function that another migration CREATES; every DEV name is one too, except the six lhq_dev_ functions that exist only in the dev project (named here so a seventh cannot slip in unseen); each DEV name is its PROD name with lhq_ -> lhq_dev_
 *   F5  values: search_path = public everywhere except lhq_password_after_confirmation (empty); timezone UTC only on the two period functions
 * WHAT THIS CANNOT PROVE: what the two live databases carry today (PM's read-only check on 2026-12-11 08:10Z), or that the loops find the functions (that needs the database). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../supabase/migrations/', import.meta.url); const FILE = '20261215d_function_settings_recorded.sql';
const sql = readFileSync(new URL(FILE, DIR), 'utf8').replace(/\r\n/g, '\n');
const others = readdirSync(DIR).filter((f) => f.endsWith('.sql') && f !== FILE).map((f) => readFileSync(new URL(f, DIR), 'utf8')).join('\n');
const noComments = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
const blocks = [...noComments.matchAll(/do \$\$[\s\S]*?end \$\$;/g)].map((m) => m[0]);
const namesOf = (b: string) => [...b.matchAll(/'([a-z_0-9]+)'/g)].map((m) => m[1]).filter((n) => /[a-z]/.test(n) && !['f', 'public', 'UTC'].includes(n) && n !== n.toUpperCase());
const created = (n: string) => new RegExp('function\\s+(public\\.)?"?' + n + '"?\\s*\\(', 'i').test(others);
const DEV_ONLY = ['lhq_dev_ai_spend_all_since', 'lhq_dev_ai_spend_user_since', 'lhq_dev_enforce_active_alert_cap', 'lhq_dev_enforce_row_cap', 'lhq_dev_record_api_health', 'lhq_dev_trial_fingerprint'];

test('F1. shape: not applied header, comments outside, a PROD block then a DEV block, one do-block each', () => {
  assert.match(sql.split('\n')[0], /NOT YET APPLIED/); assert.equal(blocks.length, 2, `${blocks.length} do-blocks`);
  assert.equal(noComments.replace(/do \$\$[\s\S]*?end \$\$;/g, '').trim(), '', 'something other than comments sits outside the do-blocks');
  assert.ok(sql.indexOf('===== PROD =====') > 0 && sql.indexOf('===== DEV =====') > sql.indexOf('===== PROD ====='), 'the PROD / DEV markers');
  assert.ok(noComments.indexOf(blocks[0]) < noComments.indexOf(blocks[1]) && /lhq_dev_/.test(blocks[1]) && !/lhq_dev_/.test(blocks[0]), 'the first block is PROD and the second is DEV');
});

test('F2. statements: only alter function ... set search_path | timezone; nothing destructive', () => {
  const body = blocks.join('\n');
  assert.equal(/\b(create|drop|grant|revoke|insert|update|delete|truncate)\b/i.test(body.replace(/'[^']*'/g, "''")), false, 'a statement other than alter function is in the file');
  const execs = [...body.matchAll(/execute format\(\s*'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));
  assert.ok(execs.length >= 6, `CONTROL: only ${execs.length} execute statements found`);
  for (const e of execs) assert.ok(/^alter function %s set (search_path = (public|'')|timezone = 'UTC')$/.test(e), `an executed statement is not a plain setting: ${e}`);
  assert.equal([...body.matchAll(/\bexecute\b/g)].length, execs.length, 'an execute is not an alter function format()');
});

test('F3. lookup: by name, in schema public, plain functions, the function\'s own identity', () => {
  for (const b of blocks) {
    const loops = [...b.matchAll(/for r in[\s\S]*?loop/g)].map((m) => m[0]); assert.ok(loops.length >= 3, `${loops.length} loops`);
    for (const l of loops) { assert.ok(/n\.nspname = 'public'/.test(l) && /p\.prokind = 'f'/.test(l) && /p\.proname (in|=) /.test(l) && /p\.oid::regprocedure as fn/.test(l), `a lookup is not by name in public: ${l.slice(0, 80)}`); }
  }
});

test('F4. names: created by another migration, except the six dev-only ones; DEV mirrors PROD', () => {
  const prod = namesOf(blocks[0]), dev = namesOf(blocks[1]); assert.ok(prod.length >= 17 && dev.length >= 17, `${prod.length} / ${dev.length} names`);
  assert.deepEqual(prod.filter((n) => !created(n)), [], 'a PROD name is not created by any migration');
  assert.deepEqual(dev.filter((n) => !created(n)).sort(), [...DEV_ONLY].sort(), 'the DEV names that no migration creates changed');
  const mirror = (n: string) => n.replace(/^lhq_(?!dev_)/, 'lhq_dev_'); assert.deepEqual(prod.map(mirror).filter((n) => !dev.includes(n)), [], 'a PROD name has no DEV twin');
});

test('F5. values: search_path public except one empty; timezone UTC only on the two period functions', () => {
  for (const b of blocks) {
    const loops = [...b.matchAll(/for r in([\s\S]*?)end loop;/g)].map((m) => m[1]);
    const withTz = loops.filter((l) => /set timezone/.test(l)); assert.equal(withTz.length, 1, 'timezone is set in more or fewer loops than one');
    assert.deepEqual(namesOf(withTz[0]).map((n) => n.replace('lhq_dev_', 'lhq_')).sort(), ['lhq_add_period', 'lhq_extend_subscription'], 'timezone is set on other functions');
    const empty = loops.filter((l) => /set search_path = ''''/.test(l)); assert.equal(empty.length, 1); assert.deepEqual(namesOf(empty[0]).map((n) => n.replace('lhq_dev_', 'lhq_')), ['lhq_password_after_confirmation'], 'the empty search_path is on another function');
  }
});
