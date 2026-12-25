/* QA: ONE TEXT STYLE FOR EVERY CHART TEXT ON THE CHART'S GROUND (PR #3560, components/KLineProChart.tsx). Source shape only (the canvas itself is read by qa/e2e/chart-text-blue-3560.spec.ts). Expected values are the PR's own words:
 *   "the library's text default is replaced in both theme style options by a transparent, borderless text"            -> T1
 *   "the texts that stand on the chart's ground share one groundTextStyle()"                                          -> T2
 *   "the spacing that clears the support and resistance tags is 5 px (half of the 10 px glyph) where it said 6"        -> T3
 *   "Removed: the analysisLevelLine overlay and its flag ... no code ever creates it"                                  -> T4
 *   T1 the default object is transparent, no border, radius 0, and EVERY theme style object of the chart carries it as its overlay text
 *   T2 groundTextStyle() is opaque in the chart's own ground (--bg), no border, radius 0, the box's own paddings; the box labels use it as theirs; four strategy text figures spread it
 *   T3 BOX_HALF_H is half of BOX_GLYPH_H (10): 5; no clearOfSrTags call passes a bare 6 as its offset
 *   T4 nothing in app, components, lib, qa or the tests still names analysisLevelLine as code (a comment is allowed), and its registered flag is gone
 *   M1 planted defects in an in-memory copy of the file: each turns a test above red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('components/KLineProChart.tsx');

/** each check takes the file's text, so a planted copy can be handed to the same check */
const t1 = (s: string): string[] => {
  const bad: string[] = [];
  const m = /const OVERLAY_TEXT_DEFAULT = (\{[^}]*\});/.exec(s);
  if (!m) return ['OVERLAY_TEXT_DEFAULT is not defined'];
  const o = m[1];
  if (!/backgroundColor:\s*'transparent'/.test(o)) bad.push('the default background is not transparent');
  if (!/borderColor:\s*'transparent'/.test(o)) bad.push('the default border colour is not transparent');
  if (!/borderSize:\s*0\b/.test(o)) bad.push('the default border size is not 0');
  if (!/borderRadius:\s*0\b/.test(o)) bad.push('the default radius is not 0');
  const themes = [...s.matchAll(/^const ([A-Z_]+): Record<string, unknown> = \{/gm)].map((x) => x[1]);
  if (themes.length < 2) bad.push(`found only ${themes.length} theme style objects`);
  for (const name of themes) {
    const start = s.indexOf(`const ${name}: Record<string, unknown> = {`);
    const next = s.slice(start + 10).search(/\n(const|let|function|export)\s/);
    const body = s.slice(start, next < 0 ? undefined : start + 10 + next);
    const ov = /\n {2}overlay: \{([\s\S]*?)\n {2}\},/.exec(body);
    if (!ov) { bad.push(`${name}: no overlay block`); continue; }
    if (!/text:\s*OVERLAY_TEXT_DEFAULT/.test(ov[1])) bad.push(`${name}: overlay.text is not the default`);
  }
  return bad;
};

