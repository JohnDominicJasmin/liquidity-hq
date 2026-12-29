/* TEXT OVERLAP DETECTOR (QA, 29 Dec, after PM's finding: Arena, ru, 1280: the link "Изменить настройки" lay over the strategy name "Пусть выбирает анализ" and the hunt did not report it).
 * WHY THE HUNT MISSED IT: the hunt's page measure had NO overlap check at all (the Correlation spec had one, built on leaf elements: an element with no child elements). A link that holds an icon or a chevron, or a name inside a
 * wrapper with a second child, is not a leaf, so it never entered the comparison. This detector does not look at elements: it takes every TEXT NODE that is drawn, the rectangles of its lines (Range.getClientRects), and compares
 * the rectangles of different text nodes with each other, whatever they are nested in. Two lines overlap when the area they share is more than a third of the smaller one's height AND more than 2 px wide.
 * Skipped: text that is not drawn (display none, visibility hidden, opacity 0, zero size), script/style/svg/canvas text, a text whose own box is clipped to nothing by an ancestor with overflow hidden/clip/scroll/auto (a menu closed off screen),
 * and two pieces of ONE element's text (a wrapped line). */
import type { Page } from '@playwright/test';

export interface TextOverlap { a: string; b: string; at: string; ax: number; ay: number; aw: number; ah: number; bx: number; by: number; bw: number; bh: number; shared: string }

export const textOverlaps = (page: Page, scopeSelector = 'body'): Promise<TextOverlap[]> => page.evaluate((scopeSel) => {
  const scope = document.querySelector(scopeSel) ?? document.body; const out: TextOverlap[] = [];
  const drawn = (el: Element) => { for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; } return true; };
  const clipped = (el: Element, r: DOMRect) => { for (let a: Element | null = el.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(hidden|clip|scroll|auto)/.test(s.overflowX + s.overflowY)) { const b = a.getBoundingClientRect(); if (r.right <= b.left + 1 || r.left >= b.right - 1 || r.bottom <= b.top + 1 || r.top >= b.bottom - 1) return true; } } return false; };
  const items: Array<{ el: Element; t: string; r: DOMRect }> = [];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const txt = (n.data ?? '').replace(/\s+/g, ' ').trim(); if (txt.length < 1) continue; const el = n.parentElement; if (!el || el.closest('script, style, noscript, svg, canvas, [class*="sr-only"]') || !drawn(el)) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) { if (r.width < 2 || r.height < 4) continue; if (clipped(el, r)) continue; items.push({ el, t: txt.slice(0, 40), r: new DOMRect(r.left + scrollX, r.top + scrollY, r.width, r.height) }); }
  }
  items.sort((p, q) => p.r.top - q.r.top);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j]; if (B.r.top > A.r.bottom) break; if (A.el === B.el) continue;
    const ox = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left), oy = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top);
    if (ox > 2 && oy > Math.min(A.r.height, B.r.height) / 3) out.push({ a: A.t, b: B.t, at: `${Math.round(Math.max(A.r.left, B.r.left))},${Math.round(Math.max(A.r.top, B.r.top))}`, ax: Math.round(A.r.left), ay: Math.round(A.r.top), aw: Math.round(A.r.width), ah: Math.round(A.r.height), bx: Math.round(B.r.left), by: Math.round(B.r.top), bw: Math.round(B.r.width), bh: Math.round(B.r.height), shared: `${Math.round(ox)}x${Math.round(oy)}` });
  }
  const seen = new Set<string>(); return out.filter((o) => { const k = `${o.a}|${o.b}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 40);
}, scopeSelector);
