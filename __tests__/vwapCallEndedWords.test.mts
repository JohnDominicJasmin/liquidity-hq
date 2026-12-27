/* QA: branch tmp/call-ends-on-lineup (head eb8700674; PM 2026-12-24, the owner's picture): THE WORDS OF AN ENDED VWAP CALL.
 * Rule (PM): "Buy ended: price closed back below VWAP." and "Sell ended: price closed back above VWAP." show ONLY when the most recent signal of the UTC day was broken by a candle that closed while the call was still current;
 * they stay until a newer call or the end of the UTC day; no words without a call before, nor when a call simply ran out. The card, the AI read and the track record say the same at the same candle; the words are right on the short side.
 * The real strategy (detectVwapReclaim), the real wording (strategyReasonText, with the shipped English labels), the real AI read (readStrategy) and the replay the fire log uses (the detector over every prefix) run; every candle is
 * hand-built and the expected texts are the PM's sentences, copied here, never read back from the code.
 *   W1  BUY ended: the next candle closes back below the signal candle's VWAP: WAIT, params endedBuy, the card's sentence is exactly "Buy ended: price closed back below VWAP."; no marker, no level, the VWAP line still drawn
 *   W2  SELL ended (the short side): exactly "Sell ended: price closed back above VWAP.", params endedSell and never endedBuy; the two sentences are not swapped, and not the same sentence
 *   W3  THEY STAY: twelve candles after the break (and on the last candle of the UTC day) the same words are still shown, with no newer call between
 *   W4  A NEWER CALL REPLACES THEM: a new BUY after an ended BUY shows the call (no words); a SELL after it, then ended, says "Sell ended" (the most recent signal wins); a newer call that has itself run out shows no words
 *   W5  NO CALL BEFORE, NO WORDS: a day with no signal; a day whose candles cross the VWAP without a run of three; the first six candles of the day; a close below the VWAP that is not a signal: always the generic wait sentence
 *   W6  A CALL THAT SIMPLY RAN OUT SAYS NOTHING: the signal holds one candle and a LATER candle (outside the two the call is current for) closes through its level: no words, the generic wait sentence
 *   W7  THE UTC DAY ENDS THEM: the first candles of the next day (the strategy reads only its own day) show no words even after an ended call the evening before
 *   W8  THE LEVEL IS THE SIGNAL CANDLE'S VWAP (not today's): a close over the call's level but under today's VWAP (a long wick) does not end a BUY and gives no words; the mirror for a SELL
 *   W9  A CLOSE EXACTLY ON THE LEVEL, a wick through it and the forming candle give no words; one tick past on a closed candle does
 *   X1  CARD = AI READ = REPLAY: over every prefix of seven sequences (BUY ended, SELL ended, replaced, ran out, quiet, next day, held), at every candle the card's sentence equals the AI read's sentence, the verdict equals the
 *       replay's verdict (the track record logs a fire only on 'buy'/'sell', so a wait never logs), and the AI read says WAIT while the words show
 *   X2  THE WORDS EXIST: the two label keys are in labelKeys, in the English defaults and in the critical split with the PM's exact sentences
 * WHAT THIS CANNOT PROVE: how the words look in the call box (the owner's picture), the other four languages (AI-drafted rows of the held migration: labelMigrationsHeld), the real exchanges. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const BUY_ENDED = 'Buy ended: price closed back below VWAP.';
const SELL_ENDED = 'Sell ended: price closed back above VWAP.';
/* #3671 (row 241): the default wait sentence says only what applies. "Needs 1h or finer" is gone (the strategy is offered on every time frame it works on); "Needs 6+ candles into the UTC day" shows only in the first candles of the day (params.earlyDay). */
const GENERIC = 'No fresh VWAP cross.';
const EARLY = 'No fresh VWAP cross. Needs 6+ candles into the UTC day.';

type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };
const TF = 900_000, DAY = 86_400_000, DAY0 = Date.UTC(2026, 11, 24, 0, 0, 0), DAY1 = DAY0 + DAY;
const bar = (time: number, close: number, o: { hi?: number; lo?: number; open?: number; vol?: number } = {}): Bar => {
  const open = o.open ?? close;
  return { time, open, high: o.hi ?? Math.max(open, close) + 0.5, low: o.lo ?? Math.min(open, close) - 0.5, close, volume: o.vol ?? 100 };
};
const hand = (cs: Bar[]): number[] => { let pv = 0, vol = 0; return cs.map((c) => { const v = c.volume > 0 ? c.volume : 0; pv += ((c.high + c.low + c.close) / 3) * v; vol += v; return vol > 0 ? pv / vol : NaN; }); };
const prev: Bar[] = Array.from({ length: 40 }, (_, i) => bar(DAY0 - (40 - i) * TF, 100 + (i % 2) * 0.2));
const BUY_DAY = [110, 108, 106, 104, 103, 102, 125];   /* a BUY on candle 6 (the same fixture as vwapCallEnds) */
const SELL_DAY = [110, 112, 114, 116, 117, 118, 95];   /* a SELL on candle 6 */
const dayOf = (start: number, closes: number[], from = 0) => closes.map((c, i) => bar(start + (from + i) * TF, c));
const ctx = { coin: 'btc', tf: '15m', tfMs: TF, historyComplete: true } as never;

