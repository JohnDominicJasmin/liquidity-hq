/* QA (1 Jan): rows 323-329 and 333-334 of the next release (#3778). Where a function lives inside a component it is cut out of the source and RUN with stand-ins; real helpers (fundingBandOf, notableSignals, rowToSettings, CHANGELOG) are imported.
 *   T1  row 323: the whale card's retail share is the one the stats row shows (the Bybit/Binance fallback and the 1 - long fallback), on both sides
 *   T2  row 324: funding says its unit: the Briefing's tags and the Notable chips print three decimals of the same number; Markets prints two decimals and "per 8 h" in its label
 *   T3  row 325: the options read keeps the last good gamma figures and their time through a read with no gamma; the panel names their age only when it has figures
 *   T4  row 326: the liquidation card lists the heaviest 8 levels of the coin on /liq (the table above lists the same 8); the all-coins view and onClusters are unchanged
 *   T5  row 327: a signed-out visitor gets the sign-in link in the Briefing, back to the same page
 *   T6  row 328: the language note says what the list holds: none translated, only the newest, or any other mix
 *   T7  row 329: the Least alike list never repeats a coin of the Most alike list, for 0 to 60 coins
 *   T8  row 333: the risk card's funding value is three decimals of percent per 8 h, signed
 *   T9  row 334: the phone chart lists are labelled groups (never dialogs); the opener keeps the open state; Escape closes and returns focus; a press outside closes without taking focus
 * WHAT IT CANNOT PROVE: the pictures (the card at 390/768/1280, the lists on a phone), a real options read, a real sign-in. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { fundingBandOf } from '../lib/fundingBands.ts';
import { notableSignals } from '../lib/briefingSignals.ts';
import { CHANGELOG } from '../lib/changelog.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const KEYS = read('lib/labelKeys.ts');

/** The first capture group of a pattern that must be in the source once; fails with a clear line when an anchor moves. */
function grab(src: string, re: RegExp, what: string): string {
  const m = re.exec(src); assert.ok(m, `CONTROL: ${what} was not found`);
  return m![1];
}
/** A function cut out of the source by its head and the text that opens its body; the braces are counted from the body's own opening brace. */
function cutFn(src: string, head: string, bodyOpen: string): string {
  const a = src.indexOf(head); assert.ok(a >= 0 && src.indexOf(head, a + 1) < 0, `CONTROL: ${head} was not found exactly once`);
  const o = src.indexOf(bodyOpen, a); assert.ok(o >= 0, `CONTROL: ${bodyOpen} was not found after ${head}`);
  let i = o + bodyOpen.length - 1, d = 0;
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } }
  return src.slice(a, i + 1);
}

