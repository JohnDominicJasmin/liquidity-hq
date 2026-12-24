/* THE PHONE ARENA HEADER AND CHART TOOLBAR AS APPROVED (PR #3570, owner pictures 11 and 12, 2026-12-25). Phone only, signed out, touch, 390 x 844 and 360 x 800 (dark and light), the price header also at 320 and 430.
 * READ-ONLY: it taps the page's own list buttons and the browser's Back; nothing is written. Dispatch-only (E2E_BASE_URL set, or QA_SWEEP).
 * Expected values come from the approved picture as PM wrote it down and from the PR text (How to test, steps 1 to 6), never from the code under test.
 * Every check PRINTS `[TB3570] <who> <w>x<h> <theme> <case>: OK|BROKEN <measured values>`; a test fails when any check of it is BROKEN, and when a part cannot be found at all.
 *
 * WHICH CHANGE OF THE PR TURNS WHICH CHECK RED ON DEV (the control run; each is GREEN on the PR head):
 *   H  header, four buttons (css: `[data-design] .arena-term-wrap .arena-run-row > button`, 32 px painted square inside a 44 px box, radius 15, padding 6, ring 2 px, nothing half-transparent)
 *        H2 tap boxes 44 x 44 side by side         dev: the old 44 px buttons with a gap, or a smaller box
 *        H3 painted square 32 x 32 (padding 6, colour clipped to the content box)   dev: padding 0, border-box paint
 *        H4 corner radius above 4 px               dev: the Arena-wide `border-radius: 0 !important` makes the corners square
 *        H5 focus ring: outline 2 px               dev: another ring
 *        H6 glyph against its square at least 3:1  dev: the old look
 *        H7 locked button: opacity 1, lock badge   dev: `opacity: 0.5` on a locked (aria-disabled / disabled) button
 *   T  chart toolbar (`components/KLineProChart.tsx` and the toolbar css)
 *        T1 More, Layers, Fullscreen: tap box at least 44 x 44, side by side   dev: More is 41 x 36 (zone 42 x 44)
 *        T2 `data-more` gone, extra timeframes not inline, the toolbar keeps its height   dev: `data-more` is set on open and the toolbar wraps
 *        T3 the selected timeframe is a clear fill, weight 700     dev: colour only
 *        T4 timeframe list 150 px, centred under the arrow, rows 44 px   dev: no list, the four are inline
 *        T5 Layers list 272 px, right-aligned, "Chart labels" row with the 8 chips   dev: Layers opens the Strategy tab, "?" sits behind More
 *        T6 amber square behind the open button, tap box still 44 x 44   dev: no square
 *        T7 "?" is not in the toolbar any more         dev: the "?" shows beside More when More is open
 *   B  Back / history (`lib/useBackCloses.ts`)
 *        B1 Back with the timeframe list, the Layers list or fullscreen open closes ONLY it, the URL (coin, timeframe) is unchanged   dev: Back leaves the Arena
 *        B2 More closes on a tap outside           dev: it stays open (the broken one in #1263)
 *        B3 closing by tap outside / Escape / the button / the fullscreen button removes the step: one Back then leaves to the page before   (a step left behind keeps the Arena on the first Back)
 *   P  price header at 320, 360, 390, 430 (stood-in prices, as qa/e2e/arena-phone-price-header on branch test/zz-pxhead): the price is never cut and no text comes within 6 px of the first tap box   dev: BTC 126,198 / 1,250,000 reach the buttons
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-phone-toolbar-3570 -f base_url=<the deployed site> -f project=desktop */
import { test, expect, type Page, type Locator, type BrowserContext } from '@playwright/test';
import { synthCombinedFrame } from '../syntheticMarket.mjs';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL (a deployed site) or QA_SWEEP (a runner build)');
test.describe.configure({ retries: 0 });

const VPS: Array<[number, number]> = [[390, 844], [360, 800]];
const THEMES = ['dark', 'light'] as const;
const TAG = '[TB3570]';
/* the eight chips of "Chart labels", as the label set has them since #1113 */
const CHIPS = ['R / S', 'MAX PAIN', 'γ FLIP', 'REALIZED', 'T · E · S', '↑ n', '↓ n', 'A–F'];
const EXTRA_TFS = ['30m', '2h', '1w', '1M'];

type Checks = { say: (c: string, ok: boolean, detail?: unknown) => void; bad: string[] };
function checks(vp: string, theme: string): Checks {
  const bad: string[] = [];
  return {
    bad,
    say: (c, ok, detail = '') => {
      const d = typeof detail === 'string' ? detail : JSON.stringify(detail);
      console.log(`${TAG} out ${vp} ${theme} ${c}: ${ok ? 'OK' : 'BROKEN'} ${d}`);
      if (!ok) bad.push(`${c} ${d}`.slice(0, 300));
    },
  };
}

