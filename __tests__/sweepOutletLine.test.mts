/* QA, the sweep's allowance for the /news outlet line (qa/e2e/_outletLine.ts). Written rule (PM, 26 Dec): take the outlet names out of the line and judge what is left; only separators left = allowed, any other word = a finding.
 *   L1 the line as the sweep saw it on ko, zh and ru, and the label's own " · " form, are allowed   L2 the EXACT line planted in run 51824496565 (names, then English prose) is NOT allowed, nor any other word before, between or after the names
 *   L3 fewer than three outlets is not an outlet line   L4 CONTROL: an unread label allows nothing   L5 THE SWEEP JUDGES THE FULL LINE: the detector keeps more than 90 characters (the old cut at 90 hid prose after the names), and the old detector would flag the planted line */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isOutletLine, outletNames } from '../qa/e2e/_outletLine.ts';

const NAMES = outletNames(); const PLANTED = `${NAMES.join(' · ')} and many more sources are coming soon to this page, stay tuned for updates`;
test('L1. the observed line and the label form are allowed', () => {
  assert.ok(NAMES.length >= 8, `CONTROL: the label gave ${NAMES.length} names`);
  assert.ok(isOutletLine('BBC, Al Jazeera, Fox News Politics, NBC News, Politico, CoinDesk, CoinTelegraph, Decrypt, '), 'the line the sweep saw');
  assert.ok(isOutletLine(NAMES.join(' · ')), 'the label as written'); assert.ok(isOutletLine(NAMES.join(', ') + ','), 'comma form');
});
test('L2. any word left after the names makes it a finding (the planted line, prose first, prose between, a name the page does not read)', () => {
  assert.ok(!isOutletLine(PLANTED), 'the planted line (names + English prose) must NOT be allowed');
  assert.ok(!isOutletLine(`Please try again later ${NAMES.join(' · ')}`), 'prose first');
  assert.ok(!isOutletLine(`${NAMES[0]} · coming soon · ${NAMES.slice(1).join(' · ')}`), 'prose between');
  assert.ok(!isOutletLine(`${NAMES.join(' · ')} · Reuters`), 'a name the page does not read');
  assert.ok(!isOutletLine(`${NAMES.join(' · ')} 2`), 'a number');
});
test('L3/L4. fewer than three outlets is not an outlet line; an unread label allows nothing', () => {
  assert.ok(!isOutletLine('BBC, Al Jazeera')); assert.ok(!isOutletLine('BBC'));
  assert.ok(!isOutletLine('BBC, Al Jazeera, Politico, CoinDesk', []), 'CONTROL: with no names read nothing may pass');
});
test('L5. the sweep keeps the whole line (not 90 characters) and the old rule flagged the planted line', () => {
  const sweep = readFileSync(new URL('../qa/e2e/_sweep.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.doesNotMatch(sweep, /english\.push\(line\.slice\(0, 90\)\)/, 'the line is cut at 90 characters again: prose after the names is not judged');
  assert.match(sweep, /english\.push\(line\.slice\(0, 400\)\)/, 'the full line (400) is kept for judgement');
  assert.ok(PLANTED.length > 90, `CONTROL: the planted line is longer than 90 characters (${PLANTED.length})`);
  const words = PLANTED.match(/[A-Za-z]{2,}/g) ?? []; assert.ok(words.length >= 4, 'the OLD detector (4 or more words and no CJK/Cyrillic letters) flags the planted line');
});
