/* QA: PR #3439 (owner picture: the floating "Setup 2/4" chip blinks about four times a second). lib/useCoversControl.ts measured the chip with getBoundingClientRect(), which follows the chip's own covering style (scale 0.9): shrunk, its box cleared a control it overlapped by a few px, so the hook said "not covering", the chip grew back, overlapped again, and so on. The fix measures offsetWidth / offsetHeight (the full-size box) around the same centre.
 *   S1 THE BLINK: the REAL hook is compiled and run against a fake page where the chip shrinks to 90% when it is covering and a control overlaps the full-size box by 6 px (the shrunk box by 1 px). Twelve measurement rounds, each fired the way the real page fires them (a class change triggers the MutationObserver): the answer is "covering" and it never changes. CONTROL: the previous measurement, rebuilt from the same source, does flip in the same world (so this world can see the bug).
 *   S2 the rule is unchanged: a control that overlaps hides the chip; a control clear of the full-size box does not; an overlap of 2 px or less (the slack) does not; and the chip comes back (not covering) when the control moves away.
 *   S3 steady at every overlap: for overlaps from -6 px to +30 px the answer after the first round never changes (at most one change in twelve rounds, from the first measurement).
 *   S4 wiring: the hook reads offsetWidth and offsetHeight and builds the box from them; the box width is no longer taken from the bounding rect.
 * WHAT THIS CANNOT PROVE: real layout in a browser; qa/e2e/setup-chip-steady.spec.ts samples the real chip's class every 100 ms on the runner. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const src = readFileSync(new URL('../lib/useCoversControl.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* the previous measurement, rebuilt from the current source: the new block (from `const br =` to the line that builds `r`) is swapped back for the two lines it replaced */
const NEW_BLOCK = /const br = el\.getBoundingClientRect\(\);[\s\S]*?const r = \{[^}]*\};/;
const OLD_BLOCK = 'const r = el.getBoundingClientRect();\n      if (!r.width) { setCovering(false); return; }';

type Box = { left: number; top: number; width: number; height: number };
type Ctl = { box: Box; field?: boolean; content?: boolean };

function compile(source: string) {
  const js = stripTypeScriptTypes(source.replace(/^'use client';\n/, '').replace(/^import .*\n/m, '').replace('export function useCoversControl', 'function useCoversControl')) + '\nreturn useCoversControl;';
  return new Function('useEffect', 'useState', 'window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'clearTimeout', 'MutationObserver', 'getComputedStyle', js);
}

/* a fake page: one chip that shrinks about its centre while it is covering, and some controls */
function world(source: string, chip: Box, controls: Ctl[], scale = 0.9) {
  const cell = { v: false }; const queue: Array<() => void> = []; let moCb: (() => void) | null = null;
  const chipEl = {
    contains: () => false,
    getBoundingClientRect: () => { const s = cell.v ? scale : 1; const w = chip.width * s, h = chip.height * s; const cx = chip.left + chip.width / 2, cy = chip.top + chip.height / 2; return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, width: w, height: h }; },
    get offsetWidth() { return chip.width; }, get offsetHeight() { return chip.height; },
  };
  const els = () => controls.map((c) => ({
    contains: () => false, closest: () => null,
    matches: (sel: string) => (sel === 'input,select,textarea' ? !!c.field : sel.startsWith('p,td') ? !!c.content : false),
    getBoundingClientRect: () => ({ left: c.box.left, right: c.box.left + c.box.width, top: c.box.top, bottom: c.box.top + c.box.height, width: c.box.width, height: c.box.height }),
  }));
  class MO { constructor(cb: () => void) { moCb = cb; } observe() {} disconnect() {} }
  const win = { addEventListener() {}, removeEventListener() {}, setTimeout: (f: () => void) => { queue.push(f); return 1; } };
  const hook = compile(source)(
    (fn: () => unknown) => { fn(); },
    (init: boolean) => { cell.v = init; return [cell.v, (f: boolean | ((p: boolean) => boolean)) => { cell.v = typeof f === 'function' ? f(cell.v) : f; }]; },
    win, { body: {}, querySelectorAll: () => els() },
    (f: () => void) => { queue.push(f); return 1; }, () => {}, () => {}, MO,
    () => ({ visibility: 'visible', display: 'block', pointerEvents: 'auto' }),
  ) as (ref: { current: unknown }, active: boolean) => boolean;
  const flush = () => { for (let i = 0; i < 20 && queue.length; i++) queue.shift()!(); };
  hook({ current: chipEl }, true); flush();
  /* one round = the page's class change fires the observer, the hook measures again */
  const round = (): boolean => { moCb?.(); flush(); return cell.v; };
  return { round, controls, get covering() { return cell.v; } };
}

