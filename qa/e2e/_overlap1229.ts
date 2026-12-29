/* TEXT OVERLAP DETECTOR (QA, 29 Dec, after PM's finding: Arena, ru, 1280: the link "Изменить настройки" lay over the strategy name "Пусть выбирает анализ" and the hunt did not report it).
 * WHY THE HUNT MISSED IT: the hunt's page measure had NO overlap check at all (the Correlation spec had one, built on leaf elements: an element with no child elements). A link that holds an icon or a chevron, or a name inside a
 * wrapper with a second child, is not a leaf, so it never entered the comparison. This detector does not look at elements: it takes every TEXT NODE that is drawn, the rectangles of its lines (Range.getClientRects), and compares
 * the rectangles of different text nodes with each other, whatever they are nested in. Two lines overlap when the area they share is more than a third of the smaller one's height AND more than 2 px wide.
 * Skipped: text that is not drawn (display none, visibility hidden, opacity 0, zero size), script/style/svg/canvas text, a text whose own box is clipped to nothing by an ancestor with overflow hidden/clip/scroll/auto (a menu closed off screen),
 * and two pieces of ONE element's text (a wrapped line).
 * REPAIRED after the first Arena sweep (29 Dec): (1) text inside a position:fixed or sticky element (the news ticker's "Alert" label, the bottom bar, the "Delayed as of" pill, a skip link) is an overlay by design and is not compared with the page under it;
 * (2) a text rectangle is CUT to the visible part of every ancestor that clips (overflow hidden/clip/scroll/auto): a tab name that runs under a neighbour inside a scroller is only counted for the part that is drawn; (3) the news ticker's moving text (it starts left of the screen) is skipped. */
import type { Page } from '@playwright/test';

export interface TextOverlap { a: string; b: string; at: string; ax: number; ay: number; aw: number; ah: number; bx: number; by: number; bw: number; bh: number; shared: string }

export const textOverlaps = (page: Page, scopeSelector = 'body'): Promise<TextOverlap[]> => page.evaluate((scopeSel) => {
  const scope = document.querySelector(scopeSel) ?? document.body; const out: TextOverlap[] = [];
  const drawn = (el: Element) => { for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; } return true; };
  const fixedOverlay = (el: Element) => { for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) { const pos = getComputedStyle(e).position; if (pos === 'fixed' || pos === 'sticky') return true; } return false; };
  /** the part of `r` that is drawn: cut to every clipping ancestor; null when nothing is left */
  const visibleRect = (el: Element, r: DOMRect): DOMRect | null => { let L = r.left, T = r.top, R = r.right, B = r.bottom; for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(hidden|clip|scroll|auto)/.test(s.overflowX + s.overflowY)) { const b = a.getBoundingClientRect(); L = Math.max(L, b.left); T = Math.max(T, b.top); R = Math.min(R, b.right); B = Math.min(B, b.bottom); } } return R - L >= 2 && B - T >= 4 ? new DOMRect(L, T, R - L, B - T) : null; };
  const items: Array<{ el: Element; t: string; r: DOMRect }> = [];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const txt = (n.data ?? '').replace(/\s+/g, ' ').trim(); if (txt.length < 1) continue; const el = n.parentElement; if (!el || el.closest('script, style, noscript, svg, canvas, [class*="sr-only"]') || !drawn(el) || fixedOverlay(el)) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    for (const r0 of Array.from(range.getClientRects())) { if (r0.width < 2 || r0.height < 4) continue; if (r0.left < -50) continue; const r = visibleRect(el, r0); if (!r) continue; items.push({ el, t: txt.slice(0, 40), r: new DOMRect(r.left + scrollX, r.top + scrollY, r.width, r.height) }); }
  }
  items.sort((p, q) => p.r.top - q.r.top);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j]; if (B.r.top > A.r.bottom) break; if (A.el === B.el) continue;
    const ox = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left), oy = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top);
    if (ox > 2 && oy > Math.min(A.r.height, B.r.height) / 3) out.push({ a: A.t, b: B.t, at: `${Math.round(Math.max(A.r.left, B.r.left))},${Math.round(Math.max(A.r.top, B.r.top))}`, ax: Math.round(A.r.left), ay: Math.round(A.r.top), aw: Math.round(A.r.width), ah: Math.round(A.r.height), bx: Math.round(B.r.left), by: Math.round(B.r.top), bw: Math.round(B.r.width), bh: Math.round(B.r.height), shared: `${Math.round(ox)}x${Math.round(oy)}` });
  }
  const seen = new Set<string>(); return out.filter((o) => { const k = `${o.a}|${o.b}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 40);
}, scopeSelector);

/* PM, 29 Dec: text that is not under other TEXT but under another BOX: cut by a header strip, lying on a box's border. Not covered by textOverlaps (text against text only).
 * Each drawn text line is brought to the middle of the screen and six points of its rectangle (three along the top edge + 3 px, three along the bottom edge - 3 px) are asked "which element is drawn here?":
 * if it is neither the text's own element, nor inside it, nor around it, the line is cut by (top) or lies on (bottom) another box. Fixed bars are not skipped: a text meant to sit under a bar would not be in the middle of the screen. */
export interface TextOnBox { t: string; edge: 'top' | 'bottom'; by: string; x: number; y: number }
export const textUnderBoxes = (page: Page, scopeSelector = 'body'): Promise<TextOnBox[]> => page.evaluate((scopeSel) => {
  const scope = document.querySelector(scopeSel) ?? document.body; const out: TextOnBox[] = []; const seen = new Set<string>();
  const nodes: Array<{ n: Text; el: Element }> = []; const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) { const el = n.parentElement; if (!el || !(n.data ?? '').trim() || el.closest('script, style, noscript, svg, canvas, select, option, [class*="sr-only"]')) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue; nodes.push({ n, el }); }
  const name = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.split(/\s+/)[0] : ''}`;
  for (const { n, el } of nodes) {
    const range = document.createRange(); range.selectNodeContents(n); const rs = Array.from(range.getClientRects()).filter((r) => r.width >= 6 && r.height >= 6); if (!rs.length) continue;
    const r0 = rs[0]; window.scrollTo(0, Math.max(0, r0.top + scrollY - innerHeight / 2)); const r = range.getClientRects()[0]; if (!r || r.top < 0 || r.bottom > innerHeight || r.width < 6) continue;
    for (const edge of ['top', 'bottom'] as const) for (const f of [0.15, 0.5, 0.85]) {
      const x = r.left + r.width * f, y = edge === 'top' ? r.top + 3 : r.bottom - 3; const h = document.elementFromPoint(x, y); if (!h || h === el || el.contains(h) || h.contains(el) || h === document.documentElement || h === document.body) continue;
      /* an element that is only the text's own row (the same parent line box) is not another box: it is the same row */
      const k = `${(n.data ?? '').trim().slice(0, 30)}|${edge}`; if (seen.has(k)) continue; seen.add(k); out.push({ t: (n.data ?? '').trim().slice(0, 40), edge, by: name(h), x: Math.round(x), y: Math.round(y + scrollY) });
    }
  }
  window.scrollTo(0, 0); return out.slice(0, 60);
}, scopeSelector);
