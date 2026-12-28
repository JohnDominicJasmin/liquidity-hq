#!/usr/bin/env node
/* A CHART CANVAS THAT NEVER PAINTS AGAIN (klinecharts 10.0.0-beta3, dist/index.esm.js, class Canvas). Patched at install (package.json postinstall), so
 * every machine and every build runs the same library code.
 *
 * Two places, both in the class that owns one <canvas> (each pane has two: candles, and marks / lines / names):
 *
 *  1. _executeListener(fn) asks for ONE animation frame and, while that frame is pending, ignores later calls. A later call can carry `fn`, the resize
 *     step (_resetPixelRatio: the new size and pixel buffer). Ignoring it leaves _width / _height / _pixelWidth at the old size. From then on every
 *     update(w, h) sees a "different" size, only re-sets the same CSS size and waits for the ResizeObserver, which never fires again because the size no
 *     longer changes. That canvas shows an old picture until the size really changes (no error anywhere; the store holds the right overlays).
 *     PATCH: the latest `fn` is kept and runs in the pending frame. It reads the element's size when it runs, so the latest is the right one.
 *     The frame-pending flag is also cleared in a `finally`, so a throw inside a paint can no longer leave the flag set for good (the same freeze by
 *     another road; our own figures are guarded in KLineProChart.tsx, this covers the library's).
 *
 *  2. update(w, h), size different from _width / _height: it set the CSS size and painted nothing, leaving the paint to the ResizeObserver. _width is
 *     the element's clientWidth (whole pixels), so a pane whose width or height is a fraction is never "the same size" and never painted from here.
 *     PATCH: it also asks for a frame. If the observer reports the new size before that frame, its resize step joins the frame (patch 1); if it does
 *     not (the device pixels did not change), the frame paints at the size the canvas has.
 *
 * Idempotent: a patched file is left alone. If the library's text is not found (a new version), the install FAILS here, so nobody ships an unpatched
 * chart unknowingly; __tests__ can assert the patched text is present. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const MARK = '/* lhq-patch: canvas-paint-1 */';

export const EXECUTE_OLD = `    Canvas.prototype._executeListener = function (fn) {
        var _this = this;
        if (this._requestAnimationId === DEFAULT_REQUEST_ID) {
            this._requestAnimationId = requestAnimationFrame(function () {
                _this._ctx.clearRect(0, 0, _this._width, _this._height);
                fn === null || fn === void 0 ? void 0 : fn();
                _this._listener();
                _this._requestAnimationId = DEFAULT_REQUEST_ID;
            });
        }
    };`;
export const EXECUTE_NEW = `    ${MARK}
    Canvas.prototype._executeListener = function (fn) {
        var _this = this;
        if (fn) { this._pendingFn = fn; }
        if (this._requestAnimationId === DEFAULT_REQUEST_ID) {
            this._requestAnimationId = requestAnimationFrame(function () {
                var f = _this._pendingFn;
                _this._pendingFn = null;
                try {
                    _this._ctx.clearRect(0, 0, _this._width, _this._height);
                    f === null || f === void 0 ? void 0 : f();
                    _this._listener();
                } finally {
                    _this._requestAnimationId = DEFAULT_REQUEST_ID;
                }
            });
        }
    };`;
export const UPDATE_OLD = `            if (!this._supportedDevicePixelContentBox) {
                var pixelRatio = getPixelRatio(this._element);
                this._nextPixelWidth = Math.round(w * pixelRatio);
                this._nextPixelHeight = Math.round(h * pixelRatio);
                this._resetPixelRatio();
            }
        }
        else {
            this._executeListener();
        }`;
export const UPDATE_NEW = `            if (!this._supportedDevicePixelContentBox) {
                var pixelRatio = getPixelRatio(this._element);
                this._nextPixelWidth = Math.round(w * pixelRatio);
                this._nextPixelHeight = Math.round(h * pixelRatio);
                this._resetPixelRatio();
            }
            else {
                this._executeListener();
            }
        }
        else {
            this._executeListener();
        }`;

/** The patched text of the library source `src`. Throws when the expected code is not there exactly once. */
export function patchCanvas(src) {
  if (src.includes(MARK)) return src;
  /* this file may be checked out with CRLF line ends (Windows): the expected and the new text are compared and written with LF, as the library is read */
  const lf = (t) => t.replace(/\r\n/g, '\n');
  const [eo, en, uo, un] = [EXECUTE_OLD, EXECUTE_NEW, UPDATE_OLD, UPDATE_NEW].map(lf);
  for (const [what, old] of [['_executeListener', eo], ['update', uo]]) {
    const n = src.split(old).length - 1;
    if (n !== 1) throw new Error(`klinecharts Canvas.${what}: expected text found ${n} times (library changed?) - the chart patch cannot be applied`);
  }
  return src.replace(eo, () => en).replace(uo, () => un);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const file = join(root, 'node_modules', 'klinecharts', 'dist', 'index.esm.js');
  if (!existsSync(file)) { console.log('[patch-klinecharts] klinecharts not installed, nothing to patch'); process.exit(0); }
  const src = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const out = patchCanvas(src);
  if (out !== src) { writeFileSync(file, out); console.log('[patch-klinecharts] Canvas paint patch applied'); }
  else console.log('[patch-klinecharts] already patched');
}
