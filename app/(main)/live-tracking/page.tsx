'use client';
import { useState, useEffect } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useLabels } from '@/lib/labels';
import { T } from '@/lib/tables';
import { readNewestRows, type NewestQuery } from '@/lib/newestRows';
import { CoinId } from '@/lib/marketStore';
import { computeStats, SimulatedTrade, BacktestStats } from '@/lib/backtestEngine';
import { SideCard, fmtPct, fmtR } from '@/components/BacktestStatsUI';
import EmptyState from '@/components/EmptyState';
import Tip from '@/components/Tip';
import LoadingState from '@/components/LoadingState';
import LoadFailedNotice from '@/components/LoadFailedNotice';

interface LiveSignalRow {
  id: number;
  coin: string;
  tf: string;
  dir: 'long' | 'short';
  entry_price: number;
  sl: number;
  tp: number;
  signal_time: string;
  outcome: 'open' | 'win' | 'loss';
  exit_price: number | null;
  exit_time: string | null;
  r_multiple: number | null;
  created_at: string;
}

function rowToTrade(r: LiveSignalRow): SimulatedTrade {
  return {
    coin: r.coin as CoinId,
    dir: r.dir,
    entryTime: new Date(r.signal_time).getTime(),
    entryPrice: r.entry_price,
    sl: r.sl,
    tp: r.tp,
    exitTime: r.exit_time ? new Date(r.exit_time).getTime() : null,
    exitPrice: r.exit_price,
    outcome: r.outcome,
    rMultiple: r.r_multiple ?? 0,
  };
}

