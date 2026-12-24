/* THE ARENA CHART TOOLBAR FITS ITS BOX AND NOTHING COVERS IT (PM 2026-12-24: at 1280 px the toolbar's last icons ("?", fullscreen, the feed dot) were drawn over the Quick Research button).
 * Shared by arena-chart-toolbar-fit.spec.ts (signed out; may be dispatched at the live site) and arena-chart-toolbar-fit-signed-in.spec.ts (Free and Pro fixtures).
 * TOOLBAR_FAULTS runs in the page: for the toolbar ([data-arena-part="chart-controls"]) it returns, for every visible child and every visible button / link / select / input in it,
 *   outside  the child's box is not inside the toolbar's box (1 px allowed)
 *   covered  an interactive child is not what document.elementFromPoint returns at its middle and at four points 3 px inside its corners: something else (named) is drawn over it
 * so "drawn over the Quick Research button" shows as the toolbar's icon being covered by, or covering, another control. */
import type { Page } from '@playwright/test';

export type ToolbarFault = { kind: 'outside' | 'covered' | 'overlap' | 'beyond-chart' | 'tf-missing' | 'tf-clipped' | 'tf-scrolls'; what: string; box: string; by: string };

export const TOOLBAR_FAULTS = () => {
  const tb = document.querySelector('[data-arena-part="chart-controls"]') as HTMLElement | null;
  if (!tb) return { present: false, kids: 0, tb: '', hasLiq: false, tapZone: 0, faults: [] as Array<{ kind: 'outside' | 'covered' | 'overlap' | 'beyond-chart' | 'tf-missing' | 'tf-clipped' | 'tf-scrolls'; what: string; box: string; by: string }> };
  const T = tb.getBoundingClientRect();
  const name = (e: Element) => `${e.tagName.toLowerCase()}${typeof (e as HTMLElement).className === 'string' && (e as HTMLElement).className.trim() ? '.' + (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${e.getAttribute('aria-label') ? '[' + e.getAttribute('aria-label')!.slice(0, 20) + ']' : (e.textContent ?? '').trim() ? ' "' + (e.textContent ?? '').trim().slice(0, 14) + '"' : ''}`;
  const rc = (r: DOMRect) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.02; };
  const kids = new Set<Element>([...Array.from(tb.children), ...Array.from(tb.querySelectorAll('button, [role="button"], a, select, input'))]);
  const faults: Array<{ kind: 'outside' | 'covered' | 'overlap' | 'beyond-chart' | 'tf-missing' | 'tf-clipped' | 'tf-scrolls'; what: string; box: string; by: string }> = [];
  let n = 0, tapZone = 0;
  for (const e of kids) {
    if (!vis(e) || e.closest('[hidden], [aria-hidden="true"]')) continue;
    n++;
    const r = e.getBoundingClientRect();
    /* a wrapper (div, span) may sit a pixel or two above or below the toolbar's box (its own line box); only the horizontal edge and a 4 px vertical drift count for it, a button keeps 1 px */
    const vtol = /^(BUTTON|A|SELECT|INPUT)$/i.test(e.tagName) ? 1 : 4;
    if (r.left < T.left - 1 || r.right > T.right + 1 || r.top < T.top - vtol || r.bottom > T.bottom + vtol) faults.push({ kind: 'outside', what: name(e), box: `${rc(r)} in toolbar ${rc(T)}`, by: '' });
    if (!/^(BUTTON|A|SELECT|INPUT)$/i.test(e.tagName) && e.getAttribute('role') !== 'button') continue;
    const pts: Array<[number, number]> = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 3, r.top + 3], [r.right - 3, r.top + 3], [r.left + 3, r.bottom - 3], [r.right - 3, r.bottom - 3]];
    for (const [x, y] of pts) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top && !e.contains(top)) {
        /* THE POINT MUST BE INSIDE THE COVERING ELEMENT'S OWN BOX: the toolbar buttons carry an invisible 44 px tap zone (globals.css .klc-tool-btn::after) that reaches into the row above in a two-row toolbar, so elementFromPoint answers with the lower button although nothing is drawn over the upper one. That is counted as a tap-zone note, not a fault. */
        const tr = top.getBoundingClientRect();
        if (x >= tr.left - 0.5 && x <= tr.right + 0.5 && y >= tr.top - 0.5 && y <= tr.bottom + 0.5) { faults.push({ kind: 'covered', what: name(e), box: rc(r), by: name(top) + ' @' + rc(tr) }); break; }
        tapZone++; break;
      }
    }
  }
  /* two interactive children whose boxes overlap by more than 2 px each way (neither inside the other): the toolbar's own buttons drawn over each other */
  const inter = [...kids].filter((e) => vis(e) && !e.closest('[hidden], [aria-hidden="true"]') && (/^(BUTTON|A|SELECT|INPUT)$/i.test(e.tagName) || e.getAttribute('role') === 'button'));
  for (let i = 0; i < inter.length; i++) for (let j = i + 1; j < inter.length; j++) {
    const x = inter[i], y = inter[j]; if (x.contains(y) || y.contains(x)) continue;
    const rx = x.getBoundingClientRect(), ry = y.getBoundingClientRect();
    const iw = Math.min(rx.right, ry.right) - Math.max(rx.left, ry.left), ih = Math.min(rx.bottom, ry.bottom) - Math.max(rx.top, ry.top);
    if (iw > 2 && ih > 2) faults.push({ kind: 'overlap', what: name(x), box: rc(rx), by: name(y) + ' @' + rc(ry) });
  }
  /* no child's right edge beyond the chart's box */
  const chart = document.querySelector('[data-arena-part="chart"]') as HTMLElement | null;
  if (chart) { const C = chart.getBoundingClientRect(); for (const e of inter) { const r = e.getBoundingClientRect(); if (r.right > C.right + 1) faults.push({ kind: 'beyond-chart', what: name(e), box: rc(r), by: 'chart ' + rc(C) }); } }
  /* EVERY TIMEFRAME 1m TO 1M IS THERE AND INSIDE THE VISIBLE BOX WITHOUT SCROLLING (PM 2026-12-24: at 1280 the 1M button was scrolled out of sight with no sign of it). Visible box = the toolbar's box cut by every ancestor up to it that clips (overflow-x not visible). */
  const TF = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', '1M'];
  const tfBtns = Array.from(tb.querySelectorAll('.klc-tf-btn')).filter((e) => vis(e));
  const labelOf = (e: Element) => (e.textContent ?? '').trim().split(/\s+/)[0];
  for (const l of TF) if (!tfBtns.some((b) => labelOf(b) === l)) faults.push({ kind: 'tf-missing', what: 'timeframe ' + l, box: '', by: 'not in the toolbar, or not visible' });
  for (const b of tfBtns) {
    const r = b.getBoundingClientRect();
    let L = -Infinity, R = Infinity, scroller = '';
    for (let a: Element | null = b.parentElement; a; a = a.parentElement) {
      if (getComputedStyle(a).overflowX !== 'visible') { const ar = a.getBoundingClientRect(); L = Math.max(L, ar.left); R = Math.min(R, ar.right); if ((a as HTMLElement).scrollWidth > (a as HTMLElement).clientWidth + 1) scroller = name(a) + ' scrolls (' + (a as HTMLElement).scrollWidth + ' wide in ' + (a as HTMLElement).clientWidth + ')'; }
      if (a === tb) break;
    }
    if (r.left < L - 1 || r.right > R + 1) faults.push({ kind: 'tf-clipped', what: name(b), box: rc(r), by: 'visible box ' + Math.round(L) + '..' + Math.round(R) });
    else if (scroller) faults.push({ kind: 'tf-scrolls', what: name(b), box: rc(r), by: scroller });
  }
  const hasLiq = !!Array.from(tb.querySelectorAll('button')).find((e) => /^(liq|ликв|청산|清算)/i.test((e.textContent ?? '').trim()));
  return { present: true, kids: n, tb: rc(T), hasLiq, tapZone, faults: faults.slice(0, 16) };
};

