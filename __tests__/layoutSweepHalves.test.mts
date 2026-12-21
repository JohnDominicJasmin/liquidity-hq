/* QA: layout.spec.ts "no interactive control is covered, and no graphic renders at zero size" is now TWO tests (first half / second half of ROUTES) and logs every route (2026-12-21; the single 32-route test stalled for its whole 480 s on mobile in two full runs in a row, and a stall named no page).
 *   L1 the halves PARTITION ROUTES: every route is in exactly one half, in order, and the halves differ by at most one route (taken from the real HALF / HALVES lines, run on lengths 1..100 and on the real ROUTES)
 *   L2 the wiring: each half's loop walks its own routes (not ROUTES), prints a start line and a done line per route (so the last start without a done names a stall), and the known set is cut to the half's routes
 *   L3 every known entry whose route is still in ROUTES belongs to exactly one half (a route that left ROUTES is never visited, so its entry is "known, not seen" by design)
 * Proven red by planting defects in the real spec (see the PR comment). NOT covered here: the sweep itself (runner). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const spec = read('qa/e2e/layout.spec.ts');
const shared = read('qa/e2e/_shared.ts');
const ROUTES = [...(/export const ROUTES = \[([\s\S]*?)\] as const;/.exec(shared)?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'([^']+)'/g)].map((m) => m[1]);

const halfLine = /const HALF = (Math\.ceil\(ROUTES\.length \/ 2\));/.exec(spec)?.[1];
const halvesLine = /const HALVES = \[\['first half', (ROUTES\.slice\([^)]*\))\], \['second half', (ROUTES\.slice\([^)]*\))\]\] as const;/.exec(spec);
const halves = (routes: string[]): [string[], string[]] => {
  assert.ok(halfLine && halvesLine, 'CONTROL: the HALF / HALVES lines were not found in layout.spec.ts');
  return new Function('ROUTES', `const HALF = ${halfLine}; return [${halvesLine![1]}, ${halvesLine![2]}];`)(routes) as [string[], string[]];
};

test('L1. the halves partition ROUTES', () => {
  assert.ok(ROUTES.length > 20, `CONTROL: ROUTES was not read (${ROUTES.length} found)`);
  for (const n of [...Array(100).keys()].map((i) => i + 1)) {
    const all = Array.from({ length: n }, (_, i) => `/r${i}`);
    const [a, b] = halves(all);
    assert.deepEqual([...a, ...b], all, `length ${n}: the halves must be ROUTES in order, none lost, none twice`);
    assert.ok(Math.abs(a.length - b.length) <= 1, `length ${n}: halves ${a.length} and ${b.length} differ by more than one`);
  }
  const [a, b] = halves(ROUTES);
  assert.deepEqual([...a, ...b], ROUTES); assert.ok(a.length > 0 && b.length > 0);
});

test('L2. each half walks its own routes, logs start and done per route, and cuts the known set', () => {
  assert.match(spec, /for \(const \[half, halfRoutes\] of HALVES\) test\(`no interactive control is covered, and no graphic renders at zero size \(\$\{half\}\)`/, 'the test is no longer generated once per half');
  const body = spec.slice(spec.indexOf('for (const [half, halfRoutes] of HALVES) test('), spec.indexOf("test('first visit: the consent banner"));
  assert.ok(body.length > 500, 'CONTROL: the body of the sweep was not cut out');
  assert.match(body, /for \(const route of halfRoutes\) \{/, 'the loop walks something other than the half\'s routes');
  assert.ok(!/for \(const route of ROUTES\)/.test(body), 'the sweep walks all of ROUTES again (each half would do the whole job)');
  assert.match(body, /console\.log\(`\[layout\] \$\{testInfo\.project\.name\} \$\{half\} route \$\{step\}\/\$\{halfRoutes\.length\} \$\{route\} start/, 'no start line per route: a stall would name no page');
  assert.match(body, /console\.log\(`\[layout\] \$\{testInfo\.project\.name\} \$\{half\} route \$\{step\}\/\$\{halfRoutes\.length\} \$\{route\} done in/, 'no done line per route: the last start line could not be told from a finished one');
  assert.ok(body.indexOf(' start (') < body.indexOf('await gotoGuarded(page, route'), 'the start line must print BEFORE the page is loaded, or a stall in the load prints nothing');
  assert.match(body, /const known = new Set\(\(KNOWN_OBSCURED\[testInfo\.project\.name\] \?\? \[\]\)\.filter\(k => halfRoutes\.some\(r => k\.startsWith\(`\$\{r\}: `\)\)\)\);/, 'the known set is not cut to the half: the other half\'s entries would all report "not seen"');
  assert.match(body, /test\.setTimeout\(480_000\);/, 'each half keeps its own 480 s');
});

test('L3. every known entry that can still be found belongs to exactly one half', () => {
  const [a, b] = halves(ROUTES);
  const block = spec.slice(spec.indexOf('const KNOWN_OBSCURED_BY_DESIGN'), spec.indexOf('const KNOWN_OBSCURED:'));
  const entries = [...block.matchAll(/^\s+'(\/[^:']*): [^']*',?$/gm)].map((m) => ({ route: m[1], full: m[0].trim() }));
  assert.ok(entries.length >= 10, `CONTROL: known entries were not read (${entries.length})`);
  let live = 0;
  for (const e of entries) {
    if (!ROUTES.includes(e.route)) continue;
    live++;
    const inA = a.some((r) => e.full.slice(1).startsWith(`${r}: `)), inB = b.some((r) => e.full.slice(1).startsWith(`${r}: `));
    assert.equal(Number(inA) + Number(inB), 1, `${e.route}: the entry is in ${Number(inA) + Number(inB)} halves`);
  }
  assert.ok(live >= 5, `CONTROL: only ${live} known entries are for routes still swept`);
});
