/* QA: PR #3256 (the Market Read names the score for what it is). Expectations are hand-derived: the clocks are fixed instants, the points per factor are the ones the scorer awards (checked: the shown points add up to the score).
 *   R1  the Session factor names the window the points came from (God Tier, Mon Evening, Prime, London Open, Dead Zone, Pre-NY, NY Session, Other hours) and every factor says its points; the four shown points add up to the score, which
 *       is out of 100 (30 + 15 + 25 + 30)        R2  the score and the bands over a sweep: the factor points always add up to the score (so the words cannot drift from the arithmetic)
 *   R3  Smart money: the label is a SHARE of the possible total (5 of 12, 2 of 12), so two readings can say Bullish as six can; "n of 6 read"; a taker ratio on basis "trades" is not a reading
 *   R4  the contrarian flag counts only HEAVY bands (funding +0.05% / -0.03%, a 65% share), as everywhere else        R5  the words: every new sub-line is at most 12 words (the #2665 rule), no advice, the tooltip lists the shares; the held migration
 * WHAT THIS CANNOT PROVE: the card on screen, or the ko / zh / ru / ar drafts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeMarketRead, computeSmartMoney, computeContrarian } from '../lib/marketRead.ts';
import { defaultStore, type CoinData, type MarketStore } from '../lib/marketStore.ts';
import { SHARE_EDGES } from '../lib/fundingBands.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const coin = (o: Partial<CoinData> = {}): CoinData => ({ price: 100, change: 0, high: 100, low: 100, fundingRate: null, oi: null, vol24: null, volRatio: null, longRatio: null, shortRatio: null, ...o } as CoinData);
const store = (fng: number | null, c: CoinData | undefined, extra: Partial<MarketStore> = {}): MarketStore => ({ ...defaultStore, selectedCoin: 'btc', fng, coins: c ? { btc: c } : {}, ...extra } as MarketStore);
const RealDate = Date;
function at<T>(iso: string, fn: () => T): T {
  const t0 = RealDate.parse(iso);
  (globalThis as { Date: unknown }).Date = class extends RealDate { constructor(...a: unknown[]) { if (a.length === 0) super(t0); else super(...(a as [number])); } static now() { return t0; } };
  try { return fn(); } finally { (globalThis as { Date: unknown }).Date = RealDate; }
}
const pts = (sub: string | undefined) => { const m = /(\d+) of (\d+) points$/.exec(sub ?? ''); return m ? [Number(m[1]), Number(m[2])] as const : null; };

/* [clock, window name, session points, day points] */
const CLOCKS: Array<[string, string, string, number, number]> = [
  ['Sunday 16:00 UTC (God Tier, Sun 15:00-19:00 UTC)', '2026-10-04T16:00:00Z', 'God Tier', 30, 15],
  ['Monday 13:00 UTC (Mon Evening, Mon 12:00-15:00 UTC)', '2026-10-05T13:00:00Z', 'Mon Evening', 22, 14],
  ['Wednesday 19:00 UTC = 15:00 New York (Prime, 14:00-17:00 New York)', '2026-10-07T19:00:00Z', 'Prime', 26, 10],
  ['Wednesday 08:00 UTC = 09:00 London (London Open)', '2026-10-07T08:00:00Z', 'London Open', 16, 10],
  ['Wednesday 05:00 UTC (Dead Zone, weekdays 04:00-07:00 UTC)', '2026-10-07T05:00:00Z', 'Dead Zone', 2, 10],
  ['Wednesday 15:00 UTC = 11:00 New York (NY Session)', '2026-10-07T15:00:00Z', 'NY Session', 10, 10],
  ['Wednesday 12:00 UTC = 08:00 New York (Pre-NY)', '2026-09-30T12:00:00Z', 'Pre-NY', 10, 10],
  ['Saturday 10:00 UTC (no window)', '2026-10-03T10:00:00Z', 'Other hours', 10, 12],
];