/** Widths from `from` to `to` in steps of `step`, and always `to`. */
export function widths(from: number, to: number, step: number): number[] { const out: number[] = []; for (let w = from; w <= to; w += step) out.push(w); if (out[out.length - 1] !== to) out.push(to); return out; }

/** Resize the window one width at a time (no reload) and read the toolbar at each. */
export async function sweep(page: Page, ws: number[], height: number): Promise<Array<{ w: number; present: boolean; kids: number; tb: string; hasLiq: boolean; tapZone: number; faults: ToolbarFault[] }>> {
  const rows: Array<{ w: number; present: boolean; kids: number; tb: string; hasLiq: boolean; tapZone: number; faults: ToolbarFault[] }> = [];
  for (const w of ws) {
    await page.setViewportSize({ width: w, height });
    await page.waitForTimeout(350);
    rows.push({ w, ...(await page.evaluate(TOOLBAR_FAULTS)) });
  }
  return rows;
}

/** The runs of widths at which the toolbar has a fault, as "981-1100, 1280" text. */
export function ranges(rows: Array<{ w: number; faults: unknown[] }>, step: number): string {
  const bad = rows.filter((r) => r.faults.length).map((r) => r.w);
  if (!bad.length) return 'none';
  const out: string[] = []; let a = bad[0], b = bad[0];
  for (const w of bad.slice(1)) { if (w - b <= step) b = w; else { out.push(a === b ? `${a}` : `${a}-${b}`); a = b = w; } }
  out.push(a === b ? `${a}` : `${a}-${b}`);
  return out.join(', ');
}

/** A wider font, to stand for a platform whose text is about one step wider than the runner's (Windows against Linux): a wide system font for everything and a little letter spacing in the toolbar. Reported through the toolbar's own width so a font that did not load shows. */
export const WIDE_FONT_CSS = 'html, html body, html button, html input, html select { font-family: "DejaVu Sans", Verdana, "Segoe UI", sans-serif !important; } .klc-toolbar, .klc-toolbar * { letter-spacing: 0.02em !important; }';
