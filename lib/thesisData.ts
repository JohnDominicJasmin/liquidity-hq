/* THE MARKET DATA BEHIND A THESIS CHECK (path 10 hunt, PM 2026-12-11). The check used to say "you have no live price or market data" and still demanded a verdict per assumption and a score out of 10. Now the server reads the coin's
 * CLOSED daily candles and its price now (lib/ribbonCandles.ts), works out the figures that can be worked out (price at the entry day, change since, highest high and lowest low since), and hands them in as given. An assumption the data
 * cannot show (on-chain, funding, news, a future date) is CANNOT TELL, and the health score is kept only when at least one assumption could be judged. Pure: no I/O, so a test calls exactly what the route calls. */
export interface DayCandle { time: number; open: number; high: number; low: number; close: number }

const DAY = 86_400_000;
const px = (n: number) => { const a = Math.abs(n); return a >= 100 ? n.toFixed(2) : a >= 1 ? n.toFixed(4) : n.toPrecision(4); };

/** The data block for the prompt, from the daily candles (the last one may be the forming day) and the entry date ("YYYY-MM-DD"). Null when there is no usable data. */
export function thesisMarketBlock(candles: readonly DayCandle[], entryDate: string | null, nowMs: number): string | null {
  const usable = candles.filter(c => [c.open, c.high, c.low, c.close].every(Number.isFinite) && c.close > 0);
  if (usable.length < 5) return null;
  const closed = usable.filter(c => c.time + DAY <= nowMs);
  const now = usable[usable.length - 1].close;
  if (closed.length === 0 || !(now > 0)) return null;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const lines: string[] = [`Price now: $${px(now)}`];
  const entry = entryDate && /^\d{4}-\d{2}-\d{2}$/.test(entryDate) ? entryDate : null;
  const onEntry = entry ? closed.find(c => day(c.time) === entry) : undefined;
  if (onEntry) {
    const since = closed.filter(c => day(c.time) > entry!);
    const chg = ((now - onEntry.close) / onEntry.close) * 100;
    lines.push(`Close of the entry day (${entry}): $${px(onEntry.close)} | change from that close to now: ${(chg >= 0 ? '+' : '') + chg.toFixed(1)}%`);
    if (since.length) lines.push(`Highest high since entry: $${px(Math.max(...since.map(c => c.high)))} | Lowest low since entry: $${px(Math.min(...since.map(c => c.low)))} (${since.length} closed days)`);
  } else {
    lines.push(`Close of the entry day: not available (${entry ?? 'no entry date'} is outside the ${closed.length} closed days read)`);
  }
  const recent = closed.slice(-10).map(c => `${day(c.time)} O:${px(c.open)} H:${px(c.high)} L:${px(c.low)} C:${px(c.close)}`);
  lines.push('', `Last ${recent.length} closed daily candles (UTC):`, ...recent);
  return lines.join('\n');
}

/** How many assumption lines carry a verdict the data could support (HOLDS, WEAKENED, INVALIDATED), and how many are CANNOT TELL. */
export function assumptionVerdicts(analysis: string): { judged: number; cannotTell: number } {
  const body = /ASSUMPTION_CHECK:\s*([\s\S]*?)(?=\n\s*THESIS_HEALTH:|$)/i.exec(analysis)?.[1] ?? '';
  let judged = 0, cannotTell = 0;
  for (const line of body.split('\n')) {
    const w = /^\W*(?:\d+[.)]\s*)?(?:Assumption\s*\d+\s*[:\-]?\s*)?\W*(HOLDS|WEAKENED|INVALIDATED|CANNOT[ _]TELL)\b/i.exec(line.trim());
    if (!w) continue;
    if (/^CANNOT/i.test(w[1])) cannotTell++; else judged++;
  }
  return { judged, cannotTell };
}

export const THESIS_NO_SCORE_TEXT = 'Score: n/a - none of the assumptions could be judged from price data.';

/** The answer with the health score REMOVED when no assumption could be judged: the THESIS_HEALTH section is replaced by a plain "n/a" line, whatever the model wrote there. Unchanged when at least one was judged. */
export function withoutScoreWhenNothingJudged(analysis: string): string {
  if (assumptionVerdicts(analysis).judged > 0) return analysis;
  if (/THESIS_HEALTH:/i.test(analysis)) return analysis.replace(/(THESIS_HEALTH:)\s*[\s\S]*?(?=\n\s*KEY_RISK:|$)/i, `$1\n${THESIS_NO_SCORE_TEXT}\n`);
  return analysis + `\nTHESIS_HEALTH:\n${THESIS_NO_SCORE_TEXT}\n`;
}
