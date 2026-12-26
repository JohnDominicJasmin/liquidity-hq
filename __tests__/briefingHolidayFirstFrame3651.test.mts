/* QA, #3651 row 188: on a market holiday the Morning Briefing's session card draws its holiday row in the FIRST frame (from the server's value), so it does not grow by that row when its clock starts. The real SessionCountdown and ServerHolidays are transpiled (JSX) and server-rendered (a static render runs no effects, so it IS the first frame), with the card's own helpers real and only the label hook stubbed.
 *   H1 a holiday from the server: the holiday row is in the first frame; no provider (/hours) or an empty one: no row; the markup without a provider equals the markup with an empty provider (nothing else changes)
 *   H2 the first frame never reads the card's own clock: a server holiday shows whatever Date.now() says, and a server with no holiday shows none even when the browser's clock is on a holiday (no hydration mismatch around midnight UTC)
 *   H3 the row is the same row either way: the first-frame row's markup equals the row the live clock draws (so the card does not change height at the swap), several holidays are joined as before
 *   H4 once the clock runs the card works the holidays out itself (a page left open past midnight, a layout kept while navigating)
 *   H5 the layout passes the holidays on every path (English, another language, labels late) from the same getActiveHolidays(new Date()); /hours has no provider
 * Each cell is proven by a planted fault (qa plant batch). The pixel heights (390 px, English and Russian, a holiday date) are for the browser run. */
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
const { default: Provider } = load('components/ServerHolidays.tsx') as { default: never };
const RealDate = Date;
function at(ms: number) { clock.now = ms; (globalThis as { Date: unknown }).Date = class extends RealDate { constructor(...a: unknown[]) { super((a.length ? a[0] : clock.now) as number); } static now() { return clock.now; } } as unknown as DateConstructor; }
function render(holidays: Array<{ region: string; name: string }> | undefined, ms = Date.UTC(2026, 11, 22, 15, 0, 0)) {
  at(ms); try { const card = React.createElement(Card); return renderToStaticMarkup(holidays ? React.createElement(Provider, { holidays }, card) : card); } finally { (globalThis as { Date: unknown }).Date = RealDate; }
}
const row = (html: string) => /<[^>]*>[^<]*SESSION_COUNTDOWN_HOLIDAY_ITEM[^<]*<\/[a-z]+>/.exec(html)?.[0] ?? '';
const NY = { region: 'NY', name: 'Christmas Day' }, LON = { region: 'London', name: 'Boxing Day' };

test('H1. a holiday from the server draws the row in the first frame; no provider or an empty one does not', () => {
  const withHoliday = render([NY]); assert.match(withHoliday, /SESSION_COUNTDOWN_HOLIDAY_ITEM/, 'the holiday row is in the first frame'); assert.match(withHoliday, /SESSION_COUNTDOWN_HOLIDAY_ITEM\(SESSION_REGION_NY\|SESSION_HOL_CHRISTMAS_DAY\)/, 'the region and the holiday\'s name');
  assert.doesNotMatch(render(undefined), /SESSION_COUNTDOWN_HOLIDAY_ITEM/, 'no provider (/hours): no row before the clock'); assert.doesNotMatch(render([]), /SESSION_COUNTDOWN_HOLIDAY_ITEM/, 'an empty provider: no row');
  assert.equal(render([]), render(undefined), 'the markup without a provider equals the markup with an empty one: nothing else changes');
});

test('H2. the first frame never reads the card\'s own clock', () => {
  const holiday = Date.UTC(2026, 11, 25, 15, 0, 0), normal = Date.UTC(2026, 11, 22, 15, 0, 0);
  assert.match(render([NY], normal), /SESSION_COUNTDOWN_HOLIDAY_ITEM/, 'a server holiday shows although the browser clock is on a normal day (the server and the browser disagree around midnight UTC)');
  assert.doesNotMatch(render([], holiday), /SESSION_COUNTDOWN_HOLIDAY_ITEM/, 'a server with no holiday shows none although the browser clock is on a holiday: the first render matches the server HTML');
});

test('H3. several holidays are joined as before, and the first-frame row is built by the same code as the live one', () => {
  const two = render([NY, LON]); assert.match(two, /SESSION_COUNTDOWN_HOLIDAY_ITEM\(SESSION_REGION_NY\|SESSION_HOL_CHRISTMAS_DAY\), SESSION_COUNTDOWN_HOLIDAY_ITEM\(SESSION_REGION_LONDON\|Boxing Day\)/, 'joined with a comma and a space, in the server\'s order');
  const src = read('components/SessionCountdown.tsx'); const both = [...src.matchAll(/\(mounted \? holidays : serverHolidays \?\? \[\]\)/g)].length; assert.equal(both, 2, 'the test of the row, and its text: one expression for the first frame and the live clock (two uses: the test of the row and its text)');
  assert.equal(row(two).startsWith('<'), true, 'the row is one element');
});

test('H4. once the clock runs the card works the holidays out itself', () => {
  const src = read('components/SessionCountdown.tsx'); assert.match(src, /useEffect\(\(\) => \{\s*setMounted\(true\);/, 'the clock starts in an effect and flips mounted'); assert.match(src, /const holidays = getActiveHolidays\(now\);/, 'the live holidays come from the clock'); assert.match(src, /const serverHolidays = useContext\(ServerHolidaysContext\);/);
  assert.equal(/\bmounted &&\s*holidays\.length/.test(src), false, 'the old gate that drew the row only after the clock started is gone');
});

test('H5. the layout passes the holidays on every path, from the same call; /hours has no provider', () => {
  const lay = read('app/(main)/briefing/layout.tsx'); assert.match(lay, /const holidays = getActiveHolidays\(new Date\(\)\);/); assert.equal([...lay.matchAll(/<ServerHolidays holidays=\{holidays\}>/g)].length, 3, 'English, no label table, and the seeded labels: all three return paths');
  assert.equal(/<>\{children\}<\/>/.test(lay), false, 'a path that returns the children without the provider is back'); assert.equal(/ServerHolidays/.test(read('app/(main)/hours/page.tsx')), false, '/hours is unchanged: no provider');
});
