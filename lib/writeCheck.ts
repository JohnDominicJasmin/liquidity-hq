/* ROW 310: A WRITE WE STOPPED WAITING FOR MAY STILL HAVE BEEN DONE. A request that runs past its time limit (lib/deadlineSignal.ts) is abandoned by the
 * browser, but the server may have finished it. Before a page says an add or an edit failed after a time-out, it reads the state again with these. */
import { deadlineSignal } from './deadlineSignal.ts';

/** True for the error a fetch rejects with when its deadlineSignal fired (TimeoutError; AbortError on engines that abort without a reason). */
export function isTimeout(e: unknown): boolean {
  const name = (e as { name?: unknown } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError';
}

export interface PriceAlertRow { id: string | number; coin: string; target_price: number; direction: string; label?: string | null }

const samePrice = (a: number, b: number) => Math.abs(a - b) <= 1e-3 * Math.max(1, Math.abs(b));

/** The account's active price alerts as the server holds them now; null when that read fails too. */
export async function readPriceAlerts(token: string | null, ms = 15_000): Promise<PriceAlertRow[] | null> {
  try {
    const res = await fetch('/api/price-alerts', { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: deadlineSignal(ms) });
    if (!res.ok) return null;
    const j = (await res.json().catch(() => null)) as { alerts?: unknown } | null;
    return Array.isArray(j?.alerts) ? (j!.alerts as PriceAlertRow[]) : null;
  } catch {
    return null;
  }
}

/** After a timed-out add: the alert the server saved for it (same coin, direction and price, not among the ids known before the add), undefined when the
 *  server has none, null when that could not be read. */
export function findAdded(rows: PriceAlertRow[] | null, want: { coin: string; target_price: number; direction: string }, knownIds: ReadonlySet<string>): PriceAlertRow | null | undefined {
  if (!rows) return null;
  return rows.find(r => !knownIds.has(String(r.id)) && r.coin === want.coin && r.direction === want.direction && samePrice(Number(r.target_price), want.target_price));
}

/** After a timed-out edit: the alert as the server holds it now (undefined = gone, null = could not be read), and whether every changed field took. */
export function editTook(rows: PriceAlertRow[] | null, id: string | number, change: { target_price?: number; direction?: string; label?: string }): { row: PriceAlertRow | null | undefined; took: boolean } {
  if (!rows) return { row: null, took: false };
  const row = rows.find(r => String(r.id) === String(id));
  if (!row) return { row: undefined, took: false };
  const took = (change.target_price === undefined || samePrice(Number(row.target_price), change.target_price))
    && (change.direction === undefined || row.direction === change.direction)
    && (change.label === undefined || (row.label ?? '') === change.label);
  return { row, took };
}
