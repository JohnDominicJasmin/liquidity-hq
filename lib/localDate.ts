/* The visitor's own calendar date, YYYY-MM-DD, from the device clock. `toISOString().slice(0, 10)` is the UTC date, which is a day ahead for the Americas in the evening and a day behind for Asia
 * in the morning (OWNER-RULES 27: the customer's own clock). */
export function localDateString(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
