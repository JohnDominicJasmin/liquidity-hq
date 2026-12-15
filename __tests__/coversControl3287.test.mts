/* QA: PR #3287. The floating Setup chip steps aside (fades, stops taking presses) when it covers a control: a field by any real overlap (8 px each way), a small control by any overlap, a large control when a quarter of it is hidden.
 *   C1  the covering rule, taken OUT of lib/useCoversControl.ts and RUN on numbers: field 8x8 yes, 7x20 no; small control yes; large control 24% no, 25% yes; the 2 px slack
 *   C2  the wiring: the chip passes its ref and its collapsed state to the hook, the class `ob-checklist-covering` is added from the result, and that class hides the chip and takes its pointer events (it cannot be tapped while faded)
 *   C3  the exclusions: its own children and parents, the tab bar and the mobile header, hidden and aria-hidden controls, pointer-events none: none of these counts as covered
 * WHAT THIS CANNOT PROVE: the real geometry in a browser (the pictures on the PR show the chip over a field); the hook is a measurement, so the rule is tested on the numbers it is given. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const hook = read('lib/useCoversControl.ts');
const code = hook.replace(/\/\*[\s\S]*?\*\//g, '');
const SMALL = Number(/const SMALL = (\d+);/.exec(code)?.[1]);
const cond = /if \((\(cr\.width <= SMALL[^\n]*)\) \{ covers = true; break; \}/.exec(code)?.[1];

function covers(cr: { width: number; height: number }, ow: number, oh: number, isField: boolean): boolean {
  assert.ok(cond, 'CONTROL: the covering condition was not found'); assert.equal(SMALL, 72, 'the small-control size changed');
  return new Function('cr', 'ow', 'oh', 'isField', 'SMALL', `return !!(${cond});`)(cr, ow, oh, isField, SMALL) as boolean;
}

test('C1. the rule on numbers', () => {
  const wide = { width: 300, height: 40 };
  assert.equal(covers(wide, 8, 8, true), true, 'a field overlapped 8 x 8 is covered'); assert.equal(covers(wide, 7, 20, true), false, '7 px wide is not covered'); assert.equal(covers(wide, 20, 7, true), false, '7 px high is not covered');
  assert.equal(covers(wide, 30, 10, false), false, 'a wide non-field overlapped 10% is not covered');
  assert.equal(covers({ width: 100, height: 100 }, 50, 49, false), false, '24.5% of a large control is not covered'); assert.equal(covers({ width: 100, height: 100 }, 50, 50, false), true, '25% of a large control is covered');
  assert.equal(covers({ width: 72, height: 72 }, 3, 3, false), true, 'a small control is covered by any overlap'); assert.equal(covers({ width: 73, height: 72 }, 3, 3, false), false, 'a control wider than 72 is not "small"');
  assert.ok(/if \(ow <= 2 \|\| oh <= 2\) continue;/.test(code), 'the 2 px slack is gone: a touching edge would count as covered');
});

test('C2. the chip uses the hook and its class hides it and makes it untappable', () => {
  const chip = read('components/SetupChecklist.tsx');
  assert.ok(/const covering = useCoversControl\(pillRef, collapsed\);/.test(chip), 'the chip does not ask the hook with its ref and collapsed state');
  assert.ok(/ob-checklist-mini\$\{covering \? ' ob-checklist-covering' : ''\}/.test(chip) && /ref=\{pillRef\}/.test(chip), 'the covering class is not added from the hook result on the chip');
  const css = read('app/globals.css'); const rule = /\.ob-checklist-covering\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(/opacity:\s*0/.test(rule) && /pointer-events:\s*none/.test(rule), `the covering class does not hide the chip and take its presses: ${rule}`);
  assert.ok(/useEffect\(\(\) => \{\s*if \(!active\) \{ setCovering\(false\); return; \}/.test(code), 'an inactive chip is not reset to "not covering"');
});

test('C3. the exclusions are still there', () => {
  assert.ok(/if \(el\.contains\(ctl\) \|\| ctl\.contains\(el\)\) continue;/.test(code), 'the chip counts its own parts or parents');
  assert.ok(/ctl\.closest\('\.tnav-tabs,\.tnav-mhead,\[hidden\],\[aria-hidden="true"\]'\)/.test(code), 'the tab bar, the mobile header and hidden controls count again');
  assert.ok(/style\.visibility === 'hidden' \|\| style\.display === 'none' \|\| style\.pointerEvents === 'none'/.test(code), 'invisible or untappable controls count again');
  assert.ok(/const CONTROLS = 'a,button,input,select,textarea,\[role="button"\],\[role="checkbox"\],\[role="switch"\],\[role="tab"\],summary';/.test(code), 'the list of controls changed');
  assert.ok(/const isField = ctl\.matches\('input,select,textarea'\);/.test(code), 'the field test changed');
});