const t2 = (s: string): string[] => {
  const bad: string[] = [];
  const m = /function groundTextStyle\(\) \{\s*return (\{[^}]*\});/.exec(s);
  if (!m) return ['groundTextStyle() is not defined'];
  const o = m[1];
  if (!/backgroundColor:\s*resolveCssColor\('var\(--bg\)'\)/.test(o)) bad.push('groundTextStyle is not opaque in the chart ground (--bg)');
  if (!/borderSize:\s*0\b/.test(o)) bad.push('groundTextStyle has a border');
  if (!/borderRadius:\s*0\b/.test(o)) bad.push('groundTextStyle has a radius');
  if (!/paddingTop:\s*BOX_TEXT_PAD\b.*paddingBottom:\s*BOX_TEXT_PAD\b.*paddingLeft:\s*BOX_TEXT_PAD_X\b.*paddingRight:\s*BOX_TEXT_PAD_X\b/.test(o)) bad.push("groundTextStyle's paddings are not the box's own");
  if (!/const boxText = groundTextStyle\(\);/.test(s)) bad.push('the box labels do not use groundTextStyle()');
  const spread = s.split('\n').filter((l) => !/^\s*(\*|\/\*|\/\/)/.test(l)).join('\n').match(/styles: \{ \.\.\.groundTextStyle\(\),/g)?.length ?? 0;   // code lines only: a doc comment shows the same words as an example
  if (spread !== 4) bad.push(`only ${spread} strategy text figures spread groundTextStyle(), expected the zone label (3 places) and the read band label: 4`);
  return bad;
};

/** the second argument of every clearOfSrTags( call, read with a bracket counter (the first argument holds commas and brackets of its own) */
const offsets = (s: string): string[] => {
  const out: string[] = [];
  for (const m of s.matchAll(/clearOfSrTags\(/g)) {
    let i = (m.index ?? 0) + m[0].length, depth = 0, arg = 0, cur = '';
    for (; i < s.length; i++) {
      const ch = s[i];
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') { if (depth === 0) break; depth--; }
      else if (ch === ',' && depth === 0) { if (arg === 1) break; arg++; cur = ''; continue; }
      if (arg === 1) cur += ch;
    }
    if (arg === 1) out.push(cur.trim());
  }
  return out;
};
const t3 = (s: string, lib: string): string[] => {
  const bad: string[] = [];
  if (!/const BOX_HALF_H = BOX_GLYPH_H \/ 2;/.test(s)) bad.push('BOX_HALF_H is not BOX_GLYPH_H / 2');
  if (!/export const BOX_GLYPH_H = 10;/.test(lib)) bad.push('BOX_GLYPH_H is not 10, so the half is not 5');
  const offs = offsets(s).filter((x) => /(^|[^A-Za-z0-9_.])-?6\b/.test(x));
  if (offs.length) bad.push(`a clearOfSrTags call still passes a bare 6: ${offs.join(' | ')}`);
  if (offsets(s).length < 8) bad.push(`read only ${offsets(s).length} clearOfSrTags calls: the reader lost them`);
  return bad;
};

const walk = (dir: string, out: string[] = []): string[] => {
  for (const f of readdirSync(new URL(`../${dir}`, import.meta.url))) {
    if (f === 'node_modules' || f.startsWith('.')) continue;
    const rel = `${dir}/${f}`; const st = statSync(new URL(`../${rel}`, import.meta.url));
    if (st.isDirectory()) walk(rel, out); else if (/\.(tsx?|mts|mjs)$/.test(f)) out.push(rel);
  }
  return out;
};
const t4 = (files: Array<[string, string]>): string[] => {
  const bad: string[] = [];
  for (const [p, text] of files) {
    if (p.endsWith('chartTextDefault3560.test.mts')) continue;   // this file names it in its own words
    text.split('\n').forEach((line, i) => {
      if (!line.includes('analysisLevelLine')) return;
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '').trim();
      const inBlockComment = /^\s*(\*|\/\*)/.test(line);
      if (code.includes('analysisLevelLine') && !inBlockComment) bad.push(`${p}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  return bad;
};
const allFiles = (): Array<[string, string]> => ['app', 'components', 'lib', 'qa', '__tests__'].flatMap((d) => walk(d)).map((p) => [p, read(p)] as [string, string]);

test('T1. the library text default is transparent and borderless in every theme', () => { assert.deepEqual(t1(SRC), []); });
test('T2. groundTextStyle() is one style, used by the box labels and the strategy text figures', () => { assert.deepEqual(t2(SRC), []); });
test('T3. the clearance from the S/R tags is half the 10 px glyph, 5, not 6', () => { assert.deepEqual(t3(SRC, read('lib/boxLabelPlacement.ts')), []); });
test('T4. analysisLevelLine is gone', () => { const files = allFiles(); assert.ok(files.length > 300, `read only ${files.length} files`); assert.deepEqual(t4(files), []); });

test('M1. planted defects: each turns its check red; the unplanted file passes the same checks', () => {
  const lib = read('lib/boxLabelPlacement.ts');
  const plant = (name: string, from: string | RegExp, to: string) => { const out = SRC.replace(from, () => to); assert.notEqual(out, SRC, `the plant did not apply: ${name}`); return out; };
  const red = (name: string, bad: string[]) => assert.ok(bad.length > 0, `NOT caught: ${name}`);
  assert.deepEqual([...t1(SRC), ...t2(SRC), ...t3(SRC, lib)], [], 'the unplanted file must pass');
  red('the LIGHT theme loses the default', t1(plant('light', /(const LIGHT[\s\S]*?overlay: \{\n {4}line: \{ color: '#5b21b6', size: 1 \},\n) {4}text: OVERLAY_TEXT_DEFAULT,\n/, '$1')));
  red('the dark theme loses the default', t1(plant('dark', "    line: { color: '#d9a626', size: 1 },\n    text: OVERLAY_TEXT_DEFAULT,\n", "    line: { color: '#d9a626', size: 1 },\n")));
  red('the default is blue again', t1(plant('blue', "backgroundColor: 'transparent', borderColor", "backgroundColor: '#1677ff', borderColor")));
  red('the default keeps a border', t1(plant('border', "borderSize: 0, borderRadius: 0 };", "borderSize: 1, borderRadius: 0 };")));
  red('groundTextStyle is transparent', t2(plant('ground', "backgroundColor: resolveCssColor('var(--bg)'), borderSize: 0", "backgroundColor: 'transparent', borderSize: 0")));
  red('groundTextStyle has a radius', t2(plant('radius', "borderSize: 0, borderRadius: 0, paddingTop: BOX_TEXT_PAD", "borderSize: 0, borderRadius: 3, paddingTop: BOX_TEXT_PAD")));
  red('the box labels have their own copy', t2(plant('box', 'const boxText = groundTextStyle();', "const boxText = { backgroundColor: resolveCssColor('var(--bg)') };")));
  red('a strategy zone label forgets the ground style', t2(plant('zone', "styles: { ...groundTextStyle(), color: amber,", "styles: { color: amber,").replace("styles: { ...groundTextStyle(), color: inkZ,", "styles: { color: inkZ,").replace("styles: { ...groundTextStyle(), color: ink, size: 10, weight: '700' } }] : []", "styles: { color: ink, size: 10, weight: '700' } }] : []")));
  red('one offset is 6 again', t3(plant('six', "clearOfSrTags(labelBase, -BOX_HALF_H,", 'clearOfSrTags(labelBase, -6,'), lib));
  red('BOX_HALF_H is 6', t3(plant('half', 'const BOX_HALF_H = BOX_GLYPH_H / 2;', 'const BOX_HALF_H = 6;'), lib));
  red('the glyph is 12', t3(SRC, lib.replace('export const BOX_GLYPH_H = 10;', 'export const BOX_GLYPH_H = 12;')));
  const files = allFiles();
  const i = files.findIndex(([p]) => p === 'components/KLineProChart.tsx'); assert.ok(i >= 0);
  red('the overlay registration comes back', t4(files.map(([p, t], k) => (k === i ? [p, t + "\nlet analysisLevelLineRegistered = false;\n"] : [p, t]) as [string, string])));
  red('a code use in a test file', t4([...files, ['__tests__/x.test.mts', "const n = 'analysisLevelLine';\n"]]));
  assert.deepEqual(t4([...files, ['__tests__/x.test.mts', "// analysisLevelLine was removed\n/* analysisLevelLine too */\n * analysisLevelLine in a doc comment\n"]]), [], 'comments must be allowed');
});