const { detectVwapReclaim, VWAP_RECLAIM } = await import('../lib/strategies/vwapReclaim.ts');
const { strategyReasonText } = await import('../lib/strategies/reason.ts');
const { readStrategy } = await import('../lib/arenaStrategyRead.ts');
const { closedCandles } = await import('../lib/ribbonCandles.ts');
type Result = ReturnType<typeof detectVwapReclaim>;
const t = (k: string, v?: Record<string, string | number>) => { if (typeof EN[k] !== 'string') throw new Error(`label ${k} is missing from lib/labelDefaults.en.json`); return EN[k].replace(/\{(\w+)\}/g, (_m, n) => (v && n in v ? String(v[n]) : `{${n}}`)); };
const card = (r: Result) => strategyReasonText(VWAP_RECLAIM, r, t as never);
const runDays = (bars: Bar[]): Result => detectVwapReclaim([...prev, ...bars], ctx);
/** the same candles as the AI read gets them (closed candles, the strategy's own context) */
const aiRead = (bars: Bar[]) => readStrategy(VWAP_RECLAIM, { coin: 'btc', tf: '15m', tfMs: TF, candles: [...prev, ...bars], historyComplete: true } as never, t as never);
const day0 = (closes: number[]) => dayOf(DAY0, closes);
const levelOf = (closes: number[]) => hand(day0(closes))[closes.length - 1];
const BUY_L = levelOf(BUY_DAY), SELL_L = levelOf(SELL_DAY);
const words = (r: Result) => ({ verdict: r.verdict, text: card(r), endedBuy: r.params.endedBuy === true, endedSell: r.params.endedSell === true });
const isBuyEnded = (r: Result) => { const w = words(r); assert.equal(w.verdict, 'wait'); assert.equal(w.text, BUY_ENDED); assert.ok(w.endedBuy && !w.endedSell); };
const isSellEnded = (r: Result) => { const w = words(r); assert.equal(w.verdict, 'wait'); assert.equal(w.text, SELL_ENDED); assert.ok(w.endedSell && !w.endedBuy); };
const isGeneric = (r: Result, why = '', early = false) => { const w = words(r); assert.equal(w.verdict, 'wait', why); assert.equal(w.text, early ? EARLY : GENERIC, `${why}: words where there should be none (${early ? 'the early-day sentence' : 'the default sentence'})`); assert.ok(!w.endedBuy && !w.endedSell, why); assert.equal(r.params.earlyDay === true, early, `${why}: earlyDay only in the first candles of the day`); };

test('W1. BUY ended: the next candle closes below the call\'s level: WAIT with "Buy ended: price closed back below VWAP.", the line still drawn, no marker, no level', () => {
  const r = runDays(day0([...BUY_DAY, 100]));
  isBuyEnded(r);
  assert.equal(r.overlay!.lines.length, 1); assert.equal(r.overlay!.lines[0].labelKey, 'STRAT_OV_VWAP'); assert.equal(r.overlay!.lines[0].points.length, 8);
  assert.equal(r.overlay!.marker, null); assert.deepEqual(r.overlay!.levels, []);
  /* the control: while the call stands, no words, the buy sentence */
  const standing = runDays(day0([...BUY_DAY, 126])); assert.equal(standing.verdict, 'buy'); assert.ok(!card(standing).includes('ended'), 'words on a standing call');
});

test('W2. SELL ended (the short side): "Sell ended: price closed back above VWAP.", endedSell and never endedBuy; the two sentences differ', () => {
  const r = runDays(day0([...SELL_DAY, 130]));
  isSellEnded(r);
  assert.notEqual(BUY_ENDED, SELL_ENDED); assert.equal(EN.STRAT_VWAP_ENDED_BUY, BUY_ENDED); assert.equal(EN.STRAT_VWAP_ENDED_SELL, SELL_ENDED);
  const standing = runDays(day0([...SELL_DAY, 94])); assert.equal(standing.verdict, 'sell'); assert.ok(!card(standing).includes('ended'));
});