test('textsRows322to334 T1. row 323: the whale card names the same retail share the stats row shows, on both sides', () => {
  const src = read('components/LiqTerminal.tsx');
  const stmtLong = grab(src, /(const retailLong = [^;\n]+;)/, 'the retailLong line'), stmtShort = grab(src, /(const retailShort = [^;\n]+;)/, 'the retailShort line');
  const statsLong = grab(src, /\{(\(\(retailPos\?\.longRatio \?\? cd\.bnLongRatio!\) \* 100\)\.toFixed\(0\))\}%/, 'the long share of the stats row').replace('!)', ')');
  const statsShort = grab(src, /\{(\(\(retailPos\?\.shortRatio \?\? cd\.bnShortRatio!\) \* 100\)\.toFixed\(0\))\}%/, 'the short share of the stats row').replace('!)', ')');
  const warnLong = grab(src, /retailPct: (\(retailLong \* 100\)\.toFixed\(0\))/, 'the long squeeze warning percent'), warnShort = grab(src, /retailPct: (\(\(retailShort \?\? 1 - retailLong\) \* 100\)\.toFixed\(0\))/, 'the short squeeze warning percent');
  const run = (retailPos: unknown, cd: unknown) => new Function('retailPos', 'cd', `${stmtLong}\n${stmtShort}\nreturn { retailShort, warnLong: ${warnLong}, warnShort: ${warnShort}, statsLong: ${statsLong}, statsShort: ${statsShort} };`)(retailPos, cd) as Record<string, unknown>;
  /* with the period's own read, the warning and the stats row say the same percent on each side, whatever the 1h figure is */
  const a = run({ longRatio: 0.7, shortRatio: 0.3 }, { bnLongRatio: 0.5, bnShortRatio: 0.5 });
  assert.equal(a.warnLong, '70'); assert.equal(a.warnShort, '30'); assert.equal(a.statsLong, a.warnLong); assert.equal(a.statsShort, a.warnShort);
  const d = run({ longRatio: 0.55, shortRatio: 0.45 }, { bnLongRatio: 0.9, bnShortRatio: 0.1 });
  assert.equal(d.warnLong, '55', 'the warning follows the read of the chosen period'); assert.equal(d.warnShort, '45'); assert.equal(d.statsLong, '55'); assert.equal(d.statsShort, '45');
  /* with no period read, both come from the Binance 1h figures */
  const b = run(null, { bnLongRatio: 0.62, bnShortRatio: 0.38 });
  assert.equal(b.warnLong, '62'); assert.equal(b.warnShort, '38'); assert.equal(b.statsLong, '62'); assert.equal(b.statsShort, '38');
  /* no short figure at all: the warning falls back to 1 - long (the stats row is hidden then) */
  const c = run(null, { bnLongRatio: 0.4, bnShortRatio: null });
  assert.equal(c.retailShort, null); assert.equal(c.warnLong, '40'); assert.equal(c.warnShort, '60');
});

