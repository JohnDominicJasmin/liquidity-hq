/* QA: PR #3247 (liquidation range buttons, window, floor and read time), on top of owner decision B (#3246). The real pure functions run; the screens are read as source.
 *   W1  the five range buttons and the ladder's two sub-lines say what the range sets (+/- the price band), computed from the same number, no old word label left
 *   W2  the realized-clusters panel names its window and floor, and the read time only once the stored history has been read (per coin, the all-coins read standing in)
 *   W3  the Arena Liq tooltip: the realized-only title, then the window in hours or days from the SAME profile that picks the data, then the read time; days per timeframe
 *   W4  the held migrations zf (2 keys) and zg (3 keys): NOT YET APPLIED, PROD and DEV the same keys, five locales, English equal to the default, placeholders kept in every language
 * WHAT THIS CANNOT PROVE: how any of it looks (QA's pictures are on the PR), that the rows are applied before the deploy (PM's step), the quality of the ko / zh / ru / ar drafts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { liqProfile } from '../lib/liqLayers.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const TERM = strip(read('components/LiqTerminal.tsx'));
const CHART = strip(read('components/KLineProChart.tsx'));
const FEED = strip(read('components/LiqFeed.tsx'));
const ARENA = strip(read('app/(main)/arena/page.tsx'));
const WIN = strip(read('lib/useLiqWindow.ts'));
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const KEYS = read('lib/labelKeys.ts');

test('W1. the range buttons and the ladder sub-lines read the price band from the range itself, as a +/- percent', () => {
  const ranges = [...TERM.matchAll(/\{ key: '([a-z0-9]+)',\s*labelKey: '[A-Z0-9_]+',\s*maxDist: ([0-9.]+),/g)].map((m) => [m[1], Math.round(Number(m[2]) * 100)] as const);
  assert.deepEqual(ranges, [['12h', 5], ['24h', 10], ['48h', 13], ['3d', 25], ['1w', 50]], 'the five ranges or their bands changed');
  assert.ok(TERM.includes('{`±${Math.round(r.maxDist * 100)}%`}'), 'the buttons do not print the band');
  assert.equal([...TERM.matchAll(/range: `±\$\{Math\.round\(rangeConf\.maxDist \* 100\)\}%`/g)].length, 2, 'the two ladder sub-lines do not print the same band');
  assert.equal(/t\(r\.labelKey\)|t\(rangeConf\.labelKey\)/.test(TERM), false, 'an old "12h / 1 week" label is read again');
  assert.ok(TERM.includes('t(rangeConf.hintKey)'), 'CONTROL: the hint line under the buttons is gone');
});

test('W2. the clusters panel: window and floor always, the read time only once the stored history was read', () => {
  assert.ok(TERM.includes("t('LIQ_CLUSTERS_WINDOW_LABEL3')") && TERM.includes('readAt != null &&') && TERM.includes("t('LIQ_CLUSTERS_READ_AT'"), 'the panel does not print window + gated read time');
  assert.equal(TERM.includes("t('LIQ_CLUSTERS_WINDOW_LABEL')"), false, 'the old window label (no floor) is still read');
  assert.ok(/Last 24 ?h/.test(EN.LIQ_CLUSTERS_WINDOW_LABEL3) && /\$10K/.test(EN.LIQ_CLUSTERS_WINDOW_LABEL3), 'the label does not name the 24 h window and the $10K floor'); assert.ok(/\{time\}/.test(EN.LIQ_CLUSTERS_READ_AT));
  assert.ok(TERM.includes('onHistoryReadAt={setHistReadAt}') && TERM.includes('readAt={histReadAt}'), 'the page does not carry the read time from the feed to the panel');
  /* the feed stamps the time only when a stored read ARRIVED (inside the .then), per coin, the all-coins read standing for a coin without its own */
  assert.equal([...FEED.matchAll(/setReadAtBy\(m => \(\{ \.\.\.m, (\[cf\]|ALL): Date\.now\(\) \}\)\)/g)].length, 2, 'the read time is not stamped on both reads');
  for (const m of FEED.matchAll(/\.then\(rows => \{([^}]*)\}\)/g)) if (/setReadAtBy/.test(m[1])) assert.ok(/mergeStored\(rows/.test(m[1]), 'the read time is stamped without the rows being merged');
  assert.ok(FEED.includes('readAtBy[coinFilter] ?? readAtBy.ALL ?? null'), 'a coin without its own read does not fall back to the all-coins one, or invents a time');
  assert.ok(FEED.includes('onHistoryReadAt?.(historyReadAt)'), 'the feed does not report the time');
});

