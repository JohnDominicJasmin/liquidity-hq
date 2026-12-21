/* QA: PR #3438 (regression 50705120647 on qa abfdfa6c8, #1185 comment 7899728180): the info icon's invisible tap area must not reach sideways into the words beside it.
 * #3434 gave .tip-icon the shared 44 x 44 px ::after. The icon is 24 px wide and is usually followed by words (Market Read: "how strong conditions are"), so the box covered the first letters and a tap on them opened the tooltip (text-under-control.spec, mobile, failed twice).
 *   T1 .tip-icon::after grows up and down only: it takes the icon's own width (left 0, right 0, no width), and is at least 44 px tall, centred
 *   T2 no rule that lists .tip-icon::after sets a width (the old shared rule did): the cascade cannot widen it again
 *   T3 CONTROL: the other 44 px boxes in the family keep the full 44 x 44 rule and positioned hosts (this change is for the info icon only)
 * Proven red by planting defects in the real file (see the PR comment). NOT covered here (runner): the measured hit extents on the rendered Dashboard (dashboard-wide-grid T1) and text-under-control. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (sel: string): string[] => { const out: string[] = []; const re = /([^{}]+)\{([^{}]*)\}/g; let m: RegExpExecArray | null; while ((m = re.exec(css))) { if (m[1].split(',').map((x) => x.trim()).includes(sel)) out.push(m[2]); } return out; };
const decl = (body: string, prop: string) => { const m = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(body); return m ? m[1].trim() : undefined; };
const last = (sel: string, prop: string) => { const hits = rules(sel).map((b) => decl(b, prop)).filter((v) => v !== undefined); return hits[hits.length - 1]; };

test('T1. the info icon tap area is as wide as the icon and at least 44 px tall', () => {
  const sel = '.tip-icon::after';
  assert.ok(rules(sel).length >= 1, 'CONTROL: no rule for .tip-icon::after, so the icon has no enlarged tap area at all (the Playbook / Research icons would be 24 px tall again)');
  assert.ok(rules(sel).some((b) => decl(b, 'content') === "''"), "an ::after with no content renders nothing and takes no taps");
  assert.equal(last(sel, 'position'), 'absolute');
  assert.equal(last(sel, 'left'), '0', 'left edge = the icon edge');
  assert.equal(last(sel, 'right'), '0', 'right edge = the icon edge');
  assert.equal(last(sel, 'width'), undefined, `a width (${last(sel, 'width')}) overrides left/right and lets the box reach into the words beside the icon`);
  assert.equal(last(sel, 'top'), '50%');
  assert.equal(last(sel, 'height'), 'max(100%, 44px)', 'the box must stay at least 44 px tall');
  assert.match(last(sel, 'transform') ?? '', /^translateY\(-50%\)$/, 'centred vertically only; a translateX or translate(-50%, -50%) moves it sideways');
  assert.equal(last('.tip-icon', 'position'), 'relative', 'the icon must be a positioned host, or its ::after floats to the page');
});

test('T2. no rule that lists .tip-icon::after sets a width', () => {
  const withWidth = rules('.tip-icon::after').filter((b) => decl(b, 'width') !== undefined);
  assert.deepEqual(withWidth, [], 'a shared rule sets the width again (the #3434 rule did: max(100%, 44px) wide)');
});

test('T3. CONTROL: the other 44 px boxes keep the full rule', () => {
  for (const sel of ['.hit44::after', '.pb-star::after', '.mkt-row-btn::after', '.csb2-name-btn::after']) {
    assert.equal(last(sel, 'width'), 'max(100%, 44px)', `${sel} width`);
    assert.equal(last(sel, 'height'), 'max(100%, 44px)', `${sel} height`);
  }
  for (const sel of ['.hit44', '.pb-star', '.mkt-row-btn', '.csb2-name-btn']) assert.equal(last(sel, 'position'), 'relative', `${sel} host`);
});
