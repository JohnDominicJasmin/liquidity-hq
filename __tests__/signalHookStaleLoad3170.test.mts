/* QA: #3170, a signal load for the coin you just left must not write into the new coin's signal or leave a poll timer running (race hunt #1263 B).
 * A CODE-LEVEL pin, not a behaviour test, and it says so: the hook needs a DOM renderer to run its effects and this repo has none (no jsdom / happy-dom / react-test-renderer), and the runner
 * cannot force the race (Binance is blocked on US runners, caches are warm; runs 48438323980 / 48438464180 showed no leaked loop even on dev). PM accepted a code-level word for this one (2026-12-10).
 * What is pinned is the SHAPE that makes the race impossible, so a later edit that brings the old bug back is red:
 *   H1  the coin/timeframe effect owns a `cancelled` flag, declared inside the effect (one per run), set by that effect's own cleanup, and never set back to false
 *   H2  `mountedRef` means the component only: set true on mount, false on unmount, and NOT touched inside the coin/timeframe effect (the old cleanup set it false and the next run true again)
 *   H3  every `mountedRef` check inside the effect also checks `cancelled` (the two awaits after the fetches and the one in scheduleNext)
 *   H4  the poll timer is cleared by the same cleanup, and scheduleNext checks before it arms a timer
 * Each cell has a control that feeds it the OLD shape and expects red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../lib/useEMAStrategy.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** The coin/timeframe effect body: from its own `let cancelled = false;` to the end of its cleanup. */
function effectBody(src: string): string | null {
  const a = src.indexOf('let cancelled = false;'); if (a < 0) return null;
  /* RE-ANCHORED for #3640 (row 216): the effect now also clears the timer inside `tick` (a wake-up reads at once), so the first clearTimeout(timer) is no longer the cleanup's. The body runs to the effect's own dependency list. */
  const end = src.indexOf('}, [coin, tf]);', a); if (end < 0 || src.indexOf('clearTimeout(timer)', a) < 0) return null;
  return src.slice(a, end + 1);
}
function checks(src: string) {
  const out: string[] = [];
  const body = effectBody(src);
  if (!body) return ['H1: no effect with its own cancelled flag, or H4: its cleanup does not clear the timer'];
  const c = code(body);
  if ((src.match(/let cancelled = false;/g) ?? []).length !== 1) out.push('H1: expected exactly one per-run cancelled flag');
  if (!/cancelled = true;/.test(c)) out.push('H1: the cleanup does not set cancelled');
  if (/cancelled = false/.test(c.replace(/^let cancelled = false;/, ''))) out.push('H1: cancelled is set back to false');
  if (/mountedRef\.current\s*=/.test(c)) out.push('H2: the coin/timeframe effect assigns mountedRef');
  const mount = code(src).match(/mountedRef\.current = true;\s*return \(\) => \{ mountedRef\.current = false; \};/g) ?? [];
  if (mount.length !== 1) out.push(`H2: expected one mount effect setting mountedRef true and its cleanup false, found ${mount.length}`);
  const guards = c.match(/[^\n]*mountedRef\.current[^\n]*/g) ?? [];
  if (guards.length !== 3) out.push(`H3: expected 3 mountedRef checks inside the effect, found ${guards.length}`);
  for (const g of guards) if (!/cancelled \|\| !mountedRef\.current/.test(g)) out.push(`H3: a check without cancelled: ${g.trim()}`);
  if (!/clearTimeout\(timer\)/.test(c)) out.push('H4: the cleanup does not clear the timer');
  if (!/return \(\) => \{[^}]*cancelled = true;[^}]*offWake\(\);[^}]*clearTimeout\(timer\)/.test(c)) out.push('H5: the cleanup does not unregister the wake-up (offWake) next to cancelled and the timer');
  const sn = c.indexOf('const scheduleNext'); const st = c.indexOf('setTimeout(', sn);
  if (sn < 0 || st < 0 || !/cancelled \|\| !mountedRef\.current\) return;/.test(c.slice(sn, st))) out.push('H4: scheduleNext arms a timer without checking first');
  return out;
}

test('H1-H4. the signal hook keeps the per-run cancelled shape (#3170)', () => {
  assert.deepEqual(checks(SRC), []);
});

test('controls: each way of bringing the old bug back is flagged', () => {
  const body = effectBody(SRC)!; assert.ok(body, 'CONTROL: the effect was not found');
  const swap = (a: string | RegExp, b: string) => { const s = SRC.replace(a, () => b); assert.notEqual(s, SRC, `CONTROL: the edit ${String(a).slice(0, 40)} matched nothing`); return s; };
  assert.ok(checks(swap('cancelled = true;', 'void 0;')).some((m) => m.startsWith('H1')), 'a cleanup that does not cancel was not flagged');
  assert.ok(checks(swap('cancelled = true;', 'cancelled = true; cancelled = false;')).some((m) => m.startsWith('H1')), 'a flag set back was not flagged');
  assert.ok(checks(swap('let cancelled = false;', 'let cancelled = false; mountedRef.current = true;')).some((m) => m.startsWith('H2')), 'the old mountedRef toggle was not flagged');
  assert.ok(checks(swap('if (cancelled || !mountedRef.current) return;', 'if (!mountedRef.current) return;')).some((m) => m.startsWith('H3') || m.startsWith('H4')), 'a scheduleNext without cancelled was not flagged');
  assert.ok(checks(swap('if (cancelled || !mountedRef.current) return false;', 'if (!mountedRef.current) return false;')).some((m) => m.startsWith('H3')), 'a load answer without cancelled was not flagged');
  assert.ok(checks(swap('if (timer) clearTimeout(timer);', '')).length > 0, 'a cleanup without clearTimeout was not flagged');
  assert.ok(checks(swap('      offWake();\n', '')).some((m) => m.startsWith('H5')), 'a cleanup that leaves the wake-up registered was not flagged');
});
