/* ROW 392 x THE ARENA HEAD'S FIT (Dev's hand-over, 2 Jan 2027): a live price must never change what the header's fit measures. Two facts are pinned on the real files (components/LivePrice.tsx, app/globals.css):
 *   P1  AT REST the price is ONE plain text node: the component's idle branch returns the text itself (no wrapper, no digit box); digit boxes exist only inside the branch that runs while a motion does (`live ? ... : text`).
 *   P2  THE MOVING DIGIT'S CSS MOVES UP AND DOWN ONLY: the roll keyframes contain translateY and opacity and nothing else; the box rule is display: inline-block and nothing that changes a width (no width, padding, margin, letter-spacing, font-size, scale, translateX, left or right), so the digit takes the width it always had.
 * EACH CHECK IS SHOWN RED ON A PLANTED FAULT: the same check functions run on copies of the real source with one fault each (a wrapper in the idle branch, a digit box outside the motion branch, translateX in a keyframe, scale, a width, a margin, a letter-spacing on the box) and must report it; the real source must report nothing. A check that stayed silent on its plant would fail the test first. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const tsx = read('components/LivePrice.tsx'); const css = read('app/globals.css');

/** P1: what the component returns at rest and where digit boxes are drawn */
function checkIdle(src: string): string[] {
  const out: string[] = []; const code = strip(src);
  const m = /\{\s*live\s*\?([\s\S]*?)\s*:\s*([A-Za-z_.]+)\s*\}/.exec(code.slice(code.indexOf('data-testid="live-price"')));
  if (!m) return ['the render has no `{live ? ... : text}` branch after the live-price element (the idle branch was not found)'];
  if (m[2] !== 'text') out.push(`the idle branch returns ${m[2]}, not the plain text`);
  const boxes = code.split('live-price-digit').length - 1; const inside = m[1].split('live-price-digit').length - 1;
  if (boxes < 1) out.push('no digit box is drawn at all (the control that the box class is where the check looks)');
  if (boxes !== inside) out.push(`a digit box is drawn outside the motion branch (${boxes} in the file, ${inside} inside the branch)`);
  /* one plain text node: the live-price element's only children are the branch itself */
  const head = code.slice(code.indexOf('<span ref={ref}'), code.indexOf('{live'));
  if (/<\w+[^>]*>\s*$/.test(head.slice(head.indexOf('>') + 1).trim()) && head.slice(head.indexOf('>') + 1).trim().length > 0) out.push(`something is drawn between the price element and its text: ${JSON.stringify(head.slice(head.indexOf('>') + 1).trim().slice(0, 60))}`);
  return out;
}
/** P2: the roll keyframes and the box rules */
function checkCss(all: string): string[] {
  const out: string[] = []; const c = strip(all);
  const frames = [...c.matchAll(/@keyframes\s+(live-price-roll-(?:up|down))\s*\{([\s\S]*?\}\s*)\}/g)];
  if (frames.length !== 2) out.push(`expected the two roll keyframes (up and down), found ${frames.length}`);
  for (const f of frames) {
    const body = f[2]; if (!/translateY\(/.test(body)) out.push(`${f[1]}: no translateY (the control that the motion is vertical)`);
    for (const bad of [/translateX|translate\(|translate3d|translateZ|scale|rotate|skew|matrix/, /\bwidth\b|\bheight\b|\bmargin|\bpadding|letter-spacing|font-size|\bleft\b|\bright\b|\bposition\b/]) { const mm = bad.exec(body); if (mm) out.push(`${f[1]} moves more than up and down or changes a size: "${mm[0]}"`); }
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1]).filter((p) => !['from', 'to'].includes(p)); const extra = [...new Set(props)].filter((p) => !['transform', 'opacity'].includes(p)); if (extra.length) out.push(`${f[1]} animates ${extra.join(', ')} (only transform and opacity are allowed)`);
  }
  const rules = [...c.matchAll(/(^|\n)\s*\.live-price-digit(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)];
  const plain = rules.filter((r) => !/animation\s*:/.test(r[2])); if (plain.length < 1) out.push('no base rule for .live-price-digit (the control that the rule is where the check looks)');
  for (const r of plain) { const props = [...r[2].matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1]); const extra = props.filter((p) => p !== 'display'); if (extra.length) out.push(`.live-price-digit has ${extra.join(', ')} besides display (it must not change a width)`); if (!/display\s*:\s*inline-block/.test(r[2])) out.push('.live-price-digit is not display: inline-block'); }
  for (const r of [...c.matchAll(/\.live-price-digit[^{]*\{([^}]*)\}/g)]) { const mm = /\b(width|min-width|max-width|padding[a-z-]*|margin[a-z-]*|letter-spacing|font-size|font-stretch|left|right|position)\s*:/.exec(r[1]); if (mm) out.push(`a .live-price-digit rule sets ${mm[1]}`); }
  return out;
}

test('P1. at rest the price is one plain text node; digit boxes live only in the motion branch', () => {
  assert.deepEqual(checkIdle(tsx), [], 'the idle branch of LivePrice is not plain text');
  /* PLANTS: each fault must be reported by the same check */
  const plants: Array<[string, string]> = [
    ['a wrapper in the idle branch', tsx.replace(/:\s*text\s*\}\s*\n(\s*)<\/span>/, ': <span className="x">{text}</span>}\n$1</span>')],
    ['a digit box outside the motion branch', tsx.replace('data-testid="live-price"', 'data-testid="live-price"><span className="live-price-digit"></span><b')],
  ];
  for (const [name, src] of plants) { assert.notEqual(src, tsx, `PLANT "${name}" did not change the source (the plant is not real)`); assert.ok(checkIdle(src).length > 0, `the idle check stayed silent on the plant "${name}"`); }
});
test('P2. the moving digit moves up and down only, and takes no width', () => {
  assert.deepEqual(checkCss(css), [], 'the roll CSS moves sideways or changes a size');
  const plants: Array<[string, string]> = [
    ['translateX in the up keyframe', css.replace(/(@keyframes live-price-roll-up \{ from \{ transform: )translateY\(([^)]*)\)/, '$1translateX($2)')],
    ['a scale in the down keyframe', css.replace(/(@keyframes live-price-roll-down \{ from \{ transform: translateY\([^)]*\))/, '$1 scale(1.4)')],
    ['a width on the digit box', css.replace('.live-price-digit { display: inline-block; }', '.live-price-digit { display: inline-block; width: 1ch; }')],
    ['a margin on the digit box', css.replace('.live-price-digit { display: inline-block; }', '.live-price-digit { display: inline-block; margin: 0 1px; }')],
    ['a letter-spacing on the digit box', css.replace('.live-price-digit { display: inline-block; }', '.live-price-digit { display: inline-block; letter-spacing: 0.1em; }')],
    ['a width animated in a keyframe', css.replace(/(@keyframes live-price-roll-up \{ from \{ )/, '$1width: 0; ')],
  ];
  for (const [name, src] of plants) { assert.notEqual(src, css, `PLANT "${name}" did not change the source (the plant is not real)`); assert.ok(checkCss(src).length > 0, `the CSS check stayed silent on the plant "${name}"`); }
});
