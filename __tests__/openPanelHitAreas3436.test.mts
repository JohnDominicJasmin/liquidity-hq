/* QA: PR #3436 (QA phone sweep part 2, #1185 comment 7897954929): the controls inside open panels that were drawn under 44 px at 390 get a 44 px hit area without changing what is drawn (the same ::after method as #3434).
 *   H1 Ask AI panel (app/globals.css): the header icon buttons and the quick-question chips carry a 44 px ::after on a positioned host, and the chip strip keeps at least 10 px above and below the chips (it clips its own overflow, so a hit area cannot reach past it)
 *   H2 the shared .hit44 family still has its 44 px rule and a positioned host (the locked-feature links use it)
 *   H3 components/UpgradeGateModal.tsx: "Compare Free and Pro" (modal and full-page gate) and "Not now" all carry hit44
 *   H4 components/NavDrawer.tsx: a tap anywhere on the 56 px search bar focuses the search box, except on a button (the clear button still clears): the REAL handler is cut out of the source and run
 * Proven red by planting defects in the real files (see the PR comment). NOT covered here (runner, after merge to qa): the measured hit extents on the rendered panel. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string, keepComments = false) => { const s = readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); return keepComments ? s : s.replace(/\/\*[\s\S]*?\*\//g, ''); };
const css = read('../app/globals.css');
/* every rule whose selector list is exactly `sel` (or contains it as one comma-separated entry), later rules last */
const rules = (sel: string): string[] => { const out: string[] = []; const re = /([^{}]+)\{([^{}]*)\}/g; let m: RegExpExecArray | null; while ((m = re.exec(css))) { const sels = m[1].split(',').map((x) => x.trim()); if (sels.includes(sel)) out.push(m[2]); } return out; };
const decl = (body: string, prop: string) => { const m = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(body); return m ? m[1].trim() : undefined; };
const last = (sel: string, prop: string) => { const hits = rules(sel).map((b) => decl(b, prop)).filter((v) => v !== undefined); return hits[hits.length - 1]; };

test('H1. Ask AI header icons and quick chips: 44 px hit area on a positioned host; the chip strip is tall enough to hold it', () => {
  for (const sel of ['.gchat-icon-btn', '.gchat-quick']) assert.equal(last(sel, 'position'), 'relative', `${sel} must be a positioned host, or its ::after floats to the page`);
  assert.equal(last('.gchat-icon-btn::after', 'position'), 'absolute');
  assert.equal(last('.gchat-icon-btn::after', 'width'), 'max(100%, 44px)', 'icon hit width');
  assert.equal(last('.gchat-icon-btn::after', 'height'), 'max(100%, 44px)', 'icon hit height');
  assert.equal(last('.gchat-quick::after', 'position'), 'absolute');
  assert.equal(last('.gchat-quick::after', 'height'), '44px', 'chip hit height');
  assert.ok(rules('.gchat-quick::after').some((b) => decl(b, 'content') === "''"), "an ::after with no content renders nothing and takes no taps");
  const pt = parseFloat(last('.gchat-quick-row', 'padding-top') ?? '0'), pb = parseFloat(last('.gchat-quick-row', 'padding-bottom') ?? '0');
  assert.ok(pt >= 10 && pb >= 10, `the chip strip clips its overflow: with ${pt}px / ${pb}px above and below, the 44 px area is cut off (needs 10 px each, chips are about 24 px)`);
  assert.equal(last('.gchat-quick-row', 'overflow-x'), 'auto', 'CONTROL: the strip still scrolls sideways (that is why it clips)');
});

test('H2. the shared .hit44 family keeps its 44 px rule', () => {
  assert.equal(last('.hit44', 'position'), 'relative');
  assert.equal(last('.hit44::after', 'width'), 'max(100%, 44px)'); assert.equal(last('.hit44::after', 'height'), 'max(100%, 44px)');
});

test('H3. the locked-feature links and Not now carry hit44', () => {
  const s = read('../components/UpgradeGateModal.tsx');
  const links = [...s.matchAll(/<Link href="\/upgrade"([^>]*)>/g)].map((m) => m[1]);
  assert.equal(links.length, 3, 'CONTROL: expected the three "Compare Free and Pro" links (modal, full-page gate and the in-place With-Pro card, #3498)');
  /* the modal and the gate get their 44 px from hit44; the in-place card (ProInlineCard) gets it from an inline minHeight: 44 (a real 44 px box, measured 120 x 44 on the runner) */
  for (const attrs of links) assert.ok(/className="hit44"/.test(attrs) || /minHeight: 44/.test(attrs), 'a Compare Free and Pro link lost its 44 px area');
  assert.equal(links.filter((a) => /minHeight: 44/.test(a)).length, 1, 'exactly the in-place card link uses minHeight 44');
  const notNow = /<button\s+onClick=\{onClose\}\s+className="hit44"/.test(s);
  assert.ok(notNow, '"Not now" (the onClose button) lost its 44 px area');
  assert.ok(/<button type="button" onClick=\{onClose\}[^>]*minHeight: 44/.test(s), 'the in-place card "Not now" lost its 44 px area');
});

test('H4. a tap anywhere on the nav drawer search bar focuses the box; a button inside it is left alone', () => {
  const s = read('../components/NavDrawer.tsx');
  const m = /<div\s+className="nav-search-bar"\s+onClick=\{(e => \{[\s\S]*?\n\s*\})\}\s*>/.exec(s);
  assert.ok(m, 'CONTROL: the search bar click handler was not found');
  const handler = new Function(`return (${m![1].replace(/ as HTMLElement/g, '')})`)() as (e: unknown) => void;
  const mkEvent = (targetInsideButton: boolean, input: { focus: () => void } | null) => ({ target: { closest: (sel: string) => (sel === 'button' && targetInsideButton ? {} : null) }, currentTarget: { querySelector: (sel: string) => (sel === 'input' ? input : null) } });
  let focused = 0; const input = { focus: () => { focused++; } };
  handler(mkEvent(false, input)); assert.equal(focused, 1, 'a tap on the bar (not a button) must focus the input');
  handler(mkEvent(true, input)); assert.equal(focused, 1, 'a tap on the clear button must NOT focus the input (it clears)');
  assert.doesNotThrow(() => handler(mkEvent(false, null)), 'a bar with no input must not crash');
});