/** helpers living in the page: colours as painted, contrast, the colour behind an element */
const LIB = () => {
  const parse = (c: string): [number, number, number, number] | null => {
    const m = /^(rgba?|color)\(([^)]+)\)/.exec(c.trim()); if (!m) return null;
    const p = m[2].replace(/^srgb\s*/, '').split(/[ ,/]+/).filter(Boolean).map(Number);
    if (p.some((n) => Number.isNaN(n))) return null;
    const k = m[1] === 'color' ? 255 : 1;
    return [p[0] * k, p[1] * k, p[2] * k, p.length > 3 ? p[3] : 1];
  };
  const over = (f: [number, number, number, number], b: [number, number, number]): [number, number, number] => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])) as [number, number, number];
  const lum = (c: [number, number, number]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a: [number, number, number], b: [number, number, number]) => { const x = lum(a), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
  /** the colour painted behind an element (its ancestors, from the page down; white when nothing is opaque) */
  const behind = (el: Element, includeSelf: boolean): [number, number, number] => {
    const st: Element[] = []; for (let e: Element | null = includeSelf ? el : el.parentElement; e; e = e.parentElement) st.push(e);
    let base: [number, number, number] = [255, 255, 255];
    for (const e of st.reverse()) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) base = over(c, base); }
    return base;
  };
  /** opacity of the element times the opacity of everything above it */
  const effOpacity = (el: Element) => { let o = 1; for (let e: Element | null = el; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return Math.round(o * 1000) / 1000; };
  return { parse, over, lum, ratio, behind, effOpacity };
};

async function open(browser: import('@playwright/test').Browser, w: number, h: number, theme: 'dark' | 'light'): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, colorScheme: theme });
  await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t as string); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
  const page = await ctx.newPage();
  return { ctx, page };
}
const bar = (page: Page) => page.locator('[data-arena-part="chart-controls"]').first();
const menuOf = (page: Page) => bar(page).locator('.klc-pmenu');
const moreBtn = (page: Page) => bar(page).locator('.klc-more-btn').first();
const layersBtn = (page: Page) => bar(page).locator('.klc-layers-btn').first();
const fsBtn = (page: Page) => bar(page).locator('.klc-fullscreen-btn').first();
const ARENA = '/arena?coin=btc&tf=15m';

async function toArena(page: Page, settleMs = 5000) {
  await page.goto(ARENA, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(bar(page), 'the chart toolbar is not on the page').toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(settleMs);
}
/** a page before the Arena, so one Back has somewhere to go */
async function toArenaFromAbout(page: Page) {
  await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.waitForTimeout(800);
  await toArena(page, 4000);
}
/** a real tap at the centre of an element, by coordinates (what a finger does) */
async function tapCentre(page: Page, l: Locator) {
  await l.scrollIntoViewIfNeeded().catch(() => {});
  const b = await l.boundingBox(); if (!b) throw new Error('nothing to tap');
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
}
/** a tap on the chart's bottom left corner: outside both lists (they are 150 and 272 px wide and sit right of it), on the chart */
async function tapOutside(page: Page) {
  const c = await page.locator('[data-arena-part="chart"]').first().boundingBox(); if (!c) throw new Error('no chart box');
  const x = c.x + 14, y = c.y + c.height - 26;
  const inside = await menuOf(page).first().boundingBox({ timeout: 1000 }).catch(() => null);
  const clear = !inside || x < inside.x || x > inside.x + inside.width || y < inside.y || y > inside.y + inside.height;
  await page.touchscreen.tap(x, y);
  return clear;
}
const isFull = (page: Page) => page.evaluate(() => !!document.fullscreenElement || !!document.querySelector('.klc-fs-fallback'));
const where = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search; };

