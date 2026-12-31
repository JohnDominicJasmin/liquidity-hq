/* QA (1 Jan): a sign-in link brings the visitor back to the page they are on WHEN THEY PRESS IT (#3778, row 307 of #3767). hereNow, the way-back builder and the click handler are cut out of
 * components/SignInReturnLink.tsx and RUN, with the real signInReturnHref / signInWallHref (lib/signInWall.ts) and safeNextPath (lib/safeNext.ts).
 *   A1  a plain press pushes signInReturnHref of the address bar AT THE PRESS (path and query), not of the path the page rendered with; a second press after the address changed pushes the new one
 *   A2  `wall` pushes signInWallHref of the same address, falls back to the given fallback (default /dashboard) for an address that is not a safe path; a link without `wall` gets the bare /login in that case
 *   A3  a modified or non-primary press (ctrl, meta, shift, alt, middle button) is left to the browser: no preventDefault, no push
 *   A4  the caller's own onClick runs first; when it cancels the event nothing is pushed
 *   A5  whatever the address is, the pushed target is /login or /login?...next=<a path on this site> (starts with one slash, never // or /\\, no blanks), also with signup=1
 *   A6  hereNow: the address bar when there is a window, the fallback (or null) before mount
 *   A7  wiring: the rendered href is the same way back from the current path, a caller cannot override it, the press goes through router.push(build(hereNow(pathname)))
 * WHAT IT CANNOT PROVE: the real Next router and Link (the browser cells), that every page renders this component (signInReturnHref3224b R2 and signInWallKeeps3224 S4 pin the call sites). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { signInReturnHref, signInWallHref } from '../lib/signInWall.ts';
import { safeNextPath } from '../lib/safeNext.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('components/SignInReturnLink.tsx');

/* the three stretches of the component, cut out of the source (CONTROL lines say so when an anchor moves) */
const hereA = SRC.indexOf('export function hereNow'); const hereZ = SRC.indexOf('\n}\n', hereA);
assert.ok(hereA >= 0 && hereZ > hereA, 'CONTROL: hereNow was not found in components/SignInReturnLink.tsx');
const HERE = SRC.slice(hereA, hereZ + 3).replace('export function', 'function');
const buildM = /const build = [^\n]*;\n/.exec(SRC);
assert.ok(buildM, 'CONTROL: the `const build = ...` line was not found');
const BUILD = buildM![0];
const OPEN = 'onClick={(e) => {';
const clickA = SRC.indexOf(OPEN); const clickZ = SRC.indexOf('\n      }}', clickA);
assert.ok(clickA >= 0 && clickZ > clickA, 'CONTROL: the onClick handler was not found');
const BODY = SRC.slice(clickA + OPEN.length, clickZ);
const CODE = strip(`${HERE}\n${BUILD}\nconst handler = (e) => {${BODY}\n};`);

type Ev = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean; preventDefault: () => void };
type Win = { location: { pathname: string; search: string } } | undefined;

function setup(o: { wall?: boolean; fallback?: string; pathname: string | null; win: Win; onClick?: (e: Ev) => void }) {
  const pushed: string[] = [];
  const router = { push: (h: string) => { pushed.push(h); } };
  const handler = new Function('signInReturnHref', 'signInWallHref', 'window', 'wall', 'fallback', 'pathname', 'router', 'onClick', `${CODE}\nreturn handler;`)(
    signInReturnHref, signInWallHref, o.win, !!o.wall, o.fallback, o.pathname, router, o.onClick) as (e: Ev) => void;
  return { pushed, handler };
}
function press(over: Partial<Ev> = {}) {
  let prevented = 0;
  const ev: Ev = {
    button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false,
    preventDefault() { prevented++; this.defaultPrevented = true; },
    ...over,
  };
  return { ev, prevented: () => prevented };
}

test('signInReturnLink307 A1. a press pushes the sign-in way back of the address bar at the press, not of the render path', () => {
  const win = { location: { pathname: '/arena', search: '?coin=eth&tf=1h' } };
  const { pushed, handler } = setup({ pathname: '/arena', win });
  const first = press(); handler(first.ev);
  assert.equal(signInReturnHref('/arena'), '/login?next=%2Farena', 'CONTROL: the render path alone would have lost the query');
  assert.deepEqual(pushed, ['/login?next=%2Farena%3Fcoin%3Deth%26tf%3D1h'], 'the press must carry the coin and the timeframe from the address bar');
  assert.equal(first.prevented(), 1, 'the browser must not also follow the link');
  win.location.search = '?coin=sol&tf=4h';   /* a coin switch writes the query without a new path */
  const second = press(); handler(second.ev);
  assert.equal(pushed[1], '/login?next=%2Farena%3Fcoin%3Dsol%26tf%3D4h', 'the second press must read the address as it is now');
});

test('signInReturnLink307 A2. `wall` opens the sign-up with the same way back; an unsafe address falls back (wall) or goes to the bare sign-in (no wall)', () => {
  const win = { location: { pathname: '/arena', search: '?coin=eth&tf=1h' } };
  const w = setup({ wall: true, fallback: '/arena', pathname: '/arena', win }); w.handler(press().ev);
  assert.deepEqual(w.pushed, ['/login?signup=1&next=%2Farena%3Fcoin%3Deth%26tf%3D1h']);
  assert.equal(w.pushed[0], signInWallHref('/arena?coin=eth&tf=1h', '/arena'));
  const bad: Win = { location: { pathname: '//evil.test/x', search: '' } };
  const wb = setup({ wall: true, fallback: '/arena', pathname: '/arena', win: bad }); wb.handler(press().ev);
  assert.deepEqual(wb.pushed, ['/login?signup=1&next=%2Farena'], 'an address that is not a safe path falls back to the fallback');
  const wd = setup({ wall: true, pathname: '/arena', win: bad }); wd.handler(press().ev);
  assert.deepEqual(wd.pushed, ['/login?signup=1&next=%2Fdashboard'], 'no fallback given: the default is /dashboard');
  const nb = setup({ pathname: '/arena', win: bad }); nb.handler(press().ev);
  assert.deepEqual(nb.pushed, ['/login'], 'a sign-in link (no wall) with an unsafe address goes to the bare sign-in');
  for (const here of ['/', '/login', '/login?next=%2Fx', '/auth/callback?code=1']) {
    const n = setup({ pathname: '/x', win: { location: { pathname: here.split('?')[0], search: here.includes('?') ? `?${here.split('?')[1]}` : '' } } }); n.handler(press().ev);
    assert.deepEqual(n.pushed, ['/login'], `${here}: the sign-in pages and the landing page have no page worth returning to`);
  }
});