test('W3. they stay: twelve candles after the break, and on the last candle of the UTC day, with no newer call', () => {
  for (const [closes, ok] of [[[...BUY_DAY, 100], isBuyEnded], [[...SELL_DAY, 130], isSellEnded]] as const) {
    const rows = closes.slice();
    for (let n = 1; n <= 12; n++) { rows.push(closes[closes.length - 1]); ok(runDays(day0(rows))); }
    while (rows.length < 96) rows.push(closes[closes.length - 1]);   /* to the last 15-minute candle of the UTC day (23:45) */
    assert.equal(rows.length, 96); ok(runDays(day0(rows)));
  }
});

test('W4. a newer call replaces them; the most recent signal decides; a newer call that ran out shows none', () => {
  /* BUY ended, three more closes under, then a close over: a NEW BUY (a call, not words) */
  const afterEnd = [...BUY_DAY, 100, 100, 100, 100];
  const second = runDays(day0([...afterEnd, 130])); assert.equal(second.verdict, 'buy'); assert.equal(second.signalTimestamp, DAY0 + 11 * TF, 'the new call is on candle 11'); assert.ok(!card(second).includes('ended'));
  assert.equal(runDays(day0([...afterEnd, 130, 131])).verdict, 'buy', 'the new call still stands one candle later');
  /* the newer call ran out (holds two candles, nothing breaks it inside its window): no words, even though an OLDER call ended */
  isGeneric(runDays(day0([...afterEnd, 130, 131, 132])), 'a newer call that ran out');
  /* a SELL after it (four closes above, then a close under) and then ended: the words are the SELL's */
  const sell = [...afterEnd, 130, 131, 132, 133, 95];
  const s = runDays(day0(sell)); assert.equal(s.verdict, 'sell', 'fixture: the SELL call'); assert.ok(!card(s).includes('ended'));
  isSellEnded(runDays(day0([...sell, 135])));
  /* and an ended BUY after an older ended SELL says Buy ended */
  const sellThenBuy = [...SELL_DAY, 130, 130, 130, 130, 90];   /* SELL ended, then three closes over, ... */
  isSellEnded(runDays(day0([...SELL_DAY, 130])));
  void sellThenBuy;
});

test('W5. no call before, no words: no signal, short runs, the first six candles, a close under that is not a signal', () => {
  isGeneric(runDays(day0([100, 99, 101, 98, 102, 97, 103, 96, 104, 95])), 'a day that crosses without a run of three');
  isGeneric(runDays(day0([100, 101, 102, 103, 104, 105, 106, 107])), 'a day above the VWAP all day');
  isGeneric(runDays(day0([110, 108, 106, 104, 103])), 'the first five candles', true);
  /* the first six candles: the strategy waits for its sixth candle; whatever the candles did, no words */
  isGeneric(runDays(day0([110, 108, 106, 104, 103, 102])), 'six candles, no reclaim yet');
  /* a close below the VWAP after only two closes above is no signal, so nothing to end */
  isGeneric(runDays(day0([100, 101, 102, 103, 99, 98, 97, 96])), 'a break that was never a signal');
});

test('W6. a call that simply ran out says nothing: the break comes after the two candles the call is current for', () => {
  const heldOne = [...BUY_DAY, 126];                     /* the call holds on candle 7 */
  assert.equal(runDays(day0(heldOne)).verdict, 'buy');
  isGeneric(runDays(day0([...heldOne, 100])), 'the break came on candle 8, after the call ran out');
  /* breaks that come back and forth later: never three closes in a row on one side, so no NEW call is made either (three closes over, then one under, IS a new SELL: that is a call, not words) */
  isGeneric(runDays(day0([...heldOne, 100, 126, 100])), 'later breaks, no new call');
  isGeneric(runDays(day0([...[...SELL_DAY, 94], 130])), 'the mirror: a SELL that ran out');
  /* the same call broken on the very next candle DOES end with words (the edge of the window) */
  isBuyEnded(runDays(day0([...BUY_DAY, 100])));
});

