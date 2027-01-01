/* QA: PR #3260 (the public copy matches the product after the batch). C1 each rewritten sentence is printed at its render site through its new key (alerts, about, FAQ, dashboard tip, Learn / glossary, SEO topics); C2 the English words state the facts: the two-input squeeze alert, the 70% gate of
 * the Distribution alert, the VWAP window (25 hours, 100 fifteen-minute candles, no midnight reset), funding per 8 hours, the Conditions score shares, six smart-money readings, every real data source; C3 lib/glossary.ts (the Learn page's English source) equals the label defaults;
 * C4 the landing Whale Tracker row says 47 coins live and 48 Telegram coins, in en / ko / zh / ru, with those counts derived from the code; C5 the held migration 20261214zt carries the 17 keys in five languages in both blocks, the English row equal to the default.
 * WHAT THIS CANNOT PROVE: the pages on screen, or the ko / zh / ru / ar drafts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BINANCE_SYMS } from '../lib/coins.ts';
import { readdirSync as __readdirSync, readFileSync as __readFileSync } from 'node:fs';
/* #3778: an older held label file's English row is judged by the NEWEST migration that carries that key (a later held file may rewrite it on purpose): the English the database will end up with must equal the shipped default */
const laterEn = (key: string): string | undefined => { const dir = new URL('../supabase/migrations/', import.meta.url); let found: string | undefined; for (const f of __readdirSync(dir).sort()) { const sql = __readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n'); const m = new RegExp(`\\('${key}','en','((?:[^']|'')*)'\\)`).exec(sql); if (m) found = m[1].replace(/''/g, "'"); } return found; };

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const KEYS = ['ALERTS_DISTRIBUTION_DESC3', 'ALERTS_SQUEEZE_DESC3', 'LEARN_DEF_DISTRIBUTION2', 'LEARN_TERM_CONDITIONS_SCORE', 'LEARN_DEF_CONDITIONS_SCORE', 'LEARN_DEF_VWAP2', 'LEARN_DEF_FUNDING_RATE2', 'LEARN_DEF_SMART_MONEY_SCORE2', 'SEO_MARKETS_P2_V2', 'SEO_MARKETS_A1_V2', 'SEO_FUNDING_P1_V2', 'SEO_FUNDING_A1_V2', 'DASH_EDGE_FUNDING_TIP2', 'FAQ_Q_DATA_SOURCES_A2', 'ABOUT_DATA_SOURCE_BREAKING_NEWS_VALUE2', 'ABOUT_DATA_SOURCE_FUNDING_OI_VALUE2', 'ABOUT_DATA_SOURCE_LONG_SHORT_VALUE2'];

test('C1. every rewritten sentence is printed through its new key and the old key is not printed', () => {
  const pairs: Array<[string, string, string]> = [
    ['app/(main)/alerts/page.tsx', 'ALERTS_SQUEEZE_DESC3', 'ALERTS_SQUEEZE_DESC2'], ['app/(main)/alerts/page.tsx', 'ALERTS_DISTRIBUTION_DESC3', 'ALERTS_DISTRIBUTION_DESC2'],
    ['app/(main)/about/page.tsx', 'ABOUT_DATA_SOURCE_BREAKING_NEWS_VALUE2', 'ABOUT_DATA_SOURCE_BREAKING_NEWS_VALUE'], ['app/(main)/about/page.tsx', 'ABOUT_DATA_SOURCE_FUNDING_OI_VALUE2', 'ABOUT_DATA_SOURCE_FUNDING_OI_VALUE'], ['app/(main)/about/page.tsx', 'ABOUT_DATA_SOURCE_LONG_SHORT_VALUE2', 'ABOUT_DATA_SOURCE_LONG_SHORT_VALUE'],
    ['app/(main)/faq/page.tsx', 'FAQ_Q_DATA_SOURCES_A2', 'FAQ_Q_DATA_SOURCES_A'], ['components/DashboardTerminal.tsx', 'DASH_EDGE_FUNDING_TIP2', 'DASH_EDGE_FUNDING_TIP'],
    ['lib/glossaryLabels.ts', 'LEARN_DEF_VWAP2', 'LEARN_DEF_VWAP'], ['lib/glossaryLabels.ts', 'LEARN_DEF_FUNDING_RATE2', 'LEARN_DEF_FUNDING_RATE'], ['lib/glossaryLabels.ts', 'LEARN_DEF_DISTRIBUTION2', 'LEARN_DEF_DISTRIBUTION'], ['lib/glossaryLabels.ts', 'LEARN_DEF_SMART_MONEY_SCORE2', 'LEARN_DEF_SMART_MONEY_SCORE'],
    ['lib/glossaryLabels.ts', 'LEARN_TERM_CONDITIONS_SCORE', 'LEARN_TERM_RAID_PROBABILITY_METER'], ['lib/glossaryLabels.ts', 'LEARN_DEF_CONDITIONS_SCORE', 'LEARN_DEF_RAID_PROBABILITY_METER'],
    ['lib/seoTopics.ts', 'SEO_MARKETS_P2_V2', 'SEO_MARKETS_P2'], ['lib/seoTopics.ts', 'SEO_MARKETS_A1_V2', 'SEO_MARKETS_A1'], ['lib/seoTopics.ts', 'SEO_FUNDING_P1_V2', 'SEO_FUNDING_P1'], ['lib/seoTopics.ts', 'SEO_FUNDING_A1_V2', 'SEO_FUNDING_A1'],
  ];
  for (const [file, nw, old] of pairs) { const s = read(file); assert.ok(s.includes(`'${nw}'`), `${file} does not print ${nw}`); assert.ok(!s.includes(`'${old}'`), `${file} still prints the old key ${old}`); }
});

test('C2. the English words state the facts they now describe', () => {
  const t = EN;
  assert.ok(/at least two of funding, long\/short share and taker flow agree/.test(t.ALERTS_SQUEEZE_DESC3) && /At most once every 4 hours/.test(t.ALERTS_SQUEEZE_DESC3), t.ALERTS_SQUEEZE_DESC3);
  assert.ok(/70% of the most the available readings can score/.test(t.ALERTS_DISTRIBUTION_DESC3) && !/open interest falls/i.test(t.ALERTS_DISTRIBUTION_DESC3), t.ALERTS_DISTRIBUTION_DESC3);
  assert.ok(/short covering/i.test(t.LEARN_DEF_DISTRIBUTION2) && !/open interest unwinding even as price rises/.test(t.LEARN_DEF_DISTRIBUTION2), 'the distribution definition still counts falling open interest into a rally as distribution');
  assert.equal(t.LEARN_TERM_CONDITIONS_SCORE, 'Conditions score'); for (const need of ['session window (up to 30)', 'day of the week (15)', 'Fear & Greed (25)', 'funding (30)', 'about 45 of the 100 come from the time of week']) assert.ok(t.LEARN_DEF_CONDITIONS_SCORE.includes(need), `the conditions definition does not say "${need}"`);
  assert.ok(/last 25 hours \(100 fifteen-minute candles\)/.test(t.LEARN_DEF_VWAP2) && /does not reset at midnight/.test(t.LEARN_DEF_VWAP2) && !/\btoday\b/i.test(t.LEARN_DEF_VWAP2), t.LEARN_DEF_VWAP2);
  for (const k of ['LEARN_DEF_FUNDING_RATE2', 'SEO_FUNDING_P1_V2', 'SEO_FUNDING_A1_V2', 'DASH_EDGE_FUNDING_TIP2']) assert.ok(/per 8 hours/.test(t[k]), `${k} does not say per 8 hours`);
  assert.ok(/every 8, 4 or 1 hours/.test(t.LEARN_DEF_FUNDING_RATE2) && /every 1 or 4 hours/.test(t.SEO_FUNDING_P1_V2), 'the intervals are not named');
  assert.ok(/up to six readings/.test(t.LEARN_DEF_SMART_MONEY_SCORE2) && /-2 to \+2/.test(t.LEARN_DEF_SMART_MONEY_SCORE2) && !/approximate what/i.test(t.LEARN_DEF_SMART_MONEY_SCORE2), t.LEARN_DEF_SMART_MONEY_SCORE2);
  for (const k of ['SEO_MARKETS_P2_V2', 'SEO_MARKETS_A1_V2']) assert.ok(/A dash (in place of a letter )?means RSI, open interest or CVD has not been read yet/.test(t[k]), `${k} does not explain the dash`);
  assert.ok(/Binance and Bybit/.test(t.FAQ_Q_DATA_SOURCES_A2) && /Finnhub/.test(t.FAQ_Q_DATA_SOURCES_A2) && /RSS/.test(t.FAQ_Q_DATA_SOURCES_A2), t.FAQ_Q_DATA_SOURCES_A2);
  assert.ok(/Finnhub/.test(t.ABOUT_DATA_SOURCE_BREAKING_NEWS_VALUE2) && /RSS/.test(t.ABOUT_DATA_SOURCE_BREAKING_NEWS_VALUE2) && /Binance/.test(t.ABOUT_DATA_SOURCE_FUNDING_OI_VALUE2) && /Bybit/.test(t.ABOUT_DATA_SOURCE_LONG_SHORT_VALUE2) && /Binance/.test(t.ABOUT_DATA_SOURCE_LONG_SHORT_VALUE2));
});

test('C3. lib/glossary.ts (the Learn page\'s English source) equals the label defaults for the five rewritten entries', () => {
  const g = read('lib/glossary.ts'); const gl = read('lib/glossaryLabels.ts');
  const entry = (slugKey: string) => { const m = new RegExp(`'${slugKey}': \\{ term: '([A-Z_]+)', definition: '([A-Z_0-9]+)' \\}`).exec(gl); assert.ok(m, `${slugKey} is not mapped`); return { term: m![1], def: m![2] }; };
  const pairs: Array<[string, string]> = [['vwap', 'LEARN_DEF_VWAP2'], ['funding-rate', 'LEARN_DEF_FUNDING_RATE2'], ['distribution', 'LEARN_DEF_DISTRIBUTION2'], ['smart-money-score', 'LEARN_DEF_SMART_MONEY_SCORE2'], ['raid-probability-meter', 'LEARN_DEF_CONDITIONS_SCORE']];
  for (const [slug, key] of pairs) { assert.equal(entry(slug).def, key, `${slug} is not mapped to ${key}`); assert.ok(g.includes(JSON.stringify(EN[key]).slice(1, -1).replace(/\\"/g, '"')) || g.includes(EN[key]), `${slug}: lib/glossary.ts English differs from ${key}`); }
  assert.equal(entry('raid-probability-meter').term, 'LEARN_TERM_CONDITIONS_SCORE'); assert.ok(g.includes("term: 'Conditions score'"), 'the glossary English term is not Conditions score');
});

test('C4. the landing Whale Tracker row: 47 coins live, Telegram on 48, in en / ko / zh / ru; the numbers come from the code; "7 coins" is gone', () => {
  const tele = read('app/api/telegram/alert/route.ts'); const a = tele.indexOf('const WHALE_THRESHOLD'); const body = tele.slice(a, tele.indexOf('};', a));
  assert.equal([...body.matchAll(/\b([a-z0-9]+):\s*[0-9_]+/g)].length, 48, 'the Telegram whale coin count is not 48');
  const feed = Object.keys(BINANCE_SYMS).filter((c) => c !== 'hype').length + 1; assert.equal(feed, 47, 'the in-app feed (Binance futures symbols except HYPE, plus HYPE through Bybit) is not 47 coins');
  const d = read('lib/i18n/dictionaries.ts');
  assert.ok(d.includes("desc: 'Large trades on 47 coins, updated about every 5 minutes, plus Telegram alerts on 48 coins checked on a timer.', pills: ['Binance + Bybit', '47 coins', 'Telegram alerts']"), 'the English row changed'); /* RE-ANCHORED for #3110: no threshold is named on the card (the /liq feed shows trades over $50K, the tracker summary $500K, Telegram $250K to $5M per coin: no single number is true for all three) */
  assert.ok(!/\$500K|Thresholds are fixed|not user-configurable/.test(d.slice(d.indexOf('Large trades on 47 coins') - 200, d.indexOf('Large trades on 47 coins') + 400)), 'a threshold or the fixed-threshold sentence is back on the English card');
  for (const [needle, what] of [['47개 코인', 'ko'], ['47种币', 'zh'], ['47 монетам', 'ru']] as const) assert.ok(d.includes(needle), `the ${what} row does not say 47`);
  for (const [needle, what] of [['48개', 'ko'], ['48种币', 'zh'], ['48 монетам', 'ru']] as const) assert.ok(d.includes(needle), `the ${what} row does not say 48`);
  assert.ok(!/(^|[^0-9])7 coins|\(7개 코인\)|(^|[^0-9])7种币|(^|[^0-9])7 монет/.test(d.replace(/\/\*[\s\S]*?\*\//g, '')), 'a "7 coins" claim is still in the dictionaries (doc comments excluded: line 585 still quotes the old number in one)');
});

test('C5. the held migration 20261214zt carries the 17 keys in five languages in both blocks, the English row equal to the default', () => {
  const sql = read('supabase/migrations/20261214zt_labels_copy_matches_product.sql'); assert.match(sql, /NOT YET APPLIED/);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p, 'PROD and DEV blocks'); assert.equal(KEYS.length, 17);
  for (const [name, block] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) for (const key of KEYS) {
    const rowOf = (loc: string) => { const head = `('${key}','${loc}','`; const i = block.indexOf(head); if (i < 0) return undefined; let j = i + head.length; for (; j < block.length; j++) { if (block[j] === "'" && block[j + 1] === "'") { j++; continue; } if (block[j] === "'" && block[j + 1] === ')') break; } return block.slice(i + head.length, j).replace(/''/g, "'"); };
    for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.ok(rowOf(loc), `${name} ${key} ${loc}: no row`);
    assert.equal(laterEn(key) ?? rowOf('en'), EN[key], `${name} ${key}: the English row is not the default`); if (!key.startsWith('ABOUT_DATA_SOURCE_')) for (const loc of ['ar', 'ko', 'ru', 'zh']) assert.notEqual(rowOf(loc), EN[key], `${name} ${key} ${loc}: still English`);   /* the three source rows are proper names, the same in every language */
  }
  for (const k of KEYS) assert.ok(read('lib/labelKeys.ts').includes(k), k + ' is not registered');
});
