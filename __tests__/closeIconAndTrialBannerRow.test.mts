/* #1673 items 2 and 3 (owner-approved from the screenshots, 2026-10-22): one shared close (x), and the trial banner stays one row on a phone.
 *
 * THE ORACLE is the owner's two sentences, not the code: "the close button see the X icon the size should be the same", and "the pro trial
 * 14 days left and keep pro button put it into horizontal layout". Plus PM's follow-up that the separator must not dangle once the
 * countdown wraps below the label.
 *
 * STRUCTURE ONLY, the same limit as every component test in this repo: there is no DOM test library here, `wrapped` is closure-local React
 * state, and the layout itself is the owner's to judge - he has seen it and approved it. So what is pinned is what a later edit could undo
 * without anyone noticing: the shared icon, the three style rules that make the row one row, and the measured condition behind the dot.
 * What it cannot prove: the rendered pixels, that the pill is really 44 px tall on a device, or that the hint box did not grow. Those were
 * screenshots at 320 / 360 / 390 / 1280 on #1678. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const banner = stripComments(read('components/TrialBanner.tsx'));
const hint = stripComments(read('components/PageHint.tsx'));
const icon = stripComments(read('components/CloseIcon.tsx'));

/** Fails when an anchor is missing OR appears more than once: a test that silently matched a different line would report success. */
function anchorOnce(src: string, needle: string, label: string): number {
  const n = src.split(needle).length - 1;
  assert.equal(n, 1, `${label}: anchor occurs ${n} time(s), expected exactly 1 - re-read the current source`);
  return src.indexOf(needle);
}

/* ── item 3: one shared x ─────────────────────────────────────────────────── */

test('X1. both dismiss buttons render the SHARED icon, and neither file keeps a literal glyph', () => {
  for (const [name, src] of [['TrialBanner', banner], ['PageHint', hint]] as const) {
    assert.match(src, /import CloseIcon from '@\/components\/CloseIcon'/, `${name} does not import the shared icon`);
    assert.match(src, /<CloseIcon \/>/, `${name} does not render the shared icon`);
    /* The two glyphs the owner compared: U+2715 on the banner, U+00D7 on the hint. They rendered at visibly different sizes because they
       come from different fonts per OS, which is the whole reason for an SVG. */
    assert.equal(src.includes('✕'), false, `${name} still contains the ✕ glyph (U+2715)`);
    assert.equal(src.includes('×'), false, `${name} still contains the × glyph (U+00D7)`);
  }
});

test('X2. the icon is decorative and the BUTTON keeps the accessible name', () => {
  assert.match(icon, /aria-hidden="true"/, 'CloseIcon is not hidden from assistive tech, so each button would be named twice');
  assert.match(icon, /focusable="false"/, 'CloseIcon is focusable: an SVG in the tab order on every page carrying a hint');
  assert.match(icon, /stroke="currentColor"/, 'the icon does not take the colour of the button it sits in');
  /* #959: a `title` on this button clobbered name-from-content and every blocked chip announced the same string. The names come from
     label keys, so this asserts the aria-label is still there rather than what it says. */
  assert.match(banner, /aria-label=\{t\('TRIAL_BANNER_DISMISS'\)\}/, 'the banner x lost its accessible name');
  assert.match(hint, /aria-label=\{t\('PAGE_HINT_DISMISS_LABEL'\)\}/, 'the hint x lost its accessible name');
});

test('X3. the tip x reaches 44x44 WITHOUT making the line taller: its negative margins pull the extra height back, and nothing reaches over the text', () => {
  /* Since #3297 the tip is a plain line (`.ph-line`), no box and no padding, and the x is `.ph-line-x` in globals.css. The old pin measured the
     button's negative margins against the box's padding; there is no padding now, so the invariant moves to the line itself: the button's
     OUTER height (its 44 px plus its vertical margins) must stay at or under 24 px, the WCAG 2.2 SC 2.5.8 minimum, so the row is still
     a single small line, and the margin toward the text may not exceed the row gap. Read from the CSS rules, not written twice. */
  const css = read('app/globals.css');
  const rule = (sel: string) => {
    const hits = css.split(/\r?\n/).filter((l) => l.startsWith(sel + ' {') || l.startsWith(sel + '{'));
    assert.equal(hits.length, 1, `${sel}: rule occurs ${hits.length} time(s), expected exactly 1 - re-read globals.css`);
    return hits[0];
  };
  const line = rule('.ph-line'), x = rule('.ph-line-x');
  const px = (s: string, prop: string) => { const m = new RegExp('(?:^|[{;\\s])' + prop + ':\\s*(\\d+)px').exec(s); assert.ok(m, `${prop} moved - re-read the rule`); return Number(m[1]); };
  assert.equal(px(x, 'width'), 44, 'the tip x is no longer 44 px wide');
  assert.equal(px(x, 'height'), 44, 'the tip x is no longer 44 px tall');
  const marg = /margin:\s*(-?\d+)px\s+(-?\d+)px\s+(-?\d+)px\s+(-?\d+)(?:px)?[;\s]/.exec(x);
  assert.ok(marg, 'the tip x margin moved - re-read the rule');
  const [mTop, , mBottom, mLeft] = marg.slice(1, 5).map(Number);
  const outer = 44 + mTop + mBottom;
  assert.ok(outer <= 24, `the tip x occupies ${outer}px of line height (44 + ${mTop} + ${mBottom}); over 24px it makes the one-line tip taller`);
  const gap = px(line, 'gap');
  assert.ok(-mLeft <= gap, `start margin ${mLeft} reaches ${-mLeft - gap}px past the ${gap}px gap and over the text`);
  assert.match(hint, /className="ph-line-x"[^>]*aria-label=\{t\('PAGE_HINT_DISMISS_LABEL'\)\}/, 'the tip x is no longer the .ph-line-x button with its accessible name');
});