const CHIP: Box = { left: 500, top: 600, width: 100, height: 36 };   // right edge 600
const rightControl = (ow: number): Ctl => ({ box: { left: 600 - ow, top: 598, width: 40, height: 40 } });   // a small button overlapping the chip's right edge by `ow` px
const bottomControl = (oh: number): Ctl => ({ box: { left: 520, top: 636 - oh, width: 40, height: 40 } });   // the same from below: overlapping the chip's bottom edge by `oh` px
const history = (w: ReturnType<typeof world>, n = 12) => Array.from({ length: n }, () => w.round());
const flips = (h: boolean[]) => h.slice(1).filter((v, i) => v !== h[i]).length;

test('S1. THE BLINK: the chip measures its full-size box, so it stays hidden over a control and does not flip', () => {
  const h = history(world(src, CHIP, [rightControl(6)]));
  assert.deepEqual(h, Array(12).fill(true), `the chip must stay "covering" (6 px overlap on the full-size box): ${h.map(Number).join('')}`);
  /* CONTROL: the world can see the bug */
  assert.ok(NEW_BLOCK.test(src), 'CONTROL: the new measurement block was not found in the hook, so the old one cannot be rebuilt');
  const before = src.replace(NEW_BLOCK, () => OLD_BLOCK);
  assert.notEqual(before, src, 'CONTROL: the old measurement was not rebuilt');
  const old = history(world(before, CHIP, [rightControl(6)]));
  assert.ok(flips(old) >= 6, `CONTROL: the previous measurement must blink in this world (it did not): ${old.map(Number).join('')}`);
  const hb = history(world(src, CHIP, [bottomControl(3)])); assert.deepEqual(hb, Array(12).fill(true), `from below (3 px: the shrunk box loses 1.8 px each side, so it clears at 3 and not at 6): the chip must stay "covering": ${hb.map(Number).join('')}`);
  const oldb = history(world(before, CHIP, [bottomControl(3)])); assert.ok(flips(oldb) >= 6, `CONTROL: the previous measurement blinks from below too: ${oldb.map(Number).join('')}`);
});

test('S2. the rule itself is unchanged: overlap hides, clear shows, 2 px slack, comes back when the control moves away', () => {
  assert.equal(world(src, CHIP, [rightControl(6)]).covering, true, 'a 6 px overlap with a small control is covered');
  assert.equal(world(src, CHIP, [rightControl(-10)]).covering, false, 'a control 10 px clear of the chip is not covered');
  assert.equal(world(src, CHIP, [rightControl(2)]).covering, false, 'an overlap of exactly 2 px is the slack, not covered');
  assert.equal(world(src, CHIP, [rightControl(3)]).covering, true, 'an overlap of 3 px is covered');
  const w = world(src, CHIP, [rightControl(6)]); assert.equal(w.round(), true);
  w.controls.length = 0; assert.equal(w.round(), false, 'the control left, the chip must come back'); assert.equal(w.round(), false, 'and stay back');
  const text = world(src, CHIP, [{ box: { left: 560, top: 606, width: 200, height: 20 }, content: true }]); assert.equal(text.covering, true, 'text under the chip (8 px each way) is covered');
});

test('S3. steady at every overlap: no flips after the first measurement', () => {
  for (let ow = -6; ow <= 30; ow++) for (const [side, mk] of [['right', rightControl], ['bottom', bottomControl]] as const) {
    const h = history(world(src, CHIP, [mk(ow)]));
    assert.ok(flips(h) === 0, `${side} overlap ${ow} px flips: ${h.map(Number).join('')}`);
    assert.equal(h[0], ow > 2, `${side} overlap ${ow} px: expected ${ow > 2}`);
  }
});

test('S4. wiring: the box is built from offsetWidth / offsetHeight', () => {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(/const w = el\.offsetWidth, h = el\.offsetHeight;/.test(code), 'the hook no longer reads offsetWidth / offsetHeight');
  assert.ok(/if \(!w \|\| !h\) \{ setCovering\(false\); return; \}/.test(code), 'a chip with no size is no longer reset to "not covering"');
  assert.ok(/const r = \{ left: cx - w \/ 2, right: cx \+ w \/ 2, top: cy - h \/ 2, bottom: cy \+ h \/ 2 \};/.test(code), 'the box is no longer built around the centre from the full size');
  assert.ok(!/const r = el\.getBoundingClientRect\(\)/.test(code), 'the box is taken from the bounding rect again (it follows the scale)');
});
