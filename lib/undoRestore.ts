/* AN UNDO PUTS BACK THE ROW THAT WAS DELETED, NOT THE WHOLE LIST AS IT WAS (PM audit, 2026-12-10). A snapshot taken at delete time and restored at Undo time drops whatever
   was added or changed during the Undo window; this puts the one row back at its old place, and does nothing when a row with the same id is already there. */
export function putBack<T>(list: readonly T[], item: T, index: number, idOf: (x: T) => unknown): T[] {
  if (list.some(x => idOf(x) === idOf(item))) return [...list];
  const at = Math.max(0, Math.min(index, list.length));
  return [...list.slice(0, at), item, ...list.slice(at)];
}
