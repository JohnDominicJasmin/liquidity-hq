/* QA (1 Jan): the plan cards say, to a screen reader, whether each row is included before the row's text (#3778, row 315 of #3767). The real landing dictionaries (lib/i18n/dictionaries.ts) and the real row lists (lib/planFeatures.ts) are imported and the spoken line of every row is built the way the page does.
 *   I1  LandingDict.pricing has `included` and `notIncluded` in en, ko, zh, ar and ru, as PM worded them, none empty, the two different in every language
 *   I2  the spoken line of every Free row (Included / Not included by the row's own flag) and every Pro row (Included) in the four offered languages: the word, ", ", then the row's text; both words are used on the Free card, only "included" on the Pro card
 *   I3  the Free and Pro cards in components/LandingTerminal.tsx: the tick or cross is aria-hidden, the sr-only span precedes the text, chosen by the row's flag (Pro: always included)
 *   I4  the ticks of the upgrade-gate card and of the coin picker are aria-hidden; .sr-only exists
 * WHAT IT CANNOT PROVE: what a screen reader reads (the browser cells, accessibility tree), the text of the in-app /upgrade page (its own SR keys). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { en, ko, zh, ar, ru } from '../lib/i18n/dictionaries.ts';
import { FREE_PLAN_FEATURES, PRO_PLAN_FEATURES } from '../lib/planFeatures.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const WORDS: Array<[string, { pricing: { included: string; notIncluded: string } }, string, string]> = [
  ['en', en, 'Included', 'Not included'], ['ko', ko, '포함', '포함되지 않음'], ['zh', zh, '包含', '不包含'], ['ar', ar, 'مشمول', 'غير مشمول'], ['ru', ru, 'Включено', 'Не включено'],
];

test('pricingMarks315 I1. the two spoken words exist in every language, as worded, and differ', () => {
  for (const [code, d, inc, not] of WORDS) {
    assert.equal(d.pricing.included, inc, `${code}: included`); assert.equal(d.pricing.notIncluded, not, `${code}: notIncluded`);
    assert.ok(d.pricing.included.length > 0 && d.pricing.notIncluded.length > 0 && d.pricing.included !== d.pricing.notIncluded, `${code}: the two words must be set and different`);
  }
  assert.ok(read('lib/i18n/dictionaries.ts').includes('included: string; notIncluded: string;'), 'the LandingDict type no longer requires both words');
});

test('pricingMarks315 I2. the spoken line of every plan row: the word for the row\'s flag, ", ", then the row\'s own text', () => {
  const said = (d: typeof en, id: string, included: boolean, card: 'free' | 'pro') => `${included ? d.pricing.included : d.pricing.notIncluded}, ${d.pricing[card].features[id] ?? ''}`;
  assert.ok(FREE_PLAN_FEATURES.some((r) => r.included) && FREE_PLAN_FEATURES.some((r) => !r.included), 'CONTROL: the Free card has both included and not-included rows');
  assert.ok(PRO_PLAN_FEATURES.every((r) => r.included), 'CONTROL: the Pro card has no excluded row (the page says "included" for all of them)');
  for (const [code, d] of [['en', en], ['ko', ko], ['zh', zh], ['ru', ru]] as const) {
    for (const row of FREE_PLAN_FEATURES) {
      const line = said(d, row.id, row.included, 'free'); const text = d.pricing.free.features[row.id] ?? '';
      assert.ok(text.length > 0, `${code}: Free row ${row.id} has text`);
      assert.ok(line.startsWith(`${row.included ? d.pricing.included : d.pricing.notIncluded}, `) && line.endsWith(text), `${code} ${row.id}: ${line}`);
      assert.equal(line.startsWith(`${d.pricing.included}, `), row.included, `${code} ${row.id}: only an included row is spoken as included`);
    }
    for (const row of PRO_PLAN_FEATURES) { const text = d.pricing.pro.features[row.id] ?? ''; assert.ok(text.length > 0, `${code}: Pro row ${row.id} has text`); assert.ok(said(d, row.id, true, 'pro').startsWith(`${d.pricing.included}, `)); }
  }
  assert.equal(said(en, 'telegram', false, 'free').split(',')[0], 'Not included', 'the English Telegram row on the Free card reads "Not included, ..."');
});

test('pricingMarks315 I3. the cards: marks hidden from the reader, the spoken word first, chosen by the row\'s flag; Pro always "included"', () => {
  const L = read('components/LandingTerminal.tsx');
  const free = L.indexOf('{FREE_PLAN_FEATURES.map((row) => ('); const pro = L.indexOf('{PRO_PLAN_FEATURES.map((row) => ('); assert.ok(free > 0 && pro > free, 'CONTROL: the two plan lists were not found');
  const freeCard = L.slice(free, pro); const proCard = L.slice(pro, L.indexOf('</ul>', pro));
  assert.ok(freeCard.includes("aria-hidden=\"true\">{row.included ? '✓' : '✕'}</span>"), 'the Free mark is not hidden from the reader');
  assert.ok(freeCard.includes('<span className="sr-only">{row.included ? dict.pricing.included : dict.pricing.notIncluded}, </span>{interpolate(dict.pricing.free.features[row.id] ?? \'\', row.vars)}'), 'the Free row does not say included / not included before its text, by its flag');
  assert.ok(proCard.includes('aria-hidden="true">✓</span>'), 'the Pro mark is not hidden from the reader');
  assert.ok(proCard.includes('<span className="sr-only">{dict.pricing.included}, </span>{interpolate(dict.pricing.pro.features[row.id] ?? \'\', row.vars)}'), 'the Pro row does not say included before its text');
  assert.ok(freeCard.indexOf('aria-hidden="true"') < freeCard.indexOf('className="sr-only"'), 'the hidden mark must come before the spoken word');
  assert.equal(proCard.includes('dict.pricing.notIncluded'), false, 'a Pro row must never be spoken as not included');
});

test('pricingMarks315 I4. the upgrade-gate tick and the coin picker\'s tick are hidden from the reader; .sr-only is defined', () => {
  assert.ok(read('components/UpgradeGateModal.tsx').includes('flexShrink: 0 }} aria-hidden="true">✓</span>'), 'the gate card\'s tick is spoken');
  assert.ok(read('components/CoinMultiSelect.tsx').includes('{checked && <span className="cms-check" aria-hidden="true">✓</span>}'), 'the coin picker\'s tick is spoken');
  assert.ok(/\.sr-only \{[^}]*position: absolute; width: 1px; height: 1px;[^}]*clip: rect\(0,0,0,0\);/.test(read('app/globals.css')), '.sr-only is not the usual visually-hidden rule');
});
