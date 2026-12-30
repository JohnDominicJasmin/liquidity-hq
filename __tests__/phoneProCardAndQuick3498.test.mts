/* QA: #3498 (phone layout), two QA findings of 2026-12-22 that Dev fixed at the cause; pinned so they stay fixed.
 *   Q1 the With-Pro card's "Upgrade to Pro" button is at least 44 px tall (measured 40 before), goes through useUpgradeHref, and uses the solid accent token with the on-accent text (white on #1668e3, about 5.5:1)
 *   Q2 the Quick Research icon button (the primary lightning) paints on var(--accent-solid), not on the unscoped --accent (3.98:1 with the on-accent text, the onAccent pin's finding)
 *   Q3 the card's two small links, Compare Free and Pro and Not now, keep a 44 px area (hit44 class or an inline minHeight of 44) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const card = read('components/ProInlineCard.tsx'); const css = read('app/globals.css');
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('Q1. the card CTA: 44 px tall, through useUpgradeHref, solid accent with the on-accent text', () => {
  const m = card.match(/<a href=\{ctaHref\} style=\{\{([^}]*)\}\}/); assert.ok(m, 'CONTROL: the CTA anchor was not found');
  assert.match(m![1], /minHeight: 44/, 'the Upgrade to Pro button is under 44 px tall (it measured 40)');
  assert.match(m![1], /background: 'var\(--accent-solid\)'/); assert.match(m![1], /color: 'var\(--on-accent\)'/);
  assert.match(card, /const upgradeHref = useUpgradeHref\(\);/, 'the CTA does not go through useUpgradeHref'); assert.match(card, /const ctaHref = signUp \?\? upgradeHref;/, 'the CTA is not the sign-up offer when there is one, else the upgrade link');
  const solid = css.match(/--accent-solid:\s*(#[0-9a-fA-F]{6})/); assert.ok(solid, 'CONTROL: --accent-solid not found');
  assert.ok(ratio(hex('#ffffff'), hex(solid![1])) >= 4.5, `white on ${solid![1]} is ${ratio(hex('#ffffff'), hex(solid![1])).toFixed(2)}:1`);
});

test('Q2. the Quick Research icon button uses the solid accent in the rail and in the default phone skin; the terminal skin paints the owner\'s amber (#3570: #dba62b dark, #c99212 light, a locked button on its dim twin)', () => {
  /* RE-ANCHORED 2026-12-25 (#3570): the pattern also matches the terminal-skin rules (they start with [data-design="terminal"] before the same selector); those are told apart by what stands in front of the match. */
  const all = [...css.matchAll(/(\.arena-ws-rail \.arena-run-row > \.arena-quick-btn[^{]*|\.arena-term-wrap \.arena-run-row > button\.arena-quick-btn[^{]*)\{([^}]*)\}/g)];
  const skin = (m: RegExpMatchArray) => /\[data-design="terminal"\]\s*$/.test(css.slice(Math.max(0, (m.index ?? 0) - 80), m.index ?? 0));
  const base = all.filter((m) => !skin(m)), terminal = all.filter(skin);
  assert.ok(base.length >= 2, 'CONTROL: expected the rail rule and the phone rule for the Quick button outside the terminal skin');
  for (const r of base) { assert.match(r[2], /background: var\(--accent-solid\)/, `the Quick button paints on something other than --accent-solid: ${r[1]}`); assert.doesNotMatch(r[2], /background: var\(--accent\)(?!-)/, 'the Quick button paints on the unscoped --accent'); }
  const dark = terminal.find((m) => /button\.arena-quick-btn\s*$/.test(m[1].trim()) && /background: #dba62b/.test(m[2]));
  assert.ok(dark, 'the terminal skin does not paint the phone Quick button #dba62b');
  const light = [...css.matchAll(/\[data-theme="light"\]\[data-design="terminal"\] \.arena-term-wrap \.arena-run-row > button\.arena-quick-btn\s*\{([^}]*)\}/g)];
  assert.ok(light.some((m) => /background: #c99212/.test(m[1])), 'the light terminal skin does not paint the phone Quick button #c99212');
});

test('Q3. the card links keep a 44 px area', () => {
  const compare = card.match(/<Link href="\/upgrade"([^>]*)>/); assert.ok(compare, 'CONTROL: the Compare link was not found'); assert.ok(/className="hit44"/.test(compare![1]) || /minHeight: 44/.test(compare![1]), 'Compare Free and Pro lost its 44 px area');
  const notNow = card.match(/<button[^>]*onClick=\{onClose\}[^>]*>/); assert.ok(notNow, 'CONTROL: the Not now button was not found'); assert.ok(/className="hit44"/.test(notNow![0]) || /minHeight: 44/.test(notNow![0]), 'Not now lost its 44 px area');
});
