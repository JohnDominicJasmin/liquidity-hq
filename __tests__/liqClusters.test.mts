/* Cluster selection for the Arena chart overlay (#766).
 *
 * The interesting assertion is the coin filter, not the sort. LiqFeed emits
 * every coin's buckets in one array and the consumer filters - so the way this
 * overlay goes wrong is not an error or an empty chart, it is eight correct
 * lines drawn on the wrong coin's candles. That is the shape qa/README.md now
 * names in its preamble: a plausible result, correctly computed, about the
 * wrong subject.
 *
 * The last test is the control. Without it every assertion here passes on a
 * helper that returns [] for everything.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { topClustersForCoin, acceptClusterEmission, formatClustersForPrompt, LIQ_CLUSTER_LINES } from '../lib/liqClusters.ts';
import { appPath } from './_appPath.mts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

type B = { coin: string; price: number; total: number };
const b = (coin: string, price: number, total: number): B => ({ coin, price, total });

test('keeps only the requested coin, whatever the casing on either side', () => {
  const mixed = [b('BTC', 109_000, 9e6), b('ETH', 4_100, 8e6), b('SOL', 210, 7e6)];
  assert.deepEqual(topClustersForCoin(mixed, 'btc').map(x => x.coin), ['BTC']);
  assert.deepEqual(topClustersForCoin(mixed, 'BTC').map(x => x.coin), ['BTC']);
  assert.deepEqual(topClustersForCoin(mixed, 'eth').map(x => x.price), [4_100]);
  assert.deepEqual(topClustersForCoin(mixed, 'doge'), []);
});

test('a coin name is matched whole, not as a substring', () => {
  /* 'ETH' inside 'WETH', and 'BTC' inside 'BTCDOM' - the substring match is
     trap 7 in qa/README.md and it is one `.includes()` away in this function. */
  const near = [b('WETH', 4_100, 5e6), b('BTCDOM', 2_400, 5e6), b('BTC', 109_000, 1e6)];
  assert.deepEqual(topClustersForCoin(near, 'eth'), []);
  assert.deepEqual(topClustersForCoin(near, 'btc').map(x => x.price), [109_000]);
});

test('heaviest first, and never more than the ruled 8', () => {
  const many = Array.from({ length: 20 }, (_, i) => b('BTC', 100_000 + i * 100, (i + 1) * 1e6));
  const top = topClustersForCoin(many, 'btc');
  assert.equal(top.length, LIQ_CLUSTER_LINES);
  assert.equal(LIQ_CLUSTER_LINES, 8, "the owner's ruling on #766 was eight lines");
  assert.deepEqual(top.map(x => x.total), [20e6, 19e6, 18e6, 17e6, 16e6, 15e6, 14e6, 13e6]);
  // Descending, so the caller can label the heaviest without re-sorting.
  for (let i = 1; i < top.length; i++) assert.ok(top[i - 1].total >= top[i].total);
});

test('the input array is not reordered underneath the caller', () => {
  /* .sort() mutates in place. LiqFeed holds this array in React state and
     hands the same reference to every consumer, so sorting it here would
     silently reorder /liq's list from the Arena chart. .filter() copies
     first - this test is what keeps it that way. */
  const original = [b('BTC', 1, 1e6), b('BTC', 2, 9e6), b('BTC', 3, 5e6)];
  const snapshot = original.map(x => x.price);
  topClustersForCoin(original, 'btc');
  assert.deepEqual(original.map(x => x.price), snapshot);
});

test('a price a chart cannot draw is dropped, not passed through', () => {
  const junk = [
    b('BTC', NaN, 9e6), b('BTC', Infinity, 8e6), b('BTC', 0, 7e6), b('BTC', -5, 6e6),
    b('BTC', 109_000, NaN), b('BTC', 108_000, 0),
    b('BTC', 107_000, 1e6),
  ];
  assert.deepEqual(topClustersForCoin(junk, 'btc'), [b('BTC', 107_000, 1e6)]);
});

test('empty, null and undefined inputs return an empty list rather than throwing', () => {
  assert.deepEqual(topClustersForCoin([], 'btc'), []);
  assert.deepEqual(topClustersForCoin(null, 'btc'), []);
  assert.deepEqual(topClustersForCoin(undefined, 'btc'), []);
});

