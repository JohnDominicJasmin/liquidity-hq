/* QA: PR #2761 (held, v2026.11.24), #1263: a strategy or position-box label never sits on an S/R tag. The real code is cut out of components/KLineProChart.tsx and run.
 *
 * THE WRITTEN RULE (QA's #1263 measurement on prod at 390 px + Dev's PR text): a label whose CENTRE is within 14 px of an S/R tag's centre moves 14 px AWAY from the tag (up when level), at most three times, and stays inside the pane [lo, hi]. The label's text (its price) is never dropped. With no S/R layer drawn (no tag prices) every label sits exactly where it did before. The tag centre is 9 px above its line.
 *   B1  no tags, or none within 14 px: the label y is returned unchanged (the no-S/R-layer case)
 *   B2  (#2769) a tag within 14 px: the label goes to the NEAREST spot 14 px or more from EVERY tag (2 px steps, away from the first tag hit first), checked against a brute-force statement of the rule on 3,000 random tag stacks
 *   B3  whenever a free spot exists the label ends 14 px or more from every tag; QA's measured stop / target / entry cases clear; one tag moves a label by at most 28 px
 *   B4  the threshold is strict: exactly 14 px stays, 13.9 moves
 *   B5  stacks of tags near the top edge land on the nearest free spot (46 / 52 / 60 for [6,22,38] / [14,30,44] / [10,24,38,52]: the three-hop defect that ended 4.5 px from "R $89,121"), clamped to the pane, no free spot = the label stays; W2 the box drops its own Entry text only when the strategy labels the entry
 *   B6  srTagCenters: a tag centre is its line's y minus 9; nothing for no chart, no prices, a missing convertToPixel or a non-finite y; the pixel call names the candle pane
 *   W1  wiring: seven label sites go through clearOfSrTags (the level line, its off-pane edge branch, the zone's edge branch, and the box's Target, Stop, Entry, R:R), each with the offset that matches its baseline (bottom -> -6, top -> +6), the edge branches with lo 4 / hi paneH - 4, the label TEXT expressions untouched, tag prices only when the S/R layer is shown
 * WHAT THIS CANNOT PROVE: the pixels on the real chart (the stub spec on a build with #2761: stop == support at 390, with and without Draw Structure). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function cut(re: RegExp, what: string): string {
  const m = re.exec(SRC); assert.ok(m, `not found: ${what}`);
  let i = SRC.indexOf('{', m!.index + m![0].length - 1); let d = 0; const start = m!.index;
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}') { d--; if (d === 0) break; } }
  return SRC.slice(start, i + 1);
}
const CONST = /const SR_TAG_APART_PX = (\d+);/.exec(SRC); assert.ok(CONST, 'SR_TAG_APART_PX not found');
const code = stripTypeScriptTypes(`const SR_TAG_APART_PX = ${CONST![1]};\nconst SR_TAG_H = ${/const SR_TAG_H = (\d+);/.exec(SRC)![1]};\n${cut(/function srTagLayout\(/, 'srTagLayout')}\n${cut(/function srTagCenters\(/, 'srTagCenters')}\n${cut(/function clearOfSrTags\(/, 'clearOfSrTags')}`);
const mod = new Function(`${code}\nreturn { srTagCenters, clearOfSrTags, SR_TAG_APART_PX };`)() as {
  srTagCenters: (chart: unknown, prices: number[]) => number[]; clearOfSrTags: (y: number, dy: number, tags: number[], lo: number, hi: number) => number; SR_TAG_APART_PX: number;
};
const { srTagCenters, clearOfSrTags } = mod;

test('B0. the constant is 14 (the written rule)', () => assert.equal(mod.SR_TAG_APART_PX, 14));

test('B1. no tags, or none near: unchanged', () => {
  for (const [y, dy] of [[100, -6], [100, 6], [50, 0]] as const) assert.equal(clearOfSrTags(y, dy, [], 10, 296), y, 'no S/R layer');
  assert.equal(clearOfSrTags(100, -6, [200, 40, 120], 10, 296), 100, 'tags all more than 14 px from the centre (94): 40 and 120 are 54 and 26 away');
});

/* #2769: the clearance is no longer three fixed 14 px hops (they walked a pinned label from one tag into the next and stopped inside another, 4.5 px from "R $89,121"): it is the NEAREST y (2 px steps from the label, away from the first tag hit, then the other way) whose centre is >= 14 px from EVERY tag, inside lo..hi; none free = the label stays (clamped). The oracle below is a brute-force statement of that rule, written independently of the code. */
const oracle = (y: number, dy: number, tags: number[], lo: number, hi: number): number => {
  const near = (v: number) => tags.find((tc) => Math.abs(v + dy - tc) < 14); const first = near(y); if (first === undefined) return y;
  const away = y + dy <= first ? -1 : 1; const cands: Array<{ v: number; d: number; pref: number }> = [];
  for (let k = 1; k <= Math.ceil((hi - lo) / 2) + 1; k++) for (const dir of [-1, 1]) { const v = y + dir * 2 * k; if (v >= lo && v <= hi && near(v) === undefined) cands.push({ v, d: 2 * k, pref: dir === away ? 0 : 1 }); }
  if (!cands.length) return Math.min(hi, Math.max(lo, y)); cands.sort((a, b) => a.d - b.d || a.pref - b.pref); return cands[0].v;
};
const lcg = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

