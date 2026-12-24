import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* PIN (#3546 L4 flake at 981 px; PM 2026-12-24, option B): THE PAGE SHELL IS NOT RESIZED BY A CLASS THAT ARRIVES LATE.
   The fault: <main class="app-content"> is 700 px wide until the streamed Arena body brings `.arena-ws`, then `.app-content:has(.arena-ws) { max-width: none }` makes it the full width: a 140 px
   sideways jump at 981 px = layout shift 0.143 (limit 0.1). Four more rules do the same to the feed status line and chip (`body:has(.arena-ws) .feed-status-region`, ...). The fix keys them on
   something that is in the page from the first byte (Dev: a marker in the server-rendered /arena layout), so the shell is already its final size when the first paint happens.
   WHAT THIS PINS (source, app/globals.css): no rule whose SUBJECT is a shell element (.app-content, .app-bar-inner, .feed-status-region, .feed-status-chip) is gated on `:has(.arena-ws)` or
   `:has(.arena-term-wrap)`, and the wide column still exists (a rule that gives .app-content `max-width: none` and is gated on neither late class), so the fix cannot be "delete the wide layout".
   The two rules on `[data-arena-part="how-to-read"]` and the checklist rules on `.arena-ws-rail` change something INSIDE or ON TOP of the page, not the shell's size: not pinned here.
   WHAT IT CANNOT PROVE: that nothing moves in a browser. That is qa/e2e/arena-main-stable.spec.ts (main's left and width, every frame, 981 / 1440 / 1920) and arena-981-cls-target.spec.ts (the median).
   The checker is tested on written-out CSS first (the controls), so a green on the real file means the checker can see the fault, not that it looks at nothing. */

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

const SHELL = ['.app-content', '.app-bar-inner', '.feed-status-region', '.feed-status-chip'];
const LATE = /\.(?:arena-ws|arena-term-wrap)(?![\w-])/;

type Rule = { selector: string; body: string; line: number };

/** Every leaf rule (`selector { declarations }`), comments blanked out (kept as spaces/newlines so line numbers stay true), at-rule headers skipped. */
function rules(text: string): Rule[] {
  const blanked = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const out: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(blanked))) {
    const selector = m[1].trim();
    if (selector.startsWith('@')) continue;
    const lead = m[1].length - m[1].trimStart().length;
    out.push({ selector, body: m[2], line: blanked.slice(0, m.index + lead).split('\n').length });
  }
  return out;
}

