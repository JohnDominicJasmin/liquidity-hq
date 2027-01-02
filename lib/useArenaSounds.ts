'use client';
import { useCallback, useEffect, useRef } from 'react';
import { intervalToMs } from './candles.ts';
import { audioReady, playPing, unlockAudio } from './arenaSound.ts';
import { pingForSignalChange, readMove, signalIdentity, signalTsOf, type Bar } from './arenaSoundTriggers.ts';
import { DEFAULT_SOUND_PREFS, type ArenaSoundPrefs } from './arenaSoundPrefs.ts';

/* THE ARENA'S SOUND ALERTS (owner-requested, 2026-11-14). Wires lib/arenaSoundTriggers.ts (the rules) to lib/arenaSound.ts (the tones).
 *
 *  - SIGNAL ping: watches the strategy panel's signal for the selected coin and timeframe. The first reading after the coin or timeframe changes is only
 *    remembered; a later reading with a different identity (direction + candle) is the ping, buy or sell.
 *  - MOVE ping: the chart hands over its own live bars every few seconds (KLineProChart `onLiveBars`); the forming candle is read against the last 20.
 *    At most once per candle, per coin and timeframe.
 *
 * NO SOUND UNTIL THE USER HAS ANSWERED AND CLICKED. `enabled` is the user's saved answer (true only after they pressed Allow or turned the setting on).
 * Even then audio stays locked until a gesture: this hook arms a one-time click / key listener that unlocks it, for the visitor who said yes last visit and has
 * not touched the page yet. `playPing` itself refuses while locked, so nothing can sound early.
 *
 * THE TAB IN THE BACKGROUND: it still plays. The point of an alert is to reach a trader who is not looking at the screen; the setting is the way to silence it.
 * (Browsers throttle background timers, so a ping can arrive up to about a minute late there, never early.) */
export interface LiveBarsInfo { coin: string; tf: string; bars: Bar[] }

export function useArenaSounds({ enabled, coin, tf, signal, strategyId = null, strict = false, prefs = DEFAULT_SOUND_PREFS }: {
  enabled: boolean;
  /** The sound picker (Settings): which sound, its volume, and which of the three triggers play. */
  prefs?: ArenaSoundPrefs;
  coin: string;
  tf: string;
  /** The picked strategy the signal belongs to: changing it starts a new baseline, so swapping strategy never pings by itself. */
  strategyId?: string | null;
  /** ROW 388: the stricter-signals switch. A press gives the other rule's marks, whose newest can be newer than the one remembered: it starts a new baseline
   *  too, so a press never rings as a new signal. */
  strict?: boolean;
  signal: { loading?: boolean; error?: unknown; signalTimestamp?: number | null; signalDir?: 'long' | 'short' | null } | null | undefined;
}): { onLiveBars: (info: LiveBarsInfo) => void } {
  const ctxRef = useRef({ enabled, coin, tf, prefs });
  ctxRef.current = { enabled, coin, tf, prefs };
  const lastVolRef = useRef<{ key: string; candle: number } | null>(null);
  const baseRef = useRef<{ key: string; id: string | null | undefined; newest?: number | null }>({ key: '', id: undefined, newest: null });
  /* Row 216: when the last FINISHED reading was seen. After a sleep the call reads again; a signal that fired on a candle during the sleep is not a
     new event to the person coming back, so a reading that follows a gap of more than 1.5 candles is taken as the new baseline, without a ping. */
  const lastReadingAtRef = useRef<number | null>(null);
  const lastMoveRef = useRef<{ key: string; candle: number } | null>(null);

  // Arm the unlock for a visitor who already answered yes: the first click or key press, never before.
  useEffect(() => {
    if (!enabled || audioReady()) return;
    const unlock = () => { unlockAudio(); };
    const evts = ['pointerdown', 'keydown'] as const;
    evts.forEach(e => window.addEventListener(e, unlock, { once: true, passive: true }));
    return () => { evts.forEach(e => window.removeEventListener(e, unlock)); };
  }, [enabled]);

  const loading = !!signal?.loading;
  const id = signalIdentity(signal);
  useEffect(() => {
    const key = `${coin}|${tf}|${strategyId ?? ''}|${strict ? 'strict' : ''}`;
    const base = baseRef.current;
    if (base.key !== key) {                      // a new coin or timeframe: start over, remember, never ping
      baseRef.current = { key, id: loading ? undefined : id, newest: loading ? null : signalTsOf(id) };
      /* Row 216: the reading clock starts over with the new chart; the old chart's last reading must not make the first real signal here look late. */
      lastReadingAtRef.current = loading ? null : Date.now();
      return;
    }
    if (base.id === undefined) {                 // still waiting for the first finished reading
      if (!loading) { base.id = id; base.newest = signalTsOf(id); lastReadingAtRef.current = Date.now(); }
      return;
    }
    if (loading) return;                          // row 216: a loading state (also the one after a wake) is not a reading
    const nowMs = Date.now();
    const tfMs = intervalToMs(tf);
    const afterGap = lastReadingAtRef.current != null && tfMs != null && nowMs - lastReadingAtRef.current > 1.5 * tfMs;
    lastReadingAtRef.current = nowMs;
    const kind = afterGap ? null : pingForSignalChange(base.id, id, base.newest);
    base.id = id;
    const ts = signalTsOf(id);
    if (ts != null && (base.newest == null || ts > base.newest)) base.newest = ts;   // S1: the newest signal seen for this coin, timeframe and strategy
    if (kind && enabled && ctxRef.current.prefs.on.signal) playPing(kind, { sound: ctxRef.current.prefs.sound, volume: ctxRef.current.prefs.volume });
  }, [coin, tf, strategyId, id, loading, enabled, signal]);   // eslint-disable-line react-hooks/exhaustive-deps -- row 388: `strict` is read at the next reading (the new rule's), which is then the new baseline   // `signal`: a new object at every read, so the gap is measured between readings (row 216)

  const onLiveBars = useCallback((info: LiveBarsInfo) => {
    const cur = ctxRef.current;
    if (!cur.enabled || info.coin !== cur.coin || info.tf !== cur.tf) return;   // not the chart the user is looking at any more
    const tfMs = intervalToMs(cur.tf);
    if (!tfMs) return;
    const r = readMove(info.bars, tfMs, Date.now());
    if (!r) return;
    const key = `${cur.coin}|${cur.tf}`;
    const opts = { sound: cur.prefs.sound, volume: cur.prefs.volume };
    /* Two triggers, each at most once per candle (owner spec 2026-11-18): BIG MOVE (body >= 2.5x) and VOLUME SPIKE (volume >= 3x). */
    if (cur.prefs.on.move && r.bigMove && !(lastMoveRef.current?.key === key && lastMoveRef.current.candle === r.candleStart)) {
      if (playPing('move', opts)) lastMoveRef.current = { key, candle: r.candleStart };
    }
    if (cur.prefs.on.volume && r.volumeSpike && !(lastVolRef.current?.key === key && lastVolRef.current.candle === r.candleStart)) {
      if (playPing('volume', opts)) lastVolRef.current = { key, candle: r.candleStart };
    }
  }, []);

  return { onLiveBars };
}
