/* #2409: overlay labels are boxes in their role colour; the WAIT call box lists the watched levels; the Market Read says how many signals agree.
 *   B1  solidTint (SLICED from KLineProChart and run, with the page background stubbed): an 8% tint of the ink over the background as an opaque rgb(), hex and rgb()/rgba() inks parse, an unparseable ink falls back to the alpha tint, never throws
 *   B2  the label box style: stroke_fill, 1 px border, same-colour text, and the stacking step (15 px, trigger 16 px) is at least the box height (10 px text + 2*2 padding + 2*1 border = 16 with line spacing) so two close labels cannot overlap
 *   B3  role colours: accent for watch/confirm, amber for wrong-if (invalid), neutral for reference
 *   B4  the WAIT "Watching:" list (SLICED from StrategyCallBox and run): only on a wait verdict, only watch and confirm levels (never wrong-if or reference), lowest price first, at most four, none -> empty (so no line)
 *   B5  the Market Read stops asking whether it is a good time to trade: the five keys say "how many signals agree"; no English default still says "best setup", "before you place a trade" or "good time to trade"; the Watching key has an English default and is registered
 * Migration rows (ko/zh/ru/ar, PROD = DEV) are covered by labelMigrationsHeld. WHAT IT CANNOT PROVE: how the boxes look on the canvas (klinecharts text-figure options: the PR says CI-only so far), light theme, 390 px, or overlap in a real chart: the browser cells. */
import test from 'node:test';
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
  const a = chart.indexOf('items.sort((a, b) => a.y - b.y || a.k - b.k);'); const z = chart.indexOf('const mine = items.find(q => q.k === rank);', a); assert.ok(a > 0 && z > a, 'CONTROL: the keep-apart pass was not found');
  const g0 = chart.lastIndexOf('const GAP = ', a); assert.ok(g0 > 0 && a - g0 < 1500, 'CONTROL: the GAP line was not found'); const decl = chart.slice(g0, chart.indexOf(';', g0) + 1);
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
/* B2c (#3474, owner via PM: "every label is drawn"): the REAL tag step (clearOfSrTags) and the REAL keep-apart pass run together, in the order the chart runs them. Dev's reproduction: lines at 100 / 132 / 148 px with S/R tags at 135 and 160 used to end on 97, 127, 127 (two labels on one place, one hidden). */
test('B2c. after the S/R tag step the keep-apart pass has the last word: every label inside the pane, every pair at least GAP apart', async () => {
  const { stripTypeScriptTypes } = (await import('node:module')) as unknown as { stripTypeScriptTypes: (source: string) => string };
  const fnA = chart.indexOf('function clearOfSrTags('); const fnZ = chart.indexOf('\n}\n', fnA) + 3; assert.ok(fnA > 0 && fnZ > fnA, 'CONTROL: clearOfSrTags was not found');
  const px = chart.match(/const SR_TAG_APART_PX = (\d+);/); assert.ok(px, 'CONTROL: SR_TAG_APART_PX was not found');
  const a = chart.indexOf('items.sort((a, b) => a.y - b.y || a.k - b.k);'); const z = chart.indexOf('const mine = items.find(q => q.k === rank);', a); const g0 = chart.lastIndexOf('const GAP = ', a); const decl = chart.slice(g0, chart.indexOf(';', g0) + 1);
  const feedLine = chart.split('\n').find((l) => l.includes('items.push(') && l.includes('clearOfSrTags(oy - 3'))!; assert.ok(feedLine, 'CONTROL: the feeding line was not found');
  const run = new Function('oys', 'tagC', 'paneH', `const BOX_HALF_H = 5;\nconst SR_TAG_APART_PX = ${px![1]};\n${stripTypeScriptTypes(chart.slice(fnA, fnZ))}\n${decl}\nconst items = [];\noys.forEach((oy, k) => { ${feedLine.trim().replace('items.push({ k, y: clearOfSrTags(oy - 3, -BOX_HALF_H, tagC, LO, HI) });', 'items.push({ k, y: clearOfSrTags(oy - 3, -BOX_HALF_H, tagC, LO, HI) });')} });\n${chart.slice(a, z)}\nreturn { ys: items.slice().sort((p, q) => p.k - q.k).map((q) => q.y), GAP, LO, HI };`) as (oys: number[], tagC: number[], paneH: number) => { ys: number[]; GAP: number; LO: number; HI: number };
  const r = run([100, 132, 148], [135, 160], 300);
  const sorted = [...r.ys].sort((p, q) => p - q);
  for (const y of r.ys) assert.ok(y >= r.LO && y <= r.HI, `a label left the pane: ${y}`);
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i] - sorted[i - 1] >= r.GAP, `two labels are ${sorted[i] - sorted[i - 1]} px apart (need ${r.GAP}): ${r.ys}`);
  assert.equal(new Set(r.ys).size, 3, 'three different places: no label hides another');
  const free = run([100, 132, 148], [], 300).ys; for (let i = 1; i < free.length; i++) assert.ok(Math.abs(free[i] - free[i - 1]) >= r.GAP, `no tags: ${free}`);
  for (const [oys, tags] of [[[60, 70, 80, 90], [75, 85]], [[250, 255, 260], [258]], [[20, 24], [22]], [[120, 150], [135, 150]]] as const) { const y = run([...oys], [...tags], 300); const s = [...y.ys].sort((p, q) => p - q); for (const v of y.ys) assert.ok(v >= y.LO && v <= y.HI, `outside the pane: ${y.ys} for ${oys}/${tags}`); for (let i = 1; i < s.length; i++) assert.ok(s[i] - s[i - 1] >= y.GAP, `too close: ${y.ys} for ${oys}/${tags}`); }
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
test('B5. the Market Read says how many signals agree; no default still promises a best setup or asks about trading; the Watching key is registered', () => {
  /* RE-ANCHORED for #3165 (F12, PM 2026-12-10): the score says how STRONG conditions are, not how many signals agree (it holds no direction); the words follow. */
  assert.equal(en.MARKET_READ_EYEBROW_Q, ' · how strong conditions are'); assert.equal(en.MARKET_READ_SCALE_GOOD, '≥ 70 strong'); assert.equal(en.MARKET_READ_GOOD_TICK_TITLE, 'Strong conditions ≥70');
  assert.match(en.MARKET_READ_TIP, /how strong conditions are/i); assert.match(en.MARKET_READ_TIP, /A description, not advice/);
  assert.doesNotMatch(en.MARKET_READ_TIP, /how many signals agree/i, 'the tip promises agreement again');
  assert.equal(en.DASHBOARD_HINT_BODY, 'Your at-a-glance market read - overall conditions and the signals worth a look.');
  const bad = Object.entries(en).filter(([k, v]) => /^(MARKET_READ_|DASHBOARD_HINT_BODY)/.test(k) && /best setup|before you place a trade|good time to trade|is now a good time/i.test(v)).map(([k, v]) => `${k}: ${v}`); assert.deepEqual(bad, []);
  assert.equal(en.STRAT_WATCHING, 'Watching'); assert.ok(read('lib/labelKeys.ts').includes("'STRAT_WATCHING'"), 'STRAT_WATCHING is not registered');
});