test('textsRows322to334 T2. row 324: funding names its unit; the Briefing tag and the Notable chip print the same three decimals', () => {
  const bt = read('components/BriefingTerminal.tsx');
  const code = strip(cutFn(bt, 'function getSignalTags(', '): string[] {'));
  const tagsOf = (rate: number, dir: 'LONG_LIQ' | 'SHORT_SQ') => (new Function('fundingBandOf', 'accountRatio', 'formatRsi', `${code}\nreturn getSignalTags;`)(fundingBandOf, () => null, (v: number) => String(Math.round(v))) as (c: unknown, d: string, t: (k: string, v?: Record<string, string | number>) => string) => string[])({ fundingRate: rate }, dir, (k, v) => (v ? `${k}|${JSON.stringify(v)}` : k));
  assert.deepEqual(tagsOf(0.0007, 'LONG_LIQ'), ['BRIEFING_TAG_FR_POS|{"value":"0.070"}'], 'a heavy positive rate prints three decimals');
  assert.deepEqual(tagsOf(-0.0004, 'SHORT_SQ'), ['BRIEFING_TAG_FR_NEG_VALUE|{"value":"-0.040"}'], 'a heavy negative rate prints three decimals, signed');
  assert.deepEqual(tagsOf(0.0003, 'LONG_LIQ'), ['BRIEFING_TAG_FR_ELEVATED'], 'a mild band names no figure'); assert.deepEqual(tagsOf(-0.0001, 'SHORT_SQ'), ['BRIEFING_TAG_FR_NEG']);
  assert.deepEqual(tagsOf(0.0007, 'SHORT_SQ'), [], 'a positive rate is no short-squeeze tag'); assert.deepEqual(tagsOf(-0.0004, 'LONG_LIQ'), [], 'a negative rate is no long-liquidation tag');
  /* the Notable chip for the same rate carries the same number to the same three decimals */
  assert.ok(bt.includes("case 'funding_pos': return { text: t('BRIEFING_TAG_FR_POS', { value: v.toFixed(3) })") && bt.includes("case 'funding_neg': return { text: t('BRIEFING_TAG_FR_NEG_VALUE', { value: v.toFixed(3) })"), 'the Notable chips do not print v.toFixed(3)');
  let compared = 0;
  for (const r of [0.0006, 0.00061, 0.0007, 0.00123, 0.003, -0.00035, -0.00041, -0.0004, -0.00099, -0.002]) {
    const dir = r > 0 ? 'LONG_LIQ' : 'SHORT_SQ'; const tag = tagsOf(r, dir)[0]; const chip = notableSignals({ fundingRate: r })[0];
    assert.ok(chip && (chip.kind === 'funding_pos' || chip.kind === 'funding_neg'), `rate ${r}: no Notable funding chip`);
    assert.equal(tag, `${chip.kind === 'funding_pos' ? 'BRIEFING_TAG_FR_POS' : 'BRIEFING_TAG_FR_NEG_VALUE'}|{"value":"${(chip.value ?? 0).toFixed(3)}"}`, `rate ${r}: the tag and the chip disagree`); compared++;
  }
  assert.equal(compared, 10);
  /* Markets: two decimals in the figure, "per 8 h" in the words, both heavy bands only */
  const mk = read('components/MarketsTerminal.tsx');
  const top = new Function('fundingBandOf', `${strip(cutFn(mk, 'function topSignal(', '{ key: LabelKey | null; col: string; pct?: string } {'))}\nreturn topSignal;`)(fundingBandOf) as (d: unknown) => { key: string | null; pct?: string };
  const pos = top({ fundingRate: 0.0007 }), neg = top({ fundingRate: -0.0004 });
  assert.deepEqual([pos.key, pos.pct], ['MARKETS_SIGNAL_LONGS_OVERCROWDED', '+0.07%']); assert.deepEqual([neg.key, neg.pct], ['MARKETS_SIGNAL_SHORTS_SQUEEZED', '−0.04%']);
  assert.equal(top({ fundingRate: 0.0003, oi: 1, oiTrend: null, cvdDivergence: null }).key, 'MARKETS_SIGNAL_NONE', 'a mild rate is no signal on Markets');
  assert.equal((EN[pos.key!] ?? '').replace('{pct}', pos.pct!), 'Funding +0.07% per 8 h: longs paying'); assert.equal(EN.MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT.replace('{pct}', neg.pct!), 'Shorts paying −0.04% / 8 h');
  assert.ok(mk.includes("MARKETS_SIGNAL_LONGS_OVERCROWDED: 'MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT',") && mk.includes("MARKETS_SIGNAL_SHORTS_SQUEEZED: 'MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT',"), 'the phone forms are still wired');
  /* the labels the code reads end with the unit */
  for (const k of ['BRIEFING_TAG_FR_POS', 'BRIEFING_TAG_FR_NEG_VALUE']) assert.ok(EN[k].endsWith('% per 8 h'), `${k}: ${EN[k]}`);
});

