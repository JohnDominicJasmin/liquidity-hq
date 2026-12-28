/* QA, #3695 "the chart no longer stops painting": the PR's own list, written from the PR text and the library's code, not from the patch.
 *   P1  patchCanvas: the patched library text carries the mark once and both new blocks, loses the old ones, patching twice gives the same text, and it THROWS when either block it needs is missing (a new library version must stop the install, never ship unpatched)
 *   P2  the library's own Canvas class (taken by text from klinecharts' dist) run against a fake page: SHIPPED it freezes on (a) a resize that arrives while a repaint is waiting and (b) a pane whose height is a fraction of a pixel; PATCHED it paints on every update and takes the new size. The shipped result is part of the test (the control: without it the patched result would prove nothing)
 *   P3  a paint that throws leaves the canvas paintable (patched) and freezes it for good (shipped)
 *   P4  the paint guard of our overlays (guardFigures cut out of components/KLineProChart.tsx and run): a figure callback that throws returns no figures, the others still draw, the error is reported once per figure, a good callback passes its arguments and result through
 *   P5  in CI (after npm ci) the installed library carries the patch mark
 * The fake page: clientWidth / clientHeight are the CSS size snapped to whole pixels, the observer reports device-pixel sizes only when they change (layout()), animation frames run by hand (flush()). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { patchCanvas, MARK, EXECUTE_OLD, EXECUTE_NEW, UPDATE_OLD, UPDATE_NEW } from '../scripts/patch-klinecharts.mjs';

const lf = (s: string) => s.replace(/\r\n/g, '\n');
const installed = lf(readFileSync(new URL('../node_modules/klinecharts/dist/index.esm.js', import.meta.url), 'utf8'));
/* the library as it SHIPS: when the checkout was already patched (after npm ci), the two blocks are turned back */
const shipped = installed.includes(MARK) ? installed.replace(lf(EXECUTE_NEW), () => lf(EXECUTE_OLD)).replace(lf(UPDATE_NEW), () => lf(UPDATE_OLD)) : installed;
const patched = patchCanvas(shipped);
const classText = (src: string) => { const a = src.indexOf('var Canvas = /** @class */ (function () {'); const b = src.indexOf('return Canvas;\n}());', a); assert.ok(a > 0 && b > a, 'CONTROL: the Canvas class was found'); return src.slice(a, b + 'return Canvas;\n}());'.length); };

test('P1. patchCanvas: marks, replaces both blocks, is idempotent, throws when a block is missing', () => {
  assert.ok(!shipped.includes(MARK), 'CONTROL: the shipped text has no mark'); assert.ok(shipped.includes(lf(EXECUTE_OLD)) && shipped.includes(lf(UPDATE_OLD)), 'CONTROL: the shipped text has both old blocks');
  assert.equal(patched.split(MARK).length - 1, 1, 'the mark is there exactly once'); assert.ok(patched.includes(lf(EXECUTE_NEW)) && patched.includes(lf(UPDATE_NEW)), 'both new blocks are there'); assert.ok(!patched.includes(lf(EXECUTE_OLD)) && !patched.includes(lf(UPDATE_OLD)), 'both old blocks are gone');
  assert.equal(patchCanvas(patched), patched, 'patching a patched text changes nothing');
  assert.throws(() => patchCanvas(shipped.replace(lf(EXECUTE_OLD), () => lf(EXECUTE_OLD).replace('clearRect', 'clearRectX'))), /expected text found 0 times/, 'a changed _executeListener block must stop the install');
  assert.throws(() => patchCanvas(shipped.replace(lf(UPDATE_OLD), () => lf(UPDATE_OLD).replace('Math.round(w * pixelRatio)', 'Math.floor(w * pixelRatio)'))), /expected text found 0 times/, 'a changed update block must stop the install');
  assert.throws(() => patchCanvas(shipped + '\n' + lf(EXECUTE_OLD)), /found 2 times/, 'a block found twice is not patched blindly');
});

