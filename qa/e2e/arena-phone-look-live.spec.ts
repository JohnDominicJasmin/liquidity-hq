/* THE APPROVED LOOK OF THE PHONE ARENA, MEASURED AS PAINTED (PM 2026-12-25: "measure first": is an approved look missing today, as with the corners?). READ-ONLY, signed out, 390 x 844, dark and light, on the live site.
 * It changes nothing and asserts nothing about taste: it PRINTS the computed styles that a pin could one day judge, so PM can see whether the look is there:
 *   [LOOK] icons   the four header buttons (Quick Research, Deep Research, Ask LiquidityAI, Set Alert): box, corner radius, the size of the glyph inside (svg / img / pseudo content), and the keyboard focus ring against the unfocused state (outline, shadow, the ring colour's contrast against the page)
 *   [LOOK] tabs    the seven tabs: the selected one against an unselected one: colour, background, weight, underline / border, shadow, and the contrast between the two text colours
 *   [LOOK] tf      the timeframe buttons: `.on` against a button that is not on
 *   [LOOK] strat   the strategy chips: aria-pressed true against false
 *   [LOOK] verdict each verdict cell: tone, text colour, weight, contrast against its own background (the muted cells are the unavailable ones)
 * It FAILS only when a group it is meant to measure is not on the page (nothing found), so an empty measurement cannot read as "all fine".
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-phone-look-live -f base_url=https://liquidity-hq.com -f project=desktop */
import { test, expect, type Page } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: measures a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });

/** runs in the page: everything is computed there so the colours are the painted ones */
async function measure(page: Page) {
  return page.evaluate(() => {
    const parse = (c: string): [number, number, number, number] | null => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const over = (fg: [number, number, number, number], bg: [number, number, number]) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])) as [number, number, number];
    const lum = (c: [number, number, number]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const ratio = (a: [number, number, number], b: [number, number, number]) => { const x = lum(a), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
    /** the colour actually behind an element: the first opaque background up the tree (white when none) */
    const behind = (el: Element): [number, number, number] => { let stack: Element[] = []; for (let e: Element | null = el; e; e = e.parentElement) stack.push(e); let base: [number, number, number] = [255, 255, 255]; for (const e of stack.reverse()) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) base = over(c, base); } return base; };
    const fg = (el: Element, prop: 'color' | 'borderTopColor' | 'borderBottomColor' | 'outlineColor'): [number, number, number] | null => { const c = parse(getComputedStyle(el)[prop] as string); return c ? over(c, behind(el)) : null; };
    const look = (el: Element) => { const cs = getComputedStyle(el); return { color: cs.color, bg: cs.backgroundColor, weight: cs.fontWeight, borderBottom: `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`, underline: cs.textDecorationLine, shadow: cs.boxShadow, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`, opacity: cs.opacity }; };
    const diff = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((k) => a[k] !== b[k]);
    const glyph = (el: Element) => { let w = 0, h = 0, n = 0; for (const c of Array.from(el.querySelectorAll('svg, img, i, span'))) { const r = c.getBoundingClientRect(); if (r.width > 2 && r.height > 2 && (c.tagName === 'svg' || c.tagName === 'IMG' || c.querySelector('svg') === null)) { if (c.tagName === 'svg' || c.tagName === 'IMG' || getComputedStyle(c, '::before').content !== 'none') { n++; w = Math.max(w, Math.round(r.width)); h = Math.max(h, Math.round(r.height)); } } } const ps = getComputedStyle(el, '::before').content, pa = getComputedStyle(el, '::after').content; return { n, w, h, before: ps, after: pa }; };
    const out: Record<string, unknown> = { theme: document.documentElement.getAttribute('data-theme'), vw: innerWidth };
    /* icons */
    const names: Array<[string, RegExp]> = [['quick', /quick research/i], ['deep', /deep research/i], ['ask', /ask liquidityai/i], ['alert', /set alert/i]];
    const icons: Array<Record<string, unknown>> = [];
    for (const [k, re] of names) { const b = Array.from(document.querySelectorAll('button,[role="button"]')).find((e) => re.test(e.getAttribute('aria-label') ?? '') || re.test((e as HTMLElement).innerText ?? '')) as HTMLElement | undefined; if (!b) { icons.push({ k, found: false }); continue; } const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); icons.push({ k, found: true, w: Math.round(r.width), h: Math.round(r.height), radius: cs.borderTopLeftRadius, radiusPx: parseFloat(cs.borderTopLeftRadius), glyph: glyph(b), unfocused: { outline: `${cs.outlineWidth} ${cs.outlineStyle}`, shadow: cs.boxShadow } }); }
    out.icons = icons; return out;
  });
}

/** a focus ring read from the keyboard: Tab until the button has focus, then read its computed style and the ring colour's contrast */
async function focusRing(page: Page, re: RegExp) {
  const btn = page.getByRole('button', { name: re }).first();
  if (!(await btn.count())) return { found: false };
  await btn.evaluate((e) => (e as HTMLElement).blur());
  await btn.focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  return btn.evaluate((e) => {
    const parse = (c: string): [number, number, number, number] | null => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const lum = (c: number[]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const behind = (el: Element) => { const st: Element[] = []; for (let x: Element | null = el.parentElement; x; x = x.parentElement) st.push(x); let base = [255, 255, 255]; for (const x of st.reverse()) { const c = parse(getComputedStyle(x).backgroundColor); if (c && c[3] > 0) base = [0, 1, 2].map((i) => c[i] * c[3] + base[i] * (1 - c[3])); } return base; };
    const cs = getComputedStyle(e); const bg = behind(e);
    const ringColor = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? parse(cs.outlineColor) : null; const sh = /rgba?\([^)]+\)/.exec(cs.boxShadow); const shColor = sh ? parse(sh[0]) : null;
    const c = ringColor ?? shColor; let contrast: number | null = null; if (c) { const fgc = [0, 1, 2].map((i) => c[i] * c[3] + bg[i] * (1 - c[3])); const a = lum(fgc), b = lum(bg); contrast = Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100; }
    return { found: true, focused: document.activeElement === e, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`, offset: cs.outlineOffset, shadow: cs.boxShadow, ringContrast: contrast, visibleFocusMatch: matchMedia('(prefers-reduced-motion: reduce)').matches };
  });
}