test('W3. the Arena tooltip: realized-only title, then the window from the profile that picks the data, then the read time', () => {
  const at = CHART.indexOf('onShowLiqChange(!showLiq)'); const btn = CHART.slice(at, at + 900);
  const order = ["tl('CHART_LIQ_TITLE_REALIZED')", "(liqHistDays ?? 1) > 1 ? tl('CHART_LIQ_WINDOW_DAYS', { days: liqHistDays ?? 0 }) : tl('CHART_LIQ_WINDOW_24H')", "tl('CHART_LIQ_READ_AT'"].map((s) => btn.indexOf(s));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2], `the tooltip order is wrong: ${order}`);
  assert.equal(btn.includes("tl('CHART_LIQ_TITLE2')"), false, 'the old estimated-and-realized title is back (it undoes owner decision B)');
  assert.ok(btn.includes('liqHistReadAt ?'), 'the read time is not gated on its arrival');
  assert.ok(ARENA.includes('liqHistReadAt={liqWin.at}') && ARENA.includes('liqHistDays={liqProf.days}'), 'the Arena does not pass the window days and read time to the chart');
  assert.ok(/at: entry\?\.at \?\? null/.test(WIN) && /failed: false, at: null \}/.test(WIN), 'useLiqWindow does not report at: null for no read');
  /* the days the tooltip prints are the days the data is read for */
  const days = Object.fromEntries(['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', '1M'].map((tf) => [tf, liqProfile(tf).days]));
  assert.deepEqual(days, { '1m': 1, '5m': 1, '15m': 1, '30m': 1, '1h': 1, '2h': 3, '4h': 3, '1d': 7, '1w': 7, '1M': 7 }, 'the look-back per timeframe changed: the tooltip text follows it');
  assert.ok(/\{days\}/.test(EN.CHART_LIQ_WINDOW_DAYS) && /24 hours/.test(EN.CHART_LIQ_WINDOW_24H) && /\{time\}/.test(EN.CHART_LIQ_READ_AT) && !/estimat/i.test(`${EN.CHART_LIQ_WINDOW_DAYS} ${EN.CHART_LIQ_WINDOW_24H}`));
});

test('W4. the held migrations zf and zg: NOT YET APPLIED, same keys in PROD and DEV, five locales, English equal to the default, placeholders kept', () => {
  const FILES: Record<string, string[]> = { '20261214zf_labels_liq_panel_window_age.sql': ['LIQ_CLUSTERS_READ_AT', 'LIQ_CLUSTERS_WINDOW_LABEL2'], '20261214zg_labels_arena_liq_window_age.sql': ['CHART_LIQ_READ_AT', 'CHART_LIQ_WINDOW_24H', 'CHART_LIQ_WINDOW_DAYS'] };
  for (const [f, want] of Object.entries(FILES)) {
    const sql = read(`supabase/migrations/${f}`); assert.match(sql, /NOT YET APPLIED/, `${f} does not say NOT YET APPLIED`);
    const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p, `${f}: PROD / DEV blocks`); const sets: string[][] = [];
    for (const [name, block] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
      const per = new Map<string, Map<string, string>>();
      for (const r of block.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) { const m = per.get(r[1]) ?? new Map<string, string>(); assert.ok(!m.has(r[2]), `${f} ${name}: ${r[1]}/${r[2]} twice`); m.set(r[2], r[3].replace(/''/g, "'")); per.set(r[1], m); }
      for (const [k, m] of per) { assert.deepEqual([...m.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${f} ${name}: ${k} locales`); assert.equal(m.get('en'), EN[k], `${f} ${name}: ${k} English differs from the default`); const ph = (s: string) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join(); for (const l of ['ar', 'ko', 'ru', 'zh']) { assert.ok(m.get(l)!.trim().length > 0, `${f} ${name}: ${k}/${l} empty`); assert.notEqual(m.get(l), m.get('en'), `${f} ${name}: ${k}/${l} is English`); assert.equal(ph(m.get(l)!), ph(m.get('en')!), `${f} ${name}: ${k}/${l} lost or changed a placeholder`); } }
      assert.match(block, /on conflict \(key, locale\) do update set value = excluded\.value/, `${f} ${name}: not an upsert`); sets.push([...per.keys()].sort());
    }
    assert.deepEqual(sets[0], sets[1], `${f}: PROD and DEV carry different keys`); assert.deepEqual(sets[0], want, `${f}: the key list`);
  }
  for (const k of ['LIQ_CLUSTERS_WINDOW_LABEL3', 'LIQ_CLUSTERS_READ_AT', 'CHART_LIQ_WINDOW_24H', 'CHART_LIQ_WINDOW_DAYS', 'CHART_LIQ_READ_AT']) assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered in labelKeys.ts`);
});
