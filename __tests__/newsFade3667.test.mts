/* QA, #3667 (row 233): the "more to the right" fade shows only while a row has more, in the colour of what is behind it. The hook runs for real inside a tiny hook runtime (state and effects, written here) over a fake row; the CSS and the wiring are read from the source. The pictures and the colour behind the fade are the browser cells.
 *   H1  useMoreToRight: not attached = false; fits = false; room and not at the end = true; at the end = false; scroll, resize and content changes re-read; one pixel of slack; a row that goes away is no longer watched
 *   H2  right-to-left: false at the row's right end (its start), true once scrolled away from it
 *   C1  .hscroll-fade is hidden without .more, shown with it, ends in var(--fade-to, var(--page-bg)); the matrix fade (.corr-grid-outer::after) the same; reduced motion has no transition
 *   C2  --page-bg: declared for the dark page, the older light design and the terminal light theme (equal to --bg0 there and in the token file); the three body rules read it
 *   C3  the dead rules are gone (.hscroll-fade-panel, .news-scroll-fade, .news-scroll-outer, .news-status-sources) from the CSS and from every component; the chat panel sets its own --fade-to for dark and light
 *   W1  the three rows and the matrix call the hook and put `more` on the outer box; the matrix passes the ref to .corr-grid-wrap
 * Every expected number is written here. NOT here: the colour actually painted behind the fade at 1280 light, and the late Coin buzz row (browser). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url)); const root = path.resolve(here, '..'); const req = createRequire(path.join(root, 'package.json'));
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

/* ───────────── the hook, run for real ───────────── */
type Listener = () => void;
function makeRow(o: { scrollWidth: number; clientWidth: number; scrollLeft: number; rtl?: boolean }) {
  const listeners: Record<string, Listener[]> = {}; const el = { ...o, direction: o.rtl ? 'rtl' : 'ltr', added: 0, removed: 0,
    addEventListener(t: string, f: Listener) { (listeners[t] ??= []).push(f); el.added++; }, removeEventListener(t: string, f: Listener) { listeners[t] = (listeners[t] ?? []).filter((x) => x !== f); el.removed++; }, emit(t: string) { for (const f of [...(listeners[t] ?? [])]) f(); } };
  return el;
}
type Row = ReturnType<typeof makeRow>;
function loadHook() {
  const src = ts.transpileModule(read('lib/useMoreToRight.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  /* a tiny runtime: states by call order, effects run after each render when their deps changed, a state change re-renders */
  const states: unknown[] = []; const effects: Array<{ deps?: unknown[]; cleanup?: (() => void) | void }> = []; let sIdx = 0, eIdx = 0; let result: unknown; let render: () => void = () => {}; let pending = false;
  const react = {
    useState<T>(init: T) { const i = sIdx++; if (!(i in states)) states[i] = init; return [states[i] as T, (v: T) => { if (states[i] !== v) { states[i] = v; schedule(); } }] as const; },
    useEffect(fn: () => (() => void) | void, deps?: unknown[]) { const i = eIdx++; const prev = effects[i]; if (prev && deps && prev.deps && deps.every((d, k) => Object.is(d, prev.deps![k]))) return; queue.push(() => { if (prev?.cleanup) prev.cleanup(); effects[i] = { deps, cleanup: fn() }; }); },
  };
  const queue: Array<() => void> = [];
  function schedule() { if (pending) return; pending = true; Promise.resolve().then(() => { pending = false; render(); }); }
  const m = { exports: {} as { useMoreToRight?: () => [(n: Row | null) => void, boolean] } };
  new Function('exports', 'module', 'require', src)(m.exports, m, (id: string) => (id === 'react' ? react : req(id)));
  const hook = m.exports.useMoreToRight!;
  render = () => { sIdx = 0; eIdx = 0; queue.length = 0; result = hook(); for (const e of queue.splice(0)) e(); };
  render();
  return { get: () => result as [(n: Row | null) => void, boolean], settle: async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); } };
}
/* browser globals the hook asks for */
type Cb = () => void; const observers: { ro: Array<{ cb: Cb; target: Row | null; disconnected: boolean }>; mo: Array<{ cb: Cb; target: Row | null; disconnected: boolean }> } = { ro: [], mo: [] };
let currentRow: Row | null = null;
(globalThis as Record<string, unknown>).getComputedStyle = (e: { direction: string }) => ({ direction: e.direction });
(globalThis as Record<string, unknown>).ResizeObserver = class { rec: { cb: Cb; target: Row | null; disconnected: boolean }; constructor(cb: Cb) { this.rec = { cb, target: null, disconnected: false }; observers.ro.push(this.rec); } observe(t: Row) { this.rec.target = t; } disconnect() { this.rec.disconnected = true; } };
(globalThis as Record<string, unknown>).MutationObserver = class { rec: { cb: Cb; target: Row | null; disconnected: boolean }; constructor(cb: Cb) { this.rec = { cb, target: null, disconnected: false }; observers.mo.push(this.rec); } observe(t: Row) { this.rec.target = t; } disconnect() { this.rec.disconnected = true; } };
void currentRow;

