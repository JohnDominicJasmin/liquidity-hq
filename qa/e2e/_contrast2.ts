/* THE CONTRAST SWEEP, SECOND VERSION (PM, 2 Jan 2027, row 390): every text that is SHOWN and under its WCAG limit, with what a fix needs: the limit (4.5, or 3 for text of 24 px or of 18.66 px bold), the ratio, the ink and the ground as measured, the element's selector and test id, the font size and weight. Runs IN THE PAGE (self-contained: Playwright serialises it). LEFT OUT: an element whose own or any ancestor's opacity is (nearly) 0, visibility hidden, display none, a clipped box under 2 px, a box wholly outside the page (above, left of, or right of it), a disabled control (WCAG exempts it), text with no size. The same 1x1 canvas colour parsing as _contrast.ts (color-mix, alpha, named colours, var). */
export type Measured2 = { text: string; sel: string; place: string; testid: string | null; ratio: number; need: number; ink: string; ground: string; image: boolean; size: number; weight: number };

export function sweepPage2(): Measured2[] {
  const out: Measured2[] = []; const seen = new Set<string>();
  const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const rgba = (css: string): [number, number, number, number] => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top: [number, number, number, number], base: [number, number, number]): [number, number, number] => [top[0] * top[3] + base[0] * (1 - top[3]), top[1] * top[3] + base[1] * (1 - top[3]), top[2] * top[3] + base[2] * (1 - top[3])];
  const lum = (c: [number, number, number]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const hex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const measure = (el: Element) => {
    const layers: Array<[number, number, number, number]> = []; let image = false; let opacity = 1;
    for (let n: Element | null = el; n; n = n.parentElement) { const cs = getComputedStyle(n); opacity *= Number(cs.opacity); if (cs.backgroundImage !== 'none') image = true; const bg = rgba(cs.backgroundColor); if (bg[3] > 0) { layers.push(bg); if (bg[3] >= 0.999) break; } }
    let ground: [number, number, number] = [255, 255, 255]; for (let i = layers.length - 1; i >= 0; i--) ground = over(layers[i], ground);
    const cs0 = getComputedStyle(el); const fill = (cs0 as unknown as { webkitTextFillColor?: string }).webkitTextFillColor; const inkCss = fill && fill !== cs0.color && !/^rgba?\(0, 0, 0, 0\)|transparent/.test(fill) ? fill : cs0.color;
    const ink = rgba(inkCss); ink[3] *= opacity; const sn = over(ink, ground); const a = lum(sn), b = lum(ground);
    return { ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, ink: hex(sn), ground: hex(ground), image, opacity };
  };
  const cls = (n: Element) => (typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((c) => '.' + c).join('') : '');
  const one = (n: Element) => { const id = n.getAttribute('data-testid'); return n.tagName.toLowerCase() + (id ? `[data-testid="${id}"]` : '') + cls(n); };
  const path = (el: Element) => { const p: string[] = []; for (let n: Element | null = el; n && p.length < 5 && n !== document.body; n = n.parentElement) p.unshift(one(n)); return p.join(' > '); };
  const W = document.documentElement.scrollWidth, H = document.documentElement.scrollHeight;
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TITLE|HEAD|META|LINK|SVG|PATH|CANVAS|OPTION)$/i.test(el.tagName)) continue;
    const own = Array.from(el.childNodes).filter((c) => c.nodeType === 3).map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()).join(' ').trim(); if (own.length < 1) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const sy = window.scrollY, sx = window.scrollX; if (r.right + sx <= 0 || r.bottom + sy <= 0 || r.left + sx >= W + 2 || r.top + sy >= H + 2) continue;   // wholly outside the page
    if ((el as HTMLButtonElement).disabled || el.closest('[disabled], fieldset:disabled') || el.getAttribute('aria-disabled') === 'true') continue;
    let clipped = false; let opac = 1; for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); opac *= Number(c.opacity); if (c.visibility === 'hidden') { clipped = true; break; } if ((c.overflow === 'hidden' || c.clip !== 'auto') && n.getBoundingClientRect().width < 2) { clipped = true; break; } }
    if (clipped || opac < 0.05) continue;
    const size = parseFloat(cs.fontSize); if (!(size > 0)) continue; const weight = Number(cs.fontWeight) || (cs.fontWeight === 'bold' ? 700 : 400);
    const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
    const m = measure(el); if (m.ratio >= need) continue; const key = own + '|' + path(el); if (seen.has(key)) continue; seen.add(key);
    out.push({ text: own.slice(0, 60), sel: one(el), place: path(el), testid: el.getAttribute('data-testid'), ratio: m.ratio, need, ink: m.ink, ground: m.ground, image: m.image, size: Math.round(size * 10) / 10, weight });
  }
  return out;
}
