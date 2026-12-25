/* QA: the live label check's compare (qa/tools/labelCompare.mjs, PM 2026-12-25). Pure: tables in, differences out; every expectation is worked out by hand.
 *   C1 en: a table text that is not the default is "text"; equal is nothing; a key only the table has is db-only (listed, not a difference); a default the table lacks is counted as info only
 *   C2 ko/zh/ru: a shipped key the table lacks, or has empty or only spaces, is "missing"; a different {placeholder} set is "placeholder"; the same words in another order are NOT a difference
 *   C3 an explained difference needs a file name: listed with its file, not red; an entry with no file or a short one explains nothing; an entry that no longer differs is stale
 *   C4 no text appears in the result (only locale, key, kind, file)
 *   M1 planted defects in the compare, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { compareLabels, placeholders } from '../qa/tools/labelCompare.mjs';

const defaults = { A: 'Hello {name}', B: 'Plain', C: '{n} of {m}', D: 'Four' };
const clean = (over: Record<string, Record<string, string | undefined>> = {}) => ({ en: { ...defaults }, ko: { ...defaults, A: '안녕 {name}', C: '{m} 중 {n}' }, zh: { ...defaults }, ru: { ...defaults }, ...over });
type Tables = Parameters<typeof compareLabels>[0]['tables'];
const run = (tables: unknown, explained: unknown[] = [], impl: typeof compareLabels = compareLabels) => impl({ defaults, tables: tables as Tables, explained: explained as never });

test('C1. en: text differences, db-only rows, defaults the table lacks', () => {
  const r = run(clean({ en: { ...defaults, B: 'Plain!', Z: 'only in the table' } as never }));
  assert.deepEqual(r.differences.filter((d) => d.locale === 'en'), [{ locale: 'en', key: 'B', kind: 'text' }]);
  assert.deepEqual(r.info.dbOnly, ['Z']);
  const r2 = run(clean({ en: { A: defaults.A } as never }));
  assert.equal(r2.info.enNotInTable, 3); assert.deepEqual(r2.differences.filter((d) => d.locale === 'en'), []);
  assert.deepEqual(run(clean()).differences, [], 'a table equal to the defaults has no difference');
});

test('C2. ko/zh/ru: missing, empty, placeholder differences; word order is not one', () => {
  const t = clean({ ko: { A: '안녕 {name}', B: '   ', C: '{n} of {x}' } as never, zh: { A: 'Hello {name}', B: 'Plain', C: '{n} of {m}', D: 'Four', Q: 'extra' } as never, ru: { A: 'Hi', B: 'Plain', C: '{m} из {n}', D: 'Four' } as never });
  const d = run(t).differences.map((x) => `${x.locale}:${x.key}:${x.kind}`).sort();
  assert.deepEqual(d, ['ko:B:missing', 'ko:C:placeholder', 'ko:D:missing', 'ru:A:placeholder'].sort());
  assert.equal(placeholders('{b} and {a}'), placeholders('{a} then {b}'));
  assert.notEqual(placeholders('{a}'), placeholders('{a} {a2}'));
});

test('C3. explained needs a file; stale entries are reported', () => {
  const t = clean({ en: { ...defaults, B: 'x' } as never, ko: { A: '안녕 {name}', B: 'Plain', C: '{n} {m}' } as never });
  const ex = [{ locale: 'en', key: 'B', kind: 'text', file: '20261223b_labels_terms.sql' }, { locale: 'ko', key: 'D', kind: 'missing', file: '' }, { locale: 'zh', key: 'A', kind: 'missing', file: '20261224a_labels_missing_translations.sql' }];
  const r = run(t, ex);
  assert.deepEqual(r.explained.map((x) => `${x.locale}:${x.key}:${(x as { file?: string }).file}`), ['en:B:20261223b_labels_terms.sql']);
  assert.deepEqual(r.unexplained.map((x) => `${x.locale}:${x.key}:${x.kind}`), ['ko:D:missing']);
  assert.deepEqual(r.stale.map((x: { locale: string; key: string }) => `${x.locale}:${x.key}`).sort(), ['ko:D', 'zh:A']);
});

test('C3b. a dead key may be an exception with its reason; a short or empty reason explains nothing', () => {
  const t = clean({ ko: { A: '안녕 {name}', B: 'Plain', C: '{n} of {x}', D: 'Four' } as never });
  const r = run(t, [{ locale: 'ko', key: 'C', kind: 'placeholder', exception: 'dead key: no code reads it, the page reads C2' }]);
  assert.deepEqual(r.unexplained, []); assert.equal(r.explained.length, 1);
  const r2 = run(t, [{ locale: 'ko', key: 'C', kind: 'placeholder', exception: 'dead' }]);
  assert.equal(r2.unexplained.length, 1);
});

test('C4. no text in the result', () => {
  const secret = 'SECRET-WORDS-123';
  const r = run(clean({ en: { ...defaults, B: secret } as never, ko: { A: secret } as never }), [{ locale: 'en', key: 'B', kind: 'text', file: '20261224a_x.sql' }]);
  assert.ok(!JSON.stringify(r).includes(secret), 'a table text leaked into the result');
  assert.ok(!JSON.stringify(r).includes('Hello'), 'a default text leaked into the result');
});

test('M1. planted defects in the compare turn a test above red', async () => {
  const src = readFileSync(new URL('../qa/tools/labelCompare.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const muts: Array<[string, string, string]> = [
    ['en text difference not reported', "if (en[key] !== defaults[key]) differences.push({ locale: 'en', key, kind: 'text' });", ''],
    ['missing not reported', "differences.push({ locale, key, kind: 'missing' }); continue;", 'continue;'],
    ['empty text counts as present', "String(v).trim() === ''", 'false'],
    ['placeholder compare dropped', "if (placeholders(v) !== placeholders(defaults[key])) differences.push({ locale, key, kind: 'placeholder' });", ''],
    ['placeholder order matters', '.sort().join', '.join'],
    ['db-only counted as a difference', 'info.dbOnly.push(key); continue;', "differences.push({ locale: 'en', key, kind: 'text' }); continue;"],
    ['explained without a file', "typeof e.file === 'string' && e.file.length > 5", 'e'],
    ['an exception with a one-word reason explains', 'e.exception.length > 20', 'e.exception.length > 0'],
    ['an exception is ignored', "typeof e.exception === 'string' && ", 'false && '],
    ['stale never reported', 'const stale = explained.filter', 'const stale = [].filter'],
    ['text leaks into the result', "differences.push({ locale: 'en', key, kind: 'text' });", "differences.push({ locale: 'en', key, kind: 'text', was: en[key] });"],
  ];
  const made: string[] = [];
  try {
    for (const [name, from, to] of muts) {
      const out = src.replace(from, () => to); assert.notEqual(out, src, `mutation did not apply: ${name}`);
      const file = `qa/tools/.mut-labelCompare-${made.length}.mjs`; made.push(file); writeFileSync(new URL(`../${file}`, import.meta.url), out);
      const mod = await import(`../${file}`) as { compareLabels: typeof compareLabels };
      let red = false;
      for (const fn of [
        () => { const r = run(clean({ en: { ...defaults, B: 'Plain!', Z: 'z' } as never }), [], mod.compareLabels); assert.deepEqual(r.differences.filter((d) => d.locale === 'en'), [{ locale: 'en', key: 'B', kind: 'text' }]); assert.deepEqual(r.info.dbOnly, ['Z']); },
        () => { const r = run(clean({ ko: { A: '안녕 {name}', B: '   ', C: '{n} of {x}' } as never }), [], mod.compareLabels); assert.deepEqual(r.differences.filter((d) => d.locale === 'ko').map((x) => `${x.key}:${x.kind}`).sort(), ['B:missing', 'C:placeholder', 'D:missing']); },
        () => { const r = run(clean({ ko: { A: '안녕 {name}', B: 'Plain', C: '{m} 중 {n}', D: 'Four' } as never }), [], mod.compareLabels); assert.deepEqual(r.differences.filter((d) => d.locale === 'ko'), []); },
        () => { const t = clean({ en: { ...defaults, B: 'x' } as never }); const r = run(t, [{ locale: 'en', key: 'B', kind: 'text', file: '' }, { locale: 'zh', key: 'A', kind: 'missing', file: '20261224a_x.sql' }], mod.compareLabels); assert.deepEqual(r.explained, []); assert.equal(r.unexplained.length, 1); assert.equal(r.stale.length, 2); },
        () => { const t = clean({ ko: { A: '안녕 {name}', B: 'Plain', C: '{n} of {x}', D: 'Four' } as never }); const a = run(t, [{ locale: 'ko', key: 'C', kind: 'placeholder', exception: 'dead key: no code reads it, the page reads C2' }], mod.compareLabels); assert.deepEqual(a.unexplained, []); const b = run(t, [{ locale: 'ko', key: 'C', kind: 'placeholder', exception: 'dead' }], mod.compareLabels); assert.equal(b.unexplained.length, 1); },
        () => { const r = run(clean({ en: { ...defaults, B: 'SECRET-WORDS' } as never }), [], mod.compareLabels); assert.ok(!JSON.stringify(r).includes('SECRET-WORDS')); },
      ]) { try { fn(); } catch { red = true; } }
      assert.ok(red, `NOT caught: ${name}`);
    }
    for (const fn of [() => 0]) fn();
  } finally { for (const f of made) rmSync(new URL(`../${f}`, import.meta.url), { force: true }); }
});
