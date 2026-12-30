/* QA: PR #2978 (142m): a read refused as out of date reloads the page ONCE and the read runs again on the reloaded page. The behaviour was measured on a runner build (the probe: one reload, the re-run about
 * 3-7 s after the reload, two POSTs in all, nothing after); these pins hold the rules that keep it from looping or running the wrong read, read from the page source. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appPath } from './_appPath.mts';

const SRC = readFileSync(new URL(`../${appPath('app/arena/page.tsx')}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const at = (s: string) => { const i = SRC.indexOf(s); assert.ok(i >= 0, `not found: ${s}`); return i; };

test('R1. the constants: a two minute loop guard, an eight second settle, a three second wait', () => {
  assert.match(SRC, /const STALE_RELOAD_WINDOW_MS = 120_000;/);
  assert.match(SRC, /const STALE_SETTLE_MS = 8000;/);
  assert.match(SRC, /const STALE_RERUN_MIN_AGE_MS = 3000;/);
});

test('R2. the refusal reloads at most once inside the window, and writes what to run BEFORE it reloads', () => {
  const from = at("sessionStorage.getItem(STALE_RELOADED_KEY)"); /* RE-ANCHORED for #3075: the reload that follows the guard is the NEXT one after it (the Update now button has its own, earlier in the file) */
  const refusal = SRC.slice(from, SRC.indexOf('window.location.reload();', from) + 40); assert.ok(SRC.indexOf('window.location.reload();', from) > from, 'no reload after the loop guard');
  assert.match(refusal, /if \(!\(Date\.now\(\) - last < STALE_RELOAD_WINDOW_MS\)\)/, 'the loop guard is gone');
  const note = refusal.indexOf('sessionStorage.setItem(STALE_RERUN_KEY'), mark = refusal.indexOf('sessionStorage.setItem(STALE_RELOADED_KEY'), reload = refusal.indexOf('window.location.reload()');
  assert.ok(note > 0 && mark > note && reload > mark, 'the note, the loop mark and the reload are not in that order');
  assert.match(refusal, /kind: mode, coin: selectedCoin, tf: readTf, at: Date\.now\(\)/, 'the note does not say which read, coin and timeframe');
});

test('R2b. (#3075) Update now writes the note and the loop mark BEFORE it reloads, with the same note as the automatic reload', () => {
  const u = SRC.slice(at('const updateNow = () => {'), at('const updateNow = () => {') + 600);
  const note = u.indexOf('sessionStorage.setItem(STALE_RERUN_KEY'), mark = u.indexOf('sessionStorage.setItem(STALE_RELOADED_KEY'), reload = u.indexOf('window.location.reload()');
  assert.ok(note > 0 && mark > note && reload > mark, 'Update now: the note, the loop mark and the reload are not in that order');
  assert.match(u, /kind: readMode, coin: selectedCoin, tf: readTf, at: Date\.now\(\)/, 'the Update now note does not say which read, coin and timeframe');
});

const effect = SRC.slice(at('const staleRerunDone = useRef(false);'), at('const staleRerunDone = useRef(false);') + 4500);

test('R3. only a page loaded AFTER the note was written runs it (the old page is about to reload and leaves it)', () => {
  assert.match(effect, /if \(typeof pending\.at === 'number' && pending\.at >= staleMountedAt\.current\) return;/);
});

test('R4. a note older than two minutes, or without a read kind, is dropped and runs nothing', () => {
  assert.match(effect, /if \(!kind \|\| Date\.now\(\) - \(pending\.at \?\? 0\) > STALE_RELOAD_WINDOW_MS\) \{[\s\S]{0,160}removeItem\(STALE_RERUN_KEY\)[\s\S]{0,80}staleRerunDone\.current = true;/);
});

test('R5. a different coin or timeframe runs nothing: kept while the page settles, dropped once it has', () => {
  assert.match(effect, /if \(pending\.coin !== selectedCoin \|\| pending\.tf !== readTf\) \{\s*if \(Date\.now\(\) - staleMountedAt\.current > STALE_SETTLE_MS\) \{[\s\S]{0,140}removeItem\(STALE_RERUN_KEY\)[\s\S]{0,80}staleRerunDone\.current = true;\s*\}\s*return;/);
});

test('R6. the read waits for the page: signed in, plan known, buttons usable, and three seconds of age', () => {
  assert.match(effect, /if \(staleRerunDone\.current \|\| !user \|\| planUnsettled \|\| !tfReady\) return;/);
  assert.match(effect, /if \(runGate\[kind\]\.locked \|\| runGate\[kind\]\.disabled\) return;/);
  assert.match(effect, /if \(age < STALE_RERUN_MIN_AGE_MS\)/);
});

test('R7. the note is removed before the read starts, so a second reload cannot run it twice', () => {
  const afterGate = effect.slice(effect.indexOf('STALE_RERUN_MIN_AGE_MS'));
  const remove = afterGate.indexOf('removeItem(STALE_RERUN_KEY)'), run = afterGate.search(/runStrategy\(|readMarket\(/);
  assert.ok(remove > 0 && run > remove, 'the note is not removed before the read starts');
});