function world(dpr = 1) {
  const frames: Array<() => void> = []; const observers: Array<{ layout: () => void }> = [];
  const el = () => ({ style: {} as Record<string, string>, width: 0, height: 0, ownerDocument: { defaultView: { devicePixelRatio: dpr } },
    get clientWidth() { return Math.round(parseFloat(this.style.width || '0')); }, get clientHeight() { return Math.round(parseFloat(this.style.height || '0')); },
    getContext: () => ({ clearRect() {}, scale() {}, setTransform() {}, save() {}, restore() {} }) });
  class RO { cb: (e: unknown[]) => void; last: string | null = null; t: ReturnType<typeof el> | null = null; constructor(cb: (e: unknown[]) => void) { this.cb = cb; observers.push(this); } observe(t: ReturnType<typeof el>) { this.t = t; } unobserve() {} disconnect() {}
    layout() { if (!this.t) return; const w = Math.round(parseFloat(this.t.style.width || '0') * dpr), h = Math.round(parseFloat(this.t.style.height || '0') * dpr); const k = `${w}x${h}`; if (k === this.last) return; this.last = k; this.cb([{ target: this.t, devicePixelContentBoxSize: [{ inlineSize: w, blockSize: h }] }]); } }
  const env: Record<string, unknown> = { DEFAULT_REQUEST_ID: -1, isValid: (v: unknown) => v !== null && v !== undefined, getPixelRatio: (c: { ownerDocument: { defaultView: { devicePixelRatio: number } } }) => c.ownerDocument.defaultView.devicePixelRatio,
    createDom: () => el(), requestAnimationFrame: (fn: () => void) => { frames.push(fn); return frames.length; }, isSupportedDevicePixelContentBox: () => Promise.resolve(true), ResizeObserver: RO, window: {} };
  return { env, flush: () => { while (frames.length) frames.shift()!(); }, layout: () => observers.forEach((o) => o.layout()) };
}
async function make(src: string, listener?: () => void) {
  const w = world(); const Canvas = new Function(...Object.keys(w.env), `${classText(src)}\nreturn Canvas;`)(...Object.values(w.env)) as new (s: object, l: () => void) => { update: (w: number, h: number) => void; _width: number; _height: number; _pixelWidth: number; _pixelHeight: number };
  let paints = 0; const c = new Canvas({}, () => { paints++; listener?.(); }); await new Promise((r) => setTimeout(r, 0)); return { c, ...w, paints: () => paints };
}
const trigger1 = async (src: string) => { const x = await make(src); x.c.update(300, 200); x.layout(); x.flush(); x.c.update(300, 200); x.c.update(300, 180); x.layout(); x.flush(); for (let i = 0; i < 5; i++) { x.c.update(300, 180); x.layout(); x.flush(); } return x; };
const trigger2 = async (src: string) => { const x = await make(src); x.c.update(300, 180.5); x.layout(); x.flush(); for (let i = 0; i < 5; i++) { x.c.update(300, 180.5); x.layout(); x.flush(); } return x; };

