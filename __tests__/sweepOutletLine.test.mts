/* QA, the sweep's allowance for the /news outlet line (qa/e2e/_outletLine.ts). Written rule (PM, 26 Dec): outlet names are brand names; only a line made of nothing but the page's own outlets is allowed, any other word makes it a finding.
 *   L1 the line as the sweep saw it on ko, zh and ru ("BBC, Al Jazeera, ..., Decrypt, ") is allowed, and so is the label's own " · " form  L2 a different name, or any prose word, on the line is NOT allowed
 *   L3 fewer than three names is not an outlet line  L4 CONTROL: an unread label (no names) allows nothing */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isOutletLine, outletNames } from '../qa/e2e/_outletLine.ts';

const NAMES = outletNames();
test('L1. the observed line and the label form are allowed', () => {
  assert.ok(NAMES.length >= 8, `CONTROL: the label gave ${NAMES.length} names`);
  assert.ok(isOutletLine('BBC, Al Jazeera, Fox News Politics, NBC News, Politico, CoinDesk, CoinTelegraph, Decrypt, '), 'the line the sweep saw');
  assert.ok(isOutletLine(NAMES.join(' · ')), 'the label as written');
});
test('L2. a different name or any prose on the line is not allowed', () => {
  assert.ok(!isOutletLine('BBC, Al Jazeera, Fox News Politics, NBC News, Politico, CoinDesk, CoinTelegraph, Decrypt, Reuters'), 'a name the page does not read');
  assert.ok(!isOutletLine('BBC, Al Jazeera, Fox News Politics, Politico, and more sources are coming soon'), 'prose on the line');
  assert.ok(!isOutletLine('Please try again later, BBC, Al Jazeera'), 'prose first');
});
test('L3/L4. fewer than three names is not an outlet line; an unread label allows nothing', () => {
  assert.ok(!isOutletLine('BBC, Al Jazeera')); assert.ok(!isOutletLine('BBC'));
  assert.ok(!isOutletLine('BBC, Al Jazeera, Politico, CoinDesk', []), 'CONTROL: with no names read nothing may pass');
});
