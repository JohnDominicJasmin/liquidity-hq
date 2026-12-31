/* QA (1 Jan): the Markets page's page buttons (Previous, the numbers, Next) get a 44 px tall touch box without changing how they look (#3778, row 330 of #3767). The stylesheet is read and its rules are parsed (not matched as text); the component is read for the gap and the buttons.
 *   N1  .mkt-page-btn is position: relative and has an ::after box: empty content, absolute, left -2px, right -2px, top 50%, height max(100%, 44px), centred by translateY(-50%), no width, nothing drawn (no background or border), after the .tip-icon rule it follows
 *   N2  no two touch boxes overlap: the buttons sit in one flex row with gap 4 and each box reaches 2 px (half the gap) past its side; the reach is read from the rule, the gap from the component
 *   N3  the box is the page buttons' own: .mkt-page-btn is not in the shared .hit44 lists (their ::after is centred by width and would overlap the neighbours), and the three buttons carry the class; no inline style on them clips or repositions the box
 * WHAT IT CANNOT PROVE: where a finger lands on the real page at 390 px (the browser cell: hit-test at each button's centre and 2 px outside its edge). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CSS = read('app/globals.css');
const T = read('components/MarketsTerminal.tsx');

function parse(body: string): Array<{ sel: string; decl: Record<string, string> }> {
  const out: Array<{ sel: string; decl: Record<string, string> }> = [];
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const decl: Record<string, string> = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    out.push({ sel: m[1].trim().replace(/\s+/g, ' '), decl });
  }
  return out;
}
/* the rules from the shared hit-area block down to the page buttons' own, in order */
const from = CSS.indexOf('.hit44, .tip-icon, .pb-star, .mkt-row-btn, .csb2-name-btn { position: relative; }'); assert.ok(from > 0, 'CONTROL: the shared hit-area rules were not found');
const rules = parse(CSS.slice(from, CSS.indexOf('\n', CSS.indexOf('.mkt-page-btn::after', from)) + 1));
const rule = (sel: string) => rules.find((r) => r.sel === sel);
const px = (v: string | undefined) => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(v ?? ''); assert.ok(m, `not a pixel value: ${v}`); return Number(m![1]); };

test('marketsPageBtn330 N1. .mkt-page-btn is relative and its ::after is a 44 px tall, centred, empty box reaching 2 px past each side', () => {
  assert.deepEqual(rule('.mkt-page-btn')?.decl, { position: 'relative' });
  const a = rule('.mkt-page-btn::after'); assert.ok(a, 'CONTROL: the ::after rule was not found');
  assert.deepEqual(a!.decl, { content: "''", position: 'absolute', left: '-2px', right: '-2px', top: '50%', height: 'max(100%, 44px)', transform: 'translateY(-50%)' }, 'the touch box is not exactly this (an empty, absolute, centred box 44 px tall, 2 px past each side)');
  for (const drawn of ['background', 'border', 'outline', 'box-shadow', 'width', 'pointer-events']) assert.equal(drawn in a!.decl, false, `the box must not set ${drawn}`);
  const order = rules.map((r) => r.sel); assert.ok(order.indexOf('.mkt-page-btn::after') > order.indexOf('.tip-icon::after'), 'it follows the .tip-icon rule it was written after');
});

test('marketsPageBtn330 N2. neighbouring boxes never overlap: the reach is at most half the gap of the row', () => {
  const reach = px(rule('.mkt-page-btn::after')?.decl.left.replace('-', '')); assert.equal(px(rule('.mkt-page-btn::after')?.decl.right.replace('-', '')), reach, 'the box reaches the same distance on both sides');
  const row = T.indexOf("<div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>\n              <button\n                className=\"mkt-page-btn\""); assert.ok(row > 0, 'CONTROL: the pagination row was not found (a flex row, gap 4, starting with the Previous button)');
  const gap = Number(/gap: (\d+)/.exec(T.slice(row, row + 80))![1]);
  assert.ok(reach * 2 <= gap, `two neighbouring boxes reach ${reach * 2} px into a gap of ${gap} px: they overlap`);
  assert.equal(gap, 4, 'the look stays: the buttons are 4 px apart as before');
});

test('marketsPageBtn330 N3. not in the shared .hit44 lists; the three buttons carry the class; no inline style clips or repositions the box', () => {
  const hit = rules.find((r) => r.sel.startsWith('.hit44::after'));  assert.ok(hit, 'CONTROL: the shared ::after rule was found'); assert.equal(hit!.sel.includes('mkt-page-btn'), false, 'the shared centred-by-width box would overlap the neighbours');
  assert.equal(rules.find((r) => r.sel.startsWith('.hit44, '))?.sel.includes('mkt-page-btn'), false, 'the shared relative rule lists the page buttons');
  assert.equal(T.split('className="mkt-page-btn"').length - 1, 3, 'Previous, the numbers (one map) and Next carry the class');
  const a = T.indexOf('gap: 4 }}>\n              <button'); const z = T.indexOf('{t(\'MARKETS_NEXT_BUTTON2\')}', a); assert.ok(a > 0 && z > a, 'CONTROL: the row was not found');
  const styles = [...T.slice(a, z).matchAll(/style=\{\{([\s\S]*?)\n\s*\}\}/g)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, ''));
  assert.ok(styles.length >= 3, `CONTROL: the three inline styles were found (${styles.length})`);
  for (const s of styles) for (const bad of ['overflow', 'position', 'clip', 'contain', 'transform', 'isolation']) assert.equal(s.includes(bad), false, `an inline style sets ${bad}, which can clip or move the touch box`);
  assert.ok(T.includes('.mkt-page-btn { transition: color 0.15s, border-color 0.15s, background 0.15s; }'), 'the component\'s own rule for the buttons changed');
});
