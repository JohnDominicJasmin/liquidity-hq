/* QA: PR #3246 (owner decision B): the liquidation ladder is plain leverage levels from today's price. No dollar amount, no bar, no densest-cluster marker, no estimated line on the chart.
 *   B1  the rows: the set of leverages listed is the eight round ones, each exists in the leverage table, and per range the rows are the table's own (12h = 4, 1w = 8); the real arithmetic with no split gives no amount, no magnet, no total
 *   B2  the cells: the bar and amount cells are hidden (and no CSS class turns a hidden cell back on), the diamond is gone, the header row carries three columns, the grid has three
 *   B3  the page's words: the new subtitle, assumption and legend lines are the ones rendered; the old magnet legend row and disclaimer are not; every new key is registered, has an English default and says "not measured" where it must
 *   B4  the chart: the legend has no ESTIMATED chip; the button title is the realized-only line and the old two-part title is no longer read; no word "estimated" in it
 *   B5  the explainer: the liq topic reads the two PLAIN texts; the page still carries the Estimated tag next to both zone tables the PLAIN text promises
 *   B6  the held migration: NOT YET APPLIED, PROD and DEV carry the same 7 keys x 5 locales, English equal to the shipped default, the other four differ from English
 * WHAT THIS CANNOT PROVE: how any of it looks (QA's runner pictures are on the PR), that the rows are applied before the deploy (PM's step), the quality of the ko / zh / ru / ar drafts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeBands, TIERS } from '../lib/liqBands.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const TERM = strip(read('components/LiqTerminal.tsx'));
const CHART = strip(read('components/KLineProChart.tsx'));
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const KEYS = read('lib/labelKeys.ts');
const PLAIN = (() => { const m = TERM.match(/const PLAIN_LEVERAGES = new Set\(\[([^\]]*)\]\)/); assert.ok(m, 'CONTROL: PLAIN_LEVERAGES not found'); return [...m![1].matchAll(/'(\d+x)'/g)].map((x) => x[1]); })();
const PRICE = 82_000, OI = 4_880_000_000;
const ladder = (maxDist: number) => { const b = computeBands(PRICE, OI, null, null, maxDist); const keep = (x: { lev: string }) => PLAIN.includes(x.lev); return { b, longs: b.longs.filter(keep), shorts: b.shortsDisplay.filter(keep) }; };
const RANGES = [...TERM.matchAll(/\{ key: '([a-z0-9]+)', \s*labelKey: '[A-Z0-9_]+',\s*maxDist: ([0-9.]+),/g)].map((m) => [m[1], Number(m[2])] as const);

test('B1. the ladder rows: eight round leverages, each in the table, the table\'s own rows per range, no amount, no magnet, no total', () => {
  assert.deepEqual(PLAIN, ['100x', '50x', '25x', '20x', '10x', '5x', '3x', '2x'], 'the listed leverages changed');
  for (const l of PLAIN) assert.ok(TIERS.some((t) => `${t.lev}x` === l), `${l} is not in the leverage table: the row would never show`);
  assert.deepEqual(RANGES.map((r) => r[0]), ['12h', '24h', '48h', '3d', '1w'], 'CONTROL: the range list was not read');
  const want: Record<string, string[]> = { '12h': ['100x', '50x', '25x', '20x'], '24h': ['100x', '50x', '25x', '20x', '10x'], '48h': ['100x', '50x', '25x', '20x', '10x'], '3d': ['100x', '50x', '25x', '20x', '10x', '5x'], '1w': PLAIN };
  for (const [key, maxDist] of RANGES) {
    const { b, longs, shorts } = ladder(maxDist);
    assert.deepEqual(longs.map((x) => x.lev), want[key], `${key}: long rows`); assert.deepEqual(shorts.map((x) => x.lev).reverse(), want[key], `${key}: short rows (shown farthest first)`);
    for (const x of [...longs, ...shorts]) { assert.equal(x.usdM, null, `${key} ${x.lev}: an amount`); assert.equal(x.isMagnet, false, `${key} ${x.lev}: a magnet`); }
    assert.equal(b.magnetLong, null); assert.equal(b.magnetShort, null); assert.equal(b.totalLongM, null); assert.equal(b.totalShortM, null);
    for (const x of longs) { const lev = Number(x.lev.replace('x', '')); assert.ok(Math.abs(x.price - PRICE * (1 - 1 / lev)) < PRICE * 5e-5 + 1e-6, `${key} ${x.lev} long at ${x.price}`); }
  }
  assert.ok(/computeBands\(\s*cd\.price,\s*cd\.oi,\s*null,\s*null,\s*rangeConf\.maxDist\s*\)/.test(TERM), 'the page does not ask for the ladder with no split');
});

test('B2. the cells: bar and amount hidden, no diamond, three header columns, a three-column grid, and no CSS turns a hidden cell back on', () => {
  const row = TERM.slice(TERM.indexOf('function BandRow'), TERM.indexOf('\nfunction ', TERM.indexOf('function BandRow') + 5) > 0 ? TERM.indexOf('\nfunction ', TERM.indexOf('function BandRow') + 5) : undefined);
  assert.ok(/className="liq-row-bar-wrap" role="cell" hidden>/.test(row), 'the bar cell is not hidden'); assert.ok(/className="liq-row-usd" role="cell" hidden/.test(row), 'the amount cell is not hidden');
  assert.equal(row.includes('◆'), false, 'the diamond is back in the row');
  const css = read('app/globals.css');
  for (const cls of ['liq-row-bar-wrap', 'liq-row-usd']) { const rules = [...css.matchAll(new RegExp(`(^|\\n)[^\\n{]*\\.${cls}\\b[^\\n{]*\\{([^}]*)\\}`, 'g'))].map((m) => m[2]); assert.ok(rules.length > 0, `CONTROL: no rule for ${cls}`); for (const r of rules) assert.equal(/display\s*:/.test(r), false, `${cls} sets display: its hidden attribute would be ignored`); }
  assert.ok(/\.liq-term-wrap \.liq-row, \.liq-term-wrap \.liq-col-hdr \{ grid-template-columns: 84px 52px 1fr; \}/.test(css), 'the three-column grid is gone');
  const hdrs = [...TERM.matchAll(/role="columnheader"/g)].length; assert.equal(hdrs, 3, `the ladder header row carries ${hdrs} columns, not price / distance / leverage`);
  assert.equal(/LIQ_HEATMAP_COL_DENSITY|LIQ_HEATMAP_COL_EST_USD/.test(TERM), false, 'a density or amount header is back');
});

test('B3. the page\'s words: plain subtitle, assumption and legend lines are rendered, the old magnet row and disclaimer are not; keys registered with English defaults', () => {
  for (const k of ['LIQ_SUBTITLE_PLAIN', 'LIQ_ASSUMPTION', 'LIQ_LEGEND_SHORT_TEXT_PLAIN', 'LIQ_LEGEND_LONG_TEXT_PLAIN']) { assert.ok(TERM.includes(`t('${k}')`), `${k} is not rendered`); assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`); assert.ok(typeof EN[k] === 'string' && EN[k].length > 10, `${k} has no English default`); }
  for (const k of ['LIQ_SUBTITLE', 'LIQ_DISCLAIMER', 'LIQ_LEGEND_SHORT_TEXT', 'LIQ_LEGEND_LONG_TEXT', 'LIQ_LEGEND_MAGNET_BOLD', 'LIQ_LEGEND_MAGNET_TEXT']) assert.equal(TERM.includes(`t('${k}')`), false, `${k} is still rendered`);
  assert.ok(/not measured/i.test(EN.LIQ_ASSUMPTION) && /not measured/i.test(EN.LIQ_LEGEND_SHORT_TEXT_PLAIN) && /not measured/i.test(EN.LIQ_LEGEND_LONG_TEXT_PLAIN), 'a plain line does not say "not measured"');
  assert.equal(/\$|dollar|densest|largest|magnet/i.test(`${EN.LIQ_SUBTITLE_PLAIN} ${EN.LIQ_ASSUMPTION} ${EN.LIQ_LEGEND_SHORT_TEXT_PLAIN} ${EN.LIQ_LEGEND_LONG_TEXT_PLAIN}`), false, 'a plain line talks about amounts or a densest cluster');
});

test('B4. the chart: no ESTIMATED chip, the button title is the realized-only line, the old title is not read', () => {
  assert.equal(/\['ESTIMATED'/.test(CHART), false, 'the ESTIMATED chip is back'); assert.equal(CHART.includes('CHART_LEGEND_ESTIMATED'), false, 'the estimated legend text is still read');
  const btn = CHART.slice(CHART.indexOf('onShowLiqChange(!showLiq)'), CHART.indexOf('onShowLiqChange(!showLiq)') + 400);
  assert.ok(btn.includes("tl('CHART_LIQ_TITLE_REALIZED')"), 'the button title is not the realized-only line'); assert.equal(CHART.includes("tl('CHART_LIQ_TITLE2')"), false, 'the old two-part title is still read');
  assert.ok(KEYS.includes("'CHART_LIQ_TITLE_REALIZED'")); assert.equal(/estimat/i.test(EN.CHART_LIQ_TITLE_REALIZED), false, 'the realized-only title says "estimated"'); assert.ok(/already happened/.test(EN.CHART_LIQ_TITLE_REALIZED), 'the title does not say the liquidations already happened');
});

test('B5. the explainer reads the PLAIN texts, and the page still carries the Estimated tag it promises', () => {
  const topics = strip(read('lib/seoTopics.ts')); const liq = topics.slice(topics.indexOf('liq: {'), topics.indexOf('funding: {'));
  assert.ok(liq.includes("'SEO_LIQ_P2_PLAIN'") && liq.includes("'SEO_LIQ_A2_PLAIN'"), 'the liq explainer does not read the plain texts'); assert.equal(/'SEO_LIQ_P2'|'SEO_LIQ_A2'/.test(liq), false, 'the liq explainer still reads the old texts');
  assert.ok(/carries an Estimated tag/.test(EN.SEO_LIQ_P2_PLAIN), 'CONTROL: the paragraph no longer promises the tag'); assert.ok(/no amounts/.test(EN.SEO_LIQ_P2_PLAIN) && /no amounts/.test(EN.SEO_LIQ_A2_PLAIN), 'a plain text does not say "no amounts"');
  assert.equal([...TERM.matchAll(/t\('LIQ_HEATMAP_ESTIMATED_TAG'\)/g)].length, 2, 'the Estimated tag is not on both zone tables');
});

test('B6. the held migration ze: NOT YET APPLIED, same 7 keys x 5 locales in both projects, English equal to the default, others differ', () => {
  const sql = read('supabase/migrations/20261214ze_labels_liq_plain_levels.sql'); assert.match(sql, /NOT YET APPLIED/);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p, 'PROD / DEV blocks');
  const sets: string[][] = [];
  for (const [name, block] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
    const per = new Map<string, Map<string, string>>();
    for (const r of block.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) { const m = per.get(r[1]) ?? new Map<string, string>(); assert.ok(!m.has(r[2]), `${name}: ${r[1]}/${r[2]} twice`); m.set(r[2], r[3].replace(/''/g, "'")); per.set(r[1], m); }
    assert.equal(per.size, 7, `${name}: ${per.size} keys`);
    for (const [k, m] of per) { assert.deepEqual([...m.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: ${k} locales`); assert.equal(m.get('en'), EN[k], `${name}: ${k} English differs from the default`); for (const l of ['ar', 'ko', 'ru', 'zh']) { assert.ok(m.get(l)!.trim().length > 0, `${name}: ${k}/${l} empty`); assert.notEqual(m.get(l), m.get('en'), `${name}: ${k}/${l} is the English text`); } }
    assert.match(block, /on conflict \(key, locale\) do update set value = excluded\.value/, `${name}: not an upsert`); sets.push([...per.keys()].sort());
  }
  assert.deepEqual(sets[0], sets[1], 'PROD and DEV carry different keys');
  assert.deepEqual(sets[0], ['CHART_LIQ_TITLE_REALIZED', 'LIQ_ASSUMPTION', 'LIQ_LEGEND_LONG_TEXT_PLAIN', 'LIQ_LEGEND_SHORT_TEXT_PLAIN', 'LIQ_SUBTITLE_PLAIN', 'SEO_LIQ_A2_PLAIN', 'SEO_LIQ_P2_PLAIN'], 'the key list');
});
