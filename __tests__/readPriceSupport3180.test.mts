/* QA: #3180 (AI2), a read's text may only name prices near prices we sent. Pure functions of lib/readSanity.ts, no network.
 *   P1  claimedPrices: what counts as a price (a $-number, a thousands-grouped number); amounts with K/M/B/T/million after them are not prices
 *   P2  priceSupported: within 0.5% of a sent price, inside the candle range, or far-scale (under half / over twice the close) = not a price claim
 *   P3  the splitter keeps "$2.30" and "64,120.50" whole
 *   P4  dropUnsupportedPrices drops the sentence with the unsent price and keeps the rest; a text with no unsupported price comes back untouched
 *   P5  dropUnsupportedPricesByLine keeps bullets and paragraph breaks and drops only the line
 *   P6  anyScale (the briefing): a number of 10 or more must sit near ANY number sent
 * Every cell has a control (a value that must pass next to the one that must not), so a rule that drops everything or nothing fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimedPrices, priceSupported, unsupportedPrices, dropUnsupportedPrices, dropUnsupportedPricesByLine, priceSupportAnyNumber, type PriceSupport } from '../lib/readSanity.ts';

const S: PriceSupport = { sent: [64000, 65500, 64120.5], low: 63000, high: 66000, close: 64000 };

test('P1. claimedPrices: $-numbers and grouped numbers are prices; K/M/B/T and million/billion amounts are not', () => {
  assert.deepEqual(claimedPrices('Break above $65,500 and then $71,000.'), [65500, 71000]);
  assert.deepEqual(claimedPrices('Support near 64,120.50 holds.'), [64120.5]);
  assert.deepEqual(claimedPrices('Inflows of $2.5M and OI $12.4B, plus 3 billion in volume.'), [], 'an amount with a scale word was read as a price');
  assert.deepEqual(claimedPrices('Price is $0.0123 today.'), [0.0123]);
  assert.deepEqual(claimedPrices('No numbers here.'), []);
});

test('P2. priceSupported: near a sent price, inside the range, or far-scale; an unsent price inside the scale band is not', () => {
  assert.equal(priceSupported(65500, S), true, 'control: a sent price');
  assert.equal(priceSupported(65500 * 1.004, S), true, 'within 0.5% of a sent price');
  assert.equal(priceSupported(64500, S), true, 'inside the candle range');
  assert.equal(priceSupported(71000, S), false, 'an unsent price above the range (and inside 0.5x to 2x of the close)');
  assert.equal(priceSupported(500, S), true, 'a $500 move is under half the close: not a price claim');
  assert.equal(priceSupported(200000, S), true, 'over twice the close: not a price claim');
  assert.equal(priceSupported(71000, { ...S, close: null }), true, 'with no close nothing can be judged');
  assert.equal(priceSupported(66000 * 1.004, S), true, 'within 0.5% of the top of the range');
  assert.equal(priceSupported(66000 * 1.02, S), false, 'two percent above the range');
});

test('P3. the splitter does not cut $2.30 or 64,120.50 in the middle', () => {
  const s: PriceSupport = { sent: [2.3], low: 2.2, high: 2.4, close: 2.3 };
  const r = dropUnsupportedPrices('XRP holds $2.30 today. A move to $3.10 is next.', s);
  assert.equal(r.text, 'XRP holds $2.30 today.');
  assert.deepEqual(r.dropped, ['A move to $3.10 is next.']);
  const r2 = dropUnsupportedPrices('Close was 64,120.50 and volume rose.', S);
  assert.equal(r2.text, 'Close was 64,120.50 and volume rose.', 'a grouped decimal was cut');
  assert.deepEqual(r2.dropped, []);
});

test('P4. dropUnsupportedPrices: the sentence with the unsent price goes, the rest stays; clean text is returned as is; all-unsupported leaves nothing', () => {
  const r = dropUnsupportedPrices('Funding is low. A move to $71,000 is next. Break above $65,500 holds.', S);
  assert.equal(r.text, 'Funding is low. Break above $65,500 holds.');
  assert.equal(r.dropped.length, 1);
  const clean = 'Funding is low. Break above $65,500 holds.';
  assert.equal(dropUnsupportedPrices(clean, S).text, clean);
  assert.equal(dropUnsupportedPrices('Target $71,000. Then $72,500.', S).text, '', 'every sentence unsupported leaves an empty text (the caller refuses the read)');
  assert.deepEqual(unsupportedPrices('$2.5M inflows, OI $12.4B, a $500 move', S), [], 'amounts and a far-scale move are kept');
});

test('P5. dropUnsupportedPricesByLine: bullets and paragraph breaks stay, only the offending line goes', () => {
  const t = '- Support $64,000 holds\n- Target $71,000\n\nParagraph two: close is $64,120.50.';
  const r = dropUnsupportedPricesByLine(t, S);
  assert.equal(r.text, '- Support $64,000 holds\n\nParagraph two: close is $64,120.50.');
  assert.equal(r.dropped.length, 1);
  assert.equal(dropUnsupportedPricesByLine('- Support $64,000 holds', S).text, '- Support $64,000 holds');
});

test('P6. anyScale (briefing, several coins): a number of 10 or more must sit near ANY number the context carried', () => {
  const s = priceSupportAnyNumber('BTC $64,120 ETH $3,420.5 SOL $142');
  assert.equal(priceSupported(3420, s), true, 'control: near a sent ETH price');
  assert.equal(priceSupported(142, s), true);
  assert.equal(priceSupported(90000, s), false, 'a $90,000 that no coin was at');
  assert.equal(priceSupported(5, s), true, 'under 10 is not judged');
  const r = dropUnsupportedPricesByLine('BTC holds $64,120.\n\nA run to $90,000 is next.', s);
  assert.equal(r.text, 'BTC holds $64,120.', 'the line with the unsent price went, the paragraph before it stayed');
});
