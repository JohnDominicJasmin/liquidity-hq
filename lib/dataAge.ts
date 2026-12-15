/* A data age as the unit the line counts in: whole seconds under a minute, whole minutes under an hour, then hours. Never negative: a clock that
 * stepped back reads "0 s". Pure; the words come from the labels. */
export function ageWords(ms: number): { n: number; unit: 's' | 'm' | 'h' } {
  const s = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  if (s < 60) return { n: s, unit: 's' };
  if (s < 3600) return { n: Math.floor(s / 60), unit: 'm' };
  return { n: Math.floor(s / 3600), unit: 'h' };
}
