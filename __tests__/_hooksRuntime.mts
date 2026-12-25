/* A SMALL HOOKS RUNTIME, so the REAL hooks of lib/ (useStrategySignal, useEMAStrategy, useOI1h) can be run in node with a fake clock and a fake network.
 * Not a test file (the name starts with an underscore). The only thing replaced is the module 'react': a resolve hook points it at the runtime below, which keeps state, refs, memo and effects the way a component would
 * (an effect runs after its render and again only when its dependencies change; its cleanup runs before the next run and on unmount; a state change re-renders on the next microtask).
 * USE:  import { mount, flush } from './_hooksRuntime.mts';   then   const h = mount(() => useStrategySignal(...));   h.current is the latest return value; h.rerender(); h.unmount().
 * The caller owns the clock (node:test mock.timers) and the network (globalThis.fetch). Nothing here reads the repository. */
import { register } from 'node:module';

type Slot = { kind: 'state' | 'ref' | 'memo' | 'effect'; v?: unknown; deps?: unknown[]; cleanup?: (() => void) | void };
class Instance<T> {
  slots: Slot[] = []; idx = 0; effects: Array<{ i: number; fn: () => void | (() => void) }> = []; scheduled = false; dead = false; current!: T; renders = 0; fn: () => T;
  constructor(fn: () => T) { this.fn = fn; }
  render() {
    if (this.dead) return;
    RT.cur = this; this.idx = 0; this.effects = [];
    try { this.current = this.fn(); this.renders += 1; } finally { RT.cur = null; }
    for (const e of this.effects) { const s = this.slots[e.i]; if (typeof s.cleanup === 'function') s.cleanup(); s.cleanup = e.fn(); }
  }
  schedule() { if (this.scheduled || this.dead) return; this.scheduled = true; queueMicrotask(() => { this.scheduled = false; this.render(); }); }
}
const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
const RT: { cur: Instance<unknown> | null } & Record<string, unknown> = {
  cur: null,
  useState(init: unknown) {
    const inst = RT.cur!; const i = inst.idx++;
    if (!inst.slots[i]) inst.slots[i] = { kind: 'state', v: typeof init === 'function' ? (init as () => unknown)() : init };
    const s = inst.slots[i];
    return [s.v, (n: unknown) => { const nv = typeof n === 'function' ? (n as (p: unknown) => unknown)(s.v) : n; if (!Object.is(nv, s.v)) { s.v = nv; inst.schedule(); } }];
  },
  useRef(init: unknown) { const inst = RT.cur!; const i = inst.idx++; if (!inst.slots[i]) inst.slots[i] = { kind: 'ref', v: { current: init } }; return inst.slots[i].v; },
  useMemo(fn: () => unknown, deps?: unknown[]) { const inst = RT.cur!; const i = inst.idx++; const s = inst.slots[i]; if (!s || !same(s.deps, deps)) inst.slots[i] = { kind: 'memo', v: fn(), deps }; return inst.slots[i].v; },
  useCallback(fn: unknown, deps?: unknown[]) { return (RT.useMemo as (f: () => unknown, d?: unknown[]) => unknown)(() => fn, deps); },
  useEffect(fn: () => void | (() => void), deps?: unknown[]) {
    const inst = RT.cur!; const i = inst.idx++; const s = inst.slots[i];
    if (!s) { inst.slots[i] = { kind: 'effect', deps }; inst.effects.push({ i, fn }); return; }
    if (!deps || !same(s.deps, deps)) { s.deps = deps; inst.effects.push({ i, fn }); }
  },
  useDeferredValue: (v: unknown) => v,
  useId: () => 'id',
  createContext: (d: unknown) => ({ Provider: null, Consumer: null, _d: d }),
  useContext: (c: { _d: unknown }) => c._d,
  memo: (c: unknown) => c, forwardRef: (c: unknown) => c, Fragment: Symbol('Fragment'), createElement: () => null, startTransition: (f: () => void) => f(),
};
RT.useLayoutEffect = RT.useEffect;
RT.useInsertionEffect = RT.useEffect;
(globalThis as unknown as { __MINI_REACT__: unknown }).__MINI_REACT__ = RT;

register(new URL('./_tsLoader.mjs', import.meta.url));

/** mount a hook: `h.current` is its latest return value, `h.rerender()` runs it again (new props are whatever the closure reads), `h.unmount()` runs the cleanups */
export function mount<T>(fn: () => T) {
  const inst = new Instance(fn); inst.render();
  return {
    get current() { return inst.current; },
    get renders() { return inst.renders; },
    rerender() { inst.render(); },
    unmount() { for (const s of inst.slots) if (s?.kind === 'effect' && typeof s.cleanup === 'function') s.cleanup(); inst.dead = true; },
  };
}
/** let every pending promise and microtask settle (the fake clock does not move) */
export async function flush(rounds = 12) { for (let i = 0; i < rounds; i++) { await new Promise<void>((r) => setImmediate(r)); } }
