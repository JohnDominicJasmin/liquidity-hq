/* INK AGAINST THE REAL GROUND (row 390, 2 Jan 2027): the measure the owner's picture asks for. Runs IN THE PAGE (each function below is self-contained: Playwright serialises it). Colours are read as the browser draws them: a 1x1 canvas turns any CSS colour (color-mix, alpha, named, var) into RGBA; the ground of an element is its own background and its ancestors' stacked (translucent layers blended, stopping at the first opaque one, the page's white canvas below); the ink is its computed text colour (the fill colour when the page sets one) at the alpha of the colour times the opacity of every ancestor, blended over that ground. Contrast is the WCAG ratio of the two. A ground that carries a background IMAGE (a gradient, a picture) is reported as `image: true`: the measure then ignores the image and says so. */
export type Measured = { text: string; place: string; ratio: number; ink: string; ground: string; image: boolean };

/** the contrast of ONE element's text against its real ground */
export function measureElement(el: Element): { ratio: number; ink: string; ground: string; image: boolean } {
  const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const rgba = (css: string): [number, number, number, number] => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top: [number, number, number, number], base: [number, number, number]): [number, number, number] => [top[0] * top[3] + base[0] * (1 - top[3]), top[1] * top[3] + base[1] * (1 - top[3]), top[2] * top[3] + base[2] * (1 - top[3])];
  const lum = (c: [number, number, number]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const layers: Array<[number, number, number, number]> = []; let image = false; let opacity = 1;
  for (let n: Element | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n); opacity *= Number(cs.opacity); if (cs.backgroundImage !== 'none') image = true;
    const bg = rgba(cs.backgroundColor); if (bg[3] > 0) { layers.push(bg); if (bg[3] >= 0.999) break; }
  }
  let ground: [number, number, number] = [255, 255, 255]; for (let i = layers.length - 1; i >= 0; i--) ground = over(layers[i], ground);
  const cs0 = getComputedStyle(el); const fill = (cs0 as unknown as { webkitTextFillColor?: string }).webkitTextFillColor; const inkCss = fill && fill !== cs0.color && !/^rgba?\(0, 0, 0, 0\)|transparent/.test(fill) ? fill : cs0.color;
  const ink = rgba(inkCss); ink[3] *= opacity; const seen = over(ink, ground); const a = lum(seen), b = lum(ground); const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const hex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  return { ratio: Math.round(ratio * 100) / 100, ink: hex(seen), ground: hex(ground), image };
}

/** every element that holds its own visible text and takes room, with its ratio; `below`: only those under this ratio are returned */
export function sweepPage(below: number): Measured[] {
  const out: Measured[] = []; const seen = new Set<string>();
  const measure = (el: Element) => { /* the same function, inlined (a page function cannot call its sibling) */
    const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    const rgba = (css: string): [number, number, number, number] => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const over = (top: [number, number, number, number], base: [number, number, number]): [number, number, number] => [top[0] * top[3] + base[0] * (1 - top[3]), top[1] * top[3] + base[1] * (1 - top[3]), top[2] * top[3] + base[2] * (1 - top[3])];
    const lum = (c: [number, number, number]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const layers: Array<[number, number, number, number]> = []; let image = false; let opacity = 1;
    for (let n: Element | null = el; n; n = n.parentElement) { const cs = getComputedStyle(n); opacity *= Number(cs.opacity); if (cs.backgroundImage !== 'none') image = true; const bg = rgba(cs.backgroundColor); if (bg[3] > 0) { layers.push(bg); if (bg[3] >= 0.999) break; } }
    let ground: [number, number, number] = [255, 255, 255]; for (let i = layers.length - 1; i >= 0; i--) ground = over(layers[i], ground);
    const cs0 = getComputedStyle(el); const fill = (cs0 as unknown as { webkitTextFillColor?: string }).webkitTextFillColor; const inkCss = fill && fill !== cs0.color && !/^rgba?\(0, 0, 0, 0\)|transparent/.test(fill) ? fill : cs0.color;
    const ink = rgba(inkCss); ink[3] *= opacity; const sn = over(ink, ground); const a = lum(sn), b = lum(ground); const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const hex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    return { ratio: Math.round(ratio * 100) / 100, ink: hex(sn), ground: hex(ground), image };
  };
  const path = (el: Element) => { const p: string[] = []; for (let n: Element | null = el; n && p.length < 4 && n !== document.body; n = n.parentElement) { const id = n.getAttribute('data-testid'); p.unshift(n.tagName.toLowerCase() + (id ? `[${id}]` : n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/)[0] : '')); } return p.join(' > '); };
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TITLE|HEAD|META|LINK|SVG|PATH|CANVAS)$/i.test(el.tagName)) continue;
    const own = Array.from(el.childNodes).filter((c) => c.nodeType === 3).map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()).join(' ').trim(); if (own.length < 1) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    let clipped = false; for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); if ((c.overflow === 'hidden' || c.clip !== 'auto') && n.getBoundingClientRect().width < 2) { clipped = true; break; } } if (clipped) continue;
    const m = measure(el); if (m.ratio >= below) continue; const key = own + '|' + path(el); if (seen.has(key)) continue; seen.add(key);
    out.push({ text: own.slice(0, 60), place: path(el), ratio: m.ratio, ink: m.ink, ground: m.ground, image: m.image });
  }
  return out;
}
