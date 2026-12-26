/* QA: the price boxes start EMPTY (PM / owner, page 2 item 4, #2989; kept by the integration #3284). A live price put into the box as a value could be added unchanged and fire at once; the live price is only a grey placeholder and a hint line, and nothing is added without a typed price.
 *   E1  Alerts: the price starts '' and nothing assigns it from the live price; the box shows the live price as its placeholder plus the "BTC now $X" line; Add is disabled while empty and addPriceAlert refuses an empty or non-numeric price
 *   E2  Arena: opening the alert form restores only the visitor's own unsent price (never the live one); placeholder and hint line show the live price; saving refuses an empty or non-numeric price
 *   E3  Journal: the Entry box starts as typed or empty, the live price is only its placeholder
 *   E4  the hint label: ALERTS_PRICE_NOW has {coin} and {price} and the held migration 20261211b carries it in five languages (NOT YET APPLIED, English equal to the default)
 * WHAT THIS CANNOT PROVE: the box drawn (QA's pictures at the #2989 head), or that a stored draft is the visitor's own (useUserDraft is pinned elsewhere). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/^[ \t]*\/\/.*$/gm, '').replace(/[ \t]\/\/ .*$/gm, '');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const AL = strip(read('app/(main)/alerts/page.tsx')), AR = strip(read('app/(main)/arena/page.tsx')), TJ = strip(read('components/TradeJournal.tsx'));

test('E1. Alerts: empty start, live price only as placeholder and hint, nothing added without a typed price', () => {
  assert.ok(/const \[paPrice, setPaPrice\]\s*= useState\(''\);/.test(AL), 'the price does not start empty');
  assert.equal(/setPaPrice\(priceForInput|setPaPrice\(String\(paLive|setPaPrice\(paNowText/.test(AL), false, 'something puts the live price into the box as its value');
  assert.equal(/useEffect\(\(\) => \{[^}]*paLive[^}]*setPaPrice/.test(AL), false, 'an effect fills the box from the live price');
  assert.ok(/placeholder=\{paNowText \?\? t\('ALERTS_PRICE_PLACEHOLDER'\)\}/.test(AL) && /id="pa-price-now"/.test(AL) && /t\('ALERTS_PRICE_NOW', \{ coin: [^}]*price: paNowText \}\)/.test(AL), 'the live price is not shown as placeholder plus hint');
  assert.ok(/value=\{paPrice\} onChange=\{e => setPaPrice\(e\.target\.value\)\}/.test(AL), 'the box is not driven by what the visitor typed');
  assert.ok(/disabled=\{paAdding \|\| !paPrice\}/.test(AL), 'Add is enabled with an empty box');
  assert.ok(/const addPriceAlert = async \(\) => \{\s*if \(!paPrice \|\| isNaN\(parseFloat\(paPrice\)\)\) return( false)?;/.test(AL), 'addPriceAlert accepts an empty or non-numeric price');
});

test('E2. Arena: the form restores only the visitor\'s own unsent price; placeholder and hint show the live price; save refuses an empty price', () => {
  assert.ok(/function openAlertForm\(\) \{[\s\S]{0,900}alertPriceDraft\.set\(alertPriceDraft\.stored\(\)\);/.test(AR), 'opening the form does not restore only the stored draft');
  assert.equal(/alertPriceDraft\.set\([^)]*(price|alertNowPrice|alertNowText)/.test(AR), false, 'the live price is put into the draft');
  assert.ok(/placeholder=\{alertNowText \?\? t\('ARENA_ALERT_PRICE_PLACEHOLDER'\)\}/.test(AR) && /id="arena-alert-price-now"/.test(AR) && /t\('ALERTS_PRICE_NOW', \{ coin: displayCoin\(selectedCoin\), price: alertNowText \}\)/.test(AR), 'placeholder and hint do not show the live price');
  assert.ok(/async function saveArenaAlert\(\) \{\s*if \(!alertPrice \|\| isNaN\(parseFloat\(alertPrice\)\)/.test(AR), 'saving accepts an empty or non-numeric price');
});

test('E3. Journal: the Entry box is the visitor\'s typed value, the live price is its placeholder', () => {
  assert.ok(/const \[entry,\s+setEntry\]\s*= useState\(sp\.get\('entry'\) \|\| ''\);/.test(TJ), 'the Entry box does not start as typed or empty');
  assert.ok(/placeholder=\{entryLive != null \? priceForInput\(entryLive\) : '0\.00'\} value=\{entry\} onChange=\{e => setEntry\(e\.target\.value\)\}/.test(TJ), 'the live price is not only the placeholder');
  assert.equal(/setEntry\(priceForInput|setEntry\(String\(entryLive/.test(TJ), false, 'the live price is put into the Entry box');
});

test('E4. the hint label and its held migration', () => {
  assert.ok(/\{coin\}/.test(EN.ALERTS_PRICE_NOW) && /\{price\}/.test(EN.ALERTS_PRICE_NOW) && /now/.test(EN.ALERTS_PRICE_NOW), 'the hint lost a placeholder');
  assert.ok(read('lib/labelKeys.ts').includes("'ALERTS_PRICE_NOW'"), 'the key is not registered');
  const sql = read('supabase/migrations/20261211b_labels_alert_price_now.sql'); assert.match(sql, /NOT YET APPLIED/);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p);
  for (const [name, b] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
    const rows = [...b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)];
    assert.deepEqual(rows.map((r) => r[2]).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: locales`); assert.equal(rows.find((r) => r[2] === 'en')![3].replace(/''/g, "'"), EN.ALERTS_PRICE_NOW, `${name}: English differs from the default`);
    for (const r of rows) assert.ok(r[3].includes('{coin}') && r[3].includes('{price}'), `${name}: ${r[2]} lost a placeholder`);
  }
});
