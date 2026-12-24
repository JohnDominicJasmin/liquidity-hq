/* Mutation check for __tests__/vwapEdgesSweep3545.test.mts (the edges of the UTC day for the 1m VWAP). A sweep green on its first run is unproven: each rule of the day window is broken in turn and the sweep must go red.
 * Run:  MUTATE_ROOT=<a worktree> node qa/tools/mutate-vwapEdges.mjs     Each mutation is reverted with git. */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = process.env.MUTATE_ROOT ?? process.cwd();
/* the sweep samples the edges of a day WITHOUT holes in the venue's data; the hole rule (D4) is pinned by V3 and P1 of vwapDayStart3545, so both files run for every mutation */
const T = ['__tests__/vwapEdgesSweep3545.test.mts', '__tests__/vwapDayStart3545.test.mts'];
const W = 'lib/dayWindow.ts', V = 'lib/strategies/vwapReclaim.ts';
const M = [
  ['D1 the day window is 300 candles, not 500 (a hole between it and the newest page)', W, 'export const DAY_WINDOW_CANDLES = 500;', 'export const DAY_WINDOW_CANDLES = 300;'],
  ['D2 the day window starts one minute after 00:00 UTC', W, 'return { start, end: start + DAY_WINDOW_CANDLES * tfMs - 1, limit: DAY_WINDOW_CANDLES };', 'return { start: start + tfMs, end: start + DAY_WINDOW_CANDLES * tfMs - 1, limit: DAY_WINDOW_CANDLES };'],
  ['D3 the second page is never asked for', W, 'return newestFirstOpen >= dayWindow(tfMs, nowMs).start + tfMs;', 'return false;'],
  ['D4 a hole in the merged run is accepted', W, 'for (let i = 1; i < out.length; i++) if (out[i].time - out[i - 1].time !== tfMs) return null;', ''],
  ['D5 the merge keeps both copies of an overlapping candle', W, 'const out = [...byTime.values()].sort((a, b) => a.time - b.time);', 'const out = [...window, ...newest].sort((a, b) => a.time - b.time);'],
  ['D6 the number of candles wanted is rounded down to 100', V, 'Math.ceil(sinceMidnight / 100) * 100', 'Math.floor(sinceMidnight / 100) * 100'],
  ['D7 the newest page is left out of the merge', W, 'for (const c of newest) byTime.set(c.time, c);', ''],
  ['D8 the window is not asked for from today\'s midnight but yesterday\'s', W, 'const start = Math.floor(nowMs / DAY) * DAY;\n  return { start, end', 'const start = Math.floor(nowMs / DAY) * DAY - DAY;\n  return { start, end'],
];
let all = true;
for (const [name, rel, from, to] of M) {
  const F = `${ROOT}/${rel}`; const raw = readFileSync(F, 'utf8'); const crlf = raw.includes('\r\n'); const src = raw.replace(/\r\n/g, '\n');
  if (!src.includes(from)) { console.log(`SKIP    ${name} - anchor not found`); all = false; continue; }
  writeFileSync(F, crlf ? src.replace(from, () => to).replace(/\n/g, '\r\n') : src.replace(from, () => to));
  let out = '', code = 0;
  try { out = execFileSync('node', ['--import', './qa/alias-register.mjs', '--test', ...T], { cwd: ROOT, encoding: 'utf8', windowsHide: true, timeout: 120_000 }); }
  catch (e) { out = (e.stdout ?? '') + (e.stderr ?? ''); code = e.status ?? 1; }
  execFileSync('git', ['-C', ROOT, 'checkout', '--', rel], { windowsHide: true });
  const problems = /SWEEP checked (\d+) reads, (\d+) problems/.exec(out);
  const ok = code !== 0;
  if (!ok) all = false;
  console.log(`${ok ? 'CAUGHT' : 'MISSED'}  ${name}\n        ${problems ? `${problems[2]} problems in ${problems[1]} reads` : '(no sweep line: a crash counts as red)'}`);
}
console.log(all ? '\nAll mutations caught.' : '\nA MUTATION SURVIVED.');
