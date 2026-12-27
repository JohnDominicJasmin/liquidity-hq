/* #2576 RENDERED MTF ALIGNMENT: a timeframe with no reading is hidden, never a dash / Unavailable / NaN.
 * The real component source is transpiled (typescript transpileModule, JSX) and server-rendered with its hooks mocked.
 *   D1  every timeframe has a reading -> 7 rows, no dash
 *   D2  some null / undefined / NaN / Infinity -> those rows are not rendered; no "-", "NaN", "Unavailable" in the markup
 *   D3  nothing has a reading (entitled) -> zero rows, verdict Loading (pending) or No data (failed), never a verdict
 *   D4  Free: the two Pro rows still render, blurred and aria-hidden; the readable rows follow the same rule
 *   D5  the verdict is computed over the timeframes that have a reading (three of three bullish reads Bullish, not Mixed)
 *   D6  a non-finite value is not a reading for the verdict either (NaN must not count as Neutral)
 * TREE=<dir> runs it against another checkout (dev control). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = path.dirname(fileURLToPath(import.meta.url));
const TREE = process.env.TREE ? path.resolve(process.env.TREE) : path.resolve(here, '..');
const req = createRequire(path.join(TREE, 'package.json'));
const React = req('react');
const { renderToStaticMarkup } = req('react-dom/server');

const transpile = (rel: string) => ts.transpileModule(readFileSync(process.env.COMP && rel.endsWith('MultiTFAlignment.tsx') ? process.env.COMP : path.join(TREE, rel), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

type World = { coins: Record<string, Record<string, number | null | undefined>>; pricesFailed: boolean; entitled: boolean };
const world: World = { coins: {}, pricesFailed: false, entitled: true };

const rsiMod: { formatRsi: (v: number | null | undefined) => string } = (() => {
  const m = { exports: {} as never }; new Function('exports', 'module', 'require', transpile('lib/rsi.ts'))(m.exports, m, req); return m.exports;
})();

const mocks: Record<string, unknown> = {
  '@/lib/marketStore': { useMarket: () => ({ store: { coins: world.coins, selectedCoin: 'btc', pricesFailed: world.pricesFailed } }) },
  '@/components/Tip': { __esModule: true, default: (p: { children: unknown }) => p.children },
  '@/lib/labels': { useLabels: () => ({ t: (k: string) => k }) },
  '@/components/AuthProvider': { useAuth: () => ({ entitlementStatus: world.entitled ? 'entitled' : 'not_entitled', loading: false }) },
  '@/lib/limits': { isGatedTf: (tf: string) => ['1m', '5m', '15m'].includes(tf) },
  '@/lib/rsi': rsiMod,
  '@/lib/arenaVerdicts': { publishVerdict: () => {}, clearVerdict: () => {} },   /* #3496: the card publishes its verdict to the Arena header row from an effect (effects do not run in a static render); the store itself is pinned in arenaVerdictRow3496 */
};
const Component: (p: { coin?: string }) => unknown = (() => {
  const m = { exports: {} as { default?: unknown } };
  const r = (id: string) => (id in mocks ? mocks[id] : req(id));
  new Function('exports', 'module', 'require', transpile('components/MultiTFAlignment.tsx'))(m.exports, m, r);
  return m.exports.default as never;
})();

