/* BENT-RULE CONTROLS (QA, 25 Dec 2026): "equal" only means something if the comparison CAN fail. For each strategy a copy of its oracle is made with ONE number of the written rule changed, and the comparison is run again: it must report differences. Run: node qa/oracle/bentControls.mjs */
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const BENDS = { ema_cross: ['k - 19', 'k - 9'], ema_stack: ['gap < 10', 'gap < 5'], range_bounce: ['0.25 * w', '0.4 * w'], fvg: ['0.5 * atrAt(i)', '0.3 * atrAt(i)'], sr_flip: ['up + 4', 'up + 3'], session_sweep: ['hr > s.e + 4', 'hr > s.e + 3'], vwap_reclaim: ['run < 3', 'run < 2'], bb_squeeze: ['* 100) <= 20', '* 100) <= 30'], liq_sweep_mss: ['k >= n - 2', 'k >= n - 3'], supply_demand: ['1.5 * atr', '1.2 * atr'], rsi_divergence: ['x.index + 3', 'x.index + 2'], ny_open_breakout: ['i < n - 2', 'i < n - 3'], bos_fvg: ['k - 20', 'k - 10'] };
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(BENDS);
for (const id of ids) {
  const [from, to] = BENDS[id]; const src = fs.readFileSync(`qa/oracle/strat/${id}.mts`, 'utf8'); if (!src.includes(from)) { console.log(`${id}: bend text not found: ${from}`); continue; }
  const bent = `${id}__bent`; fs.writeFileSync(`qa/oracle/strat/${bent}.mts`, src.split(from).join(to));
  try {
    const out = execFileSync('node', ['--import', './qa/alias-register.mjs', 'qa/oracle/strategyOracle.mts', id], { env: { ...process.env, ORACLE_MODULE: bent, ORACLE_WINDOWS: process.env.ORACLE_WINDOWS ?? '400' }, encoding: 'utf8', maxBuffer: 1 << 26 });
    const m = out.match(/TOTAL \S+: windows (\d+), windows with a signal in either answer (\d+), equal (\d+), different (\d+)/);
    console.log(`${id}: bent "${from}" -> "${to}": ${m ? `signal windows ${m[2]}, equal ${m[3]}, DIFFERENT ${m[4]}` : 'no total'} ${m && Number(m[4]) > 0 ? '(the comparison fires)' : '(THE COMPARISON DID NOT FIRE)'}`);
  } finally { fs.unlinkSync(`qa/oracle/strat/${bent}.mts`); }
}