export default function LiveTrackingPage() {
  const { t } = useLabels();
  const [rows, setRows]       = useState<LiveSignalRow[] | null>(null);
  // Discriminated rather than a pre-translated string. The effect below used to
  // call t() to build this, which forced `t` to be a dependency it could not
  // afford to declare (declaring it would re-run the query whenever the label
  // map changed), so it was omitted and the effect froze onto first-render's
  // `t`. Storing what went wrong and translating at render removes the
  // dependency and makes the message follow a language switch.
  type LoadError = { kind: 'not-configured' } | { kind: 'query'; message: string };
  const [error, setError]     = useState<LoadError | null>(null);
  const [loading, setLoading] = useState(true);
  /* Try again reads the table again. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) { setError({ kind: 'not-configured' }); setLoading(false); return; }
      /* THE NEWEST 5,000 SIGNALS, OLDEST FIRST (code review, PM 2 Jan 2027): one answer stops at 1,000 rows, so the oldest-first read with a
         5,000 limit showed the first 1,000 signals ever and never a new one. lib/newestRows.ts reads newest first in pages. */
      const { data, error: err } = await readNewestRows<LiveSignalRow, { code?: string; message: string }>(
        () => sb.from(T.live_signals).select('*') as unknown as NewestQuery<LiveSignalRow, { code?: string; message: string }>,
        ['signal_time', 'id'],
        5000,   // safety cap - this table grows continuously via the tracking cron
      );
      if (cancelled) return;
      if (err && err.code !== '42501') console.error('[live-tracking] load failed:', err.message);   // the page says it in plain words; the reason stays in the console
      /* 42501: this visitor may not read the table at all (signed out, since anon lost SELECT on it). That is an empty list, as it was
         when row level security simply returned no rows, not a failure to show. */
      if (err?.code === '42501') setRows([]);
      else if (err) setError({ kind: 'query', message: String(err.code ?? 'db') });   // the code only: the database's own English text is never shown
      else setRows(data as LiveSignalRow[]);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [attempt]);

  const trades = (rows ?? []).map(rowToTrade);
  const stats: BacktestStats = computeStats(trades);

  const perCoin = new Map<string, LiveSignalRow[]>();
  for (const r of rows ?? []) {
    if (!perCoin.has(r.coin)) perCoin.set(r.coin, []);
    perCoin.get(r.coin)!.push(r);
  }

  const recent = [...(rows ?? [])].sort((a, b) => +new Date(b.signal_time) - +new Date(a.signal_time)).slice(0, 30);

  return (
    <div>
      <div className="mb-header">
        <h1 className="mb-title">{t('LIVE_TRACKING_TITLE')}</h1>
        <div className="mb-subtitle">
          {t('LIVE_TRACKING_SUBTITLE')}
        </div>
      </div>

      {loading && <LoadingState message={t('LIVE_TRACKING_LOADING')} />}
      {error && (
        <LoadFailedNotice
          message={error.kind === 'not-configured' ? t('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED') : t('LIVE_TRACKING_ERROR_PLAIN')}
          onRetry={() => { setError(null); setLoading(true); setAttempt(n => n + 1); }}
        />
      )}

      {!loading && !error && rows && rows.length === 0 && (
        <EmptyState
          title={t('LIVE_TRACKING_EMPTY_TITLE')}
          sub={t('LIVE_TRACKING_EMPTY_SUB')}
        />
      )}

      {!loading && !error && rows && rows.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 24 }}>
            <SideCard title={t('LIVE_TRACKING_LIVE_SIDECARD_TITLE')} stats={stats} color="var(--green-2)" />
          </div>

          <h2 className="mb-title" style={{ fontSize: 'var(--fs-card-title)', marginBottom: 8 }}>{t('LIVE_TRACKING_PER_COIN_BREAKDOWN')}</h2>
          <div style={{ overflowX: 'auto', marginBottom: 24 }}>
            <table className="frh-table">
              <thead>
                <tr>
                  <th>{t('LIVE_TRACKING_TABLE_COIN')}</th><th>{t('LIVE_TRACKING_TABLE_TRADES')}</th><th>{t('LIVE_TRACKING_TABLE_WIN_RATE')}</th>
                  <th><Tip width={220} text={t('LIVE_TRACKING_TIP_AVG_R')}>{t('LIVE_TRACKING_TABLE_AVG_R')}</Tip></th>
                  <th><Tip width={220} text={t('LIVE_TRACKING_TIP_PROFIT_FACTOR')}>{t('LIVE_TRACKING_TABLE_PROFIT_FACTOR')}</Tip></th>
                </tr>
              </thead>
              <tbody>
                {[...perCoin.entries()].map(([coin, coinRows]) => {
                  const s = computeStats(coinRows.map(rowToTrade));
                  return (
                    <tr key={coin}>
                      <td style={{ fontWeight: 600 }}>{coin.toUpperCase()}</td>
                      <td>{t('LIVE_TRACKING_ROW_SUMMARY', { total: s.totalTrades, wins: s.wins, losses: s.losses, open: s.open })}</td>
                      <td style={{ color: s.winRate >= 0.5 ? 'var(--green-2)' : 'var(--red)' }}>{fmtPct(s.winRate)}</td>
                      <td style={{ color: s.avgR >= 0 ? 'var(--green-2)' : 'var(--red)' }}>{fmtR(s.avgR)}</td>
                      <td>{isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : '∞'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h2 className="mb-title" style={{ fontSize: 'var(--fs-card-title)', marginBottom: 8 }}>{t('LIVE_TRACKING_RECENT_SIGNALS')}</h2>
          <div style={{ overflowX: 'auto' }}>
            <table className="frh-table">
              <thead>
                <tr>
                  <th>{t('LIVE_TRACKING_TABLE_COIN')}</th><th>{t('LIVE_TRACKING_TABLE_TF')}</th><th>{t('LIVE_TRACKING_TABLE_DIR')}</th><th>{t('LIVE_TRACKING_TABLE_ENTRY')}</th><th>{t('LIVE_TRACKING_TABLE_SIGNAL_TIME')}</th><th>{t('LIVE_TRACKING_TABLE_STATUS')}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map(r => {
                  const statusCol = r.outcome === 'win' ? 'var(--green-2)' : r.outcome === 'loss' ? 'var(--red)' : 'var(--txt3)';
                  const statusLabel = r.outcome === 'win' ? t('LIVE_TRACKING_STATUS_WIN', { multiple: r.r_multiple != null ? '+' + r.r_multiple.toFixed(2) + 'R' : '' })
                    : r.outcome === 'loss' ? t('LIVE_TRACKING_STATUS_LOSS')
                    : t('LIVE_TRACKING_STATUS_OPEN');
                  return (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.coin.toUpperCase()}</td>
                      <td>{r.tf.toUpperCase()}</td>
                      <td style={{ color: r.dir === 'long' ? 'var(--green-2)' : 'var(--red)' }}>{r.dir.toUpperCase()}</td>
                      <td>${r.entry_price.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                      <td style={{ fontSize: 'var(--fs-caption)', opacity: 0.6 }}>{new Date(r.signal_time).toLocaleString()}</td>
                      <td style={{ color: statusCol, fontWeight: 600 }}>{statusLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