async function states(page: Page) {
  return page.evaluate(() => {
    const parse = (c: string): [number, number, number, number] | null => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const lum = (c: number[]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const behind = (el: Element) => { const st: Element[] = []; for (let x: Element | null = el; x; x = x.parentElement) st.push(x); let base = [255, 255, 255]; for (const x of st.reverse()) { const c = parse(getComputedStyle(x).backgroundColor); if (c && c[3] > 0) base = [0, 1, 2].map((i) => c[i] * c[3] + base[i] * (1 - c[3])); } return base; };
    const fgOver = (c: [number, number, number, number], bg: number[]) => [0, 1, 2].map((i) => c[i] * c[3] + bg[i] * (1 - c[3]));
    const cr = (a: number[], b: number[]) => { const x = lum(a), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
    const look = (el: Element) => { const cs = getComputedStyle(el); return { color: cs.color, bg: cs.backgroundColor, weight: cs.fontWeight, borderBottom: `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`, underline: cs.textDecorationLine, shadow: cs.boxShadow, opacity: cs.opacity }; };
    const textInk = (el: Element) => { const c = parse(getComputedStyle(el).color); return c ? fgOver(c, behind(el)) : null; };
    const pair = (on: Element | undefined, off: Element | undefined) => { if (!on || !off) return { found: { on: !!on, off: !!off } }; const a = look(on), b = look(off); const keys = Object.keys(a).filter((k) => (a as Record<string, string>)[k] !== (b as Record<string, string>)[k]); const ia = textInk(on), ib = textInk(off); return { found: { on: true, off: true }, differs: keys, textContrastBetween: ia && ib ? cr(ia, ib) : null, on: a, off: b }; };
    const res: Record<string, unknown> = {};
    const tabs = Array.from(document.querySelectorAll('[data-testid="arena-tabs"] [role="tab"]'));
    res.tabs = { count: tabs.length, ...pair(tabs.find((t) => t.getAttribute('aria-selected') === 'true'), tabs.find((t) => t.getAttribute('aria-selected') !== 'true')) };
    const tf = Array.from(document.querySelectorAll('[data-arena-part="chart-controls"] .klc-tool-btn')).filter((e) => (e as HTMLElement).offsetParent && /^(1m|5m|15m|30m|1h|2h|4h|1d|1w|1M)$/.test((e.textContent ?? '').trim()));
    res.tf = { count: tf.length, ...pair(tf.find((t) => t.classList.contains('on')), tf.find((t) => !t.classList.contains('on'))) };
    const chips = Array.from(document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy]'));
    res.strat = { count: chips.length, ...pair(chips.find((t) => t.getAttribute('aria-pressed') === 'true'), chips.find((t) => t.getAttribute('aria-pressed') !== 'true')) };
    const cells = Array.from(document.querySelectorAll('[data-arena-part="verdict-row"] [data-verdict]')).map((c) => { const t = c.querySelector('.arena-verdict-text'); const cs = t ? getComputedStyle(t) : null; const ink = t ? textInk(t) : null; const bg = behind(c); return { id: c.getAttribute('data-verdict'), tone: c.getAttribute('data-tone'), color: cs?.color, weight: cs?.fontWeight, contrast: ink ? cr(ink, bg) : null }; });
    res.verdict = cells; return res;
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`L1 390 ${theme}: the phone Arena look as painted (printed, nothing asserted but that every group is there)`, async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: theme });
    await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t as string); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
    const page = await ctx.newPage();
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'the phone layout is not on this build at 390').toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(8000);
      const m = await measure(page);
      const rings: Record<string, unknown> = {};
      for (const [k, re] of [['quick', /quick research/i], ['deep', /deep research/i], ['ask', /ask liquidityai/i], ['alert', /set alert/i]] as Array<[string, RegExp]>) rings[k] = await focusRing(page, re);
      const s = await states(page);
      console.log(`[LOOK] ${theme} icons: ${JSON.stringify(m.icons)}`);
      console.log(`[LOOK] ${theme} focus: ${JSON.stringify(rings)}`);
      console.log(`[LOOK] ${theme} tabs: ${JSON.stringify(s.tabs)}`);
      console.log(`[LOOK] ${theme} tf: ${JSON.stringify(s.tf)}`);
      console.log(`[LOOK] ${theme} strat: ${JSON.stringify(s.strat)}`);
      console.log(`[LOOK] ${theme} verdict: ${JSON.stringify(s.verdict)}`);
      expect((m.icons as Array<{ found: boolean }>).filter((i) => i.found).length, 'none of the four header icon buttons was found').toBeGreaterThan(0);
      expect((s.tabs as { count: number }).count, 'the seven tabs were not found').toBeGreaterThan(0);
      expect((s.tf as { count: number }).count, 'the timeframe buttons were not found').toBeGreaterThan(0);
      expect((s.verdict as unknown[]).length, 'the verdict cells were not found').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
