/** CHECK O, THE PURE PART (matrix): do two things the chart drew hide each other? A box is the GLYPH extent of a drawn text (measureText ascent/descent/left/right) in CSS px. An S/R price tag is drawn
 *  with a background that reaches 5 px left and right and 2 px above and below its text (KLineProChart srLevelLine style: paddingLeft/Right 5, paddingTop/Bottom 2), so a tag COVERS the text of another tag when its padded box
 *  crosses that text, whichever is painted later. Any other label: glyph against glyph. Overlap needs more than 1 px in both directions. No exception list: every pair is judged. */
export interface Drawn { text: string; x0: number; x1: number; y0: number; y1: number }
export const isTag = (t: string): boolean => /^[RS]\s?\$\d/.test(t);
const PAD_X = 5, PAD_Y = 2;
const cross = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }) => ({ ox: Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy: Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) });
const padded = (d: Drawn) => ({ x0: d.x0 - PAD_X, x1: d.x1 + PAD_X, y0: d.y0 - PAD_Y, y1: d.y1 + PAD_Y });
export function overlapProblems(items: Drawn[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j]; if (a.text === b.text && a.x0 === b.x0 && a.y0 === b.y0) continue;   // the same drawing seen twice
    if (isTag(a.text) && isTag(b.text)) {
      const c1 = cross(padded(a), b), c2 = cross(padded(b), a);
      if (c1.ox > 1 && c1.oy > 1) { out.push(`price tag "${a.text}" covers the text of "${b.text}" (its box crosses it by ${c1.ox.toFixed(1)} x ${c1.oy.toFixed(1)} px)`); continue; }
      if (c2.ox > 1 && c2.oy > 1) { out.push(`price tag "${b.text}" covers the text of "${a.text}" (its box crosses it by ${c2.ox.toFixed(1)} x ${c2.oy.toFixed(1)} px)`); continue; }
    } else { const c = cross(a, b); if (c.ox > 1 && c.oy > 1) out.push(`drawn texts "${a.text.slice(0, 24)}" and "${b.text.slice(0, 24)}" overlap by ${c.ox.toFixed(1)} x ${c.oy.toFixed(1)} px`); }
  }
  return out;
}