test('textsRows322to334 T3. row 325: a read with no gamma keeps the last good figures and their time; a read with gamma replaces all four', () => {
  const mp = read('components/MarketProvider.tsx');
  const a = mp.indexOf('setStore(s => ({\n        ...s,\n        btcPcRatio: pcRatio,'); assert.ok(a >= 0 && mp.indexOf('setStore(s => ({\n        ...s,\n        btcPcRatio: pcRatio,', a + 1) < 0, 'CONTROL: the options store update was not found once');
  const b = mp.indexOf('\n      }));', a); assert.ok(b > a);
  const expr = mp.slice(a + 'setStore('.length, b + '\n      })'.length);
  const update = (hasGexData: boolean, args: { pcRatio: number; maxPain: number; maxPainExpiry: number; btcNetGex: number | null; btcGexFlip: number | null; btcGexLevels: unknown[] }, now: number) =>
    new Function('pcRatio', 'maxPain', 'maxPainExpiry', 'hasGexData', 'btcNetGex', 'btcGexFlip', 'btcGexLevels', 'Date', `return ${expr};`)(args.pcRatio, args.maxPain, args.maxPainExpiry, hasGexData, args.btcNetGex, args.btcGexFlip, args.btcGexLevels, { now: () => now }) as (s: Record<string, unknown>) => Record<string, unknown>;
  const good = { btcPcRatio: 1, btcMaxPain: 90000, btcMaxPainExpiry: 5, btcNetGex: 5e9, btcGexFlip: 100000, btcGexLevels: [{ strike: 100000, gex: 2 }], btcGexAt: 1000, untouched: 'x' };
  const noGamma = update(false, { pcRatio: 0.8, maxPain: 91000, maxPainExpiry: 6, btcNetGex: null, btcGexFlip: null, btcGexLevels: [] }, 9000)(good);
  assert.deepEqual([noGamma.btcNetGex, noGamma.btcGexFlip, noGamma.btcGexLevels, noGamma.btcGexAt], [5e9, 100000, [{ strike: 100000, gex: 2 }], 1000], 'a read with no gamma must leave the four GEX fields as they were');
  assert.deepEqual([noGamma.btcPcRatio, noGamma.btcMaxPain, noGamma.btcMaxPainExpiry, noGamma.untouched], [0.8, 91000, 6, 'x'], 'the rest of the read still lands, and the rest of the store is kept');
  const withGamma = update(true, { pcRatio: 0.7, maxPain: 92000, maxPainExpiry: 7, btcNetGex: -3e9, btcGexFlip: undefined as unknown as null, btcGexLevels: [{ strike: 95000, gex: -1 }] }, 9000)(good);
  assert.deepEqual([withGamma.btcNetGex, withGamma.btcGexFlip, withGamma.btcGexLevels, withGamma.btcGexAt], [-3e9, null, [{ strike: 95000, gex: -1 }], 9000], 'a read with gamma replaces all four and stamps its time');
  const first = update(false, { pcRatio: 1, maxPain: 1, maxPainExpiry: 1, btcNetGex: null, btcGexFlip: null, btcGexLevels: [] }, 9000)({ btcNetGex: null, btcGexFlip: null, btcGexLevels: [], btcGexAt: null });
  assert.deepEqual([first.btcNetGex, first.btcGexFlip, first.btcGexLevels, first.btcGexAt], [null, null, [], null], 'before any good read the fields stay empty, never zeros');
  assert.equal(mp.split('btcGexAt:').length - 1, 1, 'nothing else in the provider writes or clears the time (a thrown read leaves it alone)');
  const store = read('lib/marketStore.ts'); assert.ok(/btcGexAt: number \| null;/.test(store) && /\n  btcGexAt: null,/.test(store), 'the store field exists and starts null');
  /* the panel */
  const gex = read('components/GexTable.tsx');
  assert.ok(gex.includes("const gexAge = store.btcGexAt != null ? t('CORRELATION_AS_OF', { age: ageLabel(Math.max(0, now - store.btcGexAt), t) }) : null;"), 'the age is the time since the last good read, as CORRELATION_AS_OF');
  assert.ok(gex.includes('{gexLoaded && gexAge && <> <span data-testid="gex-age">{gexAge}</span></>}'), 'the age shows only with figures on the panel');
  assert.ok(gex.includes('if (!gexLoaded && graceOver) return null;'), 'with no read ever, the panel is left out after the grace');
  assert.ok(/\{age\}/.test(EN.CORRELATION_AS_OF) && KEYS.includes("'CORRELATION_AS_OF'"), 'the sentence takes the age');
});