async function attach(o: Parameters<typeof makeRow>[0]) { observers.ro.length = 0; observers.mo.length = 0; const h = loadHook(); const row = makeRow(o); h.get()[0](row); await h.settle(); return { h, row }; }
const fireAll = async (h: ReturnType<typeof loadHook>) => { for (const r of observers.ro) if (!r.disconnected) r.cb(); await h.settle(); };

test('H1. useMoreToRight: not attached false; fits false; room and not at the end true; at the end false; scroll, resize and content re-read; one pixel of slack; a removed row is no longer watched', async () => {
  const h0 = loadHook(); assert.equal(h0.get()[1], false, 'before a row is attached');
  const fits = await attach({ scrollWidth: 300, clientWidth: 300, scrollLeft: 0 }); await fireAll(fits.h); assert.equal(fits.h.get()[1], false, 'a row that fits has no more');
  const slack = await attach({ scrollWidth: 301, clientWidth: 300, scrollLeft: 0 }); await fireAll(slack.h); assert.equal(slack.h.get()[1], false, 'one pixel of room is sub-pixel slack, not more');
  const two = await attach({ scrollWidth: 302, clientWidth: 300, scrollLeft: 0 }); await fireAll(two.h); assert.equal(two.h.get()[1], true, 'two pixels of room: more');
  const { h, row } = await attach({ scrollWidth: 800, clientWidth: 300, scrollLeft: 0 }); await fireAll(h); assert.equal(h.get()[1], true, 'room and at the start: more to the right');
  row.scrollLeft = 200; row.emit('scroll'); await h.settle(); assert.equal(h.get()[1], true, 'scrolled part of the way: still more');
  row.scrollLeft = 500; row.emit('scroll'); await h.settle(); assert.equal(h.get()[1], false, 'at the end (800 - 300 = 500): none');
  row.scrollLeft = 499; row.emit('scroll'); await h.settle(); assert.equal(h.get()[1], false, 'one pixel from the end is the end');
  row.scrollLeft = 480; row.emit('scroll'); await h.settle(); assert.equal(h.get()[1], true, 'scrolled back: it returns');
  row.clientWidth = 900; await fireAll(h); assert.equal(h.get()[1], false, 'the row grew wide enough to fit: the fade goes (resize)');
  assert.ok(observers.mo.length >= 1 && observers.mo.every((m) => m.target === row), 'the content of the row is watched');
  row.clientWidth = 300; row.scrollWidth = 1200; for (const m of observers.mo) if (!m.disconnected) m.cb(); await h.settle(); assert.equal(h.get()[1], true, 'chips were added: more again (content change)');
  h.get()[0](null); await h.settle(); assert.equal(h.get()[1], false, 'a row that goes away: false'); assert.ok(row.removed >= 1, 'its scroll listener was removed'); assert.ok(observers.ro.every((r) => r.disconnected) && observers.mo.every((r) => r.disconnected), 'both observers were disconnected');
});

test('H2. right-to-left: the row starts at its right end, so more is true only once scrolled away from it', async () => {
  const { h, row } = await attach({ scrollWidth: 800, clientWidth: 300, scrollLeft: 0, rtl: true }); await fireAll(h);
  assert.equal(h.get()[1], false, 'Arabic: at the start (the right end) there is no fade');
  row.scrollLeft = -120; row.emit('scroll'); await h.settle(); assert.equal(h.get()[1], true, 'scrolled away from the right end: more');
  row.scrollLeft = -1; row.emit('scroll'); await h.settle(); assert.equal(h.get()[1], false, 'one pixel away is still the start');
  row.scrollLeft = 120; row.emit('scroll'); await h.settle(); assert.equal(h.get()[1], true, 'browsers that report a positive scrollLeft in right-to-left are read by magnitude');
  const rtlSlack = await attach({ scrollWidth: 301, clientWidth: 300, scrollLeft: -50, rtl: true }); await fireAll(rtlSlack.h); assert.equal(rtlSlack.h.get()[1], false, 'one pixel of room is slack in right-to-left too');
  const fit = await attach({ scrollWidth: 300, clientWidth: 300, scrollLeft: -50, rtl: true }); await fireAll(fit.h); assert.equal(fit.h.get()[1], false, 'a row that fits has no more, whatever its scrollLeft');
});

/* ───────────── the CSS ───────────── */
const css = read('app/globals.css');
const rule = (sel: string): string => { const i = css.indexOf(`\n${sel} {`); const j = i < 0 ? css.indexOf(`\n${sel}{`) : i; assert.ok(j >= 0, `no rule for ${sel}`); const end = css.indexOf('}', j); return css.slice(j, end + 1); };

