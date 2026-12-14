/* QA: PR #2814 (#1651 owner item 26), the AI is told one rule in one unit: a side is crowded above 1.8:1 long/short (longs) or below 0.55:1 (shorts). The REAL formatter, chat prompt and read prompt run; nothing is sent to a model.
 *   K1 the edges: 1.8 and 0.55 are balanced, just past them is crowded; no ratio means no note
 *   K2 the Arena field and the chat line carry the same ratio and words, and 60/40 (1.5:1) now reads balanced
 *   K3 no other crowding threshold is left in the prompt text */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crowdedSide, ratioNote } from '../lib/crowding.ts';
import { arenaNumberFields } from '../lib/arenaContextFields.ts';
import { arenaPriceUnit } from '../lib/coins.ts';
import { buildChatSystemPrompt, type ChatContext } from '../lib/chatPrompt.ts';
import type { CoinData } from '../lib/marketStore.ts';

test('K1. the edges of the rule', () => {
  /* RE-ANCHORED for #3270 (path 19): the edges are the app's own long-SHARE edges (SHARE_EDGES.heavy = 65%), no longer the ratios 1.8:1 and 0.55:1 (64.3% and 35.5%). A share of exactly 65% is crowded; just under is not. */
  assert.equal(crowdedSide(0.65, 0.35), 'longs'); assert.equal(crowdedSide(0.6499, 0.3501), null); assert.equal(crowdedSide(0.35, 0.65), 'shorts'); assert.equal(crowdedSide(0.3501, 0.6499), null);
  assert.equal(crowdedSide(65, 35), 'longs', 'counts and shares give the same answer'); assert.equal(crowdedSide(35, 65), 'shorts'); assert.equal(crowdedSide(64, 36), null);
  assert.equal(crowdedSide(1.8, 1), null, 'a 1.8:1 ratio is a 64.3% share: not crowded any more'); assert.equal(crowdedSide(1.86, 1), 'longs'); assert.equal(crowdedSide(0.55, 1), null); assert.equal(crowdedSide(0.53, 1), 'shorts');
  assert.equal(crowdedSide(0.5, 0.5), null);
  assert.equal(ratioNote(0.5, 0.5), ' (L/S 1.00:1) (balanced)'); assert.equal(ratioNote(0.7, 0.3), ' (L/S 2.33:1) (overleveraged longs)'); assert.equal(ratioNote(0.3, 0.7), ' (L/S 0.43:1) (overleveraged shorts)');
  for (const [l, s] of [[0.5, 0], [NaN, 0.5], [0.5, NaN], [-0.1, 0.5]]) { assert.equal(ratioNote(l, s), '', `${l}/${s}`); assert.equal(crowdedSide(l, s), null); }
});

test('K2. the Arena field and the chat line say the same thing', () => {
  for (const [long, short, words] of [[0.6, 0.4, ' (L/S 1.50:1) (balanced)'], [0.62, 0.38, ' (L/S 1.63:1) (balanced)'], [0.66, 0.34, ' (L/S 1.94:1) (overleveraged longs)'], [0.34, 0.66, ' (L/S 0.52:1) (overleveraged shorts)']] as const) {
    const arena = arenaNumberFields({ price: 100, bnLongRatio: long, bnShortRatio: short } as Partial<CoinData>, arenaPriceUnit('btc')).longShortRatio;
    assert.ok(arena.endsWith(words), `Arena ${long}: "${arena}"`);
    const chat = buildChatSystemPrompt({ coin: 'btc', longRatio: long, shortRatio: short, ratioVenue: 'Binance' } as ChatContext, { search: false, minimal: false });
    const line = chat.split('\n').find((l) => l.includes('Long/Short %')) ?? '';
    assert.ok(line.includes(words), `chat ${long}: "${line}"`);
  }
});

test('K3. one pair of thresholds in the prompt', () => {
  /* RE-ANCHORED for #3270 (path 19): the prompt states the crowding rule as the app's own long-SHARE edges (lib/fundingBands.ts SHARE_EDGES: heavy 65%, so crowded shorts at 35% or less), not as the ratios 1.8:1 and 0.55:1, which no page shows. */
  const s = readFileSync(new URL('../lib/grok.ts', import.meta.url), 'utf8');
  const crowd = s.split('\n').filter((l) => /Long share/.test(l) && /(crowded|FLUSH RISK|squeeze risk)/.test(l));
  assert.ok(crowd.length >= 4, `CONTROL: ${crowd.length} crowding lines found`);
  for (const l of crowd) assert.ok(/at or above \$\{LS_HEAVY\}%/.test(l) || /at or below \$\{LS_SHORT_HEAVY\}%/.test(l), l.trim());
  assert.ok(s.includes('const LS_HEAVY = Math.round(SHARE_EDGES.heavy * 100);') && s.includes('const LS_SHORT_HEAVY = 100 - LS_HEAVY;'), 'the prompt edges are not read from SHARE_EDGES');
  assert.equal(/(1\.8|1\.5|1\.3|0\.55|0\.8|0\.6|0\.5):1[^\n]*(crowded|flush|squeeze)/i.test(s), false, 'a ratio form of the crowding rule is back in the prompt');
  assert.equal(/Long\/Short ratio (>|<) /.test(s), false);
});