test('signInReturnLink307 A3. a modified or middle press is left to the browser: no preventDefault, no push; a plain press right after still pushes', () => {
  const win = { location: { pathname: '/liq', search: '' } };
  const { pushed, handler } = setup({ pathname: '/liq', win });
  for (const over of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { button: 2 }] as Array<Partial<Ev>>) {
    const p = press(over); handler(p.ev);
    assert.equal(p.prevented(), 0, `${JSON.stringify(over)}: the browser's own handling (new tab, window, save) must not be cancelled`);
  }
  assert.deepEqual(pushed, [], 'a modified press must not push');
  const plain = press(); handler(plain.ev);
  assert.deepEqual(pushed, ['/login?next=%2Fliq'], 'CONTROL: a plain press pushes');
});

test('signInReturnLink307 A4. the caller\'s own onClick runs first, once, with the event; when it cancels, nothing is pushed', () => {
  const win = { location: { pathname: '/liq', search: '' } };
  const seen: Ev[] = [];
  const keep = setup({ pathname: '/liq', win, onClick: (e) => { seen.push(e); } });
  const p = press(); keep.handler(p.ev);
  assert.equal(seen.length, 1); assert.equal(seen[0], p.ev, 'onClick gets the same event'); assert.deepEqual(keep.pushed, ['/login?next=%2Fliq'], 'an onClick that leaves the event alone still lets the press push');
  const cancel = setup({ pathname: '/liq', win, onClick: (e) => { e.preventDefault(); } });
  const q = press(); cancel.handler(q.ev);
  assert.deepEqual(cancel.pushed, [], 'an onClick that cancels the event stops the push');
  assert.equal(q.prevented(), 1, 'and the cancel happened once, from the caller');
});

test('signInReturnLink307 A5. whatever the address is, the pushed target is /login or a /login next= that is a path on this site', () => {
  const heres: Array<[string, string]> = [['/arena', '?coin=eth&tf=1h'], ['/a b', ''], ['/\\evil.test', ''], ['//evil.test', '/x'], ['/x', '\n'], ['', ''], ['/liq', '?next=https://evil.test'], ['/calc', '?entry=65000#a']];
  for (const wall of [false, true]) {
    for (const [pathname, search] of heres) {
      const { pushed, handler } = setup({ wall, fallback: '/arena', pathname: '/arena', win: { location: { pathname, search } } });
      handler(press().ev);
      assert.equal(pushed.length, 1);
      const m = /^\/login(?:\?(?:signup=1&)?next=([^&]*))?$/.exec(pushed[0]);
      assert.ok(m, `${JSON.stringify([pathname, search])}: ${pushed[0]} is not /login or /login?next=...`);
      if (m![1] !== undefined) {
        const next = decodeURIComponent(m![1]);
        assert.equal(safeNextPath(next, ''), next, `${JSON.stringify([pathname, search])}: next=${next} is not a safe path`);
        assert.ok(next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') && !/\s/.test(next), `next=${next}`);
      }
    }
  }
});

test('signInReturnLink307 A6. hereNow: the address bar when there is a window, the fallback (or null) before mount', () => {
  const run = (win: Win, fallback: string | null | undefined) => new Function('window', 'fallback', `${strip(HERE)}\nreturn hereNow(fallback);`)(win, fallback) as string | null;
  assert.equal(run({ location: { pathname: '/arena', search: '?coin=eth' } }, '/ignored'), '/arena?coin=eth', 'with a window the fallback is not used');
  assert.equal(run({ location: { pathname: '/arena', search: '' } }, null), '/arena');
  assert.equal(run(undefined, '/arena'), '/arena', 'before mount: the render path');
  assert.equal(run(undefined, null), null); assert.equal(run(undefined, undefined), null);
});

test('signInReturnLink307 A7. wiring: the rendered href is the same way back from the current path and cannot be overridden; the press goes through build(hereNow(pathname))', () => {
  assert.ok(SRC.includes("import { signInReturnHref, signInWallHref } from '@/lib/signInWall';"), 'the helpers are not the lib/signInWall ones');
  assert.ok(SRC.includes('const build = (here: string | null) => (wall ? signInWallHref(here, fallback) : signInReturnHref(here));'), 'wall must choose the sign-up way back, otherwise the sign-in one');
  assert.ok(SRC.includes('href={build(pathname)}'), 'the rendered href (new tab, copied link) is not the way back from the current path');
  assert.ok(SRC.indexOf('{...rest}') > 0 && SRC.indexOf('{...rest}') < SRC.indexOf('href={build(pathname)}'), 'a caller\'s href could override the way back (rest must come before href)');
  assert.ok(SRC.includes('router.push(build(hereNow(pathname)));'), 'the press must read the address bar through hereNow');
  assert.ok(SRC.includes('e.preventDefault();'), 'a plain press must cancel the default navigation');
});