/** box, paint and ring of one element, as the browser computes them */
const look = (l: Locator) => l.evaluate((e) => {
  const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const px = (v: string) => parseFloat(v) || 0;
  const hit = (x: number, y: number) => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
  const ins = 8;   /* inside the rounded corners (radius 15: a point 3 px in from the corner is outside the shape and cannot be hit) */ const pts: Array<[number, number]> = [[r.left + ins, r.top + ins], [r.right - ins, r.top + ins], [r.left + ins, r.bottom - ins], [r.right - ins, r.bottom - ins], [r.left + r.width / 2, r.top + r.height / 2]];
  return {
    l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height,
    pad: [px(cs.paddingTop), px(cs.paddingRight), px(cs.paddingBottom), px(cs.paddingLeft)],
    inner: [r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth), r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth)],
    clip: cs.backgroundClip, bg: cs.backgroundColor, radius: px(cs.borderTopLeftRadius), weight: cs.fontWeight, color: cs.color,
    outline: { w: px(cs.outlineWidth), style: cs.outlineStyle, off: px(cs.outlineOffset), color: cs.outlineColor },
    hits: pts.filter(([x, y]) => hit(x, y)).length, covers: pts.filter(([x, y]) => !hit(x, y)).map(([x, y]) => { const q = document.elementFromPoint(x, y); return q ? `${q.tagName.toLowerCase()}.${String((q as HTMLElement).className ?? "").slice(0, 28)}` : "nothing"; }), text: (e.textContent ?? '').trim().slice(0, 20),
  };
});
const r1 = (n: number) => Math.round(n * 10) / 10;
const rgbOf = (c: string): [number, number, number, number] | null => { const m = /^(rgba?|color)\(([^)]+)\)/.exec(c.trim()); if (!m) return null; const p = m[2].replace(/^srgb\s*/, '').split(/[ ,/]+/).filter(Boolean).map(Number); const k = m[1] === 'color' ? 255 : 1; return [p[0] * k, p[1] * k, p[2] * k, p.length > 3 ? p[3] : 1]; };
const hueSat = (c: [number, number, number, number] | null) => { if (!c) return null; const [r, g, b] = c.slice(0, 3).map((v) => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d === 0) return { h: 0, s: 0 }; const l = (mx + mn) / 2; const s = d / (1 - Math.abs(2 * l - 1)); const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return { h: Math.round(((h * 60) + 360) % 360), s: Math.round(s * 100) / 100 }; };

