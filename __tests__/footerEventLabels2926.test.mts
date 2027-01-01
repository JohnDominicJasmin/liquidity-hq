/* QA: PR #2926, the footer disclosures and calendar event names became labels. English must read as before; every key has five languages in both blocks; an event name the app
 * does not know is shown as sent. WHAT IT CANNOT PROVE: that the translations are right (the footer ones are legal wording and wait for the owner), or how the pages look. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eventName } from '../lib/eventName.ts';
import { readdirSync as __readdirSync, readFileSync as __readFileSync } from 'node:fs';
/* #3778: an older held label file's English row is judged by the NEWEST migration that carries that key (a later held file may rewrite it on purpose): the English the database will end up with must equal the shipped default */
const laterEn = (key: string): string | undefined => { const dir = new URL('../supabase/migrations/', import.meta.url); let found: string | undefined; for (const f of __readdirSync(dir).sort()) { const sql = __readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n'); const m = new RegExp(`\\('${key}','en','((?:[^']|'')*)'\\)`).exec(sql); if (m) found = m[1].replace(/''/g, "'"); } return found; };

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const sql = read('supabase/migrations/20261208d_labels_footer_events_privacy.sql');
const block = (table: string) => {
  const from = sql.indexOf(`insert into ${table} (`); const to = sql.indexOf('on conflict', from);
  return [...sql.slice(from, to).matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)].map((m) => ({ key: m[1], locale: m[2], value: m[3].replace(/''/g, "'") }));
};
const NEW = ['PF_DISCLAIMER_TEXT', 'PF_BODY_EDUCATIONAL', 'PF_BODY_TRADING_RISK', 'PF_BODY_NO_ADVICE', 'PF_BODY_DATA', 'PF_BODY_NO_AFFILIATION', 'ECON_EVENT_FOMC', 'ECON_EVENT_NFP', 'ECON_EVENT_CPI', 'ECON_EVENT_PPI', 'ECON_EVENT_PCE', 'ECON_EVENT_GDP', 'ECON_EVENT_RETAIL', 'ECON_EVENT_FED', 'PRIVACY_SECTION_INTERNATIONAL_USERS_BODY'];

test('every key has a row in five languages in both blocks, and the English row is the built-in English', () => {
  for (const table of ['lhq_labels', 'lhq_dev_labels']) {
    const rows = block(table);
    assert.equal(rows.length, NEW.length * 5, `${table}: ${rows.length} rows`);
    for (const key of NEW) {
      assert.deepEqual(rows.filter((r) => r.key === key).map((r) => r.locale).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${table} ${key}`);
      assert.equal(laterEn(key) ?? rows.find((r) => r.key === key && r.locale === 'en')!.value, EN[key], `${table} ${key}: the English row changes the page`);
      for (const r of rows.filter((x) => x.key === key && x.locale !== 'en')) assert.notEqual(r.value, EN[key], `${table} ${key} ${r.locale} is still English`);
    }
  }
});

test('the footer disclaimer reads as it did before, and the footer draws the labels', () => {
  assert.equal(EN.PF_DISCLAIMER_TEXT, 'LiquidityHQ provides data analytics and software tools for informational purposes only. This is not financial, investment, or trading advice. Past performance does not guarantee future results. Trade at your own risk.');
  const footer = read('components/PlatformFooter.tsx');
  assert.match(footer, /\{t\('PF_DISCLAIMER_TEXT'\)\}/);
  for (const key of NEW.filter((k) => k.startsWith('PF_BODY_'))) assert.ok(footer.includes(`bodyKey: '${key}'`), `${key} is not drawn`);
});

test('every event name the calendar sends is translated; an unknown one is shown as sent', () => {
  const route = read('app/api/econ-calendar/route.ts');
  const table = route.slice(route.indexOf('FOMC:'), route.indexOf('};', route.indexOf('FOMC:')));
  const names = [...table.matchAll(/:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(names.length >= 8, `CONTROL: only ${names.length} event names read from the route`);
  const t = ((key: string) => `T:${key}`) as Parameters<typeof eventName>[1];
  for (const name of names) {
    const shown = eventName(name, t);
    assert.match(shown, /^T:ECON_EVENT_/, `${name} is not translated`);
    assert.equal(EN[shown.slice(2)], name, `${name}: the English label differs from what the calendar sends`);
  }
  assert.equal(eventName('Some Other Release', t), 'Some Other Release');
});
