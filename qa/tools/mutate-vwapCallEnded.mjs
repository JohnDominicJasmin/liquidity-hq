/* Mutation check for __tests__/vwapCallEndedWords.test.mts (the words of an ended VWAP call). Each rule of the words is broken in turn and the suite must go red. Run: MUTATE_ROOT=<a worktree> node qa/tools/mutate-vwapCallEnded.mjs */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = process.env.MUTATE_ROOT ?? process.cwd();
const V = 'lib/strategies/vwapReclaim.ts', EN = 'lib/labelDefaults.en.json';
const T = ['__tests__/vwapCallEndedWords.test.mts'];
const M = [
  ['C1 the words are never used', V, "reasonKeyFor: r => (r.params.endedBuy ? 'STRAT_VWAP_ENDED_BUY' : r.params.endedSell ? 'STRAT_VWAP_ENDED_SELL' : null),", 'reasonKeyFor: () => null,', ['W1', 'W2']],
  ['C2 the two sentences are swapped', V, "r.params.endedBuy ? 'STRAT_VWAP_ENDED_BUY' : r.params.endedSell ? 'STRAT_VWAP_ENDED_SELL'", "r.params.endedBuy ? 'STRAT_VWAP_ENDED_SELL' : r.params.endedSell ? 'STRAT_VWAP_ENDED_BUY'", ['W1', 'W2']],
  ['C3 any later break counts, even after the call ran out', V, 'i < m && i <= k + FRESH_BARS - 1 && !brokeWhileCurrent', 'i < m && !brokeWhileCurrent', ['W6']],
  ['C4 an older ended call shows after a newer one ran out', V, '    break;   /* the latest signal did not end by a break: nothing to say */\n', '', ['W4', 'W6']],
  ['C5 the words last six candles, not to the end of the day', V, 'for (let k = m - 1; k >= 1; k--) {\n    const s = side(k);\n    if (s === 0) continue;\n    let run = 0;\n    for (let i = k - 1; i >= 0 && side(i) === -s; i--) run++;\n    if (run < BELOW_BARS) continue;\n    let brokeWhileCurrent', 'for (let k = m - 1; k >= Math.max(1, m - 6); k--) {\n    const s = side(k);\n    if (s === 0) continue;\n    let run = 0;\n    for (let i = k - 1; i >= 0 && side(i) === -s; i--) run++;\n    if (run < BELOW_BARS) continue;\n    let brokeWhileCurrent', ['W3', 'X1']],
  ['C6 the break direction is mirrored', V, 'brokeWhileCurrent = s === 1 ? session[i].close < vwap[k] : session[i].close > vwap[k];', 'brokeWhileCurrent = s === 1 ? session[i].close > vwap[k] : session[i].close < vwap[k];', ['W1', 'W2']],
  ['C7 the level is today\'s VWAP, not the signal candle\'s', V, 'brokeWhileCurrent = s === 1 ? session[i].close < vwap[k] : session[i].close > vwap[k];', 'brokeWhileCurrent = s === 1 ? session[i].close < vwap[m - 1] : session[i].close > vwap[m - 1];', ['W8']],
  ['C8 a break without a run of three is a call that ended', V, 'if (run < BELOW_BARS) continue;\n    let brokeWhileCurrent', 'let brokeWhileCurrent', ['W1', 'W5']],
  ['C9 a SELL ending says Buy ended', V, 'params: s === 1 ? { endedBuy: true } : { endedSell: true }', 'params: { endedBuy: true }', ['W2']],
  ['C10 the English sentence for a Buy is changed', EN, '"STRAT_VWAP_ENDED_BUY": "Buy ended: price closed back below VWAP."', '"STRAT_VWAP_ENDED_BUY": "Buy ended: price closed below VWAP."', ['W1', 'X2']],
];
let all = true;
for (const [name, rel, from, to, expect] of M) {
  const F = `${ROOT}/${rel}`; const raw = readFileSync(F, 'utf8'); const crlf = raw.includes('\r\n'); const src = raw.replace(/\r\n/g, '\n');
  if (!src.includes(from)) { console.log(`SKIP    ${name} - anchor not found`); all = false; continue; }
  const mutated = src.replace(from, () => to);
  writeFileSync(F, crlf ? mutated.replace(/\n/g, '\r\n') : mutated);
  let out = '', code = 0;
  try { out = execFileSync('node', ['--import', './qa/alias-register.mjs', '--test', ...T], { cwd: ROOT, encoding: 'utf8', windowsHide: true, timeout: 120_000 }); }
  catch (e) { out = (e.stdout ?? '') + (e.stderr ?? ''); code = e.status ?? 1; }
  execFileSync('git', ['-C', ROOT, 'checkout', '--', rel], { windowsHide: true });
  const failed = [...out.matchAll(/^✖ ([A-Z]\d+)\./gm)].map((m) => m[1]);
  const ok = code !== 0 && expect.some((p) => failed.includes(p));
  if (!ok) all = false;
  console.log(`${ok ? 'CAUGHT' : 'MISSED'}  ${name}\n        want one of ${expect.join(', ')} | red: ${failed.length ? [...new Set(failed)].join(', ') : '(none - stayed GREEN)'}`);
}
console.log(all ? '\nAll mutations caught.' : '\nA MUTATION SURVIVED.');
