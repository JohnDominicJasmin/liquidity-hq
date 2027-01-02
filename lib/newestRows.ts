/* THE NEWEST ROWS OF A GROWING TABLE, UP TO A CAP (code review, PM 2 Jan 2027). One Supabase answer stops at 1,000 rows without an error
 * (lib/selectAllRows.ts says why), so `.order(oldest first).limit(5000)` returned the OLDEST 1,000 and the newest signals never showed.
 * This reads newest first in pages, up to `cap`, and hands the rows back oldest first, the order the callers already expect.
 * `query` is a factory: a PostgREST builder can be awaited once, so every page needs a fresh one. If any page fails, the result is
 * `data: null` and that page's error, never a partial list. */
export interface NewestQuery<Row, Err> {
  order(column: string, options?: { ascending?: boolean }): NewestQuery<Row, Err>;
  range(from: number, to: number): PromiseLike<{ data: Row[] | null; error: Err | null }>;
}

export async function readNewestRows<Row, Err>(
  query: () => NewestQuery<Row, Err>,
  /** Columns that are unique together, newest first: the first is the time, the last makes the order total (for example the id). */
  orderBy: readonly string[],
  cap: number,
  pageSize = 1000,
): Promise<{ data: Row[]; error: null } | { data: null; error: Err }> {
  const rows: Row[] = [];
  for (let from = 0; from < cap; from += pageSize) {
    const to = Math.min(from + pageSize, cap) - 1;
    let q = query();
    for (const column of orderBy) q = q.order(column, { ascending: false });
    const { data, error } = await q.range(from, to);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < to - from + 1) break;
  }
  return { data: rows.reverse(), error: null };
}