test('the overlay label says REALIZED, and no drawing path can omit it', () => {
  /* The one defect a reviewer cannot see by looking at the chart: these are
     liquidations that ALREADY happened. Coinglass sold PREDICTED levels -
     a forward magnet - and the two are indistinguishable once drawn. So the
     word is asserted against the source rather than trusted to survive an
     edit. Both the overlay text and the toggle's tooltip are checked, because
     a user who never hovers reads only the first.

     Loose about everything after the word, strict about the word itself
     (2026-09-08, #1075) - the label shrank from `REALIZED LIQ $<price> ·
     $<total>` to `REALIZED $<total>` (redundant with the Liq toggle), and a
     literal match on the old suffix failed on a change that preserved
     everything this test exists to protect. The load-bearing property is
     that the drawn text STARTS with REALIZED, not the exact string after
     it - matching only the prefix still catches the one real regression
     this guards against: `LIQ $81K` alone, or a shortening to something
     that reads as a forward prediction, neither of which starts with
     REALIZED. `text: \`REALIZED` as a literal prefix also naturally rejects
     UNREALIZED - the R has to be the character right after the backtick. */
  const chart = readFileSync(path.join(ROOT, 'components', 'KLineProChart.tsx'), 'utf8');
  /* RE-ANCHORED for #3105 (Dev, intentionally): the tag text now comes from the label table, one key per kind and side, read in one place in the chart. The load-bearing property is unchanged: every
     realized tag STARTS with "Realized" and every estimated tag with "Estimated" (an estimate is never read as an event that happened), and each is drawn through its own key. */
  /* #2397: the tooltip text lives in the label table (CHART_LIQ_TITLE); the chart reads it through the key. */
  const en = JSON.parse(readFileSync(path.join(ROOT, 'lib', 'labelDefaults.en.json'), 'utf8')) as Record<string, string>;
  for (const k of ['CHART_LIQ_REALIZED_LONGS', 'CHART_LIQ_REALIZED_SHORTS', 'CHART_LIQ_REALIZED_MIXED']) {
    assert.ok(/^Realized\b/.test(en[k] ?? ''), `${k} no longer starts with "Realized": ${JSON.stringify(en[k])}`);
    assert.ok(chart.includes(`tl('${k}'`), `the chart no longer draws ${k}`);
  }
  for (const k of ['CHART_LIQ_EST_LONGS', 'CHART_LIQ_EST_SHORTS', 'CHART_LIQ_EST_MIXED']) {
    assert.ok(/^Estimated\b/.test(en[k] ?? ''), `${k} no longer starts with "Estimated": ${JSON.stringify(en[k])}`);
    assert.ok(chart.includes(`tl('${k}'`), `the chart no longer draws ${k}`);
  }
  const drawText = [en.CHART_LIQ_REALIZED_LONGS, en.CHART_LIQ_REALIZED_SHORTS, en.CHART_LIQ_REALIZED_MIXED, en.CHART_LIQ_EST_LONGS, en.CHART_LIQ_EST_SHORTS, en.CHART_LIQ_EST_MIXED].join(' | ');
  assert.ok(/CHART_LIQ_TITLE/.test(chart), 'the Liq toggle no longer reads its tooltip from CHART_LIQ_TITLE');
  assert.ok(/not predicted liquidation levels/i.test(en.CHART_LIQ_TITLE ?? ''),
    'the Liq toggle tooltip no longer says these are not predicted levels');
  assert.ok(!/PREDICTED LIQ|predicted level[s]? at|liquidation magnet/i.test(drawText),
    'the drawn label implies a forward prediction');
});

/* The throttle. These are regression tests for a defect that shipped: an empty
 * first emission ate the window and the real batch was dropped for 15 seconds,
 * which read as "the feature does not work on a deployed build" to two people.
 * Every case fixes the clock rather than sleeping - a timing test that waits is
 * a timing test that flakes. */
const GAP = 15_000;
/* A real page mount, not a toy clock. `lastCommitAt` starts at 0 meaning
   "never committed", and Date.now() is an epoch millisecond - so on the very
   first emission the window has trivially elapsed. Writing the first version of
   these tests with now=1000 modelled a page mounting one second after 1970 and
   failed for that reason, which is the same class of mistake as measuring the
   wrong component: the arithmetic was right about a situation that never
   happens. */
const T0 = 1_757_000_000_000;
const accept = (hasFilled: boolean, incoming: number, now: number, lastCommitAt: number) =>
  acceptClusterEmission({ hasFilled, incoming, now, lastCommitAt, minGapMs: GAP });

test('the first emission carrying clusters lands however recently one was committed', () => {
  // LiqFeed's mount order: rebuild([]) at :153, then the seeded rebuild at :280
  // a millisecond later. The second one is the whole feature.
  assert.equal(accept(false, 0, T0, 0), true, 'the empty first emission commits and starts the window');
  assert.equal(accept(false, 8, T0 + 1, T0), true, 'the seeded batch 1ms later must not be dropped');
});

test('once filled, the window applies', () => {
  assert.equal(accept(true, 8, T0 + 5_000, T0), false, '5s after a commit is inside the 15s window');
  assert.equal(accept(true, 8, T0 + 15_000, T0), true, 'exactly at the window boundary commits');
  assert.equal(accept(true, 8, T0 + 20_000, T0), true, 'past the window commits');
});

test('an empty emission never counts as the first fill', () => {
  /* Otherwise a page that legitimately has no clusters would consume the
     bypass, and the first real batch would wait out the window after all -
     the original bug with one extra step. */
  assert.equal(accept(false, 0, T0, 0), true, 'it still commits, to clear a stale list');
  assert.equal(accept(false, 8, T0 + 1, T0), true, 'and the bypass is still available to the real batch');
});