test('C1. the fade: hidden without .more, shown with it, ends in var(--fade-to, var(--page-bg)); the matrix fade the same; no transition with reduced motion', () => {
  const f = rule('.hscroll-fade'); assert.match(f, /opacity:\s*0/, '.hscroll-fade is hidden by default'); assert.match(f, /transition:\s*opacity \.15s/); assert.match(f, /linear-gradient\(to right, transparent, var\(--fade-to, var\(--page-bg\)\)\)/, 'the end colour');
  assert.match(css, /\.hscroll-fade-outer\.more \.hscroll-fade\s*\{\s*opacity:\s*1;\s*\}/, 'shown with .more'); assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.hscroll-fade\s*\{\s*transition:\s*none;\s*\}\s*\}/);
  const c = css.slice(css.indexOf('.corr-grid-outer::after')); assert.match(c.slice(0, 600), /opacity:\s*0/, 'the matrix fade is hidden by default'); assert.match(css, /\.corr-grid-outer\.more::after\s*\{\s*opacity:\s*1;\s*\}/, 'shown with .more'); assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.corr-grid-outer::after\s*\{\s*transition:\s*none;\s*\}\s*\}/);
  assert.match(c.slice(0, 600), /var\(--bg1\)/, 'the matrix fade ends in the matrix panel\'s own colour');
});

test('C2. --page-bg: declared for the dark page, the older light design and the terminal light theme (equal to --bg0 there and in the token file); the three body rules read it', () => {
  assert.match(css, /--page-bg:\s*#06070a;/, 'dark page'); assert.match(css, /--page-bg:\s*#E8EAED;/, 'the older light design'); assert.match(css, /--page-bg:\s*#f7f6f3;/, 'terminal light');
  const bg0Light = /--bg0:\s*(#f7f6f3)\s*;/i.exec(css)?.[1]; assert.equal(bg0Light?.toLowerCase(), '#f7f6f3', 'the terminal light --bg0 is the page colour it was painted with before');
  const tokens = read('lib/terminalTokens.ts'); assert.match(tokens, /'--page-bg':\s*'#06070a'/, 'token file, dark'); assert.match(tokens, /'--page-bg':\s*'#f7f6f3'/, 'token file, light'); assert.match(tokens, /'--bg0':\s*'#f7f6f3'/, 'and --bg0 there is the same');
  assert.ok((css.match(/background:\s*var\(--page-bg\);/g) ?? []).length >= 3, 'the three body rules read var(--page-bg)'); assert.ok(!/body\s*\{[^}]*background:\s*#06070a;/.test(css), 'no body rule paints a hard-coded dark colour any more');
});

test('C3. the dead rules are gone from the CSS and from every component; the chat panel sets its own --fade-to for dark and light', () => {
  for (const dead of ['hscroll-fade-panel', 'news-scroll-fade', 'news-scroll-outer', 'news-status-sources']) {
    assert.ok(!css.includes(dead), `${dead} is still in the CSS`);
    const walk = (dir: string): string[] => readdirSync(path.join(root, dir)).filter((n) => !n.startsWith('.')).flatMap((n) => { const p = `${dir}/${n}`; return statSync(path.join(root, p)).isDirectory() ? (n === 'node_modules' || n === '.next' ? [] : walk(p)) : /\.(tsx?|css)$/.test(n) ? [p] : []; });
    for (const f of [...walk('app'), ...walk('components'), ...walk('lib')]) assert.ok(!read(f).includes(dead), `${dead} is still used in ${f}`);
  }
  const panels = [...css.matchAll(/\.gchat-panel\s*\{[^}]*--fade-to:\s*([^;]+);/g)].map((m) => m[1].trim()); assert.ok(panels.includes('var(--bg1)'), 'dark: the panel colour'); assert.ok(panels.includes('#F0EDE4'), 'light: where the gradient ends at the quick-prompt row');
});

test('W1. the three rows and the matrix call the hook and put `more` on the outer box; the matrix passes the ref to its scroll wrapper', () => {
  const news = read('app/(main)/news/page.tsx'), chat = read('components/GrokChat.tsx'), corr = read('components/CorrelationTerminal.tsx');
  assert.equal((news.match(/useMoreToRight</g) ?? []).length, 2, 'News: the tab bar and the Coin buzz row'); assert.match(news, /hscroll-fade-outer\$\{tabsMore \? ' more' : ''\}/); assert.match(news, /hscroll-fade-outer\$\{more \? ' more' : ''\}/);
  assert.match(chat, /useMoreToRight</); assert.match(chat, /hscroll-fade-outer\$\{quickMore \? ' more' : ''\}/);
  assert.match(corr, /useMoreToRight</); assert.match(corr, /corr-grid-outer\$\{gridMore \? ' more' : ''\}/); assert.match(corr, /className="corr-grid-wrap" ref=\{gridRef\}/, 'the ref is on the wrapper that scrolls');
});
