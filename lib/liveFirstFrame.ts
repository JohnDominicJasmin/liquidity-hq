/* WHAT THE CHART DOES WHEN ITS BINANCE STREAM GAVE NO FRAME IN THE FIRST WAIT (code review, PM 2 Jan 2027, components/KLineProChart.tsx startBinance).
 *   'handover' - the stream errored, closed or never opened: the live candle moves to the other venue (or our server) for the visit, as before.
 *   'stand-in' - the stream is open but silent (a quiet coin, a slow connection): it is kept, the other venue draws the live candle meanwhile, and the
 *                stream's first frame ends the stand-in. */
export type FirstFrameAction = 'handover' | 'stand-in';

export function firstFrameAction(opened: boolean, broke: boolean): FirstFrameAction {
  return broke || !opened ? 'handover' : 'stand-in';
}
