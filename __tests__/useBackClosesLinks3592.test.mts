/* #3592 (batch 12, V7 and PM's P1 to P4): THE ONE HOOK THAT LETS BACK CLOSE A WINDOW. Expectations are PM's asserts on the PR, written as literals.
 * WHAT RUNS: the REAL lib/useBackCloses.ts (types stripped), its React hooks and the router replaced by a three-line harness, on a small model of the browser's history (a list of entries, back() fires popstate on the next tick) and of the page's links.
 *   A  a window opens: ONE step is pushed; closing it by anything but Back takes that step away again (history.back), once
 *   B  Back closes the window and leaves the page alone
 *   C  P1 a link to the page already open (same path, no query of its own) is left to its own handler: the hook does nothing
 *   D  P3 only a link INSIDE the window is handled (closes the window without taking its step, then router.replace); a link outside it, or a window with no container (the upgrade checkout, P2), is left alone
 *   E  modified clicks, other sites, new-tab links and downloads are the browser's
 *   F  P4 Back while the window is busy (close does nothing): its step is put back, so a second Back does not leave the page
 * If the hook is rewritten so that it cannot be cut out, the cell stops with CONTROL "re-point". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { isPlainClick } from '../lib/navClick.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const src = readFileSync(new URL('../lib/useBackCloses.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = src.indexOf('const generation = new Map'); assert.ok(from > 0, 'CONTROL re-point: the hook body was not found');
const code = strip(src.slice(from).replace(/^export /gm, ''));

type Entry = { state: unknown; url: string };
function browser(startUrl = '/arena?coin=eth&tf=1h') {
  const entries: Entry[] = [{ state: null, url: startUrl }]; let idx = 0;
  const winL: Record<string, Array<() => void>> = {}, docL: Record<string, Array<(e: unknown) => void>> = {};
  const loc = () => new URL(entries[idx].url, 'http://localhost');
  const fire = (k: string) => { for (const f of [...(winL[k] ?? [])]) f(); };
  const pending: Array<() => void> = []; let backCalls = 0;
  const history = {
    get state() { return entries[idx].state; }, get length() { return entries.length; },
    pushState(state: unknown, _t: string, url?: string) { entries.splice(idx + 1); entries.push({ state, url: url ?? entries[idx].url }); idx++; },
    back() { backCalls++; if (idx > 0) { idx--; pending.push(() => fire('popstate')); } },
  };
  const window_ = {
    history, get location() { const u = loc(); return { href: u.href, origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash }; },
    addEventListener: (k: string, f: () => void) => { (winL[k] ??= []).push(f); }, removeEventListener: (k: string, f: () => void) => { winL[k] = (winL[k] ?? []).filter((x) => x !== f); },
    dispatchEvent: (e: { type: string }) => { fire(e.type); return true; }, setTimeout: (f: () => void) => { pending.push(f); return 0; },
  };
  const document_ = { addEventListener: (k: string, f: (e: unknown) => void) => { (docL[k] ??= []).push(f); }, removeEventListener: (k: string, f: (e: unknown) => void) => { docL[k] = (docL[k] ?? []).filter((x) => x !== f); } };
  const flush = async () => { for (let i = 0; i < 20 && pending.length; i++) { const f = pending.shift()!; f(); await Promise.resolve(); } };
  const replaced: string[] = []; const router = { replace: (to: string) => { replaced.push(to); entries[idx] = { state: entries[idx].state, url: to }; } };
  class FakeNode { parent: FakeNode | null; href?: string; attrs: Record<string, string>; constructor(parent: FakeNode | null = null, href?: string, attrs: Record<string, string> = {}) { this.parent = parent; this.href = href; this.attrs = attrs; } contains(n: FakeNode): boolean { for (let c: FakeNode | null = n; c; c = c.parent) if (c === this) return true; return false; }
    closest(sel: string): FakeNode | null { for (let c: FakeNode | null = this; c; c = c.parent) if (sel === 'a[href]' && c.href !== undefined) return c; return null; }
    hasAttribute(k: string) { return k in this.attrs; } get target() { return this.attrs.target ?? ''; } }
  const clickEvent = (target: FakeNode, over: Record<string, unknown> = {}) => ({ defaultPrevented: false, button: 0, target, preventDefault() { this.defaultPrevented = true; }, ...over });
  const click = (target: FakeNode, over: Record<string, unknown> = {}) => { const e = clickEvent(target, over); for (const f of docL.click ?? []) f(e); return e; };
  /* the hook, one instance per call; `render` re-runs the effect when its dependencies change, like React */
  const factory = new Function('useEffect', 'useRef', 'useRouter', 'isPlainClick', 'window', 'document', 'Node', 'Element', `${code}\nreturn useBackCloses;`) as (...a: unknown[]) => (open: boolean, close: () => void, id: string, opts?: unknown) => void;
  let cleanup: (() => void) | undefined; let lastDeps: unknown[] | undefined; const refs: Array<{ current: unknown }> = []; let ri = 0;
  const useBackCloses = factory((fn: () => (() => void) | void, deps: unknown[]) => { if (!lastDeps || deps.some((d, i) => d !== lastDeps![i])) { cleanup?.(); lastDeps = deps; cleanup = fn() || undefined; } },
    (v: unknown) => { const r = (refs[ri] ??= { current: v }); ri++; return r; }, () => router, isPlainClick, window_, document_, FakeNode, FakeNode);
  const render = (open: boolean, close: () => void, id: string, opts?: unknown) => { ri = 0; useBackCloses(open, close, id, opts); };
  const unmount = () => { cleanup?.(); cleanup = undefined; lastDeps = undefined; };
  return { entries, history, flush, render, unmount, click, router, replaced, get idx() { return idx; }, get backCalls() { return backCalls; }, loc, popstate: () => fire('popstate'), back: () => { history.back(); }, FakeNode };
}
let uid = 0; const nid = () => `w${++uid}`;