test('textsRows322to334 T4. row 326: the card lists the heaviest 8 of the coin; the all-coins view and onClusters keep every level', () => {
  const lf = read('components/LiqFeed.tsx'), lt = read('components/LiqTerminal.tsx');
  const expr = grab(lf, /const filtered = ([\s\S]*?);\n/, 'the card\'s list'); const per = Number(grab(lf, /const CLUSTERS_PER_COIN\s+= (\d+);/, 'CLUSTERS_PER_COIN'));
  const list = (coinFilter: string, clusterRows: number | undefined, clusters: Array<{ coin: string; total: number }>) => new Function('clusters', 'coinFilter', 'clusterRows', 'CLUSTERS_PER_COIN', `return (${expr});`)(clusters, coinFilter, clusterRows, per) as Array<{ coin: string; total: number }>;
  const btc = Array.from({ length: 12 }, (_, i) => ({ coin: 'BTC', total: 1200 - i * 10 })), eth = Array.from({ length: 3 }, (_, i) => ({ coin: 'ETH', total: 900 - i }));
  const all = [...btc.slice(0, 5), ...eth, ...btc.slice(5)].sort((x, y) => y.total - x.total);
  const eight = list('BTC', 8, all); assert.equal(eight.length, 8, 'the coin\'s card lists 8'); assert.deepEqual(eight, btc.slice(0, 8), 'the 8 heaviest, in order');
  assert.equal(list('BTC', undefined, all).length, 12, 'with no limit given the card lists as many as one coin has (up to the old cap)'); assert.equal(list('ALL', 8, all).length, 15, 'the all-coins view ignores the limit');
  assert.equal(per, 100);
  assert.ok(/\.sort\(\(a, b\) => b\.total - a\.total\)\n\s*\.filter\(b => \{ const n = perCoin\.get\(b\.coin\) \?\? 0; perCoin\.set\(b\.coin, n \+ 1\); return n < CLUSTERS_PER_COIN; \}\);/.test(lf), 'the levels are sorted heaviest first and capped per coin before the card slices them');
  assert.ok(lf.includes('setClusters(buckets);\n    onClusters?.(buckets);'), 'onClusters still receives every level');
  assert.equal(lt.split('const LIQ_TABLE_ROWS = 8;').length - 1, 1, 'the table size is one constant, 8');
  assert.ok(lt.includes('.slice(0, LIQ_TABLE_ROWS)} currentPrice={cd.price}'), 'the table above uses the constant');
  assert.ok(/<LiqFeed [^\n]*coinFilter=\{coin\.toUpperCase\(\)\} clusterRows=\{LIQ_TABLE_ROWS\} \/>/.test(lt), 'the card is given the same constant');
  assert.ok(/clusterRows\?: number;/.test(lf), 'the prop is optional, so the other users of the feed keep their list');
});

test('textsRows322to334 T5. row 327: a signed-out visitor sees the sign-in link in the Briefing, back to the same page', () => {
  const bt = read('components/BriefingTerminal.tsx');
  const cond = grab(bt, /\{(\(briefErr === t\('BRIEFING_SESSION_EXPIRED'\) \|\| briefErr === t\('BRIEFING_SIGN_IN_REQUIRED'\)\)) && <SignInAgainLink \/>\}/, 'the sign-in link condition');
  const shows = (briefErr: string | null) => new Function('briefErr', 't', `return ${cond};`)(briefErr, (k: string) => `T:${k}`) as boolean;
  assert.equal(shows('T:BRIEFING_SIGN_IN_REQUIRED'), true, 'signed out'); assert.equal(shows('T:BRIEFING_SESSION_EXPIRED'), true, 'session ended');
  assert.equal(shows('T:BRIEFING_FAILED'), false, 'another failure has no sign-in link'); assert.equal(shows(''), false); assert.equal(shows(null), false);
  assert.ok(bt.includes("if (!user) { setBriefErr(t('BRIEFING_SIGN_IN_REQUIRED')); return; }"), 'a signed-out press sets the sign-in line');
  const link = read('components/SignInAgainLink.tsx');
  const nextLine = grab(link, /(const next = [^\n]+;)/, 'the next line'); assert.ok(link.includes('href={`/login?next=${encodeURIComponent(next)}`}'), 'the link carries the page it came from');
  const hrefFor = (pathname: string, search: string) => `/login?next=${encodeURIComponent(new Function('window', `${nextLine}\nreturn next;`)({ location: { pathname, search } }) as string)}`;
  assert.equal(hrefFor('/briefing', ''), '/login?next=%2Fbriefing'); assert.equal(hrefFor('/briefing', '?coin=eth'), '/login?next=%2Fbriefing%3Fcoin%3Deth');
});

