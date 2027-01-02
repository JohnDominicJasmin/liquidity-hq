/* #2409: overlay labels are boxes in their role colour; the WAIT call box lists the watched levels; the Market Read says how many signals agree.
 *   B1  solidTint (SLICED from KLineProChart and run, with the page background stubbed): an 8% tint of the ink over the background as an opaque rgb(), hex and rgb()/rgba() inks parse, an unparseable ink falls back to the alpha tint, never throws
 *   B2  the label box style: stroke_fill, 1 px border, same-colour text, and the stacking step (15 px, trigger 16 px) is at least the box height (10 px text + 2*2 padding + 2*1 border = 16 with line spacing) so two close labels cannot overlap
 *   B3  role colours: accent for watch/confirm, amber for wrong-if (invalid), neutral for reference
 *   B4  the WAIT "Watching:" list (SLICED from StrategyCallBox and run): only on a wait verdict, only watch and confirm levels (never wrong-if or reference), lowest price first, at most four, none -> empty (so no line)
 *   B5  the Market Read stops asking whether it is a good time to trade: the five keys say "how many signals agree"; no English default still says "best setup", "before you place a trade" or "good time to trade"; the Watching key has an English default and is registered
 * Migration rows (ko/zh/ru/ar, PROD = DEV) are covered by labelMigrationsHeld. WHAT IT CANNOT PROVE: how the boxes look on the canvas (klinecharts text-figure options: the PR says CI-only so far), light theme, 390 px, or overlap in a real chart: the browser cells. */
import test from 'node:test';
import { stepClearOfTags } from '../lib/lineLabelPlacement.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { watchedItems } from '../lib/strategies/chartDrawings.ts';
import { priceText } from '../lib/numberFormat.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const chart = read('components/KLineProChart.tsx'), box = read('components/StrategyCallBox.tsx'), en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

const a = chart.indexOf('const solidTint = '); assert.ok(a > 0, 'CONTROL: solidTint not found'); const b = chart.indexOf('\n        };', a) + '\n        };'.length;
/* the slice is OUR OWN checked-in source, never input; the page background and the alpha helper are stubbed */
const solidTint = new Function('resolveCssColor', 'withAlpha', `${stripTypeScriptTypes(chart.slice(a, b))}\nreturn solidTint;`)((c: string) => (c === 'var(--bg1)' ? '#0b0e14' : c), (css: string, al: number) => `ALPHA(${css},${al})`) as (ink: string, a: number) => string;

