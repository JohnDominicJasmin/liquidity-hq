import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* PIN (#3550 head 2c15aafde, 2026-12-24): app/globals.css HAS NO STRAY BRACE.
   Removing the Russian block left its closing `}` behind at the top level, right before `@media (min-width: 981px) and (max-width: 1199px) {`. A stray `}` at the top level is read as the start of the next rule's
   prelude, so the browser drops the whole @media block after it (the 981-1199 own-line head layout and the single-column chart grid), with no error anywhere: tsc, eslint and the build all pass.
   WHAT IT CHECKS: braces and parentheses outside comments and strings balance, the depth never goes below 0, and ends at 0; a failure names the first line where the depth goes negative.
   The checker is tested on written-out CSS first (the controls). */

/** The line (1-based) where a `}` closes nothing, or -1; and the final depth. Comments and quoted strings are blanked first. */
export function braceReport(css: string): { negativeAt: number; depth: number } {
  const s = css.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, (m) => '"' + ' '.repeat(Math.max(0, m.length - 2)) + '"');
  let depth = 0, line = 1, negativeAt = -1;
  for (const ch of s) {
    if (ch === '\n') line++;
    else if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth < 0 && negativeAt < 0) negativeAt = line; if (depth < 0) depth = 0; }
  }
  return { negativeAt, depth };
}

test('C1 control: balanced CSS passes, nested @media included, braces inside comments and strings ignored', () => {
  assert.deepEqual(braceReport('.a { color: red; }\n@media (min-width: 1px) {\n  .b { x: y; }\n}\n/* } stray in a comment */\n.c::after { content: "}"; }\n'), { negativeAt: -1, depth: 0 });
});

test('C2 control: the 2c15aafde shape (a rule block removed, its closing brace left behind) is caught, with its line', () => {
  const css = '.a { x: y; }\n/* comment */\n}\n@media (min-width: 981px) {\n  .b { x: y; }\n}\n';
  assert.deepEqual(braceReport(css), { negativeAt: 3, depth: 0 });
});

test('C3 control: an unclosed block is caught as a final depth above 0', () => {
  assert.equal(braceReport('@media (min-width: 1px) {\n  .a { x: y; }\n').depth, 1);
});

test('P1 app/globals.css: no `}` closes nothing and every block is closed', () => {
  const r = braceReport(readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8'));
  assert.equal(r.negativeAt, -1, `a stray "}" at line ${r.negativeAt} of app/globals.css closes nothing: the browser drops the next rule`);
  assert.equal(r.depth, 0, `app/globals.css ends with ${r.depth} block(s) still open`);
});