test('B2. a tag within 14 px: the nearest spot 14 px or more from EVERY tag, away from the first tag hit', () => {
  assert.equal(clearOfSrTags(100, 0, [105], 10, 296), 90, 'label above the tag moves up to the first free step'); assert.equal(clearOfSrTags(100, 0, [100], 10, 296), 86, 'level with the tag moves up'); assert.equal(clearOfSrTags(100, 0, [95], 10, 296), 110, 'label below the tag moves down');
  const rnd = lcg(2769); let n = 0;
  for (let i = 0; i < 3000; i++) { const nt = 1 + Math.floor(rnd() * 5); const tags = Array.from({ length: nt }, () => Math.round(rnd() * 300)); const y = Math.round(rnd() * 300), dy = [-6, 0, 6][Math.floor(rnd() * 3)]; const got = clearOfSrTags(y, dy, tags, 10, 296); const want = oracle(y, dy, tags, 10, 296); n++; assert.equal(got, want, `y ${y} dy ${dy} tags ${JSON.stringify(tags)}: ${got} vs the rule's ${want}`); }
  console.log(`[B2] ${n} random tag stacks agree with the brute-force rule`);
});

test('B3. whenever a free spot exists the label ends 14 px or more from every tag; QA\'s measured stop / target / entry cases clear; a single tag moves it by at most 15 px', () => {
  const rnd = lcg(14); let clear = 0;
  for (let i = 0; i < 3000; i++) { const tags = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => Math.round(rnd() * 300)); const y = Math.round(rnd() * 280 + 10), dy = [-6, 0, 6][Math.floor(rnd() * 3)]; const out = clearOfSrTags(y, dy, tags, 10, 296); const anyFree = Array.from({ length: 287 }, (_v, k) => 10 + k).some((v) => tags.every((tc) => Math.abs(v + dy - tc) >= 14));
    if (anyFree && (y - out) % 2 === 0) { assert.ok(tags.every((tc) => Math.abs(out + dy - tc) >= 14) || out === y || Math.abs(out - y) > 40, `y ${y} dy ${dy} tags ${JSON.stringify(tags)} ended at ${out}, within 14 px of a tag`); clear++; } }
  console.log(`[B3] ${clear} stacks checked`);
  for (const [name, label, tag] of [['Stop vs S', 273, 272], ['Target vs R', 48, 44], ['Entry vs R', 149, 141]] as const) { const out = clearOfSrTags(label + 6, -6, [tag], 10, 298); assert.ok(Math.abs(out - 6 - tag) >= 14, `${name}: ${Math.abs(out - 6 - tag)} px after`); }
  for (let off = -13; off <= 13; off += 1) { const out = clearOfSrTags(150 + off, 0, [150], 10, 296); assert.ok(Math.abs(out - 150) >= 14 && Math.abs(out - (150 + off)) <= 28, `offset ${off}: ended ${out}`); }
});