test('P2a. a resize while a repaint is waiting: shipped freezes (2 paints, old size), patched paints 7 of 7 at the new size', async () => {
  const s = await trigger1(shipped), p = await trigger1(patched);
  assert.equal(s.paints(), 2, 'CONTROL: the shipped library paints twice and then never'); assert.equal(s.c._height, 200, 'CONTROL: it still thinks the old height');
  assert.equal(p.paints(), 7, 'patched: every update paints'); assert.deepEqual([p.c._width, p.c._height], [300, 180], 'patched: the canvas takes the new size');
});
test('P2b. a pane with a fractional height: shipped paints once and never again, patched paints every time', async () => {
  const s = await trigger2(shipped), p = await trigger2(patched);
  assert.equal(s.paints(), 1, 'CONTROL: the shipped library paints once'); assert.equal(p.paints(), 6, 'patched: every update paints');
});
test('P2c. further orders: resize then repaint request, three resizes in one waiting frame, a resize with no pending frame', async () => {
  for (const [src, name] of [[patched, 'patched']] as const) {
    const x = await make(src); x.c.update(300, 200); x.layout(); x.flush(); const p0 = x.paints();
    x.c.update(300, 190); x.c.update(300, 170); x.c.update(300, 160); x.layout(); x.flush(); assert.deepEqual([x.c._width, x.c._height], [300, 160], `${name}: three resizes in one frame end at the last size`); assert.ok(x.paints() > p0, `${name}: and painted`);
    x.c.update(320, 160); x.layout(); x.flush(); assert.deepEqual([x.c._width, x.c._height], [320, 160], `${name}: a resize with no frame pending`);
    x.c.update(320, 160); x.flush(); const p1 = x.paints(); x.c.update(320, 160); x.flush(); assert.equal(x.paints(), p1 + 1, `${name}: a plain repaint request paints once`);
  }
  const s = await make(shipped); s.c.update(300, 200); s.layout(); s.flush(); s.c.update(300, 200); s.c.update(300, 150); s.layout(); s.flush(); const before = s.paints(); for (let i = 0; i < 3; i++) { s.c.update(300, 150); s.layout(); s.flush(); } assert.equal(s.paints(), before, 'CONTROL: the shipped library is frozen after the same sequence');
});
test('P3. a paint that throws: shipped never paints again, patched paints on the next update', async () => {
  for (const [src, label, expectOk] of [[shipped, 'shipped', false], [patched, 'patched', true]] as const) {
    let boom = false; const x = await make(src, () => { if (boom) { boom = false; throw new Error('a figure threw'); } });
    x.c.update(300, 200); x.layout(); x.flush(); boom = true; x.c.update(300, 200); try { x.flush(); } catch { /* the frame threw, as a figure would */ }
    const after = x.paints(); x.c.update(300, 200); try { x.flush(); } catch { /* ignore */ }
    assert.equal(x.paints() > after, expectOk, `${label}: the update after a throw ${expectOk ? 'paints' : 'is ignored for good'}`);
  }
});

/* P4: guardFigures, cut out of the component and run */
const K = lf(readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8'));
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
test('P4. the paint guard: a throwing figure returns no figures and is reported once; the rest passes through', () => {
  const a = K.indexOf('const reportedFigureErrors = new Set<string>();'), b = K.indexOf('return out as T;\n}', a); assert.ok(a > 0 && b > a, 'CONTROL: the guard was found in KLineProChart.tsx');
  const src = K.slice(a, b + 'return out as T;\n}'.length).replace(/import\('@sentry\/nextjs'\)[^\n]*\n/, "sentry.push([where, e.message]);\n");
  assert.ok(src.includes('sentry.push'), 'CONTROL: the monitoring call was swapped for the counter');
  const sentry: string[][] = []; const logged: unknown[][] = []; const origErr = console.error; console.error = (...x: unknown[]) => { logged.push(x); };
  try {
    const mk = new Function('sentry', `${strip(src)}\nreturn { guardFigures, reportedFigureErrors };`)(sentry) as { guardFigures: (d: Record<string, unknown>) => Record<string, (...a: unknown[]) => unknown> };
    const calls: unknown[][] = [];
    const g = mk.guardFigures({ name: 'strategyMarker', createPointFigures: () => { throw new Error('bad'); }, createXAxisFigures: (...a: unknown[]) => { calls.push(a); return ['x']; }, totalStep: 3, other: 'kept' });
    assert.deepEqual(g.createPointFigures(1, 2), [], 'a throw draws nothing for that figure'); assert.deepEqual(g.createPointFigures(3), [], 'again, still nothing and still no throw');
    assert.equal(sentry.length, 1, 'reported ONCE for that figure over two throws'); assert.equal(logged.length, 1, 'logged once'); assert.equal(sentry[0][0], 'strategyMarker.createPointFigures', 'the report names the figure');
    assert.deepEqual(g.createXAxisFigures('a', 'b'), ['x'], 'a good callback returns its result'); assert.deepEqual(calls, [['a', 'b']], 'and gets its arguments'); assert.equal((g as unknown as { totalStep: number }).totalStep, 3, 'other fields stay'); assert.equal((g as unknown as { other: string }).other, 'kept');
    const g2 = mk.guardFigures({ name: 'rect', createPointFigures: () => { throw new Error('bad2'); } }); g2.createPointFigures(); assert.equal(sentry.length, 2, 'another figure is reported on its own');
  } finally { console.error = origErr; }
});
test('P5. in CI the installed library carries the patch mark (after npm ci)', { skip: !process.env.CI }, () => { assert.ok(installed.includes(MARK), 'node_modules/klinecharts is not patched: the postinstall did not run'); });
