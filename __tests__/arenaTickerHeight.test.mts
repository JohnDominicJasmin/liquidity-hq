import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* PIN (#3550, PM 2026-12-24): THE ARENA MAKES ROOM FOR THE NEWS BAR ONLY WHILE IT SHOWS.
   The fault on the 24 Dec release: the bar (position: fixed, then 22 px and 24 px on phones; 25 px since #3527) lay over the top of the Arena at every width, because the Arena rules gave the page 8 / 10 px of top room where the base page gives 32.
   The fix (Dev): --ticker-h is 0 while no bar is on screen and the bar's height under body.ticker-on; the Arena's two top paddings, its sticky head's top and its chart height add it.
   WHAT THIS PINS (source): the variable is declared at 0 and set under body.ticker-on to the bar's own height (--ticker-bar-h, which equals the .news-ticker height at every width the bar is drawn); the two Arena top paddings,
   the sticky .arena-head's top and the chart's height all use var(--ticker-h); the class is toggled by a LAYOUT effect (room is made before the frame that draws the bar, not a frame after it).
   WHAT IT CANNOT PROVE: that nothing is under the bar in a browser. That is qa/e2e/arena-news-bar.spec.ts (nine widths, dark and light, sticky head, closed bar, bar arriving late), which makes the bar show.
   The checker is tested on written-out CSS first, so a green on the real file means it can see the fault. */

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const ticker = readFileSync(new URL('../components/NewsTicker.tsx', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

type Rule = { selector: string; body: string; line: number; media: string };

/** Leaf rules with comments blanked (line numbers stay true) and the nearest enclosing @media text. */
function rules(text: string): Rule[] {
  const blanked = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const out: Rule[] = [];
  const stack: Array<{ head: string; end: number }> = [];
  const re = /([^{}]+)\{|\}/g;
  let depthHeads: string[] = [];
  let m: RegExpExecArray | null;
  let pendingLeaf: { selector: string; start: number; line: number } | null = null;
  while ((m = re.exec(blanked))) {
    if (m[0] === '}') {
      if (pendingLeaf) { out.push({ selector: pendingLeaf.selector, body: blanked.slice(pendingLeaf.start, m.index), line: pendingLeaf.line, media: depthHeads.filter((h) => h.startsWith('@media')).slice(-1)[0] ?? '' }); pendingLeaf = null; }
      depthHeads.pop();
      continue;
    }
    const head = m[1].trim();
    const lead = m[1].length - m[1].trimStart().length;
    pendingLeaf = head.startsWith('@') ? null : { selector: head, start: m.index + m[0].length, line: blanked.slice(0, m.index + lead).split('\n').length };
    depthHeads.push(head);
  }
  void stack;
  return out;
}

const decl = (r: Rule, prop: string): string | null => { const m = r.body.match(new RegExp('(?:^|[;\\s])' + prop.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;]+)')); return m ? m[1].trim() : null; };
const subject = (sel: string): string => sel.replace(/:has\((?:[^()]|\([^()]*\))*\)/g, '').trim().split(/[\s>+~]+/).filter(Boolean).pop() ?? '';

/** The Arena rules that must leave room for the bar: [what, finder]. */
function arenaRules(text: string) {
  const all = rules(text);
  return {
    paddings: all.filter((r) => r.selector.split(',').some((one) => subject(one).includes('.app-content') && /arena/i.test(one) && /:has\(/.test(one)) && decl(r, 'padding-top') !== null),
    head: all.filter((r) => r.selector.split(',').some((one) => subject(one) === '.arena-head') && decl(r, 'position') === 'sticky'),
    canvas: all.filter((r) => /\.arena-ws\s+\.klc-canvas/.test(r.selector) && /clamp\(/.test(decl(r, 'height') ?? '')),
    rootVar: all.filter((r) => /(^|,)\s*:root\s*$|^:root\b|^html\b/.test(r.selector) && /--ticker-h\s*:/.test(r.body)),
    onVar: all.filter((r) => /body\.ticker-on\b/.test(r.selector) && /--ticker-h\s*:/.test(r.body)),
  };
}

const BROKEN = `
:root { --ticker-bar-h: 22px; }
@media (min-width: 981px) {
  .app-content:has(.arena-ws) { padding-top: calc(var(--appbar-h) + 8px); }
  .arena-head { position: sticky; top: calc(var(--appbar-h)); }
  .arena-ws .klc-canvas { height: clamp(260px, calc(100vh - 620px), 520px); }
}
.app-content:has(.arena-term-wrap) { padding-top: calc(var(--appbar-h) + 10px); }
`;
const FIXED = `
:root { --ticker-bar-h: 22px; --ticker-h: 0px; }
body.ticker-on { --ticker-h: var(--ticker-bar-h); }
@media (min-width: 981px) {
  .app-content:has(.arena-ws) { padding-top: calc(var(--appbar-h) + var(--ticker-h) + 8px); }
  .arena-head { position: sticky; top: calc(var(--appbar-h) + var(--ticker-h)); }
  .arena-ws .klc-canvas { height: clamp(260px, calc(100vh - 620px - var(--ticker-h)), 520px); }
}
.app-content:has(.arena-term-wrap) { padding-top: calc(var(--appbar-h) + var(--ticker-h) + 10px); }
/* old: .app-content:has(.arena-ws) { padding-top: 8px; } */
`;

const missing = (text: string): string[] => {
  const a = arenaRules(text);
  const bad: string[] = [];
  if (!a.paddings.length) bad.push('no Arena top padding rule found');
  for (const r of a.paddings) if (!/var\(--ticker-h\)/.test(decl(r, 'padding-top')!)) bad.push(`line ${r.line}: ${r.selector} padding-top does not add --ticker-h`);
  if (!a.head.length) bad.push('no sticky .arena-head rule found');
  for (const r of a.head) if (!/var\(--ticker-h\)/.test(decl(r, 'top') ?? '')) bad.push(`line ${r.line}: .arena-head top does not add --ticker-h`);
  if (!a.canvas.length) bad.push('no .arena-ws .klc-canvas height rule found');
  for (const r of a.canvas) if (!/var\(--ticker-h\)/.test(decl(r, 'height')!)) bad.push(`line ${r.line}: the chart height does not subtract --ticker-h`);
  return bad;
};

test('C1 control: the checker flags all four Arena rules in written-out CSS that ignores the bar (paddings x2, head, chart)', () => {
  assert.equal(missing(BROKEN).length, 4, missing(BROKEN).join(' | '));
});

test('C2 control: the checker passes the fixed shape, a comment quoting the old rule included', () => {
  assert.deepEqual(missing(FIXED), []);
  assert.equal(arenaRules(FIXED).onVar.length, 1);
});

test('C3 control: the parser reads the real file (rules found, the line number is the rule\'s line)', () => {
  const all = rules(css);
  assert.ok(all.length > 3000, `only ${all.length} rules read`);
  const base = all.find((r) => r.selector === '.news-ticker' && /position:\s*fixed/.test(r.body));
  assert.ok(base, 'the base .news-ticker rule was not found');
  assert.ok(css.split('\n')[base.line - 1].includes('.news-ticker'), `line ${base.line} is not the .news-ticker line`);
});

test('P1 --ticker-h is 0 at the root and set to the bar height under body.ticker-on', () => {
  const a = arenaRules(css);
  assert.ok(/--ticker-h\s*:\s*0(px)?\s*;/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), '--ticker-h is not declared as 0 anywhere');
  assert.equal(a.onVar.length, 1, 'body.ticker-on must set --ticker-h exactly once');
  assert.match(decl(a.onVar[0], '--ticker-h')!, /var\(--ticker-bar-h\)|^\d+px$/, 'body.ticker-on does not set --ticker-h to the bar height');
});

test('P2 --ticker-bar-h is the news bar\'s own height at every width the bar is drawn (the number is not pinned here: 25 px since #3527, 22 px and 24 px before)', () => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bar = rules(css).filter((r) => r.selector === '.news-ticker' && decl(r, 'height') !== null).map((r) => ({ h: decl(r, 'height')!, media: r.media }));
  assert.ok(bar.length >= 1, 'no .news-ticker height rule found');
  const vars = [...clean.matchAll(/--ticker-bar-h\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.ok(vars.length >= 1, '--ticker-bar-h is not declared');
  for (const b of bar) assert.ok(/^\d+px$|var\(--ticker-bar-h\)/.test(b.h), `the bar's height "${b.h}" (${b.media || 'base'}) is neither a px value nor --ticker-bar-h`);
  /* a px bar height must be one of the declared --ticker-bar-h values: the room made and the bar drawn are the same number */
  for (const b of bar.filter((x) => /^\d+px$/.test(x.h))) assert.ok(vars.includes(b.h), `the bar is ${b.h} high (${b.media || 'base'}) but --ticker-bar-h is ${vars.join(' / ')}: the room made would not match the bar`);
});

test('P3 the Arena\'s two top paddings, the sticky head\'s top and the chart height all use --ticker-h', () => {
  assert.deepEqual(missing(css), []);
});

test('P4 the class is toggled by a layout effect, so the room is made before the frame that draws the bar', () => {
  assert.match(ticker, /import \{[^}]*\buseLayoutEffect\b[^}]*\} from 'react'/, 'NewsTicker does not import useLayoutEffect');
  const m = ticker.match(/useLayoutEffect\(\(\) => \{[\s\S]*?classList\.toggle\('ticker-on', visible\)[\s\S]*?\}, \[visible\]\);/);
  assert.ok(m, "the 'ticker-on' class is not toggled inside a useLayoutEffect on [visible]");
  assert.match(m[0], /classList\.remove\('ticker-on'\)/, 'the cleanup does not remove the class');
});
