/* THE CHIPS A STRATEGY SWITCHED ON GO OFF WITH IT (row 243, PM 2026-12-28). Picking a strategy may switch an indicator chip on (bb_squeeze: Bollinger); on a
 * Free account, limited to one chip, it REPLACES the customer's chip. Before this nothing remembered which chips were the strategy's, so switching to another
 * strategy left Bollinger on, and a Free customer's own chip was gone for good.
 *
 * The record keeps exactly two lists, saved with the strategy in the same settings write (user_settings.strategy_chips), so a reload keeps it:
 *   added    - chips the strategy switched on that were NOT on before (a chip the customer already had stays theirs: it is never in `added`);
 *   replaced - on a Free account, the customer's chip the strategy's chip took the place of.
 * On a strategy change or "Custom" the customer's own chips come back: the selection minus `added`, plus `replaced`. A chip the customer touches while the
 * strategy is picked becomes theirs (it leaves `added`), and a touch on a Free account makes the new chip their choice (`replaced` is dropped).
 * "Let the read choose" keeps its own rule (it clears every chip). Pure, so the page and a test read the same answer. */

export interface StrategyChips { added: string[]; replaced: string[] }

const clean = (r: StrategyChips): StrategyChips | null => (r.added.length || r.replaced.length ? r : null);

/** The customer's own chips: `selection` without what a strategy added, with what it replaced. */
export function ownChips(selection: readonly string[], rec: StrategyChips | null): string[] {
  if (!rec) return [...selection];
  const own = selection.filter(c => !rec.added.includes(c));
  for (const c of rec.replaced) if (!own.includes(c)) own.push(c);
  return own;
}

/** Picking a strategy whose drawable chips are `strategyChips`, on top of the customer's own chips. A Free account (`oneChip`) keeps one chip, as a tap would. */
export function pickStrategyChips(own: readonly string[], strategyChips: readonly string[], oneChip: boolean): { selection: string[]; rec: StrategyChips | null } {
  const add = strategyChips.filter(c => !own.includes(c));
  if (add.length === 0) return { selection: [...own], rec: null };
  if (!oneChip) return { selection: [...own, ...add], rec: { added: [...add], replaced: [] } };
  return { selection: [add[0]], rec: { added: [add[0]], replaced: own.slice(0, 1) } };
}

/** The customer changed the chips by hand from `prev` to `next` while a strategy is picked: every chip they touched is now theirs. */
export function touchChips(rec: StrategyChips | null, prev: readonly string[], next: readonly string[]): StrategyChips | null {
  if (!rec) return null;
  const touched = new Set([...prev.filter(c => !next.includes(c)), ...next.filter(c => !prev.includes(c))]);
  if (touched.size === 0) return rec;
  return clean({ added: rec.added.filter(c => !touched.has(c)), replaced: [] });
}

/** A saved value, read defensively: anything but the two string lists is no record. */
export function readStrategyChips(v: unknown): StrategyChips | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const list = (x: unknown): string[] | null => (Array.isArray(x) && x.every(s => typeof s === 'string') ? x as string[] : null);
  const added = list(o.added), replaced = list(o.replaced);
  return added && replaced ? clean({ added, replaced }) : null;
}
