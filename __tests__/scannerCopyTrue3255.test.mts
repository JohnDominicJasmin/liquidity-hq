/* QA: PR #3255 (the scanner copy says what the score is made of). C1 the /scanner explainer paragraph (SEO_SCANNER_P1_V2): funding, the long and short share and taker flow, a volume spike adds to it, no open interest, no
 * claim about where price will go; C2 the /scanner meta description (plain English in the layout): no "open interest", no "structure breaks", no grading claim; C3 the Markets grade tooltip (MARKETS_GRADE_TIP2): a rule of thumb, not a
 * tested edge, and what a dash means; C4 the held migration 20261214zn: both keys in five languages and both blocks, the English row equal to the default character for character, the other languages not English, still NOT YET APPLIED.
 * WHAT THIS CANNOT PROVE: the page on screen, the quality of the ko / zh / ru / ar drafts, or that PM applies the rows before the release deploy. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXPLAINERS } from '../lib/seoExplainers.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const unSql = (s: string) => s.replace(/''/g, "'");
const BAD = /open interest|\bOI\b|structure break|order-flow imbalance|funding extremes|grades what it finds/i;

test('C1. the scanner explainer paragraph: built from funding, the long and short share and taker flow; a volume spike adds; no open interest; states positioning, not a forecast', () => {
  const topics = read('lib/seoTopics.ts'); const at = topics.indexOf("title: 'SEO_SCANNER_TITLE'"); assert.ok(at > 0, 'CONTROL: the scanner topic was not found');
  const line = topics.slice(at, topics.indexOf('\n', at));
  assert.ok(line.includes("paras: ['SEO_SCANNER_P1_V2', 'SEO_SCANNER_P2']"), 'the topic does not print the V2 paragraph: ' + line);
  assert.ok(!/SEO_SCANNER_P1'/.test(line), 'the old paragraph key is printed again');
  const p = EN.SEO_SCANNER_P1_V2; assert.ok(p && p.length > 100, 'CONTROL: the default is missing');
  assert.doesNotMatch(p, BAD, p);
  for (const need of ['funding', 'long and short share', 'taker buy and sell flow', 'volume spike adding to it']) assert.ok(p.includes(need), `the paragraph does not say "${need}"`);
  assert.ok(/not what price will do/i.test(p), 'the sentence that this shows crowding and not where price goes is gone');
  assert.ok(Object.keys(EXPLAINERS).includes('scanner'), 'CONTROL: the scanner explainer is registered');
});

test('C2. the /scanner meta description says what the page does and nothing it does not', () => {
  const layout = read('app/(main)/scanner/layout.tsx');
  const want = 'Scans the major perpetual markets for crowded positioning from funding, long and short share and taker flow, ranked by a 0 to 100 squeeze score, with accumulation and distribution trackers and a multi-timeframe RSI view.';
  assert.ok(layout.includes(want), 'the meta description changed');
  assert.doesNotMatch(want, BAD); assert.ok(!/structure breaks|grades what it finds/.test(layout.replace(/\/\*[\s\S]*?\*\//g, '')), 'the old claim is still in the layout');
});

test('C3. the Markets grade tooltip: a rule of thumb, not a tested edge, and what a dash means; the old key is not printed', () => {
  const m = read('components/MarketsTerminal.tsx');
  assert.ok(m.includes("<Tip width={250} text={t('MARKETS_GRADE_TIP2')}>"), 'the grade header does not print the new tip'); assert.ok(!/MARKETS_GRADE_TIP'/.test(m), 'the old tip key is printed again');
  const t = EN.MARKETS_GRADE_TIP2;
  for (const need of ['A rule-of-thumb score from current readings, not a tested edge.', 'A dash means RSI, open interest or CVD has not been read yet.', 'mixed directions stay below A']) assert.ok(t.includes(need), `the tip does not say "${need}"`);
  assert.ok(/squeeze score, RSI extremes, OI trend and CVD divergence/.test(t), 'the tip no longer lists what the grade is made of');
});

test('C4. the held migration: both keys in five languages and both blocks, English equal to the default, the others not English, still held', () => {
  const sql = read('supabase/migrations/20261214zn_labels_scanner_copy_true.sql');
  assert.match(sql, /NOT YET APPLIED/);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p, 'PROD and DEV blocks');
  for (const [name, block] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
    assert.match(block, /on conflict \(key, locale\) do update set value = excluded\.value/, `${name}: not an upsert`);
    for (const key of ['SEO_SCANNER_P1_V2', 'MARKETS_GRADE_TIP2']) {
      const rowOf = (loc: string) => { const head = `('${key}','${loc}','`; const i = block.indexOf(head); if (i < 0) return undefined; let j = i + head.length; for (; j < block.length; j++) { if (block[j] === "'" && block[j + 1] === "'") { j++; continue; } if (block[j] === "'" && block[j + 1] === ')') break; } return unSql(block.slice(i + head.length, j)); };
      const rows = new Map(['ar', 'en', 'ko', 'ru', 'zh'].map((l) => [l, rowOf(l)] as const).filter((e) => e[1] !== undefined));
      assert.deepEqual([...rows.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name} ${key}: locales`);
      assert.equal(rows.get('en'), EN[key], `${name} ${key}: the English row is not the default, character for character`);
      for (const loc of ['ar', 'ko', 'ru', 'zh']) assert.notEqual(rows.get(loc), EN[key], `${name} ${key} ${loc}: the row is still English`);
    }
  }
});