test('R1. the Session factor names its window, every factor says its points, and the four shown points add up to the score (out of 100)', () => {
  for (const [name, iso, win, sp, dp] of CLOCKS) {
    const r = at(iso, () => computeMarketRead(store(62, coin({ fundingRate: 0.0003 }))));
    const f = (k: string) => r.factors.find((x) => x.key === k)!;
    assert.deepEqual(r.factors.map((x) => x.key), ['session', 'fng', 'day', 'fund', 'sm'], name);
    assert.equal(f('session').label, 'Session', name); assert.equal(f('session').value, win, `${name}: the window name`);
    assert.equal(f('session').sub, `${sp} of 30 points`, `${name}: session points`); assert.equal(f('day').sub, `${dp} of 15 points`, `${name}: weekday points`);
    assert.equal(f('fng').sub, '62, 18 of 25 points', name); assert.equal(f('fund').sub, '30 of 30 points', name);
    const sum = sp + dp + 18 + 30; assert.equal(r.score, sum, `${name}: the shown points (${sum}) are not the score (${r.score})`);
    assert.ok(sum <= 100 && 30 + 15 + 25 + 30 === 100);
    assert.equal(r.verdict, sum >= 70 ? 'Strong conditions' : 'Mixed conditions', `${name}: the verdict words for ${sum} points`);
  }
});

test('R2. over a sweep the four shown point values always add up to the score, each is within its share (30, 15, 25, 30), and the bands are the same as before (70 / 45)', () => {
  let n = 0;
  for (const [, iso] of CLOCKS) for (const fng of [null, 0, 10, 25, 40, 50, 62, 75, 90, 100]) for (const fr of [null, 0, 0.0001, 0.0003, 0.0006, -0.0001, -0.0004, -0.0008]) {
    const r = at(iso, () => computeMarketRead(store(fng, coin({ fundingRate: fr }))));
    if (r.score == null) continue; n++;
    const parts = ['session', 'fng', 'day', 'fund'].map((k) => r.factors.find((x) => x.key === k)).filter((x) => x && pts(x.sub)).map((x) => ({ k: x!.key, p: pts(x!.sub)! }));
    const max: Record<string, number> = { session: 30, fng: 25, day: 15, fund: 30 };
    for (const x of parts) { assert.equal(x.p[1], max[x.k], `${x.k} is out of ${x.p[1]}`); assert.ok(x.p[0] >= 0 && x.p[0] <= x.p[1]); }
    assert.equal(parts.reduce((s, x) => s + x.p[0], 0), r.score, `fng ${fng} funding ${fr} at ${iso}: the points shown do not add up to the score ${r.score}`);
    assert.equal(r.band, r.score >= 70 && !r.mixed ? 'good' : r.score >= 45 || (r.score >= 70 && r.mixed) ? 'mid' : 'weak');
  }
  assert.ok(n > 400, 'CONTROL: the sweep read only ' + n + ' cases');
});

