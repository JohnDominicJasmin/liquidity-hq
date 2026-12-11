/* WHAT THE PRICE FEED CHIP SAYS (#1651, PM): nothing while the feed is live; "Backup feed" while prices come from the slower backup;
 * "Delayed" when the live feed has been connecting for more than ten seconds, or both feeds failed. */

/** How long "connecting" may last before the screen says the figures are delayed. */
export const CONNECTING_GRACE_MS = 10_000;

export type FeedState = 'backup' | 'delayed' | null;

/**
 * @param wsStatus       the store's status: 'Connecting...', 'Live', 'Live · backup feed', or 'Idle' on a page with no market feed
 * @param pricesFailed   the last price read failed and nothing replaced it
 * @param connectingFor  how long the status has been 'Connecting...', in ms
 */
export function feedState(wsStatus: string, pricesFailed: boolean, connectingFor: number): FeedState {
  /* QA CAN FORCE THE STATE FOR A PICTURE (test builds only): set window.__LHQ_QA_FORCE_FEED_STATE__ = 'backup' or 'delayed' (it applies on the next price update, or set it before the page loads).
     NEXT_PUBLIC_APP_ENV is inlined at build, so on a production build this branch is removed, the same shape as the other forced states. */
  if (process.env.NEXT_PUBLIC_APP_ENV !== 'prod' && typeof window !== 'undefined') {
    const forced = (window as unknown as { __LHQ_QA_FORCE_FEED_STATE__?: unknown }).__LHQ_QA_FORCE_FEED_STATE__;
    if (forced === 'backup' || forced === 'delayed') return forced;
  }
  if (wsStatus === 'Idle') return null;
  if (pricesFailed) return 'delayed';
  if (wsStatus === 'Live · backup feed') return 'backup';
  if (wsStatus === 'Connecting...' && connectingFor >= CONNECTING_GRACE_MS) return 'delayed';
  return null;
}
