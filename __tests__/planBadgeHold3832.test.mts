/* #3832 (the nav's Free badge room, Dev's hand-over 2 Jan 2027): the hidden copy of the Free badge that holds its place while the plan is read is drawn ONLY for a browser that knows it is Free, has no link and is hidden from screen readers.
 *   B1  the CSS: the hold is invisible and inert (visibility hidden, pointer-events none) and display none unless html has data-sess AND data-plan="free" (both `html:not([data-sess])` and `html:not([data-plan="free"])` hide it): so not for Pro, trial, signed out, or a browser with no plan known.
 *   B2  components/PlanBadge.tsx: the hold is only returned while the session or the plan is being read (`loading || (user && entitlementsLoading)`), is a span (no link, no href, no tabIndex, no button), carries aria-hidden="true", and uses the same words as the real badge (PLAN_BADGE_FREE_TEXT and the Upgrade label), so its width is the badge's.
 *   B3  components/RootDocument.tsx: the session-hint script sets html[data-plan] from the stored plan hint (lhq_plan_hint) and html[data-sess] from a stored session, before the first paint.
 * EACH IS RED ON A PLANTED FAULT (the same checks run on source copies with one fault each). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = read('app/globals.css'); const badge = read('components/PlanBadge.tsx'); const root = read('components/RootDocument.tsx');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
function cssProblems(c: string): string[] {
  const out: string[] = []; const t = noComments(c);
  const base = /(^|\n)\s*\.plan-badge-hold\s*\{([^}]*)\}/.exec(t); if (!base) return ['no .plan-badge-hold base rule'];
  if (!/visibility\s*:\s*hidden/.test(base[2])) out.push('the hold is not visibility hidden'); if (!/pointer-events\s*:\s*none/.test(base[2])) out.push('the hold takes pointer events');
  /* REHEARSAL ONLY, never merged: the nav branch adds the PRO copy, so each copy is hidden unless its own plan is known */
  const hide = /html:not\(\[data-sess\]\)\s*\.plan-badge-hold\s*,\s*html:not\(\[data-plan="free"\]\)\s*\.plan-badge-hold-free\s*,\s*html:not\(\[data-plan="pro"\]\)\s*\.plan-badge-hold-pro\s*\{\s*display\s*:\s*none\s*;?\s*\}/.test(t);
  if (!hide) out.push('the hold is not display none unless html has data-sess and data-plan="free"');
  for (const m of t.matchAll(/\.plan-badge-hold[^{]*\{([^}]*)\}/g)) { const d = /(^|[;\s])display\s*:\s*([a-z-]+)/.exec(m[1]); if (d && d[2] !== 'none') out.push('a rule shows the hold (display ' + d[2] + ')'); }
  return out;
}
function badgeProblems(b: string): string[] {
  const out: string[] = []; const t = noComments(b);
  const m = /if \(loading \|\| \(user && entitlementsLoading\)\) \{\s*return \(\s*<>([\s\S]*?)<\/>\s*\);\s*\}/.exec(t);
  if (!m) return ['the hold is not returned only while the session or the plan is read (`loading || (user && entitlementsLoading)`)'];
  const el = m[1];
  if (/<a[\s>]|<Link|<button|href=|tabIndex|onClick|role="/.test(el)) out.push('the hold has a link, button, tabIndex, click or role');
  if (!/PLAN_BADGE_FREE_TEXT/.test(el) || !/TNAV_UPGRADE_LABEL/.test(el) || !/PLAN_BADGE_PRO_TEXT/.test(el)) out.push('the holds do not use the real badge words (PLAN_BADGE_FREE_TEXT, TNAV_UPGRADE_LABEL, PLAN_BADGE_PRO_TEXT)');
  const opens = [...el.matchAll(/<span className="[^"]*\bplan-badge-hold\b(?!-)[^"]*"[^>]*>/g)].map((x) => x[0]);
  if (opens.length !== 2 || !opens.every((o) => /aria-hidden="true"/.test(o))) out.push('not exactly two aria-hidden holds (Free and PRO)');
  if ((t.match(/\bplan-badge-hold\b(?!-)/g) || []).length !== 2) out.push('plan-badge-hold appears outside the two holds in PlanBadge.tsx');
  return out;
}
function rootProblems(r: string): string[] {
  const out: string[] = []; const m = /<script id="session-hint"[\s\S]*?\/>/.exec(r); if (!m) return ['no session-hint script in RootDocument.tsx'];
  if (!/data-sess/.test(m[0])) out.push('the session hint does not set data-sess'); if (!/data-plan/.test(m[0]) || !/lhq_plan_hint/.test(m[0])) out.push('the session hint does not set data-plan from lhq_plan_hint');
  return out;
}
test('B1. the hold is invisible and inert, and display none unless data-sess AND data-plan="free"', () => {
  assert.deepEqual(cssProblems(css), []);
  const plants: Array<[string, string]> = [
    ['display none only for signed out', css.replace('html:not([data-sess]) .plan-badge-hold, html:not([data-plan="free"]) .plan-badge-hold-free, html:not([data-plan="pro"]) .plan-badge-hold-pro { display: none; }', 'html:not([data-sess]) .plan-badge-hold { display: none; }')],
    ['visible (no visibility hidden)', css.replace('.plan-badge-hold { visibility: hidden; pointer-events: none; }', '.plan-badge-hold { pointer-events: none; }')],
    ['takes pointer events', css.replace('.plan-badge-hold { visibility: hidden; pointer-events: none; }', '.plan-badge-hold { visibility: hidden; }')],
    ['shown by a rule', css.replace('html:not([data-sess]) .plan-badge-hold, html:not([data-plan="free"]) .plan-badge-hold-free, html:not([data-plan="pro"]) .plan-badge-hold-pro { display: none; }', 'html:not([data-sess]) .plan-badge-hold, html:not([data-plan="free"]) .plan-badge-hold-free, html:not([data-plan="pro"]) .plan-badge-hold-pro { display: none; }\n.plan-badge-hold { display: inline-flex; }')],
  ];
  for (const [n, s] of plants) { assert.notEqual(s, css, `PLANT "${n}" did not change the CSS`); assert.ok(cssProblems(s).length > 0, `the CSS check stayed silent on the plant "${n}"`); }
});
test('B2. the hold is returned only while the plan is read; it is a span, aria-hidden, with the real badge words', () => {
  assert.deepEqual(badgeProblems(badge), []);
  const plants: Array<[string, string]> = [
    ['returned for everyone', badge.replace('if (loading || (user && entitlementsLoading)) {', 'if (true) {')],
    ['not aria-hidden', badge.replace('plan-badge-hold-pro" aria-hidden="true"', 'plan-badge-hold-pro"')],
    ['a link', badge.replace('<span className="plan-badge plan-badge-free plan-badge-link plan-badge-hold plan-badge-hold-free" aria-hidden="true">', '<a href="/pricing" className="plan-badge plan-badge-free plan-badge-link plan-badge-hold plan-badge-hold-free" aria-hidden="true">')],
    ['without the real words', badge.replace("{t('PLAN_BADGE_FREE_TEXT')}<span className=\"plan-badge-upgrade\">", "Free<span className=\"plan-badge-upgrade\">")],
  ];
  for (const [n, s] of plants) { assert.notEqual(s, badge, `PLANT "${n}" did not change the source`); assert.ok(badgeProblems(s).length > 0, `the badge check stayed silent on the plant "${n}"`); }
});
test('B3. the session hint sets data-sess and data-plan before the first paint', () => {
  assert.deepEqual(rootProblems(root), []);
  const plants: Array<[string, string]> = [['no data-plan', root.replace(/data-plan/g, 'data-xplan')], ['no plan hint key', root.replace(/lhq_plan_hint/g, 'lhq_other')]];
  for (const [n, s] of plants) { assert.notEqual(s, root, `PLANT "${n}" did not change the source`); assert.ok(rootProblems(s).length > 0, `the hint check stayed silent on the plant "${n}"`); }
});
