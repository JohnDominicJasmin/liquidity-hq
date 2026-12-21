/* QA: the long route sweeps name the page a stall sits on (2026-12-21; full regression 50727809209 had text-under-control sit 15 min with no stall line, the layout sweep stalled 3 runs in a row).
 *   W1 text-under-control, contrast dark and contrast light: guardedSweep gets a label (so every route prints start / done), the page is opened and closed through timed() (so a hang outside a route is named too)
 *   W2 layout.spec first-visit test: every route prints a start line before the page loads and a done line after
 * The behaviour of the guard itself: __tests__/sweepStall.test.mts. Proven red by planting defects in the real specs (see the PR comment). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('W1 the three guarded sweeps are labelled and open / close through timed()', () => {
  const tuc = read('qa/e2e/text-under-control.spec.ts');
  assert.match(tuc, /import \{ guardedSweep, timed \} from '\.\/_stall';/);
  assert.match(tuc, /const session = await timed\('text-under-control', 'open page', \(\) => preparedPage\(browser, viewport\)\);/, 'opening the first page is not timed');
  assert.match(tuc, /guardedSweep\(\{ session, label: 'text-under-control', routes: ROUTES,/, 'the sweep has no label: its routes print nothing');
  assert.match(tuc, /await timed\('text-under-control', 'close page', \(\) => session\.close\(\)\);/, 'closing the page is not timed');
  const con = read('qa/e2e/contrast.spec.ts');
  assert.match(con, /import \{ guardedSweep, timed \} from '\.\/_stall';/);
  for (const t of ['dark', 'light']) {
    assert.ok(con.includes(`const session = await timed('contrast ${t}', 'open page', () => themedPage(browser, '${t}'));`), `contrast ${t}: opening the first page is not timed`);
    assert.ok(con.includes(`guardedSweep({ session, label: 'contrast ${t}', routes: ROUTES,`), `contrast ${t}: the sweep has no label`);
  }
  assert.equal(con.split("await timed('contrast sweep', 'close page', () => session.close())").length - 1, 2, 'closing the page is not timed in both contrast sweeps');
});

test('W2 the first-visit sweep prints a start line before the load and a done line after', () => {
  const s = read('qa/e2e/layout.spec.ts');
  const body = s.slice(s.indexOf("test('first visit: the consent banner"), s.indexOf("test('first visit: the consent banner") + 2500);
  const start = body.indexOf('first visit route ${step}/${ROUTES.length} ${route} start'), load = body.indexOf('await gotoGuarded(page, route'), done = body.indexOf('first visit route ${step}/${ROUTES.length} ${route} done in');
  assert.ok(start > 0 && done > 0 && load > 0, 'CONTROL: the first-visit log lines or the load were not found');
  assert.ok(start < load, 'the start line must print BEFORE the page loads, or a stall in the load prints nothing');
  assert.ok(done > load, 'the done line must print after the route was measured');
});
