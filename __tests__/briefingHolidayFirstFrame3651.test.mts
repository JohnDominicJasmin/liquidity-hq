/* QA, #3651 + #3655 (row 188): the Morning Briefing's session card draws its first frame as the RUNNING card, from the server's clock (components/ServerClock.tsx), so it keeps one height when the browser's clock starts. RE-ANCHORED for #3655 (the provider value is the server's time as a number; ServerHolidays is gone). The real SessionCountdown and ServerClock are transpiled (JSX) and server-rendered (a static render runs no effects, so it IS the first frame), the card's own helpers real, only the label hook stubbed.
 *   H1 a server clock on a holiday: the first frame carries the holiday row AND the running card (no hidden placeholder of the widest name); a normal-day clock: no row, the running card; no provider (/hours): the held copy, no holiday row, as before
 *   H2 the first render uses the SERVER's time, never the browser's: a holiday server clock shows the row whatever Date.now() says, a normal-day server clock shows none although the browser's clock is on a holiday
 *   H3 the session in the first frame is the server's: two server times in different sessions give two different cards; the same server time gives the same card whatever Date.now() says; several holidays are joined as before
 *   H4 the browser's clock takes over before the first paint (a layout effect sets nowMs from Date.now()), the ticking stays in a plain effect, the card is "live" with a server time or once mounted
 *   H5 the layout passes the server's time on all three return paths from one Date.now(); /hours has no provider; the old ServerHolidays provider is gone
 * Each cell is proven by a planted fault (qa plant batch). The pixel heights (390 and 1280, en ko zh ru, a holiday and a normal day, hydration with the browser on the same day and a day ahead, and returning after a session change) are the browser cells (qa/e2e/briefing-holiday-3651.spec.ts). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = path.dirname(fileURLToPath(import.meta.url));
const TREE = path.resolve(here, '..');
const req = createRequire(path.join(TREE, 'package.json'));
const React = req('react');
const { renderToStaticMarkup } = req('react-dom/server');
const read = (rel: string) => readFileSync(path.join(TREE, rel), 'utf8').replace(/\r\n/g, '\n');
const transpile = (src: string) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;

const cache = new Map<string, { exports: Record<string, unknown> }>();
const clock = { now: Date.UTC(2026, 11, 22, 15, 0, 0) };   // a normal Tuesday
const mocks: Record<string, unknown> = {
  '@/lib/labels': { useLabels: () => ({ t: (k: string, v?: Record<string, unknown>) => (v ? `${k}(${Object.values(v).join('|')})` : k), locale: 'en' }) },
};
function load(rel: string): Record<string, unknown> {
  const hit = cache.get(rel); if (hit) return hit.exports;
  const m = { exports: {} as Record<string, unknown> }; cache.set(rel, m);
  const r = (id: string): unknown => { if (id in mocks) return mocks[id]; if (id.startsWith('.')) { const target = path.posix.join(path.posix.dirname(rel), id); for (const cand of [target, target + '.ts', target + '.tsx']) { let found = false; try { found = /\.(ts|tsx)$/.test(cand) && readFileSync(path.join(TREE, cand)).length > 0; } catch { /* next */ } if (found) return load(cand); } } if (id.startsWith('@/')) { const base = id.slice(2); for (const ext of ['.ts', '.tsx']) { let found = false; try { readFileSync(path.join(TREE, base + ext)); found = true; } catch { /* next */ } if (found) return load(base + ext); } } return req(id); };
  new Function('exports', 'module', 'require', transpile(read(rel)))(m.exports, m, r); return m.exports;
}
const Card = load('components/SessionCountdown.tsx').default as never;
const { default: Provider } = load('components/ServerClock.tsx') as { default: never };
const RealDate = Date;
function at(ms: number) { clock.now = ms; (globalThis as { Date: unknown }).Date = class extends RealDate { constructor(...a: unknown[]) { super((a.length ? a[0] : clock.now) as number); } static now() { return clock.now; } } as unknown as DateConstructor; }
function render(serverNow: number | undefined, browserMs = Date.UTC(2026, 11, 22, 15, 0, 0)) {
  at(browserMs); try { const card = React.createElement(Card); return renderToStaticMarkup(serverNow !== undefined ? React.createElement(Provider, { now: serverNow }, card) : card); } finally { (globalThis as { Date: unknown }).Date = RealDate; }
}
const HOLIDAY = Date.UTC(2026, 11, 25, 15, 0, 0), NORMAL_NY = Date.UTC(2026, 11, 22, 15, 0, 0), NORMAL_NIGHT = Date.UTC(2026, 11, 22, 3, 0, 0);
const hasRow = (html: string) => /SESSION_COUNTDOWN_HOLIDAY_ITEM/.test(html);
const placeholder = (html: string) => /visibility:hidden/.test(html);