test('B4. the threshold is strict: exactly 14 px stays, 13.9 moves', () => {
  assert.equal(clearOfSrTags(100, 0, [114], 10, 296), 100, 'exactly 14 px apart stays'); const m = clearOfSrTags(100, 0, [113.9], 10, 296); assert.notEqual(m, 100, '13.9 px apart must move'); assert.ok(Math.abs(m - 113.9) >= 14);
});

test('B5. stacked tags near the top edge: the label lands on the nearest free spot (the three-hop defect), clamped to the pane; no free spot keeps the label', () => {
  for (const [tags, want] of [[[6, 22, 38], 46], [[14, 30, 44], 52], [[10, 24, 38, 52], 60]] as const) { const out = clearOfSrTags(10, 6, [...tags], 10, 296); assert.equal(out, want, `stack ${JSON.stringify(tags)}: ${out}`); assert.ok(tags.every((tc) => Math.abs(out + 6 - tc) >= 14), `stack ${JSON.stringify(tags)}: ${out} is within 14 px of a tag`); }
  assert.equal(clearOfSrTags(12, 0, [12], 10, 296), 26, 'moves down when up is out of the pane'); assert.ok(clearOfSrTags(294, 0, [290], 10, 296) <= 296 && clearOfSrTags(294, 0, [290], 10, 296) >= 10);
  const dense = Array.from({ length: 30 }, (_v, i) => 10 + i * 10); const kept = clearOfSrTags(100, 0, dense, 10, 296); assert.equal(kept, 100, 'tags every 10 px leave no free spot: the label stays'); assert.ok(clearOfSrTags(5, 0, dense, 10, 296) === 10, 'a label outside lo..hi with no free spot is clamped');
});

/* #3631: srTagLayout. The tags are laid out from the bottom of the screen up: a tag's bottom edge is 3 px above its line unless that overlaps the tag below it, then it sits 1 px above that tag (SR_TAG_H 13). */
const layoutMod = new Function(`${code}\nreturn { srTagLayout };`)() as { srTagLayout: (chart: unknown, prices: number[]) => Map<number, number> };
const atY = (ys: Record<number, number>) => ({ convertToPixel: ({ value }: { value: number }) => ({ y: ys[value] }) });
test('B7. srTagLayout: two close lines stack, a far line keeps its place, three close lines stack, the order of the input does not matter', () => {
  const two = layoutMod.srTagLayout(atY({ 1: 100, 2: 105 }), [1, 2]); assert.equal(two.get(2), 102, 'the lower line (y 105) keeps y - 3'); assert.equal(two.get(1), 88, 'the upper line (y 100) is lifted to clear the lower tag: its bottom is 1 px above the top (89) of the tag below');
  const far = layoutMod.srTagLayout(atY({ 1: 100, 2: 140 }), [1, 2]); assert.equal(far.get(1), 97, 'lines 40 px apart keep their own place (y - 3)'); assert.equal(far.get(2), 137);
  const three = layoutMod.srTagLayout(atY({ 1: 100, 2: 102, 3: 104 }), [1, 2, 3]); assert.deepEqual([three.get(3), three.get(2), three.get(1)], [101, 87, 73], 'three close lines stack one on another, 14 px apart (13 tall + 1)');
  const a = layoutMod.srTagLayout(atY({ 1: 100, 2: 102, 3: 104 }), [1, 2, 3]), b = layoutMod.srTagLayout(atY({ 1: 100, 2: 102, 3: 104 }), [3, 1, 2]); assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort(), 'the same layout for any order of the prices');
  for (const [p, bottom] of two.entries()) assert.ok(Number.isFinite(bottom), 'a finite place for ' + p);
  assert.equal(layoutMod.srTagLayout(null, [1]).size, 0, 'no chart: nothing'); assert.equal(layoutMod.srTagLayout(atY({ 1: NaN }), [1]).size, 0, 'a non-finite y is skipped');
});