/** Split a selector list on commas that are not inside parentheses. */
function splitList(sel: string): string[] {
  const parts: string[] = []; let depth = 0; let cur = '';
  for (const ch of sel) {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/** Remove every `:has(...)` group (balanced), returning the selector without them and the text inside them. */
function stripHas(sel: string): { bare: string; inside: string[] } {
  let bare = ''; const inside: string[] = [];
  for (let i = 0; i < sel.length; i++) {
    if (sel.startsWith(':has(', i)) {
      let depth = 0; let j = i + 4;
      for (; j < sel.length; j++) { if (sel[j] === '(') depth++; else if (sel[j] === ')') { depth--; if (depth === 0) break; } }
      inside.push(sel.slice(i + 5, j)); i = j; continue;
    }
    bare += sel[i];
  }
  return { bare, inside };
}

/** The rules that resize or reposition the shell once a late class arrives: a shell subject, gated on a late class inside :has(). */
function lateShellRules(text: string): Rule[] {
  const bad: Rule[] = [];
  for (const r of rules(text)) {
    for (const one of splitList(r.selector)) {
      const { bare, inside } = stripHas(one);
      if (!inside.some((t) => LATE.test(t))) continue;
      const subject = bare.trim().split(/[\s>+~]+/).filter(Boolean).pop() ?? '';
      if (SHELL.some((c) => subject.includes(c))) { bad.push({ ...r, selector: one }); break; }
    }
  }
  return bad;
}

/** A rule that gives the ARENA's main column its wide layout (`max-width: none`): its selector names the Arena (a marker, not a late class), so it holds at first paint. The Dashboard's own wide rule does not count. */
function wideRulesAtFirstPaint(text: string): Rule[] {
  return rules(text).filter((r) => /(^|[;\s])max-width\s*:\s*none\b/.test(r.body) && splitList(r.selector).some((one) => {
    const { bare, inside } = stripHas(one);
    const subject = bare.trim().split(/[\s>+~]+/).filter(Boolean).pop() ?? '';
    return subject.includes('.app-content') && /arena/i.test(one) && !inside.some((t) => LATE.test(t)) && !LATE.test(bare);
  }));
}

/* ---- the controls: the checker on CSS written out here ---- */
const BROKEN = `
@media (min-width: 1100px) {
  .app-content:has(.arena-ws) { max-width: none; }
  body:has(.arena-ws) .feed-status-region { min-height: 0; }
}
body:has(.arena-term-wrap) .feed-status-region { min-height: 34px; }
`;
const FIXED = `
@media (min-width: 1100px) {
  .app-content:has(.arena-route) { max-width: none; }
  body:has(.arena-route) .feed-status-region { min-height: 0; }
}
body:has(.arena-route) .feed-status-region { min-height: 34px; }
body:has(.arena-term-wrap:not([data-ptab="history"])) [data-arena-part="how-to-read"] { display: none; }
body:has(.arena-ws-rail) .ob-checklist.ob-checklist-mini { right: auto; }
/* old: .app-content:has(.arena-ws) { max-width: none; } */
`;

test('C1 control: the checker flags every shell rule gated on a late class in written-out broken CSS (3 of 3)', () => {
  const bad = lateShellRules(BROKEN);
  assert.deepEqual(bad.map((r) => r.selector), ['.app-content:has(.arena-ws)', 'body:has(.arena-ws) .feed-status-region', 'body:has(.arena-term-wrap) .feed-status-region']);
});

test('C2 control: the checker passes the fixed shape: a marker that is there from the first byte, inside rules, a comment that quotes the old rule, the rail checklist, a how-to-read rule', () => {
  assert.deepEqual(lateShellRules(FIXED), []);
});

test('C3 control: a list selector, a nested :has and a late class named second are still caught; a longer class name (.arena-ws-rail) is not mistaken for .arena-ws', () => {
  assert.equal(lateShellRules('.x, .app-content:has(.a, .arena-ws) { max-width: none; }').length, 1);
  assert.equal(lateShellRules('body:has(.arena-ws) .feed-status-chip { left: 50%; }').length, 1);
  assert.equal(lateShellRules('.app-content:has(.arena-ws-rail) { max-width: none; }').length, 0);
  assert.equal(lateShellRules('.app-content:has(.arena-term-wrapper) { max-width: none; }').length, 0);
});

test('C4 control: the wide-column finder sees a first-paint wide rule in the fixed CSS and none in the broken CSS', () => {
  assert.equal(wideRulesAtFirstPaint(FIXED).length, 1);
  assert.equal(wideRulesAtFirstPaint(BROKEN).length, 0);
  assert.equal(wideRulesAtFirstPaint('.app-content { max-width: 700px; }').length, 0);
  assert.equal(wideRulesAtFirstPaint('.app-content:has(.dashboard-grid) { max-width: none; }').length, 0, 'the Dashboard wide rule must not satisfy the Arena pin');
});

test('C5 control: the parser reads the real file (rules found, line numbers true)', () => {
  const all = rules(css);
  assert.ok(all.length > 3000, `only ${all.length} rules read from app/globals.css`);
  const first = all.find((r) => r.selector.startsWith('.app-content') && /max-width\s*:\s*700px/.test(r.body));
  assert.ok(first, 'the base .app-content rule (max-width 700px) was not found');
  assert.ok(css.split('\n')[first.line - 1].includes('.app-content'), `line ${first.line} is not the .app-content line`);
});

/* ---- the pin on the real file ---- */
test('P1 no shell rule in app/globals.css is gated on :has(.arena-ws) or :has(.arena-term-wrap)', () => {
  const bad = lateShellRules(css);
  assert.deepEqual(bad.map((r) => `line ${r.line}: ${r.selector}`), [], 'these rules resize or move the shell when the streamed Arena body arrives (the 0.143 shift of #3546): key them on something in the page from the first byte');
});

test('P2 the wide Arena column still exists: a rule gives .app-content max-width none keyed on an Arena marker, not on a late class', () => {
  const wide = wideRulesAtFirstPaint(css);
  assert.ok(wide.length >= 1, 'no Arena rule gives .app-content `max-width: none` at first paint: the fix must key the wide column on a first-byte marker, not delete it');
});
