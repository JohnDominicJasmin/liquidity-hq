/* THE ARENA KEEPS THE COIN AND TIMEFRAME OF THIS VISIT (PM, row 203, next release). Opened from the menu, the Arena used to go to the saved default
 * coin and timeframe every time, so a trader on ETH 4h who looked at another page came back to BTC 15m. Within one visit (this browser tab's
 * sessionStorage) it now comes back to the last coin and timeframe.
 *
 * The saved defaults still apply to a new visit (a new tab or session) and after a change in Settings: an entry is kept with the defaults it was
 * written under (`stamp`), and a different stamp means the trader changed their defaults, so the entry is not used. It is also kept per account,
 * so another account signing in on this tab never gets it. A link that names a coin or a timeframe still wins (the page checks that first), and a
 * coin that was locked for the plan when it was picked is not brought back, so a Free account never lands on it (the timeframe has its own clamp). */

export const ARENA_VISIT_KEY = 'lhq-arena-visit';

export interface ArenaVisit { coin: string; tf: string; stamp: string; uid: string | null; coinLocked: boolean }

/** The defaults an entry is written under: a change in Settings changes this. */
export function arenaDefaultsStamp(defaultCoin: string | null | undefined, defaultTf: string | null | undefined): string {
  return `${defaultCoin ?? ''}|${defaultTf ?? ''}`;
}

/** Parse a stored entry; anything malformed is no entry. */
export function parseArenaVisit(raw: string | null): ArenaVisit | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ArenaVisit>;
    if (typeof v.coin !== 'string' || typeof v.tf !== 'string' || typeof v.stamp !== 'string') return null;
    return { coin: v.coin, tf: v.tf, stamp: v.stamp, uid: typeof v.uid === 'string' ? v.uid : null, coinLocked: v.coinLocked === true };
  } catch { return null; }
}

/** What this visit brings back for this account under these defaults: the coin (unless it was locked when picked) and the timeframe, each only when
 *  it is still one the page offers. Null fields fall back to the saved defaults. */
export function arenaVisitChoice(
  visit: ArenaVisit | null, uid: string | null, stamp: string,
  coins: readonly string[], tfs: readonly string[],
): { coin: string | null; tf: string | null } {
  if (!visit || visit.uid !== uid || visit.stamp !== stamp) return { coin: null, tf: null };
  return {
    coin: !visit.coinLocked && coins.includes(visit.coin) ? visit.coin : null,
    tf: tfs.includes(visit.tf) ? visit.tf : null,
  };
}

export function readArenaVisit(): ArenaVisit | null {
  try { return typeof window === 'undefined' ? null : parseArenaVisit(window.sessionStorage.getItem(ARENA_VISIT_KEY)); } catch { return null; }
}

export function writeArenaVisit(v: ArenaVisit): void {
  try { if (typeof window !== 'undefined') window.sessionStorage.setItem(ARENA_VISIT_KEY, JSON.stringify(v)); } catch { /* private mode: nothing kept */ }
}
