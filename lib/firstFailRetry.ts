/* A FIRST READ THAT FAILED IS TRIED AGAIN SOONER (PM, 2 Jan 2027). A strategy's very first read of a coin, timeframe and strategy can be refused for a few
 * seconds (an exchange's short pause right after a candle closes), while the chart, which waits such a pause out, already draws. Waiting the usual 45 to
 * 60 s left the call box or the ribbon card on its loading state beside a drawn chart. So ONLY the first failure, while no call has been shown yet, is read
 * again after 8 s plus up to 2 s of chance (so visitors do not all come back together). The second failure and later, and a failed refresh while a call is
 * on screen, keep their usual wait. No knowledge of the exchange's pause is needed here, and a good read sends nothing extra. */
export const FIRST_FAIL_RETRY_MS = 8_000;
export const FIRST_FAIL_JITTER_MS = 2_000;

/** The short wait may be used ONCE per coin, timeframe and strategy (one per hook effect): `used` is set when it is granted. Without it, a read whose
 *  candles came (which resets the failure count) but whose later step threw every time would be read every 8 to 10 s for ever (PM, 2 Jan 2027). */
export type FirstFailState = { used: boolean };

/** The wait before the next read when the read just failed: the short one only for the first failure with no call yet, and only once per `state`; else `usual`. */
export function waitAfterFailedRead(state: FirstFailState, failsInRow: number, hadCall: boolean, usual: number, random: () => number = Math.random): number {
  if (state.used || failsInRow !== 1 || hadCall) return usual;
  state.used = true;
  return FIRST_FAIL_RETRY_MS + Math.floor(random() * FIRST_FAIL_JITTER_MS);
}