test('A. opening pushes ONE step; closing without Back takes that step away once', async () => {
  const b = browser(); const id = nid(); let open = true; const close = () => { open = false; };
  b.render(true, close, id); assert.equal(b.entries.length, 2, 'opening did not push exactly one step');
  b.render(false, close, id); await b.flush();
  assert.equal(b.backCalls, 1, 'closing by a button must take the step away once'); assert.equal(b.idx, 0);
});
test('B. Back closes the window and leaves the page alone', async () => {
  const b = browser(); const id = nid(); let closed = 0; b.render(true, () => { closed++; }, id);
  b.back(); await b.flush();
  assert.equal(closed, 1, 'Back did not close the window'); assert.equal(b.loc().search, '?coin=eth&tf=1h', 'the page behind the window changed');
});
test('C. P1: a link to the page already open (same path, no query) is left to its own handler', () => {
  const b = browser(); const id = nid(); const box = new b.FakeNode(); const link = new b.FakeNode(box, '/arena'); let closed = 0;
  b.render(true, () => { closed++; }, id, { container: { current: box } });
  const e = b.click(link);
  assert.equal(e.defaultPrevented, false, 'the hook took over a link to the open page'); assert.equal(closed, 0, 'the window closed on a link to the open page'); assert.deepEqual(b.replaced, []);
  assert.equal(b.loc().search, '?coin=eth&tf=1h', 'the coin and timeframe were lost');
});
test('D. P3: a link inside the window closes it without taking its step and replaces the entry; a link outside is left alone', async () => {
  const b = browser(); const id = nid(); const box = new b.FakeNode(); const inside = new b.FakeNode(box, '/markets'); const outside = new b.FakeNode(null, '/markets'); let closed = 0;
  b.render(true, () => { closed++; }, id, { container: { current: box } });
  const o = b.click(outside); assert.equal(o.defaultPrevented, false, 'a link OUTSIDE the window was taken over'); assert.equal(closed, 0, 'a link outside the window closed it'); assert.deepEqual(b.replaced, []);
  const i = b.click(inside); assert.equal(i.defaultPrevented, true, 'a link inside the window was not handled'); assert.equal(closed, 1); assert.deepEqual(b.replaced, ['/markets']);
  b.unmount(); await b.flush(); assert.equal(b.backCalls, 0, 'the step was taken back after the link had replaced it: a Back could cancel the navigation');
});
test('D2. P2: a window with no container (the upgrade checkout) never handles a link and keeps its step', () => {
  const b = browser('/upgrade'); const id = nid(); const link = new b.FakeNode(null, '/refund'); let closed = 0;
  b.render(true, () => { closed++; }, id);
  const e = b.click(link); assert.equal(e.defaultPrevented, false); assert.equal(closed, 0); assert.deepEqual(b.replaced, []); assert.equal(b.entries.length, 2, 'the checkout lost its step');
});
test('E. modified clicks, other sites, new-tab links and downloads are the browser\'s', () => {
  const b = browser(); const id = nid(); const box = new b.FakeNode(); b.render(true, () => {}, id, { container: { current: box } });
  const ctrl = b.click(new b.FakeNode(box, '/markets'), { ctrlKey: true }); assert.equal(ctrl.defaultPrevented, false, 'Ctrl+click was taken over');
  const mid = b.click(new b.FakeNode(box, '/markets'), { button: 1 }); assert.equal(mid.defaultPrevented, false, 'a middle click was taken over');
  const other = b.click(new b.FakeNode(box, 'https://example.com/x')); assert.equal(other.defaultPrevented, false, 'a link to another site was taken over');
  const blank = b.click(new b.FakeNode(box, '/markets', { target: '_blank' })); assert.equal(blank.defaultPrevented, false, 'a new-tab link was taken over');
  const dl = b.click(new b.FakeNode(box, '/f.csv', { download: '' })); assert.equal(dl.defaultPrevented, false, 'a download link was taken over');
  assert.deepEqual(b.replaced, []);
});
test('F. P4: Back while the window is busy (close does nothing): the step is put back, so a second Back does not leave the page', async () => {
  const b = browser(); const id = nid(); let closed = 0; b.render(true, () => { closed++; /* busy: stays open */ }, id);
  assert.equal(b.entries.length, 2);
  b.back(); await b.flush();
  assert.equal(closed, 1, 'CONTROL: Back reached the window'); assert.equal(b.entries.length, 2, 'the busy window did not get its step back'); assert.equal(b.idx, 1, 'the page is not on the window\'s step again');
  b.back(); await b.flush(); assert.equal(b.entries.length, 2, 'the second Back left the page: its step was not put back again');
  assert.equal(b.loc().search, '?coin=eth&tf=1h');
});
test('F2. a window that DID close on Back gets no step back', async () => {
  const b = browser(); const id = nid(); let open = true; b.render(true, () => { open = false; b.render(false, () => {}, id); }, id);
  b.back(); await b.flush(); assert.equal(open, false); assert.equal(b.idx, 0, 'a closed window pushed a step again');
});