const SM = (store_: Partial<MarketStore>, c: Partial<CoinData> = {}) => computeSmartMoney(store(50, coin(c), store_));
test('R3. Smart money: the label is a share of the possible total, so two readings can say Bullish as six can; the tile counts the readings; a trades-sample taker share is not a reading', () => {
  /* two readings, +1 +1 = +2 of 4 (share 0.5): Bullish; one reading +2 of 2: Bullish; two readings +1 of 4 (0.25): Leaning bull; 0: Neutral; -2 of 4: Bearish */
  assert.deepEqual([SM({ cbPremiumPct: 0.02, btcExchangeNetFlow: -60 }).label, SM({ cbPremiumPct: 0.02, btcExchangeNetFlow: -60 }).read, SM({ cbPremiumPct: 0.02, btcExchangeNetFlow: -60 }).total], ['Bullish', 2, 2]);
  assert.equal(SM({ cbPremiumPct: 0.02, btcExchangeNetFlow: 0 }).label, 'Leaning bull'); assert.equal(SM({ cbPremiumPct: 0, btcExchangeNetFlow: 0 }).label, 'Neutral'); assert.equal(SM({ cbPremiumPct: -0.02, btcExchangeNetFlow: 60 }).label, 'Bearish');
  /* six readings: +2 of 12 (0.167) is Leaning bull; +5 of 12 (0.417) is Bullish; -5 is Bearish; -2 is Leaning bear; +1 is Neutral */
  const six = (cb: number, flow: number, taker: number, oi: 'strong_up' | 'weak_up' | 'weak_down' | 'strong_down', fr: number, lr: number) => SM({ cbPremiumPct: cb, btcExchangeNetFlow: flow }, { takerBuyRatio: taker, takerBasis: 'candles', oiTrend: oi, fundingRate: fr, longRatio: lr });
  const a = six(0, -60, 0.5, 'weak_up', 0.0001, 0.5); assert.deepEqual([a.total, a.max, a.read, a.of, a.label], [2, 12, 6, 6, 'Leaning bull']);
  const b = six(0.1, -150, 0.5, 'weak_up', 0.0001, 0.5); assert.deepEqual([b.total, b.label], [5, 'Bullish']);
  const c = six(-0.1, 150, 0.5, 'weak_down', 0.0001, 0.5); assert.deepEqual([c.total, c.label], [-5, 'Bearish']);
  const d = six(0, 60, 0.5, 'weak_down', 0.0001, 0.5); assert.deepEqual([d.total, d.label], [-2, 'Leaning bear']);
  const e = six(0, 0, 0.5, 'weak_up', 0.0001, 0.5); assert.deepEqual([e.total, e.label], [1, 'Neutral']);
  /* nothing read is "Not available", and a trades-sample taker ratio is not read */
  assert.deepEqual([SM({}).label, SM({}).read, SM({}).available], ['Not available', 0, false]);
  assert.equal(SM({}, { takerBuyRatio: 0.7, takerBasis: 'trades' }).read, 0, 'a seconds-long sample was counted as a reading'); assert.equal(SM({}, { takerBuyRatio: 0.7, takerBasis: 'candles' }).read, 1);
});

test('R4. the contrarian flag counts only HEAVY bands: funding +0.05% / -0.03% and a 65% share; the old 0.04 / -0.02 and 60 / 40 no longer count', () => {
  assert.equal(SHARE_EDGES.heavy, 0.65);
  const C = (fng: number, fr: number, long: number) => computeContrarian(store(fng, coin({ fundingRate: fr, longRatio: long, shortRatio: Number((1 - long).toFixed(4)) })));
  assert.equal(C(80, 0.0004, 0.62), null, 'F&G 80, funding +0.04% and a 62% share: only Fear & Greed counts now');
  const two = C(80, 0.0005, 0.62)!; assert.deepEqual([two.dir, two.count, two.label, two.desc], ['bear', 2, 'Longs overcrowded', '2 of 3 crowd signals show heavy long positioning.']);
  const three = C(80, 0.0005, 0.66)!; assert.deepEqual([three.count, three.desc], [3, 'All 3 crowd signals show heavy long positioning.']);
  assert.equal(C(80, 0.0001, 0.66)!.count, 2, 'F&G and a 66% share, funding calm: two');
  const bull = C(20, -0.0003, 0.50)!; assert.deepEqual([bull.dir, bull.count, bull.label], ['bull', 2, 'Shorts overcrowded']);
  assert.equal(C(20, -0.0002, 0.50), null, 'funding -0.02% is not heavy (the old edge)'); assert.equal(C(20, -0.0001, 0.40), null, 'a 60% short share is not heavy (the old edge): only Fear & Greed counts');
  assert.equal(C(20, -0.0003, 0.34)!.count, 3);
});