test('B1. solidTint: 8% of the ink over the background, opaque; hex and rgb inks parse; unparseable falls back and never throws', () => {
  assert.equal(solidTint('#ffffff', 0.08), 'rgb(' + [0, 1, 2].map((k) => Math.round(255 * 0.08 + [11, 14, 20][k] * 0.92)).join(', ') + ')');
  assert.equal(solidTint('rgb(255, 255, 255)', 0.08), solidTint('#ffffff', 0.08)); assert.equal(solidTint('rgba(255,255,255,0.4)', 0.08), solidTint('#ffffff', 0.08), 'rgba alpha must not change the tint');
  assert.equal(solidTint('#0b0e14', 0.08), 'rgb(11, 14, 20)', 'ink equal to the ground is the ground');
  assert.equal(solidTint('hsl(10 50% 50%)', 0.08), 'ALPHA(hsl(10 50% 50%),0.08)'); assert.doesNotThrow(() => solidTint('', 0.08));
  assert.match(solidTint('#ff0000', 0.08), /^rgb\(\d+, \d+, \d+\)$/);
});
test('B2. the label is a stroke_fill box with a 1 px same-ink border, and the stacking step is not smaller than the box', () => {
  const m = chart.match(/const labelStyles = \(ink: string\) => \(\{([^}]*)\}\);/); assert.ok(m, 'labelStyles not found'); const s = m![1];
  for (const frag of ["style: 'stroke_fill'", 'color: ink', 'size: 10', 'borderSize: 1', 'paddingTop: 2', 'paddingBottom: 2', 'backgroundColor: solidTint(ink, 0.08)', 'borderColor: withAlpha(ink, 0.55)']) assert.ok(s.includes(frag), `the label box lost: ${frag}`);
  const boxH = 10 + 2 + 2 + 2 * 1; const gap = Number(/const GAP = (\d+)/.exec(chart)![1]);
  assert.ok(gap >= boxH - 1, `keep-apart gap ${gap} vs box ${boxH}: two close labels would overlap`);
  assert.equal(chart.split("styles: labelStyles(ink)").length - 1, 2, 'both label figures (level line label and the end label) must use the box style');
});
/* B2b (#3465, QA matrix 2026-12-21: 82 cells with stacked level labels): the REAL keep-apart pass is cut out of KLineProChart and run on label rows. */
test('B2b. close labels are pushed at least GAP apart inside the pane: from the top down, then from the bottom up', () => {
  const a = chart.indexOf('items.sort((p1, p2) => p1.y - p2.y || p1.k - p2.k);'); const z = chart.indexOf('const out: Array<{ x: number; base: number; box: PaneBox; hidden?: boolean } | null> = lv.prices.map(() => null);', a); assert.ok(a > 0 && z > a, 'CONTROL: the keep-apart pass was not found');
  const g0 = chart.lastIndexOf('const GAP = ', a); assert.ok(g0 > 0 && a - g0 < 1500, 'CONTROL: the GAP line was not found'); const decl = `const LINE_LABEL_H = ${/const LINE_LABEL_H = ([^;]+);/.exec(chart)![1]};\n` + chart.slice(g0, chart.indexOf(';', g0) + 1);   /* 1 Jan 2027 (#3795): the pane's lowest baseline is LINE_LABEL_H + 1, so the chart's own label height is handed over */
  const run = new Function('items', 'paneH', `${decl}\n${chart.slice(a, z)}\nreturn { items, GAP, LO, HI };`) as (items: Array<{ k: number; y: number }>, paneH: number) => { items: Array<{ k: number; y: number }>; GAP: number; LO: number; HI: number };
  const ys = (ys: number[], paneH = 300) => run(ys.map((y, k) => ({ k, y })), paneH);
  const tight = ys([100, 102, 104]); const t = tight.items.map((q) => q.y).sort((p, q) => p - q);
  assert.ok(t[1] - t[0] >= tight.GAP && t[2] - t[1] >= tight.GAP, `three labels 2 px apart are not kept ${tight.GAP} apart: ${t}`);
  const top = ys([5, 6]).items.map((q) => q.y).sort((p, q) => p - q); assert.ok(top[0] >= 10 && top[1] - top[0] >= 15, `labels at the top: ${top}`);
  const bot = ys([296, 297], 300).items.map((q) => q.y).sort((p, q) => p - q); assert.ok(bot[1] <= 296 && bot[1] - bot[0] >= 15, `labels at the bottom run out of the pane: ${bot}`);
  const far = ys([40, 200]).items.map((q) => q.y); assert.deepEqual(far, [40, 200], 'labels already far apart must not move');
  /* 16 labels fit the 300 px pane at 15 px (about 19 do); beyond that no rule can keep them apart and inside */
  const crowd = ys(Array.from({ length: 16 }, (_, i) => 100 + i)).items; for (const q of crowd) assert.ok(q.y >= 10 && q.y <= 296, `a label left the pane: ${q.y}`);
});
/* B2c (#3474, owner via PM: "every label is drawn"), RE-ANCHORED #3660 (PM 2026-12-27: the label stacks stay as they were; only the tag step changed): the REAL keep-apart pass runs first, fed the natural places exactly as the chart feeds it, and then the REAL tag step (lib/lineLabelPlacement.ts stepClearOfTags) on the stack the pass left, with the tags as boxes in the chart's right column. Dev's reproduction: lines at 100 / 132 / 148 px with S/R tags at 135 and 160 used to end on 97, 127, 127 (two labels on one place, one hidden). A label a tag moved is clear of every tag and every other label by 2 px; every label is inside the pane; no two labels share a place. */
test('B2c. keep-apart pass, then the tag step: every label inside the pane, no label hides another, a moved label is clear of tags and labels', async () => {
  const { stripTypeScriptTypes } = (await import('node:module')) as unknown as { stripTypeScriptTypes: (source: string) => string };
  const px = chart.match(/const SR_TAG_APART_PX = (\d+);/); assert.ok(px, 'CONTROL: SR_TAG_APART_PX was not found');
  const a = chart.indexOf('items.sort((p1, p2) => p1.y - p2.y || p1.k - p2.k);'); const z = chart.indexOf('const out: Array<{ x: number; base: number; box: PaneBox; hidden?: boolean } | null> = lv.prices.map(() => null);', a); const g0 = chart.lastIndexOf('const GAP = ', a); const decl = `const LINE_LABEL_H = ${/const LINE_LABEL_H = ([^;]+);/.exec(chart)![1]};\n` + chart.slice(g0, chart.indexOf(';', g0) + 1);
  const belowLine = chart.split('\n').find((l) => l.includes('const below = q.y - 3 < LO;'))!; assert.ok(belowLine, 'CONTROL: the edge line was not found');
  const feedLine = chart.split('\n').find((l) => l.includes('items.push(') && l.includes('q.y - 3'))!;
  assert.ok(feedLine && !feedLine.includes('clearOfSrTags'), 'CONTROL: the feeding line was not found, or it goes through the old tag step');   /* RE-ANCHORED 28 Dec (a3a993bd6, PM's list C): the keep-apart pass and the tag step of the level labels now live in levelLabelLayout, above the overlay, which the labels and the line names both read; the pass is the same code under other variable names (p1 / p2, q) and ends where the answer array is made. The behaviour pinned is unchanged. */ assert.ok(feedLine && !feedLine.includes('clearOfSrTags'), 'CONTROL: the feeding line was not found, or it goes through the old tag step');
  const pass = new Function('oys', 'paneH', `${decl}\nconst items = [];\noys.forEach((oy, k) => { const q = { x: 0, y: oy }; ${belowLine.replace(/\/\/.*$/, '').trim()} ${feedLine.replace(/\/\/.*$/, '').trim()} });\n${stripTypeScriptTypes(chart.slice(a, z))}\nreturn { items: items.map((q) => ({ k: q.k, y: q.y, oy: q.oy })), GAP, LO, HI };`) as (oys: number[], paneH: number) => { items: Array<{ k: number; y: number; oy: number }>; GAP: number; LO: number; HI: number };
  const LH = 16, PX = Number(px![1]); const near = (p: { x: number; y: number; w: number; h: number }, q: { x: number; y: number; w: number; h: number }, g: number) => p.x < q.x + q.w + g && q.x < p.x + p.w + g && p.y < q.y + q.h + g && q.y < p.y + p.h + g;
  const both = (oys: number[], tagC: number[], paneH: number) => {
    const r = pass(oys, paneH); const tags = tagC.map((c) => ({ x: 230, y: c - 8, w: 60, h: LH }));
    const stack = r.items.map((q) => ({ x: 200, cy: q.y - (LH / 2 - 1), w: 80, h: LH, touched: tagC.some((tc) => Math.abs(q.oy - 3 - 5 - tc) < PX) || tagC.some((tc) => Math.abs(q.y - 5 - tc) < PX), lineY: () => q.oy, minX: 1 }));
    const out = stepClearOfTags(stack, tags, paneH); const boxes = out.map((o) => ({ x: o.x, y: o.cy - LH / 2, w: 80, h: LH }));
    return { r, tags, out, boxes, paneH };
  };
  const check = (label: string, v: ReturnType<typeof both>) => {
    v.out.forEach((o, i) => {
      assert.ok(v.boxes[i].y >= 0 && v.boxes[i].y + LH <= v.paneH, `${label}: a label left the pane (${o.cy})`);
      if (o.moved === 'kept' || o.moved === 'stuck') return;
      for (const t of v.tags) assert.ok(!near(v.boxes[i], t, 2), `${label}: a moved label (${o.moved}) is within 2 px of a tag`);
      v.boxes.forEach((b, j) => { if (j !== i) assert.ok(!near(v.boxes[i], b, 2), `${label}: a moved label (${o.moved}) is within 2 px of label ${j}`); });
    });
    assert.equal(new Set(v.out.map((o) => `${o.x},${Math.round(o.cy)}`)).size, v.out.length, `${label}: two labels share one place`);
  };
  check('Dev reproduction', both([100, 132, 148], [135, 160], 300));
  assert.equal(both([100, 132, 148], [], 300).out.every((o) => o.moved === 'kept'), true, 'no tags: every label stays where the pass put it');
  for (const [oys, tags] of [[[60, 70, 80, 90], [75, 85]], [[250, 255, 260], [258]], [[20, 24], [22]], [[120, 150], [135, 150]]] as const) check(`${oys}/${tags}`, both([...oys], [...tags], 300));
});
test('B3. role colours: accent for watch/confirm, amber for wrong-if, neutral for reference', () => {
  assert.ok(chart.includes("resolveCssColor(role === 'invalid' ? 'var(--amber)' : role === 'ref' ? 'var(--txt2)' : 'var(--accent)')"), 'the role-to-colour mapping changed');
});
test('B4. the WAIT Watching list is watchedItems(result): wait only; the watch and confirm levels, the zone edges and where each line ends now; nearest to the last close first; at most four; none -> empty', () => {
  const lv = (price: number, role: string) => ({ price, role, labelKey: 'K', labelParams: undefined });
  const zone = (bottom: number, top: number) => ({ bottom, top, labelKey: 'Z' });
  const line = (end: number) => ({ points: [{ time: 1, price: 0 }, { time: 2, price: end }], labelKey: 'L', labelParams: undefined });
  const res = (verdict: string, o: { levels?: unknown[]; zones?: unknown[]; lines?: unknown[] } | undefined, lastClose?: number) => ({ verdict, lastClose, overlay: o ? { levels: [], zones: [], lines: [], ...o } : undefined }) as unknown as Parameters<typeof watchedItems>[0];
  const lvls = [lv(5, 'watch'), lv(1, 'confirm'), lv(9, 'invalid'), lv(3, 'ref'), lv(2, 'watch'), lv(4, 'confirm'), lv(8, 'watch'), lv(0.5, 'invalid')];
  // only watch + confirm levels (never wrong-if or reference), nearest to the last close (4.2) first, at most four
  assert.deepEqual(watchedItems(res('wait', { levels: lvls }, 4.2)).map(i => i.price), [4, 5, 2, 1].map(priceText), 'not (watch+confirm, nearest the close first, max 4)');
  // without a last close the order is lowest first
  assert.deepEqual(watchedItems(res('wait', { levels: lvls })).map(i => i.price), [1, 2, 4, 5].map(priceText));
  // a zone contributes its two edges as one item "bottom - top", ranked by its middle; a line contributes where it ends now
  const mixed = watchedItems(res('wait', { levels: [lv(100, 'watch')], zones: [zone(10, 20)], lines: [line(50)] }, 52));
  assert.deepEqual(mixed.map(i => i.price), [priceText(50), `${priceText(10)} - ${priceText(20)}`, priceText(100)], 'from a last close of 52: the line end (distance 2), then the zone 10 - 20 (middle 15, distance 37), then the level 100 (distance 48)');
  for (const v of ['buy', 'sell']) assert.deepEqual(watchedItems(res(v, { levels: lvls }, 4.2)), [], `a ${v} call lists watched items`);
  assert.deepEqual(watchedItems(res('wait', { levels: [lv(9, 'invalid'), lv(3, 'ref')] }, 4)), [], 'only wrong-if / reference levels must give no line');
  assert.deepEqual(watchedItems(res('wait', undefined)), []); assert.deepEqual(watchedItems(null), []);
  assert.deepEqual(watchedItems(res('wait', { lines: [{ points: [], labelKey: 'L' }, line(NaN)] }, 4)), [], 'an empty or NaN line end must not be named');
  assert.ok(box.includes('const watched = watchedItems(r);') && box.includes('{watched.length > 0 && (') && box.includes('data-testid="strategy-call-watching"') && box.includes("{t('STRAT_WATCHING')}: "), 'the call box does not show watchedItems under its label, or gates it on something else');
});
test('B4b. (row 340) the WAIT Watching list names EVERY drawn line, MA 200 included; levels and zones together stay at the four nearest; nearest to the last close first', () => {
  const lv = (price: number, role: string) => ({ price, role, labelKey: 'K', labelParams: undefined });
  const line = (end: number) => ({ points: [{ time: 1, price: 0 }, { time: 2, price: end }], labelKey: 'L', labelParams: undefined });
  const res = (o: { levels?: unknown[]; zones?: unknown[]; lines?: unknown[] }, lastClose?: number) => ({ verdict: 'wait', lastClose, overlay: { levels: [], zones: [], lines: [], ...o } }) as unknown as Parameters<typeof watchedItems>[0];
  /* (a) a wait with five lines and no levels: five items, nearest to the close first */
  const five = watchedItems(res({ lines: [line(95), line(12), line(56), line(70), line(33)] }, 50));
  assert.deepEqual(five.map((i) => i.price), [56, 33, 70, 12, 95].map(priceText), 'all five lines, nearest to 50 first');
  /* (b) six watch levels and one line: the four nearest levels plus the line, five items, sorted nearest first */
  const levels = [1, 2, 3, 4, 5, 6].map((p) => lv(p, 'watch'));
  const six = watchedItems(res({ levels, lines: [line(100)] }, 3.4));
  assert.equal(six.length, 5, 'four levels and the line'); assert.deepEqual(six.map((i) => i.price), [3, 4, 2, 5, 100].map(priceText), 'the four nearest levels (3, 4, 2, 5), then the far line');
  assert.ok(!six.some((i) => i.price === priceText(1) || i.price === priceText(6)), 'the two farthest levels are cut');
  /* (c) four or fewer items: as before, same order */
  assert.deepEqual(watchedItems(res({ levels: [lv(5, 'watch'), lv(2, 'confirm')], lines: [line(3.5)] }, 4)).map((i) => i.price), [3.5, 5, 2].map(priceText));
  assert.deepEqual(watchedItems(res({ levels: [lv(5, 'watch'), lv(1, 'confirm'), lv(2, 'watch'), lv(4, 'confirm')] }, 4.2)).map((i) => i.price), [4, 5, 2, 1].map(priceText));
  /* five lines and four levels: nine items: four levels (the cap) plus all five lines */
  const nine = watchedItems(res({ levels: [1, 2, 3, 4, 5, 6].map((p) => lv(p, 'watch')), lines: [line(10), line(20), line(30), line(40), line(50)] }, 3.5));
  assert.equal(nine.length, 9, 'four levels and five lines'); for (const p of [10, 20, 30, 40, 50]) assert.ok(nine.some((i) => i.price === priceText(p)), `the line ending at ${p} is named`);
  assert.deepEqual(watchedItems(res({ lines: [] }, 3)), [], 'nothing drawn: no list');
  assert.deepEqual(watchedItems({ verdict: 'buy', lastClose: 3, overlay: { levels: [], zones: [], lines: [line(5)] } } as unknown as Parameters<typeof watchedItems>[0]), [], 'a call lists nothing');
});
test('B5. the Market Read says how many signals agree; no default still promises a best setup or asks about trading; the Watching key is registered', () => {
  /* RE-ANCHORED for #3165 (F12, PM 2026-12-10): the score says how STRONG conditions are, not how many signals agree (it holds no direction); the words follow. */
  assert.equal(en.MARKET_READ_EYEBROW_Q, ' · how strong conditions are'); assert.equal(en.MARKET_READ_SCALE_GOOD, '≥ 70 strong'); assert.equal(en.MARKET_READ_GOOD_TICK_TITLE, 'Strong conditions ≥70');
  assert.match(en.MARKET_READ_TIP, /how strong conditions are/i); assert.match(en.MARKET_READ_TIP, /A description, not advice/);
  assert.doesNotMatch(en.MARKET_READ_TIP, /how many signals agree/i, 'the tip promises agreement again');
  assert.equal(en.DASHBOARD_HINT_BODY, 'Your at-a-glance market read - overall conditions and the signals worth a look.');
  const bad = Object.entries(en).filter(([k, v]) => /^(MARKET_READ_|DASHBOARD_HINT_BODY)/.test(k) && /best setup|before you place a trade|good time to trade|is now a good time/i.test(v)).map(([k, v]) => `${k}: ${v}`); assert.deepEqual(bad, []);
  assert.equal(en.STRAT_WATCHING, 'Watching'); assert.ok(read('lib/labelKeys.ts').includes("'STRAT_WATCHING'"), 'STRAT_WATCHING is not registered');
});
