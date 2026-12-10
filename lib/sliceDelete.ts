/* A RETENTION DELETE THAT CANNOT BE ONE HUGE STATEMENT (hunt A1 and L1, PM pick 2026-12-10).
 *
 * The purge routes ran `delete ... where column < cutoff` as a single statement. After a long gap in the schedule, or as the table grows, that statement can run past the database's own time limit, fail, and fail
 * the same way every day with nothing ever shrinking the table. This walks forward from the OLDEST row in time slices: each statement deletes only what is older than (oldest + slice), so it is bounded, and a
 * run that is cut by its budget leaves the rest for the next one. The cut-off is still checked by the caller (a cut-off in the future would delete everything); nothing here widens what is deleted. */

type Admin = { from: (table: string) => any };   // eslint-disable-line @typescript-eslint/no-explicit-any

export interface SliceDeleteResult {
  deleted: number;
  /** True when everything older than the cut-off is gone. False when the budget ended the run first, or an error did. */
  complete: boolean;
  slices: number;
  error: string | null;
}

export async function deleteOlderInSlices(
  admin: Admin,
  table: string,
  column: string,
  cutoffMs: number,
  opts: { sliceMs: number; toValue: (ms: number) => string | number; fromValue: (v: unknown) => number; budgetMs?: number; maxSlices?: number; now?: () => number },
): Promise<SliceDeleteResult> {
  const now = opts.now ?? Date.now;
  const started = now();
  const budget = opts.budgetMs ?? 20_000;
  const maxSlices = opts.maxSlices ?? 400;
  let deleted = 0;
  let slices = 0;
  while (slices < maxSlices) {
    if (now() - started > budget) return { deleted, complete: false, slices, error: null };
    const { data, error } = await admin.from(table).select(column).lt(column, opts.toValue(cutoffMs)).order(column, { ascending: true }).limit(1);
    if (error) return { deleted, complete: false, slices, error: String(error.message ?? error) };
    if (!data || data.length === 0) return { deleted, complete: true, slices, error: null };
    const oldest = opts.fromValue((data[0] as Record<string, unknown>)[column]);
    if (!Number.isFinite(oldest)) return { deleted, complete: false, slices, error: 'oldest row has no readable time' };
    const upper = Math.min(cutoffMs, oldest + opts.sliceMs);
    const { error: delErr, count } = await admin.from(table).delete({ count: 'exact' }).lt(column, opts.toValue(upper));
    slices++;
    if (delErr) return { deleted, complete: false, slices, error: String(delErr.message ?? delErr) };
    deleted += count ?? 0;
    // The next pass looks for older rows again; when the last slice reached the cut-off it finds none and the run is complete.
  }
  return { deleted, complete: false, slices, error: null };
}