test('R5. the words: every new sub-line is at most 12 words (the #2665 rule) and has no advice; the tooltip lists the shares; the verdicts name conditions; the held migration carries all 13 keys in five languages in both blocks', () => {
  const ADVICE = /good time|better to wait|be selective|be picky|wait for|avoid|should|consider|best to|entry|entries|tighten|skip|proceed|chase|buy now|sell now/i;
  const words = (s: string) => s.trim().split(/\s+/).length;
  for (const k of ['MARKET_READ_TXT_SUB2_GOOD', 'MARKET_READ_TXT_SUB2_MID', 'MARKET_READ_TXT_SUB2_MIXED', 'MARKET_READ_TXT_SUB2_WEAK']) { assert.ok(words(EN[k]) <= 12, `${k} is ${words(EN[k])} words: "${EN[k]}"`); assert.doesNotMatch(EN[k], ADVICE, k); }
  for (const k of ['MARKET_READ_TXT_COND_GOOD', 'MARKET_READ_TXT_COND_MID', 'MARKET_READ_TXT_COND_WEAK']) assert.doesNotMatch(EN[k], ADVICE, k);
  assert.deepEqual([EN.MARKET_READ_TXT_COND_GOOD, EN.MARKET_READ_TXT_COND_MID, EN.MARKET_READ_TXT_COND_WEAK], ['Strong conditions', 'Mixed conditions', 'Weak conditions']);
  assert.equal(EN.MARKET_READ_CONDITIONS_LABEL2, 'Conditions score');
  const tip = EN.MARKET_READ_TIP2; for (const need of ['session 30', 'weekday 15', 'Fear & Greed 25', 'funding 30', 'About 45 of the 100 points come from the time of week, not from market data', 'not advice or a forecast']) assert.ok(tip.includes(need), `the tooltip does not say "${need}"`);
  const card = read('components/MarketRead.tsx'); assert.ok(card.includes("t('MARKET_READ_TIP2')") && card.includes("t('MARKET_READ_CONDITIONS_LABEL2')"), 'the card prints the old tip or label'); assert.ok(!/MARKET_READ_TIP'|MARKET_READ_CONDITIONS_LABEL'/.test(card));
  const m = read('supabase/migrations/20261214zo_labels_market_read_honest.sql'); assert.ok(m.includes('NOT YET APPLIED'), 'the migration lost its held marker');
  const KEYS = ['MARKET_READ_CONDITIONS_LABEL2', 'MARKET_READ_TIP2', 'MARKET_READ_TXT_COND_GOOD', 'MARKET_READ_TXT_COND_MID', 'MARKET_READ_TXT_COND_WEAK', 'MARKET_READ_TXT_OTHER_HOURS', 'MARKET_READ_TXT_POINTS', 'MARKET_READ_TXT_READ_OF', 'MARKET_READ_TXT_SESSION', 'MARKET_READ_TXT_SUB2_GOOD', 'MARKET_READ_TXT_SUB2_MID', 'MARKET_READ_TXT_SUB2_MIXED', 'MARKET_READ_TXT_SUB2_WEAK'];
  for (const k of KEYS) for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('${k}','${loc}',`).length - 1, 2, `${k} ${loc}: one row per block`);
});

test('R3b. ONE reading is not enough for a word (#3256 follow-up): a single mild or strong smart-money reading says Not available, still counting how many were read; two readings say a word', () => {
  for (const one of [{ cbPremiumPct: 0.1 }, { btcExchangeNetFlow: -150 }, { cbPremiumPct: -0.1 }] as const) { const r = SM(one); assert.deepEqual([r.label, r.available, r.read], ['Not available', false, 1], JSON.stringify(one)); }
  const oneCoin = SM({}, { fundingRate: 0.0003 }); assert.deepEqual([oneCoin.label, oneCoin.available, oneCoin.read], ['Not available', false, 1], 'a single coin reading is one reading');
  assert.equal(SM({ cbPremiumPct: 0.1, btcExchangeNetFlow: -150 }).label, 'Bullish'); assert.equal(SM({ cbPremiumPct: -0.1, btcExchangeNetFlow: 150 }).label, 'Bearish');
});