test('CONTROL: the throttle actually throttles', () => {
  /* A predicate stuck on `true` would satisfy every "must land" case above and
     nothing here would notice. */
  assert.equal(accept(true, 8, T0 + 14_999, T0), false);
  assert.equal(accept(true, 0, T0 + 1, T0), false);
});

/* The prompt line (#814). The old source was permanently empty, so both AI
 * prompts have been sending a section header followed by "Not available" on
 * every run since the Coinglass v2 API was retired. */
const money = (coin: string, price: number, longUsd: number, shortUsd: number) =>
  ({ coin, price, longUsd, shortUsd, total: longUsd + shortUsd });

test('the prompt line carries price, size and which side was liquidated', () => {
  const line = formatClustersForPrompt([
    money('BTC', 109_000, 4_000_000, 200_000),
    money('BTC', 108_000, 100_000, 2_500_000),
  ], 'btc');
  assert.equal(line, '$109,000 $4.2M longs | $108,000 $2.6M shorts');
});

test('"Not available" survives, because a fresh session genuinely has none', () => {
  /* #637 settled this for the old dead source and it still holds: a stated
     absence beats an empty section under a header promising data, which is how
     a model starts inventing levels. */
  assert.equal(formatClustersForPrompt([], 'btc'), 'Not available');
  assert.equal(formatClustersForPrompt(null, 'btc'), 'Not available');
  assert.equal(formatClustersForPrompt([money('ETH', 4_100, 9e7, 0)], 'btc'), 'Not available',
    'another coin\'s clusters must not stand in for the analysed one');
});

test('the prompt line is the analysed coin only - the whole of the #637 fix', () => {
  /* The old header had to say "BTC-wide, not the analysed coin" because the
     data was BTC's whatever was being analysed. That caveat comes out of
     lib/grok.ts only if this filtering is real. */
  const mixed = [money('ETH', 4_100, 9e7, 0), money('BTC', 109_000, 1e6, 0), money('SOL', 210, 5e6, 0)];
  assert.equal(formatClustersForPrompt(mixed, 'eth'), '$4,100 $90.0M longs');
  assert.equal(formatClustersForPrompt(mixed, 'sol'), '$210 $5.0M longs');
});

test('the prompt header names the coin and says REALIZED', () => {
  /* Asserted against the source, because nothing in a prompt is visible to
     check afterwards. A model handed "liquidation clusters" with no qualifier
     reasons about them as forward levels - the Coinglass product - and will do
     it confidently. */
  const grok = readFileSync(path.join(ROOT, 'lib', 'grok.ts'), 'utf8');
  const header = grok.match(/`=== REALIZED LIQUIDATION CLUSTERS \([^`]*`/);
  assert.ok(header, 'the prompt header no longer starts with REALIZED LIQUIDATION CLUSTERS');
  assert.match(header[0], /\$\{ctx\.coin\}/, 'the header no longer names the analysed coin');
  assert.match(header[0], /ALREADY happened/, 'the header no longer says these are not predicted levels');
  assert.equal(/BTC-wide, not the analysed coin/.test(grok), false,
    'the #637 caveat is back in the header - if the data really is BTC-wide again, that is the bug');
});

test('the prompt is fed from LiqFeed, not from the dead Coinglass array', () => {
  const arena = readFileSync(path.join(ROOT, appPath('app', 'arena', 'page.tsx')), 'utf8');
  assert.match(arena, /const liqLevels = liqHistPartial && liqClustersText !== 'Not available' \? `\$\{liqClustersText\} \(24h history incomplete\)` : liqClustersText;/, 'the prompt field is no longer the cluster text, marked when the history is partial (#2819)');
  const line = arena.match(/const liqClustersText = [^;]+;/);
  assert.ok(line, 'the liqLevels prompt field is gone');
  /* RE-ANCHORED for #2718 (2026-11-20): the AI line reads the SCALED list (arenaLiqClusters = the LiqFeed list with the selected coin in the chart unit); liqPerTokenUnits2718 U4 runs that memo, and the match below pins that it is built from liqClusters */
  assert.match(line[0], /formatClustersForPrompt\(arenaLiqClusters, selectedCoin\)/);
  assert.match(arena, /const arenaLiqClusters = useMemo\(\(\) => \{[\s\S]{0,400}liqClusters\.map/, 'arenaLiqClusters is no longer derived from the LiqFeed list');
  assert.equal(/const liqLevels =[\s\S]{0,120}btcLiqLevels/.test(arena), false,
    'liqLevels reads store.btcLiqLevels again, which is permanently empty');
});

test('CONTROL: the helper returns something, so the assertions above can fail', () => {
  /* "0 failures" is the least trustworthy output in this repo. A helper that
     returned [] unconditionally would satisfy every deepEqual against [] above
     and most of the rest by vacuous truth. */
  const one = topClustersForCoin([b('BTC', 109_000, 4.2e6)], 'btc');
  assert.equal(one.length, 1);
  assert.equal(one[0].price, 109_000);
  assert.equal(one[0].total, 4.2e6);
});
