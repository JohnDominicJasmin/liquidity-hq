/* QA (1 Jan): the password rules and the set-up checklist say "Met / Not met yet" and "Done / To do" to a screen reader instead of leaning on a tick or circle (#3778, row 318 of #3767). The real rule list (lib/passwordPolicy.ts), the real English defaults and the label file 20261231c are read.
 *   K1  PasswordField: each rule's dot is aria-hidden, a visually hidden span with PASSWORD_RULE_MET_SR / PASSWORD_RULE_NOT_MET_SR and ", " comes right before the rule text, and nothing in the file is a live region (a rule turning met while typing is not read out)
 *   K2  the spoken line of every rule for a weak and for a strong password, built from the real PASSWORD_RULES and the English defaults ("Not met yet, At least 12 characters", "Met, One lowercase letter", ...)
 *   K3  SetupChecklist: the checkbox mark is aria-hidden, the hidden span with SETUP_CHECKLIST_DONE_SR / SETUP_CHECKLIST_TODO_SR and ", " sits between the mark and the label, and no live region
 *   K4  the four keys: registered, English defaults Met / Not met yet / Done / To do in the full and the critical default files (identical), absent from the rest file
 *   K5  migration 20261231c: 16 rows (4 keys x en, ko, zh, ru) in the live block and the same 16 in the dev block, values equal to the md5s in its header, the English ones equal to the defaults, upserts only, nothing else touched
 * WHAT IT CANNOT PROVE: what a screen reader announces (the browser cells), that the migration was applied anywhere (it is held; this reads the file). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PASSWORD_RULES, PASSWORD_MIN_LENGTH } from '../lib/passwordPolicy.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const CRIT = JSON.parse(read('lib/labelDefaults.critical.json')) as Record<string, string>;
const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
const KEYS = read('lib/labelKeys.ts');
const SR_KEYS = ['PASSWORD_RULE_MET_SR', 'PASSWORD_RULE_NOT_MET_SR', 'SETUP_CHECKLIST_DONE_SR', 'SETUP_CHECKLIST_TODO_SR'];

test('spokenMarks318 K1. PasswordField: the dot is hidden, the spoken state comes right before the rule, the list is no live region', () => {
  const src = read('components/PasswordField.tsx');
  const dot = src.indexOf('<span className="pw-rule-dot" aria-hidden="true">{met ? \'✓\' : \'○\'}</span>'); assert.ok(dot > 0, 'the rule\'s dot is not aria-hidden (or its marks changed)');
  const sr = src.indexOf("<span className=\"sr-only\">{t(met ? 'PASSWORD_RULE_MET_SR' : 'PASSWORD_RULE_NOT_MET_SR')}, </span>");
  const text = src.indexOf("{t(rule.key, { n: PASSWORD_MIN_LENGTH })}");
  assert.ok(sr > dot && text > sr, 'the spoken state must follow the dot and come before the rule text');
  assert.ok(src.includes('<div className="pw-rules">'), 'CONTROL: the rules list container moved');
  for (const live of ['aria-live', 'role="status"', 'role="alert"', 'aria-atomic', 'aria-relevant']) assert.equal(src.includes(live), false, `PasswordField must have no live region (${live})`);
  assert.ok(src.includes('const met = rule.test(value);'), 'the state is the rule\'s own test of the typed value');
});

test('spokenMarks318 K2. the spoken line of every rule, for a weak and a strong password', () => {
  assert.equal(PASSWORD_RULES.length, 4, 'CONTROL: four rules');
  const spoken = (value: string) => PASSWORD_RULES.map((rule) => `${rule.test(value) ? EN.PASSWORD_RULE_MET_SR : EN.PASSWORD_RULE_NOT_MET_SR}, ${EN[rule.key].replace('{n}', String(PASSWORD_MIN_LENGTH))}`);
  assert.deepEqual(spoken('abc'), ['Not met yet, At least 12 characters', 'Met, One lowercase letter', 'Not met yet, One uppercase letter', 'Not met yet, One number']);
  assert.deepEqual(spoken('Abcdefghij1k'), ['Met, At least 12 characters', 'Met, One lowercase letter', 'Met, One uppercase letter', 'Met, One number']);
  assert.deepEqual(spoken('ABCDEFGHIJKL'), ['Met, At least 12 characters', 'Not met yet, One lowercase letter', 'Met, One uppercase letter', 'Not met yet, One number']);
  assert.ok(spoken('Abcdefghij1').every((l, i) => (i === 0) === l.startsWith('Not met yet')), 'eleven characters: only the length rule is not met');
});

test('spokenMarks318 K3. SetupChecklist: the mark is hidden, the spoken state sits between the mark and the label, no live region', () => {
  const src = read('components/SetupChecklist.tsx');
  const chk = src.indexOf('<span className="ob-cl-chk" aria-hidden="true">{done ? \'✓\' : \'○\'}</span>'); assert.ok(chk > 0, 'the checkbox mark is not aria-hidden (or its marks changed)');
  const sr = src.indexOf("<span className=\"sr-only\">{t(done ? 'SETUP_CHECKLIST_DONE_SR' : 'SETUP_CHECKLIST_TODO_SR')}, </span>");
  const lbl = src.indexOf('<span className="ob-cl-lbl">{t(item.labelKey)}</span>');
  assert.ok(chk > 0 && sr > chk && lbl > sr, 'the order must be mark, spoken state, label');
  assert.ok(src.includes('const done = state[item.key];'), 'the state is the onboarding state of the item');
  for (const live of ['aria-live', 'role="status"', 'role="alert"', 'aria-atomic']) assert.equal(src.includes(live), false, `SetupChecklist must have no live region (${live})`);
});

test('spokenMarks318 K4. the four keys: registered, plain English in the full and critical files, not in the rest file', () => {
  const want: Record<string, string> = { PASSWORD_RULE_MET_SR: 'Met', PASSWORD_RULE_NOT_MET_SR: 'Not met yet', SETUP_CHECKLIST_DONE_SR: 'Done', SETUP_CHECKLIST_TODO_SR: 'To do' };
  for (const k of SR_KEYS) {
    assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`); assert.equal(EN[k], want[k], `${k}: English default`); assert.equal(CRIT[k], EN[k], `${k}: the critical file must hold the same value`); assert.equal(k in REST, false, `${k} must not be in the rest file`);
  }
});

test('spokenMarks318 K5. migration 20261231c: 16 rows in each block, the md5s of its header, the English defaults, upserts only', () => {
  const sql = read('supabase/migrations/20261231c_labels_tick_list_spoken_names.sql');
  const p = sql.indexOf('-- ===================== PROD'); const d = sql.indexOf('-- ===================== DEV'); assert.ok(p > 0 && d > p, 'CONTROL: the two blocks were not found');
  const rows = (t: string) => [...t.matchAll(/\('([A-Z_]+)','(en|ko|zh|ru)','((?:[^']|'')*)'\)/g)].map((m) => [m[1], m[2], m[3].replace(/''/g, "'")] as const);
  const prod = rows(sql.slice(p, d)); const dev = rows(sql.slice(d));
  assert.equal(prod.length, 16, 'the live block holds 16 rows'); assert.equal(dev.length, 16, 'the dev block holds 16 rows');
  assert.deepEqual(dev, prod, 'the two blocks hold the same rows');
  assert.deepEqual([...new Set(prod.map((r) => r[0]))].sort(), [...SR_KEYS].sort()); for (const k of SR_KEYS) assert.deepEqual(prod.filter((r) => r[0] === k).map((r) => r[1]), ['en', 'ko', 'zh', 'ru'], `${k}: en, ko, zh, ru in this order`);
  const hdr = [...sql.slice(0, p).matchAll(/^--   ([A-Z_]+) (en|ko|zh|ru) ([0-9a-f]{32})$/gm)]; assert.equal(hdr.length, 16, 'the header lists 16 md5s');
  for (const [, key, loc, md5] of hdr) { const row = prod.find((r) => r[0] === key && r[1] === loc); assert.ok(row, `${key} ${loc} is in the block`); assert.equal(createHash('md5').update(row![2]).digest('hex'), md5, `${key} ${loc}: the value does not match the md5 in the header`); }
  for (const r of prod.filter((x) => x[1] === 'en')) assert.equal(r[2], EN[r[0]], `${r[0]}: the English row equals the default`);
  assert.ok(prod.every((r) => r[2].trim().length > 0 && !/[{}]/.test(r[2])), 'no empty value and no placeholder in a spoken name');
  assert.equal(sql.split('insert into lhq_labels (key, locale, value) values').length - 1, 1); assert.equal(sql.split('insert into lhq_dev_labels (key, locale, value) values').length - 1, 1);
  assert.equal(sql.split('on conflict (key, locale) do update set value = excluded.value, updated_at = now();').length - 1, 2, 'both inserts are upserts');
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  assert.equal(/\b(delete|drop|truncate|alter|create|grant|revoke)\b/i.test(code), false, 'the file does more than add four labels');
  assert.equal((code.match(/\binsert into\b/gi) ?? []).length, 2); assert.equal(/\bupdate\s+(?!set)\w/i.test(code.replace(/do update set/gi, '')), false, 'no other update statement');
});