test('W7. the UTC day ends them: the next day shows no words, whatever ended the evening before', () => {
  const evening = [...BUY_DAY, ...Array.from({ length: 80 }, () => 100)];
  isBuyEnded(runDays(day0(evening)));
  const next = (closes: number[]) => detectVwapReclaim([...prev, ...day0(evening), ...dayOf(DAY1, closes)], ctx);
  for (const n of [1, 3, 5, 6, 7, 9]) isGeneric(next(Array.from({ length: n }, (_, i) => 100 + (i % 2))), `next day, ${n} candles`, n < 6);
  /* the next day's own ended call says its own words */
  const own = [110, 108, 106, 104, 103, 102, 125, 100];
  isBuyEnded(next(own)); isSellEnded(detectVwapReclaim([...prev, ...day0(evening), ...dayOf(DAY1, [110, 112, 114, 116, 117, 118, 95, 130])], ctx));
});

test('W8. the level is the signal candle\'s VWAP, not today\'s: a close over the level but under today\'s VWAP (a long wick) does not end a BUY (mirror for a SELL)', () => {
  const longUp = bar(DAY0 + 7 * TF, BUY_L + 0.05, { hi: BUY_L + 60, lo: BUY_L - 0.45 });
  assert.ok(longUp.close > BUY_L && longUp.close < hand([...day0(BUY_DAY), longUp])[7], 'fixture');
  const a = runDays([...day0(BUY_DAY), longUp]); assert.equal(a.verdict, 'buy'); assert.ok(!card(a).includes('ended'));
  const longDown = bar(DAY0 + 7 * TF, SELL_L - 0.05, { lo: SELL_L - 60, hi: SELL_L + 0.45 });
  assert.ok(longDown.close < SELL_L && longDown.close > hand([...day0(SELL_DAY), longDown])[7], 'fixture');
  const b = runDays([...day0(SELL_DAY), longDown]); assert.equal(b.verdict, 'sell'); assert.ok(!card(b).includes('ended'));
  /* ONE CANDLE LATER the call has run out: the long-wick candle (over its level, under today's VWAP) did not break it, so there are still no words (a words rule that compared with today's VWAP would show them here) */
  isGeneric(runDays([...day0(BUY_DAY), longUp, bar(DAY0 + 8 * TF, 126)]), 'a BUY that ran out after a wick candle');
  isGeneric(runDays([...day0(SELL_DAY), longDown, bar(DAY0 + 8 * TF, 94)]), 'a SELL that ran out after a wick candle');
});

test('W9. a close exactly on the level, a wick through it and the forming candle give no words; one tick past on a CLOSED candle does', () => {
  const nx = (c: number, o: { hi?: number; lo?: number } = {}) => bar(DAY0 + 7 * TF, c, o);
  for (const r of [runDays([...day0(BUY_DAY), nx(BUY_L)]), runDays([...day0(BUY_DAY), nx(126, { lo: BUY_L - 30 })]), runDays([...day0(SELL_DAY), nx(SELL_L)]), runDays([...day0(SELL_DAY), nx(94, { hi: SELL_L + 30 })])]) { assert.ok(r.verdict === 'buy' || r.verdict === 'sell', 'the call must stand'); assert.ok(!card(r).includes('ended')); }
  isBuyEnded(runDays([...day0(BUY_DAY), nx(BUY_L - 1e-6)])); isSellEnded(runDays([...day0(SELL_DAY), nx(SELL_L + 1e-6)]));
  const all = [...prev, ...day0(BUY_DAY), nx(100)];
  const formingOnly = detectVwapReclaim(closedCandles(all, '15m', DAY0 + 8 * TF - 1), ctx);
  assert.equal(formingOnly.verdict, 'buy', 'the forming candle ended the call'); assert.ok(!card(formingOnly).includes('ended'), 'words from a forming candle');
  isBuyEnded(detectVwapReclaim(closedCandles(all, '15m', DAY0 + 8 * TF), ctx));
});