/* ───────────────────────────── H and T: the header and the toolbar ───────────────────────────── */
for (const [w, h] of VPS) for (const theme of THEMES) {
  const vp = `${w}x${h}`;
  test(`TB3570 ${vp} ${theme}: the four header buttons and the chart toolbar, as in pictures 11 and 12`, async ({ browser }) => {
    test.setTimeout(420_000);
    const { say, bad } = checks(vp, theme);
    const { ctx, page } = await open(browser, w, h, theme);
    try {
      await page.addInitScript(`window.__tb = (${LIB.toString()})();`);
      await toArena(page, 7000);
      const tb = () => page.evaluate(() => (window as unknown as { __tb: unknown }).__tb !== undefined);
      expect(await tb(), 'the page helpers are not installed').toBe(true);

      /* ── H: the four header buttons ── */
      const row = page.locator('.arena-run-row > button');
      const heads = await row.evaluateAll((els) => els.map((e, i) => ({ i, r: (e as HTMLElement).getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.height > 0 && x.r.top < 160).map((x) => x.i));
      say('H1 four header buttons found', heads.length === 4, { found: heads.length });
      expect(heads.length, 'no header buttons found').toBeGreaterThan(0);
      const infos: Array<Awaited<ReturnType<typeof look>> & { name: string; lock: boolean; opacity: number; glyph: number | null; ringW: number; ringStyle: string; ringOff: number; ringHas: boolean; badge: { dx: number; dy: number } | null }> = [];
      for (const i of heads) {
        const b = row.nth(i);
        await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);   /* focusing the previous button scrolled the page: its buttons would sit under the fixed site header */
        const base = await look(b);
        const extra = await b.evaluate((e) => {
          const L = (window as unknown as { __tb: ReturnType<typeof LIB> }).__tb;
          const cs = getComputedStyle(e); const svg = e.querySelector('.arena-ico') as SVGElement | null;
          const bgc = L.parse(cs.backgroundColor); const page = L.behind(e, false);
          const paint = bgc && bgc[3] > 0 ? L.over(bgc, page) : page;
          const fgc = svg ? L.parse(getComputedStyle(svg).color) : L.parse(cs.color);
          const glyph = fgc ? L.ratio(L.over(fgc, paint), paint) : null;
          return { name: (e.getAttribute('aria-label') || e.getAttribute('title') || (e as HTMLElement).innerText || '').trim().replace(/\s+/g, ' ').slice(0, 30), lock: !!e.querySelector('.arena-ico-lock'), badge: (() => { const b = e.querySelector('.arena-ico-lock'); if (!b) return null; const br = b.getBoundingClientRect(), er = e.getBoundingClientRect(); return { dx: Math.round((br.left + br.width / 2) - (er.left + er.width / 2)), dy: Math.round((br.top + br.height / 2) - (er.top + er.height / 2)) }; })(), opacity: L.effOpacity(e), glyph, ariaDisabled: e.getAttribute('aria-disabled'), disabled: (e as HTMLButtonElement).disabled };
        });
        /* the ring, read from the keyboard */
        await b.evaluate((e) => (e as HTMLElement).blur());
        await b.focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
        const ring = await b.evaluate((e) => { const cs = getComputedStyle(e); return { focused: document.activeElement === e, w: parseFloat(cs.outlineWidth) || 0, style: cs.outlineStyle, off: parseFloat(cs.outlineOffset) || 0 }; });
        infos.push({ ...base, covers: base.covers, name: extra.name, lock: extra.lock, opacity: extra.opacity, glyph: extra.glyph, badge: extra.badge, ringW: ring.w, ringStyle: ring.style, ringOff: ring.off, ringHas: ring.focused });
      }
      infos.sort((a, b) => a.l - b.l);
      /* H2 tap boxes: 44 x 44, really hit, side by side without overlap, one row */
      for (const [k, x] of infos.entries()) {
        say(`H2 ${x.name || k}: tap box 44 x 44, nothing covers it`, Math.abs(x.w - 44) <= 0.6 && Math.abs(x.h - 44) <= 0.6 && x.hits === 5, { w: r1(x.w), h: r1(x.h), hitsOf5: x.hits, coveredBy: x.covers });
      }
      const overlaps = infos.slice(1).map((x, k) => r1(infos[k].r - x.l)).filter((o) => o > 0.5);
      const centres = infos.slice(1).map((x, k) => r1((x.l + x.w / 2) - (infos[k].l + infos[k].w / 2)));
      say('H2 boxes side by side: no overlap, centres 44 apart, one row', overlaps.length === 0 && centres.every((c) => c >= 43.5) && Math.max(...infos.map((x) => x.t)) - Math.min(...infos.map((x) => x.t)) <= 1, { overlapPx: overlaps, centreDistances: centres, tops: infos.map((x) => r1(x.t)), names: infos.map((x) => x.name) });
      /* H3 painted square 32 x 32 inside the box */
      for (const [k, x] of infos.entries()) {
        const bgc = rgbOf(x.bg);
        say(`H3 ${x.name || k}: painted square 32 x 32 (padding 6, colour clipped to the content box)`, x.clip === 'content-box' && Math.abs(x.inner[0] - 32) <= 0.6 && Math.abs(x.inner[1] - 32) <= 0.6 && !!bgc && bgc[3] > 0, { clip: x.clip, inner: x.inner.map(r1), pad: x.pad, bg: x.bg });
      }
      /* H4 corner radius above 4 */
      for (const [k, x] of infos.entries()) say(`H4 ${x.name || k}: corner radius above 4 px (and not a circle)`, x.radius > 4 && x.radius < x.w / 2 - 1, { radius: r1(x.radius) });
      /* H5 the ring: outline 2 px */
      for (const [k, x] of infos.entries()) say(`H5 ${x.name || k}: keyboard focus ring, outline 2 px`, x.ringHas && x.ringStyle !== 'none' && Math.abs(x.ringW - 2) <= 0.3, { focused: x.ringHas, width: x.ringW, style: x.ringStyle, offset: x.ringOff });
      /* H6 glyph against its square */
      for (const [k, x] of infos.entries()) say(`H6 ${x.name || k}: glyph against its square at least 3:1`, x.glyph !== null && x.glyph >= 3, { ratio: x.glyph, glyphColor: x.color, square: x.bg });
      /* H7 a locked button is not half-transparent */
      const locked = infos.filter((x) => x.lock);
      say('H7 at least one locked button to measure (signed out)', locked.length > 0, { locked: locked.map((x) => x.name) });
      for (const [k, x] of infos.entries()) say(`H7 ${x.name || k}${x.lock ? ' (locked)' : ''}: opacity 1, not half-transparent`, x.opacity === 1, { opacity: x.opacity });
      for (const x of locked) say(`H7 ${x.name}: the lock badge sits at the lower right of the button`, !!x.badge && x.badge.dx > 4 && x.badge.dy > 4, { fromCentre: x.badge });

      /* ── T1: More, Layers, Fullscreen ── */
      const tools = { more: await look(moreBtn(page)), layers: await look(layersBtn(page)), fs: await look(fsBtn(page)) };
      for (const [k, x] of Object.entries(tools)) say(`T1 ${k}: tap box at least 44 x 44, nothing covers it`, x.w >= 43.5 && x.h >= 43.5 && x.hits === 5, { w: r1(x.w), h: r1(x.h), hitsOf5: x.hits });
      say('T1 More, Layers, Fullscreen do not overlap', tools.more.r <= tools.layers.l + 0.5 && tools.layers.r <= tools.fs.l + 0.5, { moreRight: r1(tools.more.r), layersLeft: r1(tools.layers.l), layersRight: r1(tools.layers.r), fsLeft: r1(tools.fs.l) });
      /* T3 the selected timeframe is not thin */
      const sel = await bar(page).locator('.klc-tf-btn.on').first().evaluate((e) => {
        const L = (window as unknown as { __tb: ReturnType<typeof LIB> }).__tb; const cs = getComputedStyle(e);
        const other = Array.from(e.parentElement!.querySelectorAll('.klc-tf-btn:not(.on)')).find((x) => (x as HTMLElement).getBoundingClientRect().width > 0) as HTMLElement | undefined;
        const bgc = L.parse(cs.backgroundColor); const around = L.behind(e, false); const fill = bgc && bgc[3] > 0 ? L.over(bgc, around) : null;
        const ocs = other ? getComputedStyle(other) : null; const obg = ocs ? L.parse(ocs.backgroundColor) : null;
        return { text: (e.textContent ?? '').trim(), weight: cs.fontWeight, alpha: bgc ? bgc[3] : 0, fillVsAround: fill ? L.ratio(fill, around) : 1, otherWeight: ocs?.fontWeight ?? null, otherAlpha: obg ? obg[3] : 0 };
      });
      say('T3 the selected timeframe is a clear fill (not only hue) and bold', sel.alpha >= 0.9 && sel.fillVsAround >= 3 && Number(sel.weight) >= 700, sel);

      /* ── T2: the toolbar at rest and with More open ── */
      const h0 = await bar(page).evaluate((e) => Math.round(e.getBoundingClientRect().height));
      say('T2 the toolbar has no data-more attribute (at rest)', (await bar(page).getAttribute('data-more')) === null, { dataMore: await bar(page).getAttribute('data-more') });
      await tapCentre(page, moreBtn(page)); await page.waitForTimeout(900);
      const opened = (await moreBtn(page).getAttribute('aria-expanded')) === 'true' && (await menuOf(page).count()) > 0;
      say('T4 a tap on the arrow opens the timeframe list', opened, { expanded: await moreBtn(page).getAttribute('aria-expanded'), lists: await menuOf(page).count() });
      say('T2 the toolbar has no data-more attribute (More open)', (await bar(page).getAttribute('data-more')) === null, { dataMore: await bar(page).getAttribute('data-more') });
      const inline = await bar(page).locator('.klc-tool-btn').evaluateAll((els, ex) => els.filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.classList.contains('on') && ex.includes((e.textContent ?? '').trim()); }).map((e) => (e.textContent ?? '').trim()), EXTRA_TFS);
      say('T2 the extra timeframes (30m, 2h, 1w, 1M) are not inline in the toolbar (the selected one may be)', inline.length === 0, { inline });
      const h1 = await bar(page).evaluate((e) => Math.round(e.getBoundingClientRect().height));
      say('T2 the toolbar keeps its height with the list open (one row)', h1 === h0, { atRest: h0, open: h1 });
      /* T4 the timeframe list */
      const tf = menuOf(page).first();
      if (opened) {
        const m = await look(tf); const barBox = await look(bar(page));
        const wantW = Math.min(150, barBox.w - 8);
        say('T4 the timeframe list is 150 px wide', Math.abs(m.w - wantW) <= 1.5, { width: r1(m.w), toolbarWidth: r1(barBox.w) });
        const centre = (m.l + m.r) / 2; const arrow = await look(moreBtn(page)); const ac = (arrow.l + arrow.r) / 2;
        const clamped = m.l - barBox.l <= 4.6 || barBox.r - m.r <= 4.6;
        say('T4 the timeframe list is centred under its arrow', Math.abs(centre - ac) <= 2 || clamped, { listCentre: r1(centre), arrowCentre: r1(ac), clampedAtAnEdge: clamped });
        say('T4 the list is under the toolbar and inside the screen', m.t >= barBox.b - 4 && m.l >= -0.5 && m.r <= w + 0.5, { top: r1(m.t), toolbarBottom: r1(barBox.b), left: r1(m.l), right: r1(m.r), screen: w });
        const rows = await tf.locator('.klc-pmenu-row').evaluateAll((els) => els.map((e) => ({ b: (e.querySelector('b')?.textContent ?? '').trim(), h: Math.round((e as HTMLElement).getBoundingClientRect().height * 10) / 10 })));
        say('T4 four rows 30m, 2h, 1w, 1M, each at least 44 px tall', JSON.stringify(rows.map((x) => x.b)) === JSON.stringify(EXTRA_TFS) && rows.every((x) => x.h >= 43.5), rows);
        /* T6 the amber square behind the open arrow */
        const ob = await look(moreBtn(page)); const hs = hueSat(rgbOf(ob.bg)); const bgc = rgbOf(ob.bg);
        say('T6 an amber square sits behind the open arrow, the tap box still 44 x 44', !!bgc && bgc[3] > 0 && ob.clip === 'content-box' && !!hs && hs.h >= 30 && hs.h <= 58 && hs.s >= 0.2 && ob.w >= 43.5 && ob.h >= 43.5, { bg: ob.bg, hueSaturation: hs, clip: ob.clip, box: [r1(ob.w), r1(ob.h)], inner: ob.inner.map(r1) });
      }
      /* T7 the "?" is not in the toolbar */
      const helpShown = await bar(page).evaluate((e) => Array.from(e.querySelectorAll('button')).filter((b) => !b.closest('.klc-pmenu') && /chart labels|labels mean/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('title') ?? ''}`) && b.getBoundingClientRect().width > 0).length);
      say('T7 no "?" button is drawn in the toolbar (it is in the Layers list)', helpShown === 0, { visibleHelpButtons: helpShown });
      /* B2 a tap outside closes More */
      const clear = await tapOutside(page); await page.waitForTimeout(700);
      say('B2 More closes on a tap outside', (await moreBtn(page).getAttribute('aria-expanded')) !== 'true' && (await menuOf(page).count()) === 0, { tapWasOutsideTheList: clear, expanded: await moreBtn(page).getAttribute('aria-expanded'), lists: await menuOf(page).count() });

      /* ── T5: the Layers list ── */
      await toArena(page, 5000);
      await tapCentre(page, layersBtn(page)); await page.waitForTimeout(900);
      const lopen = (await layersBtn(page).getAttribute('aria-expanded')) === 'true' && (await menuOf(page).count()) > 0;
      say('T5 a tap on Layers opens a list on the chart', lopen, { expanded: await layersBtn(page).getAttribute('aria-expanded'), lists: await menuOf(page).count() });
      if (lopen) {
        const ly = menuOf(page).first(); const m = await look(ly); const barBox = await look(bar(page));
        const wantW = Math.min(272, barBox.w - 8);
        say('T5 the Layers list is 272 px wide', Math.abs(m.w - wantW) <= 1.5, { width: r1(m.w), toolbarWidth: r1(barBox.w) });
        say('T5 the Layers list is right-aligned to the toolbar', Math.abs(barBox.r - m.r) <= 8, { listRight: r1(m.r), toolbarRight: r1(barBox.r) });
        say('T5 the list is inside the screen and at most half its height', m.l >= -0.5 && m.r <= w + 0.5 && m.h <= h / 2 + 1, { left: r1(m.l), right: r1(m.r), height: r1(m.h), screenHeight: h });
        const ob = await look(layersBtn(page)); const hs = hueSat(rgbOf(ob.bg)); const bgc = rgbOf(ob.bg);
        say('T6 an amber square sits behind the open Layers button, the tap box still 44 x 44', !!bgc && bgc[3] > 0 && ob.clip === 'content-box' && !!hs && hs.h >= 30 && hs.h <= 58 && hs.s >= 0.2 && ob.w >= 43.5 && ob.h >= 43.5, { bg: ob.bg, hueSaturation: hs, clip: ob.clip, box: [r1(ob.w), r1(ob.h)] });
        const labels = ly.getByRole('button', { name: /chart labels/i });
        say('T5 "Chart labels" is a row in the Layers list', (await labels.count()) > 0, { rows: await labels.count() });
        if ((await labels.count()) > 0) {
          await labels.first().scrollIntoViewIfNeeded().catch(() => {});
          await tapCentre(page, labels.first()); await page.waitForTimeout(700);
          const chips = await ly.locator('.klc-pmenu-sub strong').allInnerTexts();
          const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
          say('T5 "Chart labels" draws the 8 chips there', JSON.stringify(chips.map(norm)) === JSON.stringify(CHIPS.map(norm)), { chips: chips.map(norm) });
        }
      }
      await page.keyboard.press('Escape').catch(() => {});
      expect(bad, `checks BROKEN at ${vp} ${theme}:\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* ───────────────────────────── B: Back and the history step ───────────────────────────── */
for (const [w, h] of VPS) {
  const vp = `${w}x${h}`;
  test(`TB3570 ${vp} dark: Back closes only the open list or fullscreen; closing any other way leaves no history step`, async ({ browser }) => {
    test.setTimeout(480_000);
    const { say, bad } = checks(vp, 'dark');
    const { ctx, page } = await open(browser, w, h, 'dark');
    try {
      /* B1 Back with a list or fullscreen open */
      const cases: Array<[string, (p: Page) => Locator, (p: Page) => Promise<boolean>]> = [
        ['the timeframe list', moreBtn, async (p) => (await menuOf(p).count()) > 0],
        ['the Layers list', layersBtn, async (p) => (await menuOf(p).count()) > 0],
        ['fullscreen', fsBtn, isFull],
      ];
      for (const [name, btn, isOpen] of cases) {
        await toArenaFromAbout(page); const before = where(page);
        await tapCentre(page, btn(page)); await page.waitForTimeout(1200);
        const openedOk = await isOpen(page);
        say(`B1 ${name} opens on a tap`, openedOk);
        await page.goBack().catch(() => {}); await page.waitForTimeout(1200);
        const after = where(page);
        say(`B1 Back with ${name} open closes only it: the Arena stays on the same URL`, !(await isOpen(page)) && after === before, { before, after });
      }
      /* B3 closing another way leaves no step: ONE Back then leaves to the page before (/about) */
      const closers: Array<[string, (p: Page) => Locator, (p: Page) => Promise<boolean>, (p: Page) => Promise<void>]> = [
        ['the timeframe list, tap outside', moreBtn, async (p) => (await menuOf(p).count()) > 0, async (p) => { await tapOutside(p); }],
        ['the timeframe list, Escape', moreBtn, async (p) => (await menuOf(p).count()) > 0, async (p) => { await p.keyboard.press('Escape'); }],
        ['the timeframe list, its own button', moreBtn, async (p) => (await menuOf(p).count()) > 0, async (p) => { await tapCentre(p, moreBtn(p)); }],
        ['the Layers list, tap outside', layersBtn, async (p) => (await menuOf(p).count()) > 0, async (p) => { await tapOutside(p); }],
        ['the Layers list, Escape', layersBtn, async (p) => (await menuOf(p).count()) > 0, async (p) => { await p.keyboard.press('Escape'); }],
        ['fullscreen, the fullscreen button', fsBtn, isFull, async (p) => { await tapCentre(p, fsBtn(p)); }],
      ];
      for (const [name, btn, isOpen, close] of closers) {
        await toArenaFromAbout(page);
        await tapCentre(page, btn(page)); await page.waitForTimeout(1200);
        const openedOk = await isOpen(page);
        await close(page); await page.waitForTimeout(1200);
        const closedOk = !(await isOpen(page));
        const stillArena = /\/arena/.test(where(page));
        await page.goBack().catch(() => {}); await page.waitForTimeout(1500);
        const landed = new URL(page.url()).pathname;
        say(`B3 ${name}: it opened, it closed, and ONE Back leaves to the page before`, openedOk && closedOk && stillArena && landed === '/about', { opened: openedOk, closed: closedOk, afterOneBack: landed });
      }
      expect(bad, `checks BROKEN at ${vp}:\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* ───────────────────────────── P: the price header ───────────────────────────── */
const PX_WIDTHS: Array<[number, number]> = [[320, 640], [360, 780], [390, 844], [430, 932]];
type PxCase = { name: string; coin: string; sym: string; price: number; chg: number; shown: RegExp };
const PX_CASES: PxCase[] = [
  { name: 'btc 126,198 / -12.4', coin: 'btc', sym: 'BTCUSDT', price: 126_198, chg: -12.4, shown: /126,?198/ },
  { name: 'btc 1,250,000 / +105.3', coin: 'btc', sym: 'BTCUSDT', price: 1_250_000, chg: 105.3, shown: /1,?250,?000/ },
  { name: 'btc 100,000 / -12.4', coin: 'btc', sym: 'BTCUSDT', price: 100_000, chg: -12.4, shown: /100,?000/ },
];

/** the exchange answers stood in, the page's own price path: the price sockets and the market snapshot's ticker row (as in the arena-phone-price-header spec) */
async function forcePrice(page: Page, c: PxCase) {
  await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com/, (ws) => {
    let symbols: string[] = [];
    try { symbols = (new URL(ws.url()).searchParams.get('streams') ?? '').split('/').filter((s) => s.includes('@ticker')).map((s) => s.split('@')[0].toUpperCase()).filter(Boolean); } catch { /* default below */ }
    if (symbols.length === 0) symbols = ['BTCUSDT', 'ETHUSDT'];
    const emit = () => { const now = Date.now(); for (const s of symbols) { let f = synthCombinedFrame(s, now); if (s === c.sym) { const p = JSON.parse(f) as { stream: string; data: Record<string, unknown> }; p.data.c = String(c.price); p.data.P = c.chg.toFixed(2); f = JSON.stringify(p); } try { ws.send(f); } catch { /* gone */ } } };
    emit(); const t = setInterval(emit, 1000); ws.onClose(() => clearInterval(t)); page.once('close', () => clearInterval(t));
  });
  await page.route('**/api/market/snapshot*', async (r) => { try { const res = await r.fetch(); const b = await res.json() as { ticker?: Record<string, { price?: number; change?: number } | null> }; const e = b.ticker?.[c.coin]; if (e) { e.price = c.price; e.change = c.chg; } await r.fulfill({ response: res, json: b }); } catch { await r.fallback(); } });
}

const pxMeasure = (page: Page) => page.evaluate(() => {
  const pick = document.querySelector('[data-arena-part="coin-picker"]') as HTMLElement | null; if (!pick) return { found: false } as const;
  const rect = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const price = pick.querySelector('.arena-head-price') as HTMLElement | null; const chg = pick.querySelector('.arena-head-chg') as HTMLElement | null;
  const name = (pick.querySelector('.arena-head-name') ?? pick.querySelector('span')) as HTMLElement | null; const caret = pick.querySelector('.arena-head-caret') as HTMLElement | null;
  const btns = Array.from(document.querySelectorAll('.arena-run-row > button')).map(rect).filter((r) => r.w > 0 && r.h > 0 && r.t < 160);
  const items = ([['price', price], ['change', chg], ['name', name], ['arrow', caret]] as Array<[string, HTMLElement | null]>).filter(([, e]) => e && e.getBoundingClientRect().width > 0).map(([n, e]) => ({ n, ...rect(e!) }));
  const first = btns.length ? btns.reduce((a, b) => (a.l < b.l ? a : b)) : null;
  const sameRow = (a: { t: number; b: number }, b: { t: number; b: number }) => Math.min(a.b, b.b) - Math.max(a.t, b.t) > 4;
  const inter = (a: { l: number; r: number; t: number; b: number }, b: { l: number; r: number; t: number; b: number }) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
  const onRow = items.filter((i) => first && sameRow(i, first)); const endX = onRow.length ? Math.max(...onRow.map((i) => i.r)) : null;
  /* is the price cut: its own text wider than its box, or an ancestor with overflow clipping it, or off the screen */
  let clipped = false; if (price) { const pr = price.getBoundingClientRect(); if (price.scrollWidth > price.clientWidth + 1) clipped = true; for (let e: HTMLElement | null = price.parentElement; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== 'visible') { const er = e.getBoundingClientRect(); if (pr.right > er.right + 0.5 || pr.left < er.left - 0.5) clipped = true; } } if (pr.right > innerWidth + 0.5) clipped = true; }
  return { found: true, priceText: price?.textContent ?? null, chgText: chg?.textContent ?? null, buttons: btns.length, clipped, free: first && endX !== null ? Math.round((first.l - endX) * 10) / 10 : null, overlaps: items.filter((i) => btns.some((b) => inter(i, b))).map((i) => i.n), headH: Math.round((document.querySelector('.arena-head') as HTMLElement | null)?.getBoundingClientRect().height ?? 0), sideways: document.documentElement.scrollWidth - innerWidth } as const;
});

for (const [w, h] of PX_WIDTHS) {
  test(`TB3570 PX ${w} px dark: the price is never cut and no text touches a tap box`, async ({ browser }) => {
    test.setTimeout(600_000);
    const { say, bad } = checks(`${w}x${h}`, 'dark');
    const { ctx } = await open(browser, w, h, 'dark');
    let valid = 0;
    try {
      for (const c of PX_CASES) {
        const page = await ctx.newPage();
        try {
          await forcePrice(page, c);
          await page.goto(ARENA.replace('coin=btc', `coin=${c.coin}`), { waitUntil: 'domcontentloaded', timeout: 90_000 });
          await expect(page.locator('[data-arena-part="coin-picker"]').first()).toBeVisible({ timeout: 60_000 });
          let m = await pxMeasure(page);
          for (let i = 0; i < 20 && !(m.found && m.priceText && c.shown.test(m.priceText)); i++) { await page.waitForTimeout(1000); m = await pxMeasure(page); }
          await page.waitForTimeout(1500); m = await pxMeasure(page);
          if (!m.found || !m.priceText || !c.shown.test(m.priceText)) { say(`PX ${c.name}: the stood-in price reached the screen (otherwise this case measures nothing)`, false, m.found ? { priceText: m.priceText } : 'no coin picker'); continue; }
          valid++;
          say(`PX ${c.name}: the price is never cut`, !m.clipped, { price: m.priceText, change: m.chgText });
          say(`PX ${c.name}: no text overlaps a tap box`, m.overlaps.length === 0, { overlaps: m.overlaps, buttons: m.buttons });
          say(`PX ${c.name}: the text keeps at least 6 px from the first tap box`, m.free !== null && m.free >= 6, { freePx: m.free, headerHeight: m.headH, sideways: m.sideways });
        } finally { await page.close().catch(() => {}); }
      }
      expect(valid, 'no case reached the screen: the stand-in price never showed').toBeGreaterThan(0);
      expect(bad, `checks BROKEN at ${w} px:\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
