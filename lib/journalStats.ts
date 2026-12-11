// Pure statistics for the Journal's Stats tab, extracted from components/TradeJournal.tsx so QA's unit tests can import them directly.

export interface StatTrade {
  coin: string;
  setup_type?: string | null;
  direction: string;
  entry_price: number;
  exit_price?: number | null;
  stop_loss: number;
  result: string;
  pnl_usd?: number | null;
  pnl_r?: number | null;
  created_at?: string | null;
  /** When the trade was closed here (recorded from 2026-12 on); null on older trades, whose close time is not known. */
  closed_at?: string | null;
}

/* R-multiple from price levels alone - independent of position_size_usd / risk_usd, which cancel out in the true ratio: (exit-entry)*dir / |entry-stop|.
   Falls back to this whenever a trade's stored pnl_r is null (legacy rows closed before risk_usd was reliably captured - see QA-1), so a real winning/losing trade never silently drops out of the R stats. */
export function tradeR(tr: StatTrade): number | null {
  if (tr.pnl_r != null) return tr.pnl_r;
  if (tr.exit_price == null) return null;
  const stopDist = Math.abs(tr.entry_price - tr.stop_loss);
  if (stopDist <= 0) return null;
  const dir = tr.direction === 'LONG' ? 1 : -1;
  return ((tr.exit_price - tr.entry_price) * dir) / stopDist;
}

/** Wins as a share of the DECIDED trades, wins plus losses (F7, math hunt #1651, PM 2026-12-10). Break-even trades are left out of both sides and shown beside it. null when nothing is decided yet:
 *  an unknown rate is not 0%. */
export function decidedWinRate(wins: number, losses: number): number | null {
  const decided = wins + losses;
  return decided > 0 ? (wins / decided) * 100 : null;
}

/** A database refusal that means "that column does not exist" (the additive `closed_at` column not applied on this database yet): the write is tried again without it, so closing a trade never depends on the order of a deploy and a migration. */
export function isMissingColumnError(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  return e.code === '42703' || e.code === 'PGRST204' || /closed_at/i.test(e.message ?? '');
}

/* A WIN RATE OR AN R NEEDS A SAMPLE (path 17): under this many decided trades a row has no colour and takes no place in the ranking. */
export const MIN_DECIDED_TRADES = 5;
/** `pnl` sums only trades that have a P&L (a position size); `sized` counts them, so a coin with none shows a dash and not $0. `rSum` / `rCount` are the known R-multiples. */
export interface CoinStat { total: number; wins: number; losses: number; pnl: number; sized: number; rSum: number; rCount: number }
export interface SetupStat { total: number; wins: number; losses: number; rSum: number; rCount: number }
/** The colour of a win rate: by EXPECTANCY (the average R) where R is known, not by a 50% win rate (a 45% rate with 2R wins earns money). Neutral under MIN_DECIDED_TRADES decided trades or with no R. */
export function statTone(wins: number, losses: number, rSum: number, rCount: number): 'good' | 'bad' | 'none' {
  if (wins + losses < MIN_DECIDED_TRADES || rCount === 0) return 'none';
  return rSum / rCount >= 0 ? 'good' : 'bad';
}

export function computeJournalStats(trades: StatTrade[]) {
  const closed = trades.filter(tr => tr.result !== 'OPEN');
  const wins   = closed.filter(tr => tr.result === 'WIN').length;
  const losses = closed.filter(tr => tr.result === 'LOSS').length;
  const be     = closed.filter(tr => tr.result === 'BE').length;
  const winRate = decidedWinRate(wins, losses);
  /* F8 (PM 2026-12-10): Total P&L is the sum over trades that have a P&L, which needs a position size. The trades without one are counted so the page can say so. */
  const sized  = closed.filter(tr => tr.pnl_usd != null);
  const noSize = closed.length - sized.length;
  const totalPnL = sized.reduce((s, tr) => s + (tr.pnl_usd as number), 0);
  const rValues  = closed.map(tradeR).filter((r): r is number => r != null);
  // An average of nothing is not 0R: null says "not available" and the tile shows a dash.
  const avgR: number | null = rValues.length ? rValues.reduce((s, r) => s + r, 0) / rValues.length : null;

  const byCoin: Record<string, CoinStat> = {};
  closed.forEach(tr => {
    if (!byCoin[tr.coin]) byCoin[tr.coin] = { total: 0, wins: 0, losses: 0, pnl: 0, sized: 0, rSum: 0, rCount: 0 };
    byCoin[tr.coin].total++;
    if (tr.result === 'WIN') byCoin[tr.coin].wins++;
    if (tr.result === 'LOSS') byCoin[tr.coin].losses++;
    /* A trade with no position size has no P&L: it is left out, as Total P&L leaves it out, never added as $0 (path 17). */
    if (tr.pnl_usd != null) { byCoin[tr.coin].pnl += tr.pnl_usd; byCoin[tr.coin].sized++; }
    const rr = tradeR(tr);
    if (rr != null) { byCoin[tr.coin].rSum += rr; byCoin[tr.coin].rCount++; }
  });

  const bySetup: Record<string, SetupStat> = {};
  closed.forEach(tr => {
    const s = tr.setup_type || 'Other';
    if (!bySetup[s]) bySetup[s] = { total: 0, wins: 0, losses: 0, rSum: 0, rCount: 0 };
    bySetup[s].total++;
    if (tr.result === 'WIN') bySetup[s].wins++;
    if (tr.result === 'LOSS') bySetup[s].losses++;
    const rs = tradeR(tr);
    if (rs != null) { bySetup[s].rSum += rs; bySetup[s].rCount++; }
  });

  // Streaks - closed trades in the order they were CLOSED when the close time is known (recorded from 2026-12 on), and by when they were OPENED for the older ones (F9, PM 2026-12-10); the page says so.
  const noCloseTime = closed.filter(tr => !tr.closed_at).length;
  const when = (tr: StatTrade) => tr.closed_at ?? tr.created_at ?? '';
  const chronological = [...closed].sort((a, b) => (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0));
  let curStreak = 0, curDir: 'W' | 'L' | null = null;
  let bestWin = 0, bestLoss = 0;
  const cumPnL: { idx: number; value: number }[] = [];
  let running = 0;
  for (let i = 0; i < chronological.length; i++) {
    const tr = chronological[i];
    /* The equity curve counts only trades that have a P&L (path 17); the trades with no size are said to be left out. */
    if (tr.pnl_usd != null) { running += tr.pnl_usd; cumPnL.push({ idx: cumPnL.length, value: running }); }

    // BE trades are neutral - skip them for streak tracking
    if (tr.result === 'BE') continue;
    const isWin = tr.result === 'WIN';
    const dir: 'W' | 'L' = isWin ? 'W' : 'L';
    if (dir === curDir) {
      curStreak++;
    } else {
      curDir = dir;
      curStreak = 1;
    }
    if (isWin && curStreak > bestWin)  bestWin  = curStreak;
    if (!isWin && curStreak > bestLoss) bestLoss = curStreak;
  }
  const streak = { current: curStreak, dir: curDir, bestWin, bestLoss };

  return { winRate, decided: wins + losses, rSumAll: rValues.reduce((s, r) => s + r, 0), rCountAll: rValues.length, totalPnL, noSize, noCloseTime, avgR, total: trades.length, closed: closed.length, wins, losses, be, byCoin, bySetup, streak, cumPnL };
}
