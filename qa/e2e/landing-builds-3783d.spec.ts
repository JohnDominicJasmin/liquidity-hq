/* QA (29 Dec, PM's order for #3722 and #3724): neither PR may change one pixel of text on the landing page `/` (both touch lib/labelKeys.ts, a landing hard-gate file). The landing page in English, dark and light, at 390 and 1280, on THIS BUILD
 * (the runner's build of the branch) against the LIVE site (https://liquidity-hq.com), signed out. For each cell: every visible piece of text with its position (page coordinates), size and style is read on both pages and compared: text that is on
 * one page only, a position or size moved by more than 1 px, a font size / weight / family / colour / spacing that differs. Pieces with a number, a % or a $ in them are live data (prices, counts, times) and are listed apart. Both full-page pictures and a
 * pixel difference are attached. The same spec runs on origin/dev (the control): what dev alone already differs by is not the PR's. Reads only; nothing is typed or sent. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';
const LIVE = 'https://liquidity-hq.com';
const BLOCK = /(posthog|google-analytics|googletagmanager|doubleclick|facebook|sentry|hotjar|clarity\.ms)/i;
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
interface Leaf { t: string; x: number; y: number; w: number; h: number; fs: string; fw: string; ff: string; col: string; ls: string; tt: string }
async function open(browser: Browser, base: string, width: number, theme: 'dark' | 'light', lang: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, baseURL: base, colorScheme: theme, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([t, lg]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (lg !== 'none') localStorage.setItem('lhq_lang_v1', lg); localStorage.setItem('theme', t); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [theme, lang] as [string, string]);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); return BLOCK.test(u.hostname) ? route.abort() : route.continue(); });
  const page = await ctx.newPage(); if (base !== LIVE) await installSyntheticSocket(page); await page.goto('/', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000); await page.evaluate(() => { const c = document.querySelector('[data-testid="feed-status"]'); const r = c?.getBoundingClientRect(); return c ? { text: (c.textContent ?? '').trim(), tag: c.tagName.toLowerCase(), cls: c.className, parent: (c.parentElement?.className ?? '') + '|' + (c.parentElement?.getAttribute('data-testid') ?? ''), top: r?.top, h: r?.height, pos: getComputedStyle(c).position } : null; }).then((v) => console.log('[LANDCMP] feed chip on ' + new URL(page.url()).host + ' stored ' + lang + ': ' + JSON.stringify(v))); await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, dl: document.documentElement.getAttribute('data-lang') })).then((v) => console.log(`[LANDCMP] html of ${new URL(page.url()).host} stored ${lang}: lang=${v.lang} dir=${v.dir} data-lang=${v.dl}`));
  return { page, close: () => ctx.close() };
}
const leaves = (p: Page): Promise<Leaf[]> => p.evaluate(() => Array.from(document.body.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && !e.closest('script, style, noscript, svg, canvas')).map((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return { e, r, s }; }).filter(({ r, s }) => r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none').map(({ e, r, s }) => ({ t: (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), x: Math.round((r.left + scrollX) * 10) / 10, y: Math.round((r.top + scrollY) * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, fs: s.fontSize, fw: s.fontWeight, ff: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), col: s.color, ls: s.letterSpacing, tt: s.textTransform })));
const live = (t: string) => /[\d$%]/.test(t);
function compare(a: Leaf[], b: Leaf[]) {
  const key = (l: Leaf, seen: Map<string, number>) => { const n = (seen.get(l.t) ?? 0) + 1; seen.set(l.t, n); return `${l.t}#${n}`; };
  const ma = new Map<string, Leaf>(), mb = new Map<string, Leaf>(); { const s = new Map<string, number>(); for (const l of a) ma.set(key(l, s), l); } { const s = new Map<string, number>(); for (const l of b) mb.set(key(l, s), l); }
  const out = { onlyBuild: [] as string[], onlyLive: [] as string[], moved: [] as string[], style: [] as string[], liveData: [] as string[] };
  for (const [k, l] of ma) { const o = mb.get(k); const t = k.split('#')[0];
    if (!o) { (live(t) ? out.liveData : out.onlyBuild).push(`"${t}" at ${l.x},${l.y}`); continue; }
    const dxy = Math.max(Math.abs(l.x - o.x), Math.abs(l.y - o.y), Math.abs(l.w - o.w), Math.abs(l.h - o.h));
    if (live(t)) { if (dxy > 1) out.liveData.push(`"${t}" moved ${dxy.toFixed(1)} px`); continue; }
    if (dxy > 1) out.moved.push(`"${t}" build ${l.x},${l.y} ${l.w}x${l.h} / live ${o.x},${o.y} ${o.w}x${o.h}`);
    const st = (['fs', 'fw', 'ff', 'col', 'ls', 'tt'] as const).filter((f) => l[f] !== o[f]).map((f) => `${f} ${l[f]} / ${o[f]}`); if (st.length) out.style.push(`"${t}": ${st.join(', ')}`); }
  for (const [k, o] of mb) if (!ma.has(k)) (live(k.split('#')[0]) ? out.liveData : out.onlyLive).push(`"${k.split('#')[0]}" at ${o.x},${o.y}`);
  return out;
}
for (const lang of ['none', 'ru', 'ar']) for (const width of [390, 768, 1280]) for (const theme of ['dark', 'light'] as const) test(`landing build against live, stored ${lang}, ${width} ${theme}`, async ({ browser, baseURL }) => {
  const A = await open(browser, baseURL!, width, theme, lang), B = await open(browser, LIVE, width, theme, lang);
  try {
    const la = await leaves(A.page), lb = await leaves(B.page); const d = compare(la, lb);
    const [pa, pb] = [await A.page.screenshot({ fullPage: true }), await B.page.screenshot({ fullPage: true })];
    await test.info().attach(`landing-${lang}-${width}-${theme}-build`, { body: pa, contentType: 'image/png' }); await test.info().attach(`landing-${lang}-${width}-${theme}-live`, { body: pb, contentType: 'image/png' });
    /* the pixel difference, in a blank page: same-size pictures compared pixel by pixel; the rows that differ are named in bands of 100 px */
    const px = await A.page.evaluate(async ([x, y]) => { const load = (b64: string) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + b64; }); const [ia, ib] = [await load(x), await load(y)]; const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height); const get = (i: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, w, h).data; }; const da = get(ia), db = get(ib); let n = 0; const bands = new Map<number, number>(); for (let p = 0; p < da.length; p += 4) if (Math.abs(da[p] - db[p]) + Math.abs(da[p + 1] - db[p + 1]) + Math.abs(da[p + 2] - db[p + 2]) > 24) { n++; const row = Math.floor(p / 4 / w); bands.set(Math.floor(row / 100) * 100, (bands.get(Math.floor(row / 100) * 100) ?? 0) + 1); } return { build: `${ia.width}x${ia.height}`, live: `${ib.width}x${ib.height}`, differing: n, of: w * h, bands: [...bands.entries()].sort((p, q) => p[0] - q[0]).map(([k, v]) => `${k}:${v}`).slice(0, 30) }; }, [pa.toString('base64'), pb.toString('base64')] as [string, string]);
    console.log(`[LANDCMP] ${lang} ${width} ${theme}: leaves build ${la.length} live ${lb.length}; only on build ${d.onlyBuild.length}, only on live ${d.onlyLive.length}, moved ${d.moved.length}, style ${d.style.length}, live-data pieces ${d.liveData.length}; pixels ${JSON.stringify(px)}`);
    for (const k of ['onlyBuild', 'onlyLive', 'moved', 'style'] as const) for (const line of d[k].slice(0, 15)) console.log(`[LANDCMP] ${lang} ${width} ${theme} ${k}: ${line}`);
    expect(d.onlyBuild, 'text only on the build').toEqual([]); expect(d.onlyLive, 'text only on the live site').toEqual([]); expect(d.moved, 'text moved').toEqual([]); expect(d.style, 'text style differs').toEqual([]);
  } finally { await A.close().catch(() => undefined); await B.close().catch(() => undefined); }
});
