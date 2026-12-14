/* QA: PR #3285. The Playbook category buttons and the star say whether they are on (aria-pressed); nothing else about them changes.
 *   T1  every one of the six category buttons carries aria-pressed bound to "this is the chosen category", and the visual `on` class is bound to the same test, so the two cannot disagree
 *   T2  the star carries aria-pressed bound to the saved state, and its `on` class follows the same test; it is a real <button>
 *   T3  CONTROL: the check finds the buttons it claims to (six categories, the star) and flags a toggle with no aria-pressed
 * WHAT THIS CANNOT PROVE: what a screen reader says. Note for Dev (not pinned as right): the star's accessible NAME changes with its state ("Save" / "Unsave") AND it has aria-pressed, so a reader may say "Unsave, pressed"; the usual rule is a fixed name plus aria-pressed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/(main)/playbook/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');
const cats = src.indexOf("{(['all', 'hunt', 'time', 'trap', 'psych', 'fav'] as Cat[]).map(c => ("); const star = src.indexOf('data-testid="playbook-star"');

function problems(block: string, on: string): string[] {
  const p: string[] = [];
  if (!/^\s*<button\b/.test(block)) p.push('not a real <button>');
  if (!block.includes(`aria-pressed={${on}}`)) p.push(`no aria-pressed={${on}}`);
  if (!new RegExp(`\\$\\{${on.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\? ' on' : ''\\}`).test(block)) p.push(`the on class does not follow ${on}`);
  return p;
}

test('T1. the six category buttons: aria-pressed and the on class follow the chosen category', () => {
  assert.ok(cats > 0, 'CONTROL: the category map is not found');
  const block = src.slice(cats, src.indexOf('</button>', cats) + 9).replace(/^[\s\S]*?(<button)/, '$1');
  assert.deepEqual(problems(block, 'cat === c'), []);
  assert.ok(/onClick=\{\(\) => setCat\(c\)\}/.test(block), 'the button no longer sets the category');
  assert.ok(/\(\['all', 'hunt', 'time', 'trap', 'psych', 'fav'\] as Cat\[\]\)/.test(src), 'the six categories changed');
});

test('T2. the star: a real button, aria-pressed and the on class follow the saved state', () => {
  assert.ok(star > 0, 'CONTROL: the star is not found');
  const block = src.slice(src.lastIndexOf('<button', star), src.indexOf('</button>', star) + 9);
  assert.deepEqual(problems(block, 'isFav'), []);
  assert.ok(/onClick=\{\(\) => toggleFav\(s\.n\)\}/.test(block), 'the star no longer toggles the saved play');
});

test('T3. CONTROL: the checker flags a toggle without aria-pressed, a div, and an on class bound to another test', () => {
  assert.deepEqual(problems('<button className={`cf${cat === c ? \' on\' : \'\'}`} onClick={x}>', 'cat === c'), ['no aria-pressed={cat === c}']);
  assert.ok(problems('<div aria-pressed={cat === c} className={`cf${cat === c ? \' on\' : \'\'}`}>', 'cat === c').includes('not a real <button>'));
  assert.ok(problems('<button aria-pressed={cat === c} className={`cf${cat !== c ? \' on\' : \'\'}`}>', 'cat === c').some((x) => x.startsWith('the on class')));
});
