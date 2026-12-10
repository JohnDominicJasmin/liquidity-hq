/* QA: #3179 (AI1), the verdict's confidence and label rules in lib/grok.ts. Pure functions, no network.
 *   V1  parseConfidenceText: the scales a model uses are read for what they say (72, 72%, 0.8 -> 80, 8/10 -> 80, 85/100); a range, a value outside 0-100, a zero denominator, or no number is refused (null)
 *   V2  a plain 90.7 still reads as 90 (it always did); a scaled share rounds (0.857 -> 86)
 *   V3  parseVerdict: SIGNAL and CONFIDENCE lines are anchored (line start, or after | or ;), plain and with markdown; FLATTENING is not FLAT; a label inside a sentence is not a label
 *   V4  parseVerdict returns null when either line is missing or unreadable (the route then restates once and refuses)
 * Every cell pairs what must read with what must not, so a parser that reads everything or nothing fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConfidenceText, parseVerdict } from '../lib/grok.ts';

test('V1. parseConfidenceText: readable scales give the number, ranges and out-of-range values are refused', () => {
  const ok: Array<[string, number]> = [['72', 72], ['72%', 72], ['0.8', 80], ['8/10', 80], ['85/100', 85], [' 72 ', 72], ['100', 100], ['0', 0], ['1/2', 50]];
  for (const [raw, want] of ok) assert.equal(parseConfidenceText(raw), want, `"${raw}" should read as ${want}`);
  const refused = ['85-90', '85 - 90', '85 to 90', '85–90', '150', '101', '-5', 'high', 'unknown', '', '   ', '8/0', '12/10', '~85-90'];
  for (const raw of refused) assert.equal(parseConfidenceText(raw), null, `"${raw}" must be refused`);
  assert.equal(parseConfidenceText(null), null); assert.equal(parseConfidenceText(undefined), null);
});

test('V2. a plain percentage keeps its whole part; a scaled share is rounded', () => {
  assert.equal(parseConfidenceText('90.7'), 90, 'a plain 90.7 has always read as 90');
  assert.equal(parseConfidenceText('0.857'), 86, '0.857 is a share: 86');
  assert.equal(parseConfidenceText('7/9'), 78);
});

test('V3. parseVerdict: labels are anchored; markdown and bullets and a pipe-separated line still read; FLATTENING is not FLAT', () => {
  assert.deepEqual(parseVerdict('SIGNAL: BULLISH\nCONFIDENCE: 72'), { signal: 'BULLISH', confidence: 72 });
  assert.deepEqual(parseVerdict('**SIGNAL:** BULLISH\n**CONFIDENCE:** 0.8'), { signal: 'BULLISH', confidence: 80 });
  assert.deepEqual(parseVerdict('- SIGNAL: LEAN BEARISH\n- CONFIDENCE: 8/10'), { signal: 'LEAN BEARISH', confidence: 80 });
  assert.deepEqual(parseVerdict('SIGNAL: FLAT | CONFIDENCE: 55'), { signal: 'FLAT', confidence: 55 });
  assert.deepEqual(parseVerdict('SIGNAL: **BEARISH**\nCONFIDENCE: 61%'), { signal: 'BEARISH', confidence: 61 });
  assert.equal(parseVerdict('SIGNAL: FLATTENING\nCONFIDENCE: 60'), null, 'FLATTENING was read as FLAT');
  assert.equal(parseVerdict('The model said the SIGNAL: BULLISH is likely.\nCONFIDENCE: 70'), null, 'a label in the middle of a sentence was read as the verdict');
});

test('V4. parseVerdict: a missing or unreadable line is null, never a default verdict', () => {
  assert.equal(parseVerdict('SIGNAL: BULLISH'), null, 'no confidence');
  assert.equal(parseVerdict('CONFIDENCE: 72'), null, 'no signal');
  assert.equal(parseVerdict('SIGNAL: BULLISH\nCONFIDENCE: 85-90'), null, 'a range');
  assert.equal(parseVerdict('SIGNAL: BULLISH\nCONFIDENCE: 150'), null, 'out of range');
  assert.equal(parseVerdict('SIGNAL: BULLISH\nCONFIDENCE: high'), null, 'words');
  assert.equal(parseVerdict('UNREADABLE'), null);
});