/* ── item 2: one row on a phone ───────────────────────────────────────────── */

test('R1. the row cannot wrap, the text block is the only thing that shrinks, and the pill is never squeezed', () => {
  /* THE ROW STILL CANNOT WRAP; ONE THING INSIDE IT MAY (PM, #2413: at most two lines). The outer banner row (the element carrying role="status") is flexWrap 'nowrap'. Exactly ONE flexWrap 'wrap' exists in the file
     and it belongs to the TEXT BLOCK (the span that is also `flex: '0 1 auto', minWidth: 0` and a flex container), so the label and countdown may break onto a second line, but the pill and the x can never wrap. */
  const rowAt = anchorOnce(banner, 'role="status"', 'the banner row');
  const nowrapAt = anchorOnce(banner, "flexWrap: 'nowrap'", 'the row');
  const wrapAt = anchorOnce(banner, "flexWrap: 'wrap'", 'the one wrapping element (the text block)');
  assert.ok(nowrapAt > rowAt && nowrapAt < wrapAt, "the row's flexWrap 'nowrap' is not inside the banner row's own style (it must come between role=\"status\" and the text block)");
  assert.equal(banner.slice(rowAt, wrapAt).includes("flexWrap: 'wrap'"), false, 'the banner ROW can wrap again: at 390 px the countdown and the pill stacked');
  const wrapLine = banner.split(/\n/).find((l) => l.includes("flexWrap: 'wrap'")) ?? '';
  assert.ok(wrapLine.includes("flex: '0 1 auto', minWidth: 0") && wrapLine.includes("display: 'flex'"), "the one flexWrap 'wrap' is not on the text block (flex: '0 1 auto', minWidth: 0, display: 'flex'): something else, perhaps the pill or the x, can now wrap");
  anchorOnce(banner, "flex: '0 1 auto', minWidth: 0", 'the text block');
  const pill = /padding: '0 15px', minHeight: 44, borderRadius: 999, flex: 'none'/.exec(banner);
  assert.ok(pill, "the pill lost `flex: 'none'` or its 44 px floor: it is the one control whose entire job is being tapped");
  assert.match(banner, /whiteSpace: 'nowrap'/, 'the pill label can break mid-word');
});

test('R2. the dangling separator is hidden by a MEASUREMENT, and only once the countdown has wrapped', () => {
  anchorOnce(banner, "visibility: wrapped ? 'hidden' : undefined", 'the separator');
  /* `visibility`, not `display`: the dot keeps its width, so hiding it cannot let the line fit again and flip back on the next render. */
  assert.equal(/display: wrapped \?/.test(banner), false, 'the separator is hidden with display, which can let the line reflow and flip back');
  /* Measured rather than a breakpoint, because where the line wraps depends on the language and the width. */
  anchorOnce(banner, 'setWrapped(b.offsetTop > a.offsetTop + 2)', 'the wrap check');
  assert.match(banner, /new ResizeObserver\(check\)/, 'the wrap state is not re-checked when the row resizes');
});

test('R3. the wrap watcher is not rebuilt on every render', () => {
  /* useNow re-renders this component every minute, and an effect with no dependency array would build and tear down a ResizeObserver each
     time. QA raised it on #1678; Dev fixed it with [daysLeft, isTrial, dismissedDay], which is better than the [label] QA suggested -
     the observer stays attached across renders, so a language switch still re-checks through the resize. */
  const at = anchorOnce(banner, 'useLayoutEffect(() => {', 'the wrap watcher');
  const body = banner.slice(at, at + 900);
  const deps = /\}, \[([^\]]*)\]\);/.exec(body);
  assert.ok(deps, 'the wrap watcher has NO dependency array: it rebuilds its ResizeObserver on every render, and this banner re-renders every minute');
  assert.ok(deps[1].trim().length > 0, 'the wrap watcher runs once with an empty dependency array: it would never re-check when the countdown text changes');
});

test('R4. the last-3-days banner still has no x to share, so item 3 cannot have added one', () => {
  /* The amber state is deliberately not dismissible. If a shared icon had been dropped in unconditionally, the trial's final warning would
     have become dismissible - a product change nobody asked for. */
  const at = anchorOnce(banner, '{!urgent && (', 'the dismiss button guard');
  assert.ok(banner.indexOf('<CloseIcon />') > at, 'the banner x is rendered outside the !urgent guard: the last-3-days warning is dismissible now');
  anchorOnce(banner, "...(urgent ? {} : { paddingInlineEnd: 56 })", 'the room reserved for the x');
});