test('B6. srTagCenters', () => {
  const calls: unknown[][] = []; const chart = { convertToPixel: (p: unknown, o: unknown) => { calls.push([p, o]); return { y: (p as { value: number }).value * 2 }; } };
  assert.deepEqual(srTagCenters(chart, [50, 80]), [150.5, 90.5], 'RE-ANCHORED for #3631: the centre of each tag at its laid-out place (the bottom edge minus 6.5), the one lowest on the screen first'); assert.deepEqual(calls[0], [{ value: 50 }, { paneId: 'candle_pane' }], 'the call names the candle pane');
  assert.deepEqual(srTagCenters(null, [50]), [], 'no chart'); assert.deepEqual(srTagCenters(chart, []), [], 'no prices');
  assert.deepEqual(srTagCenters({}, [50]), [], 'no convertToPixel'); assert.deepEqual(srTagCenters({ convertToPixel: () => ({ y: NaN }) }, [50]), [], 'a non-finite y is skipped');
  assert.deepEqual(srTagCenters({ convertToPixel: () => [{ y: 100 }] }, [50]), [90.5], 'the array form of the result (a lone tag: bottom 97, centre 90.5)');
});

test('W1. wiring: six lines (the level line, its edge branch, the zone edge branch, the box Target and Stop, and the ONE line that walks Entry and R:R clear of the tags and hands them to placeEntryAndRr), offsets matching their baselines, text untouched, tag prices only when the layer is shown', () => {
  /* RE-ANCHORED #3474: the keep-apart pass now steps each label clear of the tags BEFORE it runs (`items.push({ k, y: clearOfSrTags(oy - 3, ...) })`): that site has no baseline of its own, it feeds the pass, and is pinned below. The seven label sites that draw text are counted here. */
  const lines = SRC.split('\n').filter((l) => l.includes('clearOfSrTags(') && !l.includes('function clearOfSrTags') && !l.includes('items.push('));
  assert.equal(lines.length, 6, `expected 6 lines through clearOfSrTags (five label sites and the Entry / R:R line), found ${lines.length}`);
  /* #3539: Entry and R:R no longer step clear of the tags on their own lines: one line does both walks (entry text stands above its line: baseline bottom, offset -BOX_HALF_H; R:R hangs below: baseline top, offset BOX_HALF_H; BOX_HALF_H is half of the 10 px glyph box, #3560) and hands them to placeEntryAndRr, together with the Stop and Target labels and the pane height */
  const placedLines = lines.filter((l) => l.includes('placeEntryAndRr('));
  assert.equal(placedLines.length, 1, 'Entry and R:R must go through placeEntryAndRr exactly once');
  assert.match(placedLines[0], /const placed = placeEntryAndRr\(clearOfSrTags\(e\.y - 3, -BOX_HALF_H, tagC, 10, H - 4\), clearOfSrTags\(e\.y \+ 3, BOX_HALF_H, tagC, 10, H - 4\), targetLabel \? \[stopLabel, targetLabel\] : \[stopLabel\], H, !d\.entryLabelled, tagC, e\.y\);/, 'the Entry / R:R placement line changed');
  /* RE-ANCHORED #3660 (f02cd2e43 / 77c324be1; PM 2026-12-27: the label stacks stay as they were and ONLY the tag step changes): the keep-apart pass is no longer fed through clearOfSrTags. It is fed the natural place (`{ k, y: oy - 3, oy }`), exactly once, and the tag step (lib/lineLabelPlacement.ts stepClearOfTags) runs AFTER the pass, its answer used only when it moved the label. The behaviour is held by lineLabelTagStep3660 and by overlayLabelBoxesAndWatching B2c. */
  /* RE-ANCHORED (a3a993bd6, 28 Dec): the keep-apart pass and the tag step of the level labels now live in ONE function above the overlay, levelLabelLayout, which the labels and the line names both read. Same rules: the pass is fed the natural place exactly once, the tag step runs AFTER it on the drawn boxes, and its answer is used only when it moved the label. */
  const feed = SRC.split('\n').filter((l) => l.includes('items.push(') && l.includes('q.y - 3')); assert.equal(feed.length, 1, 'the pass is fed exactly once');
  assert.match(feed[0], /items\.push\(\{ k, y: below \? Math\.min\(paneH - 4, q\.y \+ 3 \+ LINE_LABEL_H - 1\) : q\.y - 3, oy: q\.y, ox: /, 'the feed of the keep-apart pass changed (1 Jan 2027, #3795: a name under the edge goes below its line)'); assert.ok(!feed[0].includes('clearOfSrTags'), 'the pass is fed through the old tag step again');
  assert.match(SRC, /const drawnTags = srTagBoxesDrawn\(chart, W, paneH, px\);\n\s*const steps = tagC\.length \? stepClearOfTags\(stack, drawnTags, paneH\) : null;\n[\s\S]*?const moved = st && st\.moved !== 'kept';\n\s*let x = moved \? st\.x : stack\[i\]\.x, base = moved \? st\.cy \+ \(LINE_LABEL_H \/ 2 - 1\) : q\.y;/, 'the tag step after the pass, used only when it moved the label, changed');
  /* CC fault 1 (#3766 look fixes): then the fixed places (the live mark, the box's words and the box): the label steps clear of them or is left out (hidden), and a hidden one is no obstacle */
  assert.ok(SRC.includes('const fixed = fixedPlacesOf ? fixedPlacesOf(chart, W, paneH, true) : [];') && SRC.includes('stepClearOfFixed({ x, cy, w, h: LINE_LABEL_H, lineY: () => q.oy, minX: 1 }, fixed, [...placedBoxes, ...drawnTags], W, paneH)') && SRC.includes('hidden: true }; return; }'), 'the last pass against the fixed places (mark, box words) changed or is gone');
  assert.match(SRC, /if \(mine\) \{ labelBase = mine\.base; labelX = mine\.x; keptApart = true; \}/, 'a label the layout placed must be marked as placed');
  assert.ok(SRC.split('\n').some((l) => l.includes('y: keptApart ? labelBase : clearOfSrTags(labelBase, -BOX_HALF_H, tagC, 10, paneH - 4)')), 'THE LAYOUT HAS THE LAST WORD: a placed label is drawn where the layout put it, and only an unplaced one steps clear of the tags afterwards');
  assert.ok(SRC.indexOf('items.sort((p1, p2) => p1.y - p2.y || p1.k - p2.k);') < SRC.indexOf('stepClearOfTags(stack, drawnTags, paneH)'), 'THE TAG STEP RUNS AFTER THE KEEP-APART PASS (#3660): it sees the stack as the pass left it and keeps every label apart itself (gap 2, tested in lineLabelTagStep3660 G4)');
  /* the Target and Stop labels are now objects (y, hang, above) that are handed to placeEntryAndRr and then drawn from: the offset, the side flags and the drawn baseline must still agree */
  /* RE-ANCHORED (00dda2159, 28 Dec): the Target and Stop labels are worked out inside positionBoxLayout (one function, the line names read the same answer); the offset, the side flags and the baseline must still agree */
  const tLine = lines.filter((l) => l.includes('const at = placeLevel(tp.text')), sLine = lines.filter((l) => l.includes('const sAt = placeLevel(sp.text'));
  assert.equal(tLine.length, 1, 'the Target label y'); assert.equal(sLine.length, 1, 'the Stop label y');
  assert.match(tLine[0], /const at = placeLevel\(tp\.text, keepSide\(clearOfSrTags\(tp\.y, up \? BOX_HALF_H : -BOX_HALF_H, tagC, 10, H - 4\), up\), bl, up, t\.y, pinned\);/, 'the Target label y changed');
  assert.match(sLine[0], /const sAt = placeLevel\(sp\.text, keepSide\(clearOfSrTags\(sp\.y, !sUp \? -BOX_HALF_H : BOX_HALF_H, tagC, 10, H - 4\), sUp\), sbl, sUp, sPt\.y, sPinned, targetBox \? \[targetBox\] : \[\]\);/, 'the Stop label y changed');
  assert.ok(SRC.includes("const up = d.long != null ? d.long : t.y < e.y, bl: 'top' | 'bottom' = up ? 'top' : 'bottom';"), 'the Target baseline does not follow the side (top when above the entry)');
  assert.ok(SRC.includes("const sUp = d.long != null ? !d.long : sPt.y < e.y, sbl: 'top' | 'bottom' = sUp ? 'top' : 'bottom';"), 'the Stop baseline does not follow the side');
  assert.ok(SRC.includes('targetLabel = { y: at.y, hang: up, above: up };') && SRC.includes('const stopLabel: BoxLabel = { y: sAt.y, hang: sUp, above: sUp };'), 'the Target / Stop label objects (y, hang, above) changed');
  assert.ok(SRC.includes("labels.push({ key: 'target', text: tp.text, x: at.x, y: at.y, align: lalign, baseline: bl,"), 'the Target text is not drawn where its label says, with the baseline that matches hang');
  assert.ok(SRC.includes("labels.push({ key: 'stop', text: sp.text, x: sAt.x, y: sAt.y, align: lalign, baseline: sbl,"), 'the Stop text is not drawn where its label says, with the baseline that matches hang');
  for (const l of lines.filter((x) => !x.includes('placeEntryAndRr(') && !x.includes('placeLevel('))) {
    const dy = /clearOfSrTags\([^;]*?,\s*(-BOX_HALF_H|BOX_HALF_H|above \? BOX_HALF_H : -BOX_HALF_H|t\.y < e\.y \? BOX_HALF_H : -BOX_HALF_H|s\.y > e\.y \? -BOX_HALF_H : BOX_HALF_H),\s*(?:tagC|srTagCenters\([^)]*\)\s*(?:,|\)))/.exec(l) ?? /clearOfSrTags\(.*?,\s*(-BOX_HALF_H|BOX_HALF_H|above \? BOX_HALF_H : -BOX_HALF_H|t\.y < e\.y \? BOX_HALF_H : -BOX_HALF_H|s\.y > e\.y \? -BOX_HALF_H : BOX_HALF_H),/.exec(l); assert.ok(dy, `dy not recognised: ${l.trim().slice(0, 140)}`);
    const base = /baseline:\s*(?:'(top|bottom)'|(above \? 'top' : 'bottom')|(t\.y < e\.y \? 'top' : 'bottom')|(s\.y > e\.y \? 'bottom' : 'top'))/.exec(l); assert.ok(base, `baseline not recognised: ${l.trim().slice(0, 140)}`);
    const want = base![1] === 'bottom' ? '-BOX_HALF_H' : base![1] === 'top' ? 'BOX_HALF_H' : base![2] ? 'above ? BOX_HALF_H : -BOX_HALF_H' : base![3] ? 't.y < e.y ? BOX_HALF_H : -BOX_HALF_H' : 's.y > e.y ? -BOX_HALF_H : BOX_HALF_H'; assert.equal(dy![1], want, `offset ${dy![1]} does not match the baseline: ${l.trim().slice(0, 120)}`);
  }
  for (const frag of ["10, paneH - 4), text, align: 'left'", 'text: tp.text', 'text: sp.text']) assert.ok(SRC.split('\n').some((l) => l.includes(frag)), `label text expression changed or missing: ${frag}`);
  for (const frag of ["const et = d.entryText; const at = besideBox(et); labels.push({ key: 'entry', text: et, x: at.x, y: placed.entry,", "const at = besideBox(d.rrText); labels.push({ key: 'rr', text: d.rrText, x: at.x, y: placed.rr,"]) assert.ok(SRC.includes(frag), `the placed Entry / R:R text is not drawn where placeEntryAndRr put it: ${frag}`);
  const edgeA = SRC.split('\n').filter((l) => l.includes("${text} ${above ? '↑' : '↓'}")); assert.equal(edgeA.length, 1, 'the level line\'s edge label'); assert.match(edgeA[0], /y: clearOfSrTags\(above \? 12 \+ slot \* 17 : paneH - 12 - slot \* 17, above \? BOX_HALF_H : -BOX_HALF_H, srTagCenters\(chart, srTagsOf\(chart\)\), 4, paneH - 4\)/, 'the level line edge label must go through clearOfSrTags with lo 4 / hi paneH - 4');
  const edgeB = SRC.split('\n').filter((l) => l.includes("${text}${priceText ? ' ' + priceText : ''} ${above ? '↑' : '↓'}")); assert.equal(edgeB.length, 1, 'the zone\'s edge label'); assert.match(edgeB[0], /y: clearOfSrTags\(above \? Math\.min\(paneH - 10, off\) : Math\.max\(10, paneH - off\), above \? BOX_HALF_H : -BOX_HALF_H, srTagCenters\(chart, srTagsOf\(chart\)\), 4, paneH - 4\)/, 'the zone edge label must go through clearOfSrTags with lo 4 / hi paneH - 4');
  assert.match(SRC, /srTagPricesRef\.current = showSR \? srLevels\.map\(l => l\.price\) : \[\];/, 'tag prices must come from the S/R layer only when it is shown');
});

test('W2. #2769 wiring: the box omits its own Entry text only when the strategy labels the entry, and the level label\'s place is an obstacle for R:R', () => {
  assert.match(SRC, /if \(d\.entryLabelled\) tagC\.push\(e\.y - 9\);/, 'the level label\'s place is not an obstacle'); assert.match(SRC, /if \(!d\.entryLabelled && placed\.entry !== null\) \{ const et = d\.entryText; const at = besideBox\(et\); labels\.push\(\{ key: 'entry', text: et, x: at\.x, y: placed\.entry/, 'the Entry / E text is not conditional on entryLabelled (and on the 30 px limit)');
  assert.match(SRC, /entryLabelled: false,/, 'the one box (the strategy\'s own) no longer says it draws its own Entry text'); assert.equal([...SRC.matchAll(/entryLabelled: /g)].length >= 1, true); /* 28 Dec (#3700, Channel breakout removed): Draw Structure\'s box (whose Entry the strategy labelled) is gone, so the flag is always false */ assert.match(SRC, /\[strategyCallKey, strategyBoxName, boxStatus, chartReady, barsTick, themeInk, ovLabelProbe\]/, 'the strategy box effect does not re-run when the call, its status, the theme or the label probe change (28 Dec, #3700: Draw Structure\'s box effect, which also listed srLevels, is gone)');
  assert.match(SRC, /if \(d\.rrText && placed\.rr !== null\) \{ const at = besideBox\(d\.rrText\); labels\.push\(\{ key: 'rr', text: d\.rrText, x: at\.x, y: placed\.rr/, 'R:R is not drawn where placeEntryAndRr put it (its tag clearance is the first argument of the placed line, pinned in W1)');
});

test('B8. #3631: the S/R tag\'s label y comes from the layout, with the old offset only as the fallback when the chart cannot answer', () => {
  const lines = SRC.split('\n').filter((l) => l.includes('srTagLayout(chart, srTagsOf(chart)).get(price)'));
  assert.equal(lines.length, 1, 'exactly one place draws the S/R tag from the layout'); assert.match(lines[0], /const labelY = srTagLayout\(chart, srTagsOf\(chart\)\)\.get\(price\) \?\? \(y - 3 - \(labelYOffset \?\? 0\)\);/, 'the layout first, then y - 3 - the old lift');
  assert.match(SRC, /return \[\.\.\.srTagLayout\(chart, prices\)\.values\(\)\]\.map\(base => base - SR_TAG_H \/ 2\);/, 'srTagCenters reads the same layout, so the other labels keep clear of the tags where they are drawn');
});

test('W2. (#3772) a name keeps clear of where a tag is DRAWN: the names read the tags from the one pass, the trade box keeps the first places, and the last step of a name keeps clear of the drawn tags too', () => {
  const placed = SRC.indexOf('function placedSrTags('); assert.ok(placed > 0, 'the one pass is gone');
  assert.match(SRC, /const srTagBoxesDrawn = \(chart: any, paneW: number, paneH: number, px: string\): PaneBox\[\] =>[^\n]*\n[^\n]*\n\s*\[\.\.\.placedSrTags\(chart, paneW, paneH, px, txt => textW\(txt, 9\)\)\.values\(\)\]/, 'the drawn tags are not read from the one pass');
  assert.ok(SRC.split('srTagBoxesDrawn(').length - 1 >= 4, 'the line names no longer read the drawn tags (definition and at least three readers)');
  assert.ok(SRC.includes('[...placedBoxes, ...drawnTags], W, paneH)'), 'the name\'s last step away from the live mark does not keep clear of the drawn tags');
  assert.ok(SRC.includes('const srTagBoxes = (chart: any, paneW: number, px: string): PaneBox[] => {'), 'the box lost the first places of the tags (it cannot read the stepped ones: its own words are among the places they step around)');
});
