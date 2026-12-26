/* QA: PR #3522, the futures-vs-spot sentence on the Confluence card is in the visitor's language, and the structure line the AI read receives says HK$ on a Hong Kong listing.
 *   F1  the three labels exist in the five languages (the seeded migration, both projects), the perp and spot sentences carry {times} in every language, and the ENGLISH words are exactly the sentences lib/perpSpot.ts writes (the AI prompt reads those: they must not drift apart)
 *   F2  the card fills {times} the way lib/perpSpot.ts writes it: one decimal and an x; lib/perpSpot.ts itself is NOT changed (its English feeds the AI prompt)
 *   S1  describeStructureSignal: with no sign it prints "$" exactly as before (byte for byte on every event kind); with "HK$" it prints HK$ in front of the level and nowhere else
 *   S2  the Arena page passes currencyPrefix(selectedCoin); a Hong Kong coin gives HK$ and a dollar coin $; the other caller (GrokChat, curated coins only) is left on the default
 * WHAT THIS CANNOT PROVE: the sentence rendered in a browser in ko / zh / ru (a spot-led coin at that moment), or the request body of a real AI read (no billed call). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeStructureSignal } from '@/lib/priceAction';
import { currencyPrefix } from '@/lib/coins';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

test('F1. the three sentences exist in five languages on both projects, and the English equals the one the AI prompt reads', () => {
  const sql = read('supabase/migrations/20261122b_labels_english_on_main_screens.sql');
  const blocks = sql.split(/^-- =+ (?:PROD|DEV) =+$/m);
  assert.ok(blocks.length >= 3, 'the PROD and DEV blocks were not found');
  for (const k of ['PERP_SPOT_EXPLAIN_PERP', 'PERP_SPOT_EXPLAIN_SPOT', 'PERP_SPOT_EXPLAIN_NORMAL']) {
    const rows = [...sql.matchAll(new RegExp(`\\('${k}','([a-z]{2})','((?:[^']|'')*)'\\)`, 'g'))];
    for (const l of ['en', 'ko', 'zh', 'ru', 'ar']) assert.ok(rows.filter((r) => r[1] === l).length >= 2, `${k}/${l}: not in both the PROD and the DEV block`);
    if (k !== 'PERP_SPOT_EXPLAIN_NORMAL') for (const r of rows) assert.match(r[2], /\{times\}/, `${k}/${r[1]}: no {times}`);
  }
  const src = read('lib/perpSpot.ts');
  const tpl = (s: string) => s.split('${times}').join('{times}');
  const perp = /lean === 'perp'\s*\? `([^`]*)`/.exec(src)?.[1];
  const spot = /lean === 'spot'\s*\? `([^`]*)`/.exec(src)?.[1];
  const normal = /: `(Futures and spot are trading[^`]*)`;/.exec(src)?.[1];
  assert.ok(perp && spot && normal, 'the sentences in lib/perpSpot.ts were not found');
  assert.equal(EN.PERP_SPOT_EXPLAIN_PERP, tpl(perp!));
  assert.equal(EN.PERP_SPOT_EXPLAIN_SPOT, tpl(spot!));
  assert.equal(EN.PERP_SPOT_EXPLAIN_NORMAL, tpl(normal!));
});

test('F2. {times} is built as one decimal and an x, and lib/perpSpot.ts keeps its English', () => {
  const c = read('components/ConfluenceScore.tsx');
  assert.ok(c.includes("const perpTimes = perpSpot && perpSpot.relative != null ? `${perpSpot.relative.toFixed(1)}x` : '';"), 'perpTimes is not built as one decimal and an x');
  assert.ok(c.includes("t('PERP_SPOT_EXPLAIN_PERP', { times: perpTimes })"));
  assert.ok(c.includes("t('PERP_SPOT_EXPLAIN_SPOT', { times: perpTimes })"));
  assert.ok(c.includes("t('PERP_SPOT_EXPLAIN_NORMAL')"));
  const p = read('lib/perpSpot.ts');
  assert.ok(p.includes('const times = `${relative.toFixed(1)}x`;'));
  assert.ok(p.includes('Futures trading is ${times} its usual share against spot.'), 'the English the AI prompt reads moved');
});

test('S1. describeStructureSignal: the default is "$" byte for byte, HK$ replaces it only before the level', () => {
  const sig = (over: Record<string, unknown>) => ({ kind: 'bos', dir: 'bull', level: 46951.2, volOk: true, ...over }) as never;
  const kinds = [{ kind: 'bos', dir: 'bull' }, { kind: 'bos', dir: 'bear' }, { kind: 'choch', dir: 'bull' }, { kind: 'choch', dir: 'bear' }];
  assert.equal(describeStructureSignal(null), '-');
  assert.equal(describeStructureSignal(null, 'HK$'), '-');
  for (const k of kinds) for (const level of [46951.2, 0.5123, 123456.789]) {
    const d = describeStructureSignal(sig({ ...k, level }));
    const h = describeStructureSignal(sig({ ...k, level }), 'HK$');
    const shown = String(Number(level.toPrecision(6)));
    assert.ok(d.includes(`$${shown}`), `default: ${d}`);
    assert.ok(!d.includes('HK$'), `default has HK$: ${d}`);
    assert.equal(h, d.replace(`$${shown}`, `HK$${shown}`), `HK$ changed more than the sign: ${h}`);
    assert.equal(h.split('HK$').length - 1, 1);
  }
  assert.equal(describeStructureSignal(sig({}), '$'), describeStructureSignal(sig({})), 'an explicit "$" differs from the default');
});

test('S2. the Arena page passes the coin sign; HK listings say HK$, others $; the other caller stays on the default', () => {
  const page = read('app/(main)/arena/page.tsx');
  const at = page.indexOf('const structureBreak = describeStructureSignal(');
  assert.ok(at > 0, 'the call was not found');
  assert.ok(page.slice(at, at + 700).includes('), currencyPrefix(selectedCoin));'), 'the page does not pass the coin sign');
  /* RE-ANCHORED for #3580 E5 (structure breaks on closed candles only): the chat still calls it with ONE argument (the default sign), but over the closed candles (dropFormingBy), not the raw list. */
  assert.match(read('components/GrokChat.tsx'), /describeStructureSignal\(latestStructureSignal\(dropFormingBy\(candles, [^\n]+CLOSE_SKEW_MS\)\)\)\);/, 'the chat must describe the latest break over closed candles with the default sign');
  assert.equal(currencyPrefix('hk0700'), 'HK$', 'a Hong Kong listing (hk0700) is not quoted in HK$');
  assert.equal(currencyPrefix('btc'), '$');
  assert.equal(currencyPrefix(null), '$');
});