const render = (rsi: Record<string, number | null | undefined>, opts: Partial<Pick<World, 'pricesFailed' | 'entitled'>> = {}) => {
  world.coins = { btc: rsi }; world.pricesFailed = opts.pricesFailed ?? false; world.entitled = opts.entitled ?? true;
  return renderToStaticMarkup(React.createElement(Component as never, { coin: 'btc' }));
};
const rows = (html: string) => [...html.matchAll(/font-weight:700;color:var\(--txt2\)">(5m|15m|1h|4h|1D|1W|1M)<\/span>/g)].map(m => m[1]);
const verdict = (html: string): string[] => (html.match(/MULTI_TF_ALIGNMENT_(?:VERDICT|FOOTER)_\w+|EMA_PHASE_LOADING/g) ?? []);
const ALL = { rsi5m: 50, rsi14: 50, rsi1h: 50, rsi4h: 50, rsiDaily: 50, rsiWeekly: 50, rsiMonthly: 50 };
const noDash = (html: string) => { assert.ok(!/>-<\/span>/.test(html), 'a bare dash is rendered'); assert.ok(!/NaN|undefined|Unavailable|Infinity/.test(html), 'NaN/undefined/Unavailable text rendered'); };

test('D1. all seven timeframes with readings: seven rows, no dash', () => {
  const h = render(ALL);
  assert.deepEqual(rows(h), ['5m', '15m', '1h', '4h', '1D', '1W', '1M']);
  noDash(h);
});

test('D2. timeframes with no reading (null, undefined, NaN, Infinity) are not rendered', () => {
  const h = render({ ...ALL, rsi5m: null, rsi14: undefined, rsiWeekly: NaN, rsiMonthly: Infinity });
  assert.deepEqual(rows(h), ['1h', '4h', '1D']);
  noDash(h);
  const one = render({ ...ALL, rsiMonthly: null });
  assert.deepEqual(rows(one), ['5m', '15m', '1h', '4h', '1D', '1W']);
  noDash(one);
});

test('D3. nothing has a reading: no rows, Loading while pending, No data once failed, never a verdict', () => {
  const none = { rsi5m: null, rsi14: null, rsi1h: null, rsi4h: null, rsiDaily: null, rsiWeekly: null, rsiMonthly: null };
  const pending = render(none);
  assert.deepEqual(rows(pending), []);
  assert.deepEqual(verdict(pending), ['EMA_PHASE_LOADING']);
  noDash(pending);
  /* #2693 (owner's zero-failure-text rule): once the read has failed (or the 20 s wait is over) the card is LEFT OUT - no "No data" over rows of dashes, no "RSI readings unavailable right now". */
  const failed = render(none, { pricesFailed: true });
  assert.equal(failed.trim(), '', 'a failed read must leave the card out entirely');
  noDash(failed);
  const src = readFileSync(path.join(TREE, 'components/MultiTFAlignment.tsx'), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(src, /const noDataShown = noData && \(graceOver \|\| store\.pricesFailed\);/, 'the wait/failed rule changed'); assert.match(src, /setTimeout\(\(\) => setGraceOver\(true\), 20_000\)/, 'the 20 s wait changed');
  const ret = src.indexOf('if (noDataShown) return null;'); assert.ok(ret > 0, 'the card is no longer left out after the wait'); assert.equal(/\buse(State|Effect|Memo|Callback|Ref|Market|Labels|Entitlement|Auth|Grace|Now)[A-Za-z]*\(/.test(src.slice(ret)), false, 'a hook is called AFTER the early return (rules of hooks: the card would crash when the wait ends)');
  const empty = render({});
  assert.deepEqual(rows(empty), []);
  assert.deepEqual(verdict(empty), ['EMA_PHASE_LOADING']);
});

test('D4. Free: 5m and 15m stay as blurred, aria-hidden rows; readable rows follow the hide rule', () => {
  const h = render({ ...ALL, rsi5m: null, rsi14: null, rsi4h: null }, { entitled: false });
  assert.deepEqual(rows(h), ['5m', '15m', '1h', '1D', '1W', '1M']);
  const locked = h.split('font-weight:700;color:var(--txt2)">15m</span>')[1].split('font-weight:700;color:var(--txt2)">1h</span>')[0];
  assert.ok(/filter:blur\(5px\)/.test(locked) && /aria-hidden="true"/.test(locked), 'a locked row must be blurred and aria-hidden');
  /* the Free user's 4h row (null) is hidden, not a dash */
  const readable = h.split('font-weight:700;color:var(--txt2)">1h</span>')[1];
  assert.ok(!/>-<\/span>/.test(readable), 'a dash in the readable (unlocked) rows');
});

test('D5. the verdict is over the timeframes that have a reading: 3 of 3 bullish reads Bullish, not Mixed', () => {
  const h = render({ rsi5m: null, rsi14: null, rsi1h: 70, rsi4h: 70, rsiDaily: 70, rsiWeekly: null, rsiMonthly: null });
  assert.deepEqual(rows(h), ['1h', '4h', '1D']);
  assert.deepEqual(verdict(h).filter(v => v.includes('VERDICT')), ['MULTI_TF_ALIGNMENT_VERDICT_BULLISH'],
    'three visible rows all Bullish, yet the card verdict is: ' + verdict(h).join(','));
});

test('D7. (#3671 row 241) the verdict needs a majority AND none against: a majority with one timeframe the other way reads Conflicting, a majority with the rest neutral reads Bullish/Bearish, one bull and one bear is Conflicting', () => {
  const v = (rsi: Record<string, number | null | undefined>) => verdict(render(rsi)).filter((x) => x.includes('VERDICT'));
  const three = (a: number, b: number, c: number) => ({ rsi5m: null, rsi14: null, rsi1h: a, rsi4h: b, rsiDaily: c, rsiWeekly: null, rsiMonthly: null });
  assert.deepEqual(v(three(70, 70, 30)), ['MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING'], 'two bull and one bear: a majority with one against');
  assert.deepEqual(v(three(30, 30, 70)), ['MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING'], 'the mirror');
  assert.deepEqual(v(three(70, 70, 50)), ['MULTI_TF_ALIGNMENT_VERDICT_BULLISH'], 'two bull, one neutral: nobody against');
  assert.deepEqual(v(three(30, 30, 50)), ['MULTI_TF_ALIGNMENT_VERDICT_BEARISH'], 'two bear, one neutral');
  assert.deepEqual(v(three(70, 70, 70)), ['MULTI_TF_ALIGNMENT_VERDICT_BULLISH'], 'three of three');
  assert.deepEqual(v(three(70, 30, 50)), ['MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING'], 'one bull and one bear');
  assert.deepEqual(v(three(50, 50, 50)), ['MULTI_TF_ALIGNMENT_VERDICT_MIXED'], 'all neutral stays Mixed');
  assert.deepEqual(v({ ...ALL, rsi5m: 70, rsi14: 70, rsi1h: 70, rsi4h: 70, rsiDaily: 30, rsiWeekly: 30, rsiMonthly: 30 }), ['MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING'], 'seven timeframes, 4 bull and 3 bear');
  assert.deepEqual(v({ ...ALL, rsi5m: 70, rsi14: 70, rsi1h: 70, rsi4h: 70, rsiDaily: 70, rsiWeekly: 70, rsiMonthly: 30 }), ['MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING'], 'six bull and one bear: one against is enough');
  assert.deepEqual(v({ ...ALL, rsi5m: 70, rsi14: 70, rsi1h: 70, rsi4h: 70, rsiDaily: 50, rsiWeekly: 50, rsiMonthly: 50 }), ['MULTI_TF_ALIGNMENT_VERDICT_BULLISH'], 'four bull and three neutral');
  /* the Confluence card's RSI row and this panel use the same rule: 70, 70, 30 is neutral there too (lib/confluence.ts multiTfRsiFactor) */
});

test('D6. a non-finite value is not a reading for the verdict (NaN must not count as Neutral)', () => {
  const h = render({ rsi5m: null, rsi14: null, rsi1h: NaN, rsi4h: NaN, rsiDaily: null, rsiWeekly: null, rsiMonthly: null });
  assert.deepEqual(rows(h), []);
  assert.ok(!verdict(h).includes('MULTI_TF_ALIGNMENT_VERDICT_MIXED'), 'a card with zero rows says Mixed Signals: ' + verdict(h).join(','));
});

test('D4b. (#2694) Free: the blurred Pro rows show the sharp timeframe and a blurred bar only: no dash, no "No reading", no value, no bias badge', () => {
  const h = render({ ...ALL }, { entitled: false });
  const seg = (tf: string, next: string) => h.split(`font-weight:700;color:var(--txt2)">${tf}</span>`)[1].split(`font-weight:700;color:var(--txt2)">${next}</span>`)[0];
  for (const [tf, next] of [['5m', '15m'], ['15m', '1h']] as const) {
    const part = seg(tf, next); assert.ok(/filter:blur\(5px\)/.test(part) && /aria-hidden="true"/.test(part), `${tf}: still blurred and aria-hidden`);
    /* #3496 (PM): the blurred Pro rows carry a lock and the word Pro, a SIBLING of the blurred bar (span.tf-lock, data-testid=tf-locked-pro); it is the only text allowed, and it is not inside the aria-hidden blurred div */
    const lock = part.match(/<span class="tf-lock" data-testid="tf-locked-pro">([\s\S]*?)<\/span>/); assert.ok(lock, `${tf}: the lock and Pro label (tf-locked-pro) is missing on a locked row`); assert.equal(lock![1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), 'ARENA_VERDICT_PRO', `${tf}: the lock label is not the Pro word`);
    assert.ok(!/aria-hidden="true"[^>]*>[^<]*<span class="tf-lock"/.test(part), `${tf}: the Pro label sits inside the aria-hidden blurred part`);
    const text = part.replace(/<span class="tf-lock" data-testid="tf-locked-pro">[\s\S]*?<\/span>/, ' ').replace(/^[^<]*>/, '').replace(/<[^>]*$/, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();   /* the split points cut a tag in half at both ends */ assert.equal(text, '', `${tf}: the blurred row carries text "${text}" (a dash, a value or "No reading")`);
    assert.equal(/BIAS|BULL|BEAR|NEUTRAL|NO_READING/i.test(part), false, `${tf}: a bias badge or a no-reading label is rendered`);
    /* THE PROTECTION THIS PIN IS FOR (PM 2026-12-22): a locked row never shows or CARRIES the real value or bias: not in text, not in a hidden element, not in an attribute (accessible name, title, data-*). Strip the lock icon's geometry and the inline styles; what is left must hold no digit, and no attribute that names or carries a reading. */
    const bare = part.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/ style="[^"]*"/g, '');
    assert.equal(/[0-9]/.test(bare.replace(/ARENA_[A-Z_0-9]+/g, '')), false, `${tf}: a digit (a value) is carried in the locked row's markup: ${bare.slice(0, 200)}`);
    assert.equal(/ (aria-label|aria-valuenow|aria-valuetext|aria-description|title|alt|value|data-(?!testid)[a-z-]+)=/i.test(bare), false, `${tf}: the locked row carries an accessible name, title or data attribute that could hold the reading`);
  }
  const readable = h.split('font-weight:700;color:var(--txt2)">1h</span>')[1]; assert.ok(/\d/.test(readable.replace(/<[^>]*>/g, ' ')), 'CONTROL: the readable rows still carry their values');
  const pro = render({ ...ALL }, { entitled: true }); const proSeg = pro.split('font-weight:700;color:var(--txt2)">5m</span>')[1].split('font-weight:700;color:var(--txt2)">15m</span>')[0]; assert.ok(/\d/.test(proSeg.replace(/<[^>]*>/g, ' ')), 'a Pro account still sees the 5m value');
  assert.equal((pro.match(/data-testid="tf-locked-pro"/g) ?? []).length, 0, 'a Pro account sees no lock label on any row'); assert.equal((h.match(/data-testid="tf-locked-pro"/g) ?? []).length, 2, 'Free: exactly the two Pro rows (5m, 15m) carry the lock label');
});
