/* QA, #3799 (row 371): TOP STORIES LEADS WITH MARKET STORIES, AND A LEGAL WORD IS A MARKET WORD ONLY BESIDE A CRYPTO OR MARKETS WORD. The REAL tickerEligible runs, both ways; the headlines are PM's and the PR's own, plus the customer's (a gun-law story) and the neighbours of each word.
 *   N1  legal words alone are not market words: a court ruling on abortion, a gun regulation, a lawsuit with no market word, a regulator with none
 *   N2  the same words beside a crypto or markets word are: a court and Coinbase, a regulator and a bank, a court and a prediction market, a lawsuit and a token
 *   N3  "sec", "cftc" and "crypto ban" stay market words on their own
 *   N4  the politics senses of "exchange" and "withdrawal" are taken out (a prisoner exchange, an exchange of fire, a troop withdrawal), the market senses stay (an exchange halting withdrawals, exchange outflows)
 *   N5  the badge and the alert read the same rule: isBreaking needs tickerEligible, so a gun-law story is never Breaking
 * WHAT THIS CANNOT PROVE: the order of the cards (the runner spec), the Bullish / Bearish word on a card. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tickerEligible, isBreaking } from '../lib/classify.ts';

const no = (h: string) => assert.equal(tickerEligible(h).ok, false, `"${h}" must not be a market story (${tickerEligible(h).reason})`);
const yes = (h: string) => assert.equal(tickerEligible(h).ok, true, `"${h}" must be a market story (${tickerEligible(h).reason})`);

test('N1. legal words alone are not market words', () => {
  for (const h of ['Supreme Court ruling on abortion pill expected Friday', 'New gun regulation passes state senate', 'Judge issues ruling in school funding case', 'Regulator opens inquiry into hospital staffing', 'Court hears lawsuit over city zoning', 'Senate passes regulation on drone flights']) no(h);
});
test('N2. the same legal words beside a crypto or markets word are market words', () => {
  for (const h of ['Court rules Coinbase must face investor lawsuit', 'Regulator fines bank over money laundering', 'Court blocks Polymarket in Nevada', 'Lawsuit targets token issuer over wallet losses', 'Judge ruling on securities fraud lifts shares', 'New regulation on crypto futures trading']) yes(h);
});
test('N3. "sec", "cftc" and "crypto ban" stay market words on their own', () => {
  for (const h of ['SEC delays decision', 'CFTC warns of risks', 'Country announces crypto ban']) yes(h);
});
test('N4. the politics senses of "exchange" and "withdrawal" are out; the market senses stay', () => {
  for (const h of ['Russia and Ukraine agree prisoner exchange', 'US confirms troop withdrawals from Syria', 'Hostage swap and exchange of fire reported at the border', 'Military withdrawal from the region begins']) no(h);
  for (const h of ['Exchange halts withdrawals', 'Bybit halts withdrawals after hack', 'Exchange outflows hit record', 'Withdrawals on the exchange paused for maintenance']) yes(h);
});
test('N5. the badge reads the same rule: a gun-law story is never Breaking, a market story inside the hour is', () => {
  assert.equal(isBreaking('red', 'New gun regulation passes state senate', 60), false); assert.equal(isBreaking('red', 'Court rules Coinbase must face investor lawsuit', 60), true);
  assert.equal(isBreaking('red', 'Court rules Coinbase must face investor lawsuit', 7200), false, 'older than the hour is not Breaking'); assert.equal(isBreaking('amber', 'Court rules Coinbase must face investor lawsuit', 60), false, 'only a red story can be Breaking');
});