test('textsRows322to334 T6. row 328: the note says what the list holds: none translated, only the newest, or any other mix', () => {
  const page = read('app/(main)/changelog/page.tsx');
  const iife = (() => { const a = page.indexOf('(() => {\n              const newest'); assert.ok(a >= 0, 'CONTROL: the note was not found'); return page.slice(a, page.indexOf('})()', a) + 4); })();
  const tg = strip(page.slice(page.indexOf('function translatedGroups('), page.indexOf('\nexport default function Changelog')));
  const translatedGroups = new Function(`${tg}\nreturn translatedGroups;`)() as (e: unknown, l: string) => unknown;
  const note = (list: unknown[], locale: string) => new Function('translatedGroups', 'CHANGELOG', 'locale', 't', `return ${iife};`)(translatedGroups, list, locale, (k: string) => k) as string;
  type G = Array<{ title: string; items: string[] }>; const g: G = [{ title: 'A', items: ['x'] }];
  const entry = (tr?: Partial<Record<'ko' | 'zh' | 'ru' | 'ar', G>>, groups = true) => ({ date: '2026-01-01', tag: 'v', items: ['x'], ...(groups ? { groups: g } : {}), ...(tr ? { translations: tr } : {}) });
  const N = 'CHANGELOG_ENGLISH_NOTE';
  assert.equal(note([entry(), entry()], 'ko'), N, 'no entry in the language: all English'); assert.equal(note([entry({ ko: g })], 'ko'), `${N}2`, 'only the newest: NOTE2');
  assert.equal(note([entry({ ko: g }), entry()], 'ko'), `${N}2`); assert.equal(note([entry(), entry({ ko: g })], 'ko'), `${N}3`, 'the newest in English, an older one translated: some');
  assert.equal(note([entry({ ko: g }), entry({ ko: g })], 'ko'), `${N}3`, 'both: some');
  assert.equal(note([entry({ ko: [] }), entry({ ko: [] })], 'ko'), N, 'an empty list of lines is not a translation'); assert.equal(note([entry({ ru: g }), entry({ ru: g })], 'ko'), N, 'another language does not count');
  assert.equal(note([entry({ ko: g }, false)], 'ko'), N, 'an entry with no groups has nothing to show in any language'); assert.equal(note([entry({ zh: g }), entry({ zh: g })], 'zh'), `${N}3`);
  /* the real list today: the newest entry has no translation, older ones have all four */
  for (const loc of ['ko', 'zh', 'ru', 'ar']) assert.equal(note(CHANGELOG as unknown[], loc), `${N}3`, `the real list in ${loc}`);
  assert.ok(page.includes("{locale !== 'en' && (\n          <p data-testid=\"changelog-english-note\""), 'English readers get no note');
  for (const k of [N, `${N}2`, `${N}3`]) assert.ok(KEYS.includes(`'${k}'`) && EN[k], `${k} is registered and has a default`);
});

test('textsRows322to334 T7. row 329: Least alike never repeats a coin of Most alike, for 0 to 60 coins', () => {
  const src = read('components/CorrelationCoinView.tsx');
  const most = grab(src, /\{t\('CORR_MOST_ALIKE'\)\}<\/h2>\{list\.slice\(([^)]*)\)\.map\(coinRow\)\}/, 'the Most alike list'), least = grab(src, /\{t\('CORR_LEAST_ALIKE'\)\}<\/h2>\{list\.slice\((.+?)\)\.reverse\(\)\.map\(coinRow\)\}/, 'the Least alike list');
  const gate = Number(grab(src, /\{list\.length > (\d+) && <div><h2 className=\{styles\.h2\}>\{t\('CORR_LEAST_ALIKE'\)\}/, 'the Least alike gate'));
  assert.equal(most, '0, 5'); assert.equal(least, 'Math.max(5, list.length - 5)'); assert.equal(gate, 5, 'the list is drawn only above five coins');
  let shown = 0;
  for (let n = 0; n <= 60; n++) {
    const list = Array.from({ length: n }, (_, i) => ({ id: `c${i}` }));
    const top = new Function('list', `return list.slice(${most});`)(list) as Array<{ id: string }>;
    assert.equal(top.length, Math.min(5, n), `n=${n}: Most alike`);
    if (!(n > gate)) continue;
    const bottom = new Function('list', `return list.slice(${least}).reverse();`)(list) as Array<{ id: string }>; shown++;
    assert.equal(bottom.length, Math.min(5, n - 5), `n=${n}: Least alike size`); assert.equal(bottom[0].id, `c${n - 1}`, `n=${n}: the least alike coin comes first`);
    const topIds = new Set(top.map((c) => c.id)); for (const c of bottom) assert.ok(!topIds.has(c.id), `n=${n}: ${c.id} is in both lists`);
    assert.deepEqual(bottom.map((c) => Number(c.id.slice(1))), bottom.map((c) => n - 1 - bottom.indexOf(c)), `n=${n}: reversed, ending at the first coin Most alike did not take`);
    if (n >= 10) assert.equal(new Set([...top, ...bottom].map((c) => c.id)).size, 10, `n=${n}: ten different coins`);
  }
  assert.equal(shown, 55, 'CONTROL: n = 6 to 60 were checked');
});