test('H1. a server clock on a holiday draws the row and the running card in the first frame; the held copy is kept without a provider', () => {
  const hol = render(HOLIDAY); assert.equal(hasRow(hol), true, 'the holiday row is in the first frame'); assert.match(hol, /SESSION_COUNTDOWN_HOLIDAY_ITEM\(SESSION_REGION_NY\|SESSION_HOL_CHRISTMAS_DAY\)/, 'the region and the holiday\'s name'); assert.equal(placeholder(hol), false, 'no hidden placeholder: this is the running card');
  const normal = render(NORMAL_NY); assert.equal(hasRow(normal), false, 'a normal-day clock: no holiday row'); assert.equal(placeholder(normal), false, 'the running card on a normal day too');
  const held = render(undefined); assert.equal(hasRow(held), false, 'no provider (/hours): no holiday row before the clock'); assert.equal(placeholder(held), true, 'no provider: the held copy with its hidden placeholder, as before');
});

test('H2. the first render uses the server\'s time, never the browser\'s', () => {
  assert.equal(hasRow(render(HOLIDAY, NORMAL_NY)), true, 'a holiday server clock shows the row although the browser is on a normal day'); assert.equal(hasRow(render(NORMAL_NY, HOLIDAY)), false, 'a normal-day server clock shows none although the browser clock is on a holiday: the first render matches the server HTML');
  assert.equal(render(NORMAL_NY, HOLIDAY), render(NORMAL_NY, NORMAL_NIGHT), 'the markup does not depend on the browser clock at all');
});

test('H3. the session in the first frame is the server\'s; several holidays are joined as before', () => {
  const day = render(NORMAL_NY), night = render(NORMAL_NIGHT); assert.notEqual(day, night, 'two server times in different sessions give two different first frames'); assert.equal(render(NORMAL_NY, HOLIDAY), day, 'the same server time gives the same card whatever the browser says');
  const two = render(Date.UTC(2026, 11, 25, 15, 0, 0)); assert.match(two, /SESSION_COUNTDOWN_HOLIDAY_ITEM\([^)]*\), SESSION_COUNTDOWN_HOLIDAY_ITEM\(/, 'NY and London joined with a comma and a space');
});

test('H4. the browser\'s clock takes over before the first paint; the ticking stays in an effect', () => {
  const src = read('components/SessionCountdown.tsx'); assert.match(src, /const serverNow = useContext\(ServerClockContext\);\s*const \[nowMs, setNowMs\] = useState\(\(\) => serverNow \?\? Date\.now\(\)\);\s*const live = mounted \|\| serverNow != null;/, 'the first render uses the server time; live with a server time or once mounted');
  assert.match(src, /useLayoutEffect\(\(\) => \{\s*setMounted\(true\);\s*setNowMs\(Date\.now\(\)\);\s*\}, \[\]\);/, 'the browser clock is set in a layout effect (with mounted), before the paint'); assert.match(src, /useEffect\(\(\) => \{\s*const id = setInterval\(\(\) => setNowMs\(Date\.now\(\)\), 1000\);\s*return \(\) => clearInterval\(id\);/, 'the interval stays in the plain effect');
  assert.equal(/\bmounted &&|!mounted\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), false, 'no block still waits on mounted alone: they read live');
});

test('H5. the layout passes the server time on every path from one call; /hours has no provider; ServerHolidays is gone', () => {
  const lay = read('app/(main)/briefing/layout.tsx'); assert.match(lay, /const now = Date\.now\(\);/); assert.equal([...lay.matchAll(/<ServerClock now=\{now\}>/g)].length, 3, 'English, no label table, and the seeded labels'); assert.equal(/<>\{children\}<\/>/.test(lay), false, 'a path without the provider is back');
  assert.equal(/ServerClock/.test(read('app/(main)/hours/page.tsx')), false, '/hours is unchanged: no provider'); let gone = false; try { readFileSync(path.join(TREE, 'components/ServerHolidays.tsx')); } catch { gone = true; } assert.equal(gone, true, 'the old provider file is gone'); assert.equal(/ServerHolidays/.test(lay + read('components/SessionCountdown.tsx')), false, 'nothing refers to it');
});
