/* QA (1 Jan): #3772 the Dashboard coin list keeps its cards whole when more than eight coins show (nine coins crushed every card to about 20 px).
 *   L1  the list's cards never shrink: .csb2-coin-list > * is flex-shrink 0 (cards are overflow hidden, so their automatic minimum height is 0)
 *   L2  the scroll height is measured from the first SIDEBAR_DEFAULT cards, and those cards are what the observer watches, never the list (the list's own height is the measure's output)
 *   L3  the observer is set again when the shown coins change (key = the shown ids, so a list of the same length with other coins too); the list gets its height only when it scrolls
 * WHAT IT CANNOT PROVE: the layout itself (the browser cell measures 8, 9 and 20 coins at 1280 and 390, the growth of one card and the change to other coins). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const DASH = read('components/DashboardTerminal.tsx'), CSS = read('app/globals.css');

test('L1. the coin list cards keep their height: flex-shrink 0 on every child of the list', () => {
  assert.match(CSS, /\.csb2-coin-list > \* \{ flex-shrink: 0; \}/, 'the cards of the coin list can shrink again');
  assert.ok(DASH.includes('className="csb2-coin-list"'), 'the list does not carry the class the rule is set on');
});
test('L2. the cards are measured and observed, the list is not', () => {
  assert.ok(DASH.includes('if (first && last) setListMax(last.offsetTop + last.offsetHeight - first.offsetTop);'), 'the height is no longer read from the first and the SIDEBAR_DEFAULT-th card');
  assert.ok(DASH.includes('for (const c of Array.from(el.children).slice(0, SIDEBAR_DEFAULT)) ro?.observe(c);'), 'the first cards are no longer what the observer watches');
  assert.equal(/ro\?\.observe\((el|listRef\.current)\)/.test(DASH), false, 'the observer watches the list again: its height is the measure\'s own output, so every measure feeds the next');
});
test('L3. the observer follows the shown coins, and only a scrolling list gets a height', () => {
  assert.ok(DASH.includes('const shownKey = visibleCoins.join(\',\');') && DASH.includes('}, [scrolls, shownKey]);'), 'the cards observed no longer follow the coins shown (a changed list of the same length keeps the old cards)');
  assert.ok(DASH.includes('...(scrolls && listMax ? { maxHeight: listMax, overflowY: \'auto\', overscrollBehavior: \'contain\' } : {})'), 'the list gets a height when it does not scroll, or loses it when it does');
  assert.ok(DASH.includes('if (!el || !scrolls) { setListMax(null); return; }'), 'a list back to eight coins or fewer keeps the old height');
});