test('textsRows322to334 T8. row 333: the risk card prints the funding rate as signed percent per 8 h with three decimals', () => {
  const src = read('components/BtcRiskLevel.tsx');
  const a = src.indexOf('  if (btcFr != null) {'), b = src.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'CONTROL: the funding block was not found');
  const run = (btcFr: number) => new Function('btcFr', 't', 'clamp', `let total = 0, maxPossible = 0; const signals = [];\n${src.slice(a, b + 4)}\nreturn { signals, total, maxPossible };`)(btcFr, (k: string, v?: Record<string, string>) => (v ? EN[k].replace('{value}', v.value) : EN[k]), (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))) as { signals: Array<{ id: string; value: string }>; total: number };
  assert.equal(run(0.0005).signals[0].value, '+0.050% per 8 h'); assert.equal(run(0.00012345).signals[0].value, '+0.012% per 8 h'); assert.equal(run(-0.0003).signals[0].value, '-0.030% per 8 h'); assert.equal(run(0).signals[0].value, '+0.000% per 8 h');
  assert.equal(run(0.0005).signals[0].id, 'funding'); assert.ok(run(-0.0003).total === 0, 'a negative rate adds no risk');
  assert.equal(EN.BTC_RISK_LEVEL_FUNDING_VALUE, '{value}% per 8 h'); assert.ok(KEYS.includes("'BTC_RISK_LEVEL_FUNDING_VALUE'"), 'registered');
});

