/* QA: PR #3259 (the Playbook says "some traders", names what is not measured). P1 the 26 rewritten plays: the English fallback in lib/secrets.ts equals the label default character for character, through the real key mapping; P2 each hedges in its own text and none keeps a
 * conspiracy or unmeasured-superlative phrase; P3 the 17 names that carried a claim are neutral; P4 play 16 no longer claims the lowest volume of the week; P5 no play gets the extra framing line any more; P6 the held migration carries the 43 new keys in five languages in both blocks,
 * the English row equal to the default.
 * KNOWN GAP (reported, not pinned): 29 older plays (3, 4, 6, 8, 10, 12, 14, 15, 17, 19-21, 23-28, 35-38, 42, 47, 48, 51, 53-55) were already shown unframed and are NOT part of this PR; several still state things as fact (8 "slaughter", 21 and 28 "They create...", 26, 15, 23).
 * WHAT THIS CANNOT PROVE: the page on screen, the ko / zh / ru / ar drafts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECRETS } from '../lib/secrets.ts';
import { SECRET_LABEL_KEYS } from '../lib/secretsLabels.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const CHANGED = [1, 2, 5, 7, 9, 11, 13, 16, 18, 22, 29, 30, 31, 32, 33, 34, 39, 40, 41, 43, 44, 45, 46, 49, 50, 52];
const play = (n: number) => SECRETS.find((s) => s.n === n)!;
const HEDGE = /(some|many) traders|traders (say|think|believe|watch|use|describe|treat|place|are)|not (been )?measured|rule of thumb|estimate/i;
const BAN = /the real (bosses|players|game|direction)|entire game|slaughter|only truth|lowest volume of the entire week|religion|engineer the cheapest|they (hunt|raid|want your|are hunting)|real bosses/i;

test('P1. the 26 rewritten plays: the English fallback equals the label default, name and text, through the real key mapping (NAME2 / TEXT2)', () => {
  assert.equal(SECRETS.length, 55); assert.equal(Object.keys(SECRET_LABEL_KEYS).length, 55);
  for (const n of CHANGED) {
    const k = SECRET_LABEL_KEYS[n]; assert.ok(k, 'play ' + n + ' has no keys'); assert.ok(k.text.endsWith('_TEXT2'), `play ${n}: the text key is still the old one (${k.text})`);
    assert.equal(EN[k.text], play(n).text, `play ${n}: the English fallback differs from ${k.text}`);
    assert.equal(EN[k.name], play(n).name, `play ${n}: the name differs from ${k.name}`);
  }
  for (const n of SECRETS.map((s) => s.n).filter((x) => !CHANGED.includes(x))) assert.equal(SECRET_LABEL_KEYS[n].text.endsWith('_TEXT2'), false, `play ${n} was not rewritten but uses a TEXT2 key`);
});

test('P2. each rewritten play hedges in its own text and none keeps a conspiracy or unmeasured-superlative phrase', () => {
  for (const n of CHANGED) { const s = play(n); assert.match(s.text, HEDGE, `play ${n} does not hedge: ${s.text}`); assert.doesNotMatch(s.name + ' ' + s.text, BAN, `play ${n} still carries a banned phrase: ${s.name} / ${s.text}`); }
  assert.equal(CHANGED.length, 26);
});

test('P3. the 17 names that carried a claim are neutral, through NAME2 keys', () => {
  const NAMES: Record<number, string> = { 1: 'Stops as a magnet', 2: 'Following the liquidation map', 16: 'Sunday afternoon, quiet hours', 18: 'Quiet before big moves', 22: 'Stop sweep: a wick each way', 29: 'The slow grind', 30: 'Previous day high and low', 31: 'Obvious chart levels', 32: 'After a big squeeze', 33: 'Move first, news after', 34: 'Lines everyone draws', 39: 'Patience', 40: 'Liquidity cycles', 46: 'The 4-hour wick', 49: 'A zone nobody reacts to', 50: 'Your lines are visible', 52: 'Old untouched clusters' };
  assert.equal(Object.keys(NAMES).length, 17);
  for (const [n, name] of Object.entries(NAMES)) { assert.equal(play(Number(n)).name, name, `play ${n}`); assert.ok(SECRET_LABEL_KEYS[Number(n)].name.endsWith('_NAME2'), `play ${n} name key`); assert.equal(EN[SECRET_LABEL_KEYS[Number(n)].name], name); }
  for (const old of ['The only truth', 'Liquidity is the only religion', 'Sunday night is hunting season']) assert.ok(!SECRETS.some((s) => s.name === old), `the old name "${old}" is still a play name`);
});

test('P4. play 16 no longer asserts "lowest volume of the entire week": volume is often thinner, and it is not measured here', () => {
  const t = play(16).text; assert.doesNotMatch(t, /lowest volume|entire week/i); assert.ok(/often thinner than on weekdays/.test(t) && /have not measured it here/.test(t), t);
  assert.ok(!/Lowest volume of the entire week/.test(EN.PLAYBOOK_PLAY_16_TEXT2));
});

test('P5. no play gets the extra "Some traders say:" framing line any more (every one is in the unframed set), and the page note about folklore stays', () => {
  const src = read('lib/secretsLabels.ts'); const m = /UNFRAMED_PLAYS: ReadonlySet<number> = new Set\(\[([^\]]*)\]\)/.exec(src); assert.ok(m, 'CONTROL: the unframed set was not found');
  const set = m![1].split(',').map((x) => Number(x.trim())).filter(Boolean).sort((a, b) => a - b); assert.deepEqual(set, Array.from({ length: 55 }, (_, i) => i + 1), 'the unframed set is not every play');
});

test('P6. the held migration 20261214zr: the 43 new keys (17 names + 26 texts) in five languages in both blocks, English equal to the default', () => {
  const sql = read('supabase/migrations/20261214zr_labels_playbook_some_traders.sql'); assert.match(sql, /NOT YET APPLIED/);
  const keys = Object.values(SECRET_LABEL_KEYS).flatMap((k) => [k.name, k.text]).filter((k) => /_(NAME2|TEXT2)$/.test(k)).sort(); assert.equal(keys.length, 43, 'the NAME2 + TEXT2 key count');
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p, 'PROD and DEV blocks');
  for (const [name, block] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) for (const key of keys) {
    const rowOf = (loc: string) => { const head = `('${key}','${loc}','`; const i = block.indexOf(head); if (i < 0) return undefined; let j = i + head.length; for (; j < block.length; j++) { if (block[j] === "'" && block[j + 1] === "'") { j++; continue; } if (block[j] === "'" && block[j + 1] === ')') break; } return block.slice(i + head.length, j).replace(/''/g, "'"); };
    for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.ok(rowOf(loc), `${name} ${key} ${loc}: no row`);
    assert.equal(rowOf('en'), EN[key], `${name} ${key}: the English row is not the default`);
    for (const loc of ['ar', 'ko', 'ru', 'zh']) assert.notEqual(rowOf(loc), EN[key], `${name} ${key} ${loc}: still English`);
  }
  const keysTs = read('lib/labelKeys.ts'); for (const k of keys) assert.ok(keysTs.includes(k), k + ' is not registered');
});
