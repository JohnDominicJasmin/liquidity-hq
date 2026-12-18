/* #3342 (owner picture page, "this text is too long"): the alert note box was ONE line, so a long note hid its start. It is now a wrapping, growing text box (components/GrowNote.tsx).
 *   G1  GrowNote is a <textarea> (not an <input>), one row to start, with the wrap-and-grow class, capped at four lines, shows "Done" on a phone keyboard (enterKeyHint), and takes maxLength and aria-describedby from its caller
 *   G2  the ADD (#pa-note) and EDIT (#pa-edit-note) fields both render GrowNote with maxLength = TEXT_LIMITS.alertLabel, no <input> still carries either id, and each keeps its "N left" line
 *   G3  Enter does nothing: the keydown handler (taken from the source and RUN) prevents Enter, any modifier, and leaves other keys alone
 *   G4  a pasted line break becomes a space: the onChange replace (taken from the source and RUN) maps CR, LF, CRLF and runs of them to one space
 *   G5  the limit is still 200 characters (lib/ownRowLimits.ts) and the CSS keeps the box from being dragged (resize: none) with a one-line minimum height
 *   G6  the checker itself: each planted defect is caught
 * WHAT IT CANNOT PROVE: how the box looks or that it grows to four lines and scrolls. That is the local-database shots on the PR (390 and 1280, dark and light). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const MAX_LINES_WANTED = 4;

/** Everything wrong with GrowNote.tsx, as plain sentences (empty = fine). */
export function growProblems(src: string): string[] {
  const out: string[] = [];
  if (!/<textarea\b/.test(src)) out.push('GrowNote does not render a <textarea>');
  if (/<input\b/.test(src)) out.push('GrowNote renders an <input>');
  if (!/\brows=\{1\}/.test(src)) out.push('GrowNote does not start at one row');
  if (!/className="ax-ctl ax-grow"/.test(src)) out.push('GrowNote lost the ax-ctl ax-grow class');
  if (!/enterKeyHint="done"/.test(src)) out.push('GrowNote lost enterKeyHint="done" (the phone keyboard shows a return key that does nothing)');
  if (!/\bmaxLength=\{maxLength\}/.test(src)) out.push('GrowNote does not pass maxLength to the textarea');
  if (!/aria-describedby=\{describedBy\}/.test(src)) out.push('GrowNote does not pass aria-describedby to the textarea');
  const m = src.match(/const MAX_LINES = (\d+);/);
  if (!m || Number(m[1]) !== MAX_LINES_WANTED) out.push(`GrowNote grows to ${m ? m[1] : '?'} lines, wanted ${MAX_LINES_WANTED}`);
  if (!/overflowY = [^;]*'auto'/.test(src)) out.push('GrowNote never turns scrolling on past its maximum height');
  return out;
}

/** What is wrong with how the alerts page uses it (the ADD and EDIT notes). */
export function pageProblems(src: string, limit: number): string[] {
  const out: string[] = [];
  for (const [id, left] of [['pa-note', 'pa-note-left'], ['pa-edit-note', 'pa-edit-note-left']] as const) {
    if (new RegExp(`<input[^>]*\\bid="${id}"`).test(src)) out.push(`#${id} is still an <input>`);
    const tag = src.match(new RegExp(`<GrowNote id="${id}"[^\\n]*?/>`));
    if (!tag) { out.push(`#${id} does not render GrowNote`); continue; }
    if (!/maxLength=\{TEXT_LIMITS\.alertLabel\}/.test(tag[0])) out.push(`#${id} GrowNote is not limited by TEXT_LIMITS.alertLabel`);
    if (!new RegExp(`describedBy="${left}"`).test(tag[0])) out.push(`#${id} GrowNote lost describedBy="${left}"`);
    if (!new RegExp(`<CharsLeft id="${left}"[^\\n]*max=\\{TEXT_LIMITS\\.alertLabel\\}`).test(src)) out.push(`#${id} lost its "N left" line (${left})`);
  }
  if (limit !== 200) out.push(`TEXT_LIMITS.alertLabel is ${limit}, the picture was approved at 200`);
  return out;
}