test('textsRows322to334 T9. row 334: the phone chart lists are labelled groups, never dialogs; Escape closes and returns focus; a press outside closes', () => {
  const src = read('components/KLineProChart.tsx');
  assert.ok(!/role="dialog"/.test(src), 'a role="dialog" is in the chart file again');
  assert.equal(src.split('className={`klc-pmenu klc-pmenu-${phoneMenu}`} role="group" aria-label={phoneMenu === \'tf\' ? tl(\'CHART_MORE_TIMEFRAMES\') : tl(\'CHART_SHOW_ON_CHART\')}').length - 1, 1, 'the list is a labelled group');
  assert.ok(src.includes("aria-expanded={phoneMenu === 'tf'}") && src.includes("aria-expanded={phoneMenu === 'layers'}"), 'each opener says whether its list is open');
  /* focus return and closing, run */
  const closeSrc = cutFn(src, 'const closePhoneMenu = useCallback(', '(refocus = true) => {');
  const effectStart = src.indexOf("  useEffect(() => {\n    if (!phoneMenu) return;\n    phoneMenuRef.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus();"); assert.ok(effectStart >= 0, 'CONTROL: the list effect was not found');
  const effectEnd = src.indexOf('}, [phoneMenu, closePhoneMenu]);', effectStart); assert.ok(effectEnd > effectStart);
  const effect = strip(src.slice(effectStart, effectEnd + '}, [phoneMenu, closePhoneMenu]);'.length));
  const log: string[] = [];
  const focusable = (name: string) => ({ focus: () => { log.push(`focus:${name}`); } });
  const close = new Function('useCallback', 'setPhoneMenu', 'setPhoneLegend', 'phoneMenuNow', 'tfMoreBtnRef', 'layersBtnRef', `${closeSrc}, []);\nreturn closePhoneMenu;`)((fn: unknown) => fn, (v: unknown) => log.push(`menu:${String(v)}`), (v: unknown) => log.push(`legend:${String(v)}`), { current: 'tf' }, { current: focusable('tf-opener') }, { current: focusable('layers-opener') }) as (refocus?: boolean) => void;
  close(true); assert.deepEqual(log.splice(0), ['menu:null', 'legend:false', 'focus:tf-opener'], 'closing returns focus to the opener of the open list');
  close(false); assert.deepEqual(log.splice(0), ['menu:null', 'legend:false'], 'a press outside does not take focus');
  const layersClose = new Function('useCallback', 'setPhoneMenu', 'setPhoneLegend', 'phoneMenuNow', 'tfMoreBtnRef', 'layersBtnRef', `${closeSrc}, []);\nreturn closePhoneMenu;`)((fn: unknown) => fn, () => undefined, () => undefined, { current: 'layers' }, { current: focusable('tf-opener') }, { current: focusable('layers-opener') }) as (refocus?: boolean) => void;
  layersClose(true); assert.deepEqual(log.splice(0), ['focus:layers-opener'], 'the Layers list returns to the Layers button');
  /* the listeners */
  const inside = {}, tfBtn = {}, layersBtn = {}, outside = {};
  const listeners: Array<{ type: string; fn: (e: unknown) => void; capture?: boolean }> = []; const removed: string[] = []; const closed: boolean[] = []; let stopped = 0;
  const doc = { addEventListener: (type: string, fn: (e: unknown) => void, capture?: boolean) => { listeners.push({ type, fn, capture }); }, removeEventListener: (type: string) => { removed.push(type); } };
  const refs = { menu: { current: { contains: (n: unknown) => n === inside, querySelector: () => focusable('first-row') } }, tf: { current: { contains: (n: unknown) => n === tfBtn } }, layers: { current: { contains: (n: unknown) => n === layersBtn } } };
  const held: { cleanup?: () => void } = {};
  new Function('useEffect', 'phoneMenu', 'phoneMenuRef', 'tfMoreBtnRef', 'layersBtnRef', 'closePhoneMenu', 'document', effect)((fn: () => unknown) => { const r = fn(); held.cleanup = typeof r === 'function' ? (r as () => void) : undefined; }, 'tf', refs.menu, refs.tf, refs.layers, (v: boolean) => closed.push(v), doc);
  assert.deepEqual(log.splice(0), ['focus:first-row'], 'opening puts focus on the first row'); assert.deepEqual(listeners.map((l) => l.type), ['keydown', 'pointerdown']);
  const key = listeners.find((l) => l.type === 'keydown')!.fn, down = listeners.find((l) => l.type === 'pointerdown')!;
  assert.equal(down.capture, true, 'the press is seen before anything else handles it');
  key({ key: 'Tab', stopPropagation: () => { stopped++; } }); assert.deepEqual(closed, [], 'another key does nothing'); key({ key: 'Escape', stopPropagation: () => { stopped++; } }); assert.deepEqual(closed, [true], 'Escape closes and asks for focus back'); assert.equal(stopped, 1, 'Escape does not also close something behind the list');
  for (const target of [inside, tfBtn, layersBtn]) down.fn({ target }); assert.deepEqual(closed, [true], 'a press on the list or on an opener is not "outside"');
  down.fn({ target: outside }); assert.deepEqual(closed, [true, false], 'a press outside closes without taking focus');
  held.cleanup!(); assert.deepEqual(removed, ['keydown', 'pointerdown'], 'both listeners are removed when the list closes');
  new Function('useEffect', 'phoneMenu', 'phoneMenuRef', 'tfMoreBtnRef', 'layersBtnRef', 'closePhoneMenu', 'document', effect)((fn: () => unknown) => { fn(); }, null, refs.menu, refs.tf, refs.layers, () => undefined, doc); assert.equal(listeners.length, 2, 'with no list open nothing is listened to');
});