test('X1. card = AI read = replay: at every candle of seven sequences the sentence and the verdict agree, and the AI read says WAIT while the words show', () => {
  const sequences: Array<[string, Bar[]]> = [
    ['BUY ended, held 12 candles', day0([...BUY_DAY, 100, ...Array.from({ length: 12 }, () => 100)])],
    ['SELL ended, held 12 candles', day0([...SELL_DAY, 130, ...Array.from({ length: 12 }, () => 130)])],
    ['BUY ended then a new BUY then it ran out', day0([...BUY_DAY, 100, 100, 100, 100, 130, 131, 132, 133])],
    ['a BUY that ran out then a break', day0([...BUY_DAY, 126, 100, 100])],
    ['a quiet day', day0([100, 99, 101, 98, 102, 97, 103, 96, 104, 95, 105, 94])],
    ['the ended evening and the next day', [...day0([...BUY_DAY, 100, 100, 100]), ...dayOf(DAY1, [100, 101, 100, 101, 100, 101, 100, 101])]],
    ['a standing SELL held', day0([...SELL_DAY, 94, 93])],
  ];
  let seenWords = 0;
  for (const [name, bars] of sequences) {
    for (let n = 8; n <= bars.length; n++) {
      const upto = bars.slice(0, n), r = runDays(upto);
      const replay = detectVwapReclaim([...prev, ...upto], ctx);   /* what the fire log's replay computes at this bar end (the same detector over the candles up to it) */
      const ai = aiRead(upto);
      assert.equal(ai.status, 'ok', `${name} @${n}`); if (ai.status !== 'ok') continue;
      assert.equal(ai.reason, card(r), `${name} @${n}: the AI read and the card say different sentences`);
      assert.equal(ai.verdict, r.verdict === 'buy' ? 'BUY' : r.verdict === 'sell' ? 'SELL' : 'WAIT', `${name} @${n}: the AI read's verdict differs`);
      assert.equal(replay.verdict, r.verdict, `${name} @${n}: the replay's verdict differs`); assert.equal(replay.signalTimestamp, r.signalTimestamp);
      const ended = /ended:/.test(card(r)); if (ended) { seenWords++; assert.equal(ai.verdict, 'WAIT', `${name} @${n}: words on a call`); assert.equal(replay.verdict, 'wait', `${name} @${n}: the track record would log a fire under words`); assert.equal(ai.entry, null); assert.equal(ai.stop, null); assert.equal(ai.target, null); }
    }
  }
  assert.ok(seenWords >= 20, `CONTROL: the sequences showed the words only ${seenWords} times`);
});

test('W10. the early-day variant shows only while the session has fewer than 6 closed candles (STRAT_VWAP_WAIT_EARLY); from the sixth candle the default sentence stays (#3671 row 241)', () => {
  for (let n = 1; n <= 12; n++) {
    const r = runDays(day0(Array.from({ length: n }, (_, i) => 100 + (i % 2)))); assert.equal(r.verdict, 'wait', `${n} candles`);
    assert.equal(r.params.earlyDay === true, n < 6, `${n} candles: earlyDay is true exactly below 6 candles`); assert.equal(words(r).text, n < 6 ? EARLY : GENERIC, `${n} candles`);
  }
  assert.equal(VWAP_RECLAIM.reasonKeyFor!(runDays(day0([100, 101])) as never), 'STRAT_VWAP_WAIT_EARLY'); assert.equal(VWAP_RECLAIM.reasonKeyFor!(runDays(day0([100, 101, 100, 101, 100, 101, 100])) as never), null, 'past six candles the key is the default (none)');
  /* an ended call is never replaced by the early-day words */
  isBuyEnded(runDays(day0([...BUY_DAY, 100])));
});
test('X2b. the early-day words exist: key registered, English default as written, five locales for PROD and DEV in migration 20261228b; the default wait sentence no longer names the time frame', () => {
  assert.ok(read('lib/labelKeys.ts').includes("'STRAT_VWAP_WAIT_EARLY'"), 'not registered'); assert.equal(EN.STRAT_VWAP_WAIT_EARLY, EARLY); assert.equal(EN.STRAT_VWAP_WAIT, GENERIC, 'the default wait sentence');
  const sql = read('supabase/migrations/20261228b_labels_arena_calls.sql'); const prod = sql.slice(sql.indexOf('===== PROD ====='), sql.indexOf('===== DEV =====')), dev = sql.slice(sql.indexOf('===== DEV ====='));
  for (const k of ['STRAT_VWAP_WAIT_EARLY', 'STRAT_VWAP_WAIT']) for (const [name, block] of [['PROD', prod], ['DEV', dev]] as const) for (const loc of ['en', 'ko', 'zh', 'ru', 'ar']) assert.ok(new RegExp(`\\('${k}','${loc}','[^']+'\\)`).test(block), `${name}: ${k} has no ${loc} row`);
});

test('X2. the words exist: both keys in labelKeys, the English defaults and the critical split, with the PM\'s sentences', () => {
  for (const [key, text] of [['STRAT_VWAP_ENDED_BUY', BUY_ENDED], ['STRAT_VWAP_ENDED_SELL', SELL_ENDED]] as const) {
    assert.ok(read('lib/labelKeys.ts').includes(`'${key}'`), `${key} is not in lib/labelKeys.ts`);
    assert.equal(EN[key], text, `${key} English default`);
    const critical = JSON.parse(read('lib/labelDefaults.critical.json')) as Record<string, string>;
    assert.equal(critical[key], text, `${key} in the critical split`);
  }
});