/** The Enter handler from the source, as a function. */
function keydownOf(src: string): (e: { key: string; shiftKey?: boolean; ctrlKey?: boolean; preventDefault: () => void }) => void {
  const m = src.match(/onKeyDown=\{\(e[^)]*\) => (\{[^\n]*\})\}/);
  assert.ok(m, 'onKeyDown handler not found in GrowNote');
  return new Function('e', m[1].slice(1, -1)) as never;
}
/** The line-break clean-up from the source, as a function. */
function cleanOf(src: string): (s: string) => string {
  const m = src.match(/onValue\(e\.target\.value\.replace\((\/[^\n]*?\/[a-z]*), ('[^']*')\)\)/);
  assert.ok(m, 'onChange clean-up not found in GrowNote');
  return new Function('v', `return v.replace(${m[1]}, ${m[2]});`) as never;
}
function enterPrevented(src: string, key: string, mods: { shiftKey?: boolean; ctrlKey?: boolean } = {}): boolean {
  let prevented = false;
  keydownOf(src)({ key, ...mods, preventDefault: () => { prevented = true; } });
  return prevented;
}

const GROW = read('components/GrowNote.tsx');
const PAGE = read('app/(main)/alerts/page.tsx');
const LIMITS = read('lib/ownRowLimits.ts');
const CSS = read('app/globals.css');
const limitOf = (s: string): number => Number((s.match(/alertLabel:\s*(\d+)/) ?? [])[1]);

test('G1 GrowNote is a one-row textarea that grows to four lines', () => {
  assert.deepEqual(growProblems(GROW), []);
});

test('G2 ADD and EDIT notes both use GrowNote, limited to 200, each with its N-left line', () => {
  assert.deepEqual(pageProblems(PAGE, limitOf(LIMITS)), []);
});

test('G3 Enter is swallowed, other keys are not', () => {
  assert.equal(enterPrevented(GROW, 'Enter'), true, 'Enter was not prevented');
  assert.equal(enterPrevented(GROW, 'Enter', { shiftKey: true }), true, 'Shift+Enter was not prevented');
  assert.equal(enterPrevented(GROW, 'Enter', { ctrlKey: true }), true, 'Ctrl+Enter was not prevented');
  for (const k of ['a', ' ', 'Tab', 'Backspace', 'ArrowDown']) assert.equal(enterPrevented(GROW, k), false, `${k} was prevented`);
});

test('G4 a pasted line break becomes a space', () => {
  const clean = cleanOf(GROW);
  assert.equal(clean('one\ntwo'), 'one two');
  assert.equal(clean('one\r\ntwo'), 'one two');
  assert.equal(clean('one\rtwo'), 'one two');
  assert.equal(clean('one\n\n\r\ntwo'), 'one two');
  assert.equal(clean('plain text, no breaks'), 'plain text, no breaks');
  assert.equal(clean(''), '');
});

test('G5 the limit is 200 and the CSS keeps the box one line tall at rest and not draggable', () => {
  assert.equal(limitOf(LIMITS), 200);
  const rule = CSS.match(/\.ax-ctl\.ax-grow \{([^}]*)\}/);
  assert.ok(rule, '.ax-ctl.ax-grow rule not found');
  assert.match(rule[1], /resize:\s*none/);
  assert.match(rule[1], /min-height:\s*\d+px/);
  assert.match(rule[1], /display:\s*block/);
});

test('G6 the checker fails on each planted defect', () => {
  const must = (src: string, from: string, to: string, what: string, caught: (s: string) => boolean) => {
    const bad = src.replace(from, () => to);
    assert.notEqual(bad, src, `mutation did not change the source: ${what}`);
    assert.ok(caught(bad), `not caught: ${what}`);
  };
  // GrowNote itself
  must(GROW, '<textarea', '<input', 'textarea turned back into an input', (s) => growProblems(s).some((m) => /textarea|<input/.test(m)));
  must(GROW, 'const MAX_LINES = 4;', 'const MAX_LINES = 1;', 'one line cap', (s) => growProblems(s).some((m) => /grows to 1 lines/.test(m)));
  must(GROW, 'enterKeyHint="done"', '', 'phone keyboard hint dropped', (s) => growProblems(s).some((m) => /enterKeyHint/.test(m)));
  must(GROW, 'maxLength={maxLength}', '', 'maxLength not passed', (s) => growProblems(s).some((m) => /maxLength/.test(m)));
  must(GROW, 'aria-describedby={describedBy}', '', 'describedby not passed', (s) => growProblems(s).some((m) => /describedby/.test(m)));
  must(GROW, "'auto' : 'hidden'", "'hidden' : 'hidden'", 'never scrolls', (s) => growProblems(s).some((m) => /scrolling/.test(m)));
  must(GROW, "if (e.key === 'Enter') e.preventDefault();", '', 'Enter no longer swallowed', (s) => !enterPrevented(s, 'Enter'));
  must(GROW, "if (e.key === 'Enter') e.preventDefault();", 'e.preventDefault();', 'every key swallowed', (s) => enterPrevented(s, 'a'));
  must(GROW, "/[\\r\\n]+/g, ' '", "/\\n/g, ' '", 'a bare CR is no longer cleaned', (s) => cleanOf(s)('a\rb') !== 'a b');
  must(GROW, "/[\\r\\n]+/g, ' '", "/[\\r\\n]/g, ' '", 'a run of breaks gives several spaces', (s) => cleanOf(s)('a\r\nb') !== 'a b');
  must(GROW, "/[\\r\\n]+/g, ' '", "/[\\r\\n]+/g, ''", 'a break is dropped, not turned into a space', (s) => cleanOf(s)('a\nb') !== 'a b');
  // the page
  must(PAGE, '<GrowNote id="pa-note"', '<input id="pa-note"', 'ADD note back to an input', (s) => pageProblems(s, 200).some((m) => /#pa-note/.test(m)));
  must(PAGE, '<GrowNote id="pa-edit-note"', '<input id="pa-edit-note"', 'EDIT note back to an input', (s) => pageProblems(s, 200).some((m) => /#pa-edit-note/.test(m)));
  must(PAGE, '<GrowNote id="pa-edit-note" maxLength={TEXT_LIMITS.alertLabel}', '<GrowNote id="pa-edit-note" maxLength={300}', 'EDIT limit changed', (s) => pageProblems(s, 200).some((m) => /TEXT_LIMITS/.test(m)));
  must(PAGE, 'describedBy="pa-note-left"', '', 'ADD note not described by its counter', (s) => pageProblems(s, 200).some((m) => /describedBy="pa-note-left"/.test(m)));
  must(PAGE, '<CharsLeft id="pa-edit-note-left"', '<CharsLeft id="other"', 'EDIT counter lost', (s) => pageProblems(s, 200).some((m) => /"N left"/.test(m)));
  assert.ok(pageProblems(PAGE, 150).some((m) => /approved at 200/.test(m)), 'a changed limit was not caught');
});
