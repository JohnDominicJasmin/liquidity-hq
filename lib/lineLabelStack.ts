/* THE HEIGHTS OF A STRATEGY'S LINE NAMES AT THE CHART'S RIGHT EDGE (EMA 20 / 50 / 100 / 200, a channel's two rails, ...), one per line, in the lines' own
 * top-to-bottom order. Pure, so the chart and a test compute the same thing (components/KLineProChart.tsx, the strategyPolyline overlay).
 *
 *  1. Each name wants to sit at its own line's end (`ys`, already sorted top to bottom).
 *  2. Names closer than one label height (`lh`) are spread as little as possible: a run of crowded names is centred on its lines (pool-adjacent-violators on
 *     y - rank * lh), so each stays as near its own line as it can.
 *  3. THE WHOLE STACK STAYS INSIDE THE PANE AND STAYS SPREAD (row 222, PM 2026-12-28). The stack is pushed up from the pane's foot and then down from its
 *     top, each name keeping one label height from the next. It used to clamp each name to the foot on its own, so when the lines ran near the bottom of a
 *     short pane (a phone at 390 px), two or more names were clamped onto the very same height.
 *  Only when the pane cannot hold every name one label height apart do names overlap, and then evenly from the top: a pane that small shows no chart either. */
export function stackLabelYs(ys: readonly number[], lo: number, hi: number, lh: number): number[] {
  const n = ys.length;
  if (n === 0) return [];
  const z = ys.map((y, r) => y - r * lh);
  const blocks: Array<{ sum: number; cnt: number }> = [];
  for (const v of z) {
    blocks.push({ sum: v, cnt: 1 });
    while (blocks.length > 1 && blocks[blocks.length - 2].sum / blocks[blocks.length - 2].cnt > blocks[blocks.length - 1].sum / blocks[blocks.length - 1].cnt) {
      const b = blocks.pop()!; const a = blocks[blocks.length - 1]; a.sum += b.sum; a.cnt += b.cnt;
    }
  }
  const pos: number[] = [];
  for (const b of blocks) for (let c = 0; c < b.cnt; c++) pos.push(b.sum / b.cnt + pos.length * lh);
  if ((n - 1) * lh > hi - lo) return pos.map((_, r) => lo + (r * (hi - lo)) / Math.max(1, n - 1));
  pos[n - 1] = Math.min(pos[n - 1], hi);
  /* PLANT (run branch only): the push up from the foot removed, the old bug */
  pos[0] = Math.max(pos[0], lo);
  for (let r = 1; r < n; r++) pos[r] = Math.max(pos[r], pos[r - 1] + lh);
  return pos;
}
