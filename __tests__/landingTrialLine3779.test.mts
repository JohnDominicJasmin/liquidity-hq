/* QA (1 Jan): the landing's trial line (#3779): "Your first account comes with 14 days of Pro free, no card required." under the plan cards.
 *   T1  all five languages carry the line, each says 14, none has an em dash, the English words are the owner's
 *   T2  the page paints it once, in the pricing section after the plan cards and before the final call to action, from the dictionary (no words in the component)
 *   T3  its style is a class (not an inline style) that takes its colour from the theme variable, so light and dark both work
 * WHAT IT CANNOT PROVE: how it looks (the before/after pictures do that), that the ko, zh, ru and ar words are good. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const dicts = read('lib/i18n/dictionaries.ts'), page = read('components/LandingTerminal.tsx'), css = read('app/globals.css');

const lineOf = (loc: string): string | null => {
  const at = dicts.indexOf(`export const ${loc}: LandingDict`); if (at < 0) return null;
  const next = dicts.indexOf('\nexport const ', at + 10); const block = dicts.slice(at, next < 0 ? undefined : next);
  return /trialLine:\s*"([^"]*)"/.exec(block)?.[1] ?? null;
};

test('T1. every language has the line, with 14 days, no em dash; the English is the owner\'s', () => {
  assert.equal(lineOf('en'), 'Your first account comes with 14 days of Pro free, no card required.');
  for (const loc of ['en', 'ko', 'zh', 'ar', 'ru']) {
    const l = lineOf(loc); assert.ok(l && l.trim().length > 10, `${loc}: no trial line`);
    assert.ok(/14/.test(l!), `${loc}: the line does not say 14 days (${l})`); assert.ok(!/\u2014/.test(l!), `${loc}: em dash`);
  }
  assert.equal((dicts.match(/trialLine:/g) ?? []).length, 6, 'five dictionaries and the interface: one trialLine each');
});

test('T2. painted once, inside the pricing section, after the cards and before the final call to action, from the dictionary', () => {
  const uses = [...page.matchAll(/data-testid="landing-new-account-trial"/g)]; assert.equal(uses.length, 1, 'the line is painted once');
  const at = uses[0].index!; const p = page.slice(page.lastIndexOf('<p', at), page.indexOf('</p>', at) + 4);
  assert.ok(p.includes('{dict.pricing.trialLine}'), 'the words do not come from the dictionary'); assert.ok(!/style=\{\{/.test(p), 'an inline style on the line');
  const cta = page.indexOf('FINAL CTA'); assert.ok(cta > 0, 'CONTROL: the final call to action marker was not found');
  const pricing = page.lastIndexOf('<section', at); assert.ok(pricing > 0 && pricing < at, 'CONTROL: no section before the line');
  assert.ok(/pricing|Pricing/.test(page.slice(pricing, pricing + 300)) || page.slice(pricing, at).includes('dict.pricing'), 'the line is not inside the pricing section');
  assert.ok(!page.slice(pricing, at).includes('</section>'), 'the line is outside the pricing section (the section closed before it)');
  assert.ok(at < cta, 'the line sits after the final call to action');
  assert.ok(page.slice(pricing, at).includes('dict.pricing.pro.cta') || page.slice(pricing, at).includes('pro.ctaPlain') || page.slice(pricing, at).includes('dict.pricing.free'), 'the line is not after the plan cards');
});

test('T3. the style is one class, with the theme colour (not a literal) so it works in light and dark', () => {
  assert.ok(/className="lt-trial-line"/.test(page), 'the line has no class');
  const m = /\.lt-trial-line\s*\{([^}]*)\}/.exec(css); assert.ok(m, 'the class has no rule'); const rule = m![1];
  assert.ok(/color:\s*var\(--txt2\)/.test(rule), `the colour is not the theme's secondary text colour (${rule.trim()})`);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgb\(/.test(rule), 'a literal colour in the rule');
  assert.ok(/word-break:\s*keep-all/.test(rule), 'the Korean line breaks inside a word at 390 px without keep-all');
});
