/* QA: PR #3384 (the Undo toast sits above the cookie bar while the bar shows). Source-level, on app/globals.css; the pixels are measured by the browser run named at the bottom.
 *   K1  a `body.consent-open .undo-toast` rule exists and lifts the toast by the bar's measured offset (`--consent-top`), plus a gap
 *   K2  from 641 px up the toast sits exactly `--consent-top + 12px` above the bottom (the wide-screen spot, not the phone's 128 px floor)
 *   K3  on a phone the toast keeps its own 128 px floor and is only lifted when the bar is taller than that (max(...)), never lowered below the bar
 *   K4  the lift is tied to `body.consent-open` (the class the bar sets while it shows) so the old spots return once consent is answered
 * WHAT THIS CANNOT PROVE: that nothing else covers the button, or the spacing at a real size. A browser run at 1440x900, 1280x720, 700 and 390 px with the bar showing measures it
 * (elementFromPoint at the Undo button's centre is the button itself). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './_appPath.mts';

const css = readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8').replace(/\r\n/g, '\n');
const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...noComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2].trim().replace(/\s+/g, ' ') }));
const lift = rules.filter((r) => /(^|,\s*)body\.consent-open \.undo-toast$/.test(r.sel));

test('K1. a body.consent-open .undo-toast rule lifts the toast by the bar offset plus a gap', () => {
  assert.ok(lift.length >= 1, 'no `body.consent-open .undo-toast` rule: the toast stays under the bar (z-index 9996 vs 10000)');
  for (const r of lift) {
    assert.match(r.body, /bottom:/, 'the rule must set `bottom`');
    assert.match(r.body, /var\(--consent-top,\s*0px\)/, 'the lift must come from --consent-top, the bar\'s measured offset');
    assert.match(r.body, /\+\s*12px/, 'a 12px gap above the bar');
  }
});

test('K2. from 641px the toast is exactly the bar offset plus 12px above the bottom', () => {
  const m = noComments.match(/@media \(min-width: 641px\) \{\s*body\.consent-open \.undo-toast \{([^{}]*)\}\s*\}/);
  assert.ok(m, 'no `@media (min-width: 641px) { body.consent-open .undo-toast {...} }` override for wide screens');
  const body = m![1].replace(/\s+/g, ' ');
  assert.match(body, /bottom:\s*calc\(var\(--consent-top,\s*0px\)\s*\+\s*12px\)/, 'the wide-screen spot is --consent-top + 12px');
  assert.doesNotMatch(body, /128px/, 'the wide-screen spot must not keep the phone\'s 128px floor');
});

test('K3. on a phone the toast keeps its 128px floor and is lifted only when the bar is taller', () => {
  const phone = lift.find((r) => /max\(/.test(r.body));
  assert.ok(phone, 'no base rule using max(...) for the phone');
  assert.match(phone!.body, /max\(\s*calc\(128px/, 'the phone floor is 128px (above the tab bar and the Ask AI button)');
  assert.match(phone!.body, /var\(--consent-top,\s*0px\)\s*\+\s*12px\)\s*\)/, 'and it is never lower than the bar offset + 12px');
});

test('K4. the lift is scoped to body.consent-open, so answering consent restores the old spots', () => {
  for (const r of lift) assert.match(r.sel, /body\.consent-open/, 'the rule must only apply while the bar shows');
  assert.ok(!rules.some((r) => /(^|,\s*)\.undo-toast$/.test(r.sel) && /--consent-top/.test(r.body)), 'the plain .undo-toast rule must not depend on --consent-top');
});
