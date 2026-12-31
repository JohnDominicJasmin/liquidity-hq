/* #3654, the AI-assisted top of /upgrade (owner, 27 Dec): the example read that plays once over the real chart picture. Runner build, local database, signed in as the free fixture B (signed out for the no-JavaScript cell), nothing written. Prints "[TOP3654] ..." lines; pictures attached.
 *   TEXTS     en, ko, zh, ru: heading, line, plan legend, panel rows and caption are the shipped words (migration 20261227c laid over the label table), the numbers and the date are DEMO's in the language's own form; no "profit", "win", "accurate" or "automatic"; the verdict is "Wait"
 *   STRUCTURE the demo block: one aria-hidden cover that ignores the pointer, an aria-hidden svg, the busy line aria-hidden, no live region; every animation animates only opacity, transform or stroke-dashoffset, none infinite; the picture and its ancestors are never hidden at any sampled moment; Play again is a button of 44 px or more
 *   STILL     the page does not move while it plays (positions sampled every 200 ms, layout shift), no sideways scroll at 320 in each language; pictures about 3 s in and in the final state, dark and light, 390 and 1280
 *   REDUCED   reduced motion: no cover, no running animation, the finished read stands, Play again is not shown, the caption stays
 *   AGAIN     Play again by keyboard (focus, Enter, Space) restarts the read once, and it ends in the finished read
 *   PHONE     at a window where the read is below the fold it is held at the start, and plays once 40% is visible
 *   NOJS      without JavaScript the read is finished (if the page draws it without JavaScript) */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql } from './_pay3583';
import { holdPlacesLock } from './_placesLock';
holdPlacesLock();   /* the rows of founding places are global: one of these files at a time (see _placesLock.ts) */

const say = (s: string) => console.log(`[TOP3654] ${s}`);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 1_800_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const INIT = ([lang, theme]: [string, string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); localStorage.setItem('theme', theme); } catch { /* private */ } };
const setPlaces = (state: 'open' | 'gone') => { psql(`delete from ${P}founding_places`); if (state === 'gone') psql(`insert into ${P}founding_places (place_key, excluded) select md5('qa-place-' || g::text) || md5('qa-key-' || g::text), false from generate_series(1, 50) g`); };
const INTL: Record<string, string> = { en: 'en-GB', ko: 'ko', zh: 'zh', ru: 'ru' };
const fill = (tpl: string, v: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? `{${k}}`));
const FORBIDDEN: Record<string, RegExp> = { en: /\b(profit|win|winning|accurate|accuracy|automatic|automatically)\b/i, ko: /(수익|이익|승률|정확|자동)/, zh: /(利润|盈利|获胜|准确|自动)/, ru: /(прибыл|выигр|точн|автомат)/i };

async function open(browser: import('@playwright/test').Browser, lang: string, w: number, h: number, theme: 'dark' | 'light', opts: { reduced?: boolean } = {}) {
  const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: h }, theme, context: opts.reduced ? { reducedMotion: 'reduce' } : {} });
  /* 1 Jan (#3765 X4): fixture B is a free account without a trial and, on the runner (seeded fresh), inside its first 14 days, so it shows the closable no-trial row (62 px) at the top of every page. This spec measures the page WITHOUT that row, as it is on main; the row itself is checked by its own cells (list2-x-cells X4 notice). */
  await ctx.addInitScript(() => { try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && /^sb-.*-auth-token$/.test(k)) { const id = (JSON.parse(localStorage.getItem(k) ?? '{}') as { user?: { id?: string } })?.user?.id; if (id) localStorage.setItem('lhq_no_trial_seen_' + id, '1'); } } } catch { /* private */ } });   // the session is in storage already: the id of the signed-in account is read from it, so no fixture id has to be set
  await ctx.addInitScript(INIT, [lang, theme] as [string, string]);
  await ctx.addInitScript(() => { const x = window as unknown as { __ls: number[]; __t0: number; __lsSrc: string[] }; x.__ls = []; x.__lsSrc = []; x.__t0 = performance.now(); try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null }> }>) if (!e.hadRecentInput) { x.__ls.push(e.value); for (const sc of e.sources ?? []) { const n = sc.node as HTMLElement | null; x.__lsSrc.push(`${(n?.nodeName ?? '?').toLowerCase()}.${String(n?.className ?? '').split(' ')[0]}${n?.closest?.('[data-testid="upgrade-demo"]') ? ' [IN THE DEMO]' : ''}`); } } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const words = await serveShippedWords(page, lang as 'en'); await answerAccountLanguage(page, lang);
  return { ctx, page, words };
}
const goTop = async (page: Page) => { await gotoSignedIn(page, '/upgrade'); await page.waitForSelector('[data-testid="upgrade-demo"]', { timeout: 30_000 }); };

test('TEXTS: en, ko, zh, ru: the shipped words, DEMO\'s numbers and date, no forbidden word', async ({ browser }) => {
  setPlaces('open'); const bad: string[] = [];
  for (const lang of ['en', 'ko', 'zh', 'ru'] as const) {
    const { ctx, page, words } = await open(browser, lang, 1280, 900, 'dark');
    try {
      await goTop(page); await page.waitForTimeout(8_000);
      const loc = INTL[lang]; const nf = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }); const date = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 11, 20));
      const want = {
        title: words.UPGRADE_OFFER_TITLE, sub: words.UPGRADE_OFFER_SUB, legend: words.UPGRADE_OFFER_PLANS_LEGEND,
        r1: [words.UPGRADE_DEMO_TREND, fill(words.UPGRADE_DEMO_TREND_VALUE, { n: 3, m: 4 })], r2: [words.UPGRADE_DEMO_RESISTANCE, fill(words.UPGRADE_DEMO_RESISTANCE_VALUE, { low: nf.format(46921), high: nf.format(47043) })],
        r3: [words.UPGRADE_DEMO_SUPPORT, fill(words.UPGRADE_DEMO_SUPPORT_VALUE, { low: nf.format(46075), high: nf.format(46320) })], r4: [words.UPGRADE_DEMO_NEEDS, fill(words.UPGRADE_DEMO_NEEDS_VALUE, { price: nf.format(47043) })],
        caption: fill(words.UPGRADE_DEMO_CAPTION, { date }), again: words.UPGRADE_DEMO_AGAIN, done: words.UPGRADE_DEMO_DONE, busy: words.UPGRADE_DEMO_BUSY,
      };
      const got = await page.evaluate(() => { const t = (s: string) => ((document.querySelector(s) as HTMLElement | null)?.textContent ?? '').replace(/\s+/g, ' ').trim(); const row = (n: number) => [t(`.uo-r${n} dt`), t(`.uo-r${n} dd`)]; return { title: t('.uo-title'), sub: t('.uo-sub'), legend: t('.uo-plans legend'), r1: row(1), r2: row(2), r3: row(3), r4: row(4), caption: t('.uo-under > span'), again: t('[data-testid="upgrade-demo-again"]'), done: t('.uo-done'), busy: t('.uo-busy') }; });
      const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
      for (const k of ['title', 'sub', 'legend', 'caption', 'again', 'done', 'busy'] as const) { const ok = norm(got[k]) === norm(want[k] ?? ''); say(`TEXTS ${lang} ${k}: "${got[k]}"${ok ? '' : ` (shipped: "${want[k]}")`}`); if (!ok) bad.push(`${lang} ${k}: "${got[k]}" is not "${want[k]}"`); }
      for (const k of ['r1', 'r2', 'r3', 'r4'] as const) { const ok = norm(got[k][0]) === norm(want[k][0] ?? '') && norm(got[k][1]) === norm(want[k][1]); say(`TEXTS ${lang} ${k}: ${JSON.stringify(got[k])}${ok ? '' : ` (shipped: ${JSON.stringify(want[k])})`}`); if (!ok) bad.push(`${lang} ${k}: ${JSON.stringify(got[k])} is not ${JSON.stringify(want[k])}`); }
      const all = Object.entries(words).filter(([k]) => /^UPGRADE_DEMO_|^UPGRADE_OFFER_(TITLE|SUB|PLANS_LEGEND)$/.test(k)).map(([, v]) => v).join(' | '); const hit = all.match(FORBIDDEN[lang]);
      say(`TEXTS ${lang}: forbidden word in the new texts: ${hit ? hit[0] : 'none'}; the verdict word: "${got.done}"`); if (hit) bad.push(`${lang}: forbidden word "${hit[0]}"`);
      if (lang === 'en' && !/Wait/.test(got.done)) bad.push(`en: the verdict is not Wait: "${got.done}"`);
      if (!/(^|\D)20(\D|$)|20/.test(got.caption)) bad.push(`${lang}: the caption has no 20 December`);
      if (norm(got.legend) === norm(got.title)) bad.push(`${lang}: the plans legend is the title`);
    } finally { await ctx.close().catch(() => {}); }
  }
  say(`TEXTS: ${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'text findings').toEqual([]);
});

test('STRUCTURE: the demo block, its animations and the picture, sampled while it plays', async ({ browser }) => {
  setPlaces('open'); const { ctx, page } = await open(browser, 'en', 1280, 900, 'dark');
  try {
    await page.goto('/upgrade', { waitUntil: 'commit' }); await page.waitForSelector('[data-testid="upgrade-demo"]', { timeout: 40_000 });
    const samples: string[] = []; const t0 = Date.now();
    while (Date.now() - t0 < 8_000) {
      samples.push(...await page.evaluate(() => {
        const out: string[] = []; const img = document.querySelector('[data-testid="upgrade-demo"] img') as HTMLElement | null; if (!img) return ['no img'];
        for (let e: HTMLElement | null = img; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (parseFloat(cs.opacity) === 0 || cs.visibility === 'hidden' || cs.display === 'none' || (cs.clipPath && cs.clipPath !== 'none')) out.push(`${e.tagName.toLowerCase()}.${(e.className || '').toString().split(' ')[0]}: opacity ${cs.opacity} visibility ${cs.visibility} display ${cs.display} clip-path ${cs.clipPath}`); }
        return out;
      })); await page.waitForTimeout(250);
    }
    say(`STRUCTURE: the picture or an ancestor hidden at ${samples.length} of about 32 samples ${samples.length ? JSON.stringify([...new Set(samples)].slice(0, 3)) : ''}`);
    const s = await page.evaluate(() => {
      const demo = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; const covers = demo.querySelectorAll('.uo-cover'); const cover = covers[0] as HTMLElement | undefined; const svg = demo.querySelector('svg'); const busy = demo.querySelector('.uo-busy'); const again = demo.querySelector('[data-testid="upgrade-demo-again"]') as HTMLElement | null;
      const live = demo.querySelectorAll('[aria-live], [role="status"], [role="alert"]').length;
      return { covers: covers.length, coverHidden: cover?.getAttribute('aria-hidden'), coverPointer: cover ? getComputedStyle(cover).pointerEvents : null, svgHidden: svg?.getAttribute('aria-hidden'), busyHidden: busy?.getAttribute('aria-hidden'), live, againTag: again?.tagName, againH: again ? Math.round(again.getBoundingClientRect().height) : 0 };
    });
    say(`STRUCTURE: covers ${s.covers}, cover aria-hidden ${s.coverHidden}, pointer-events ${s.coverPointer}, svg aria-hidden ${s.svgHidden}, busy line aria-hidden ${s.busyHidden}, live regions in the block ${s.live}, Play again is a ${s.againTag} ${s.againH} px high`);
    const anims = await page.evaluate(() => document.getAnimations().filter((a) => { const t = (a.effect as KeyframeEffect | null)?.target as HTMLElement | null; return !!t && !!t.closest?.('[data-testid="upgrade-demo"]'); }).map((a) => { const e = a.effect as KeyframeEffect; const props = new Set<string>(); for (const k of e.getKeyframes()) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) props.add(p); return { target: ((e.target as HTMLElement).className?.toString?.() ?? '').split(' ')[0] || (e.target as Element).tagName, props: [...props], iterations: e.getComputedTiming().iterations, name: (a as CSSAnimation).animationName ?? '' }; }));
    say(`STRUCTURE: the demo's animations (as seen about 8 s in, the finished ones may be gone): ${JSON.stringify(anims)}`);
    const ALLOWED = new Set(['opacity', 'transform', 'strokeDashoffset', 'stroke-dashoffset']);
    expect(samples, 'the picture and its ancestors are never hidden').toEqual([]);
    expect(s.covers, 'one cover').toBe(1); expect(s.coverHidden).toBe('true'); expect(s.coverPointer).toBe('none'); expect(s.svgHidden).toBe('true'); expect(s.busyHidden).toBe('true'); expect(s.live, 'no live region').toBe(0); expect(s.againTag).toBe('BUTTON'); expect(s.againH).toBeGreaterThanOrEqual(44);
    for (const a of anims) { expect(a.props.filter((p) => !ALLOWED.has(p)), `${a.target} animates only opacity, transform, stroke-dashoffset`).toEqual([]); expect(a.iterations, `${a.target} is not infinite`).not.toBe(Infinity); }
    const css = await page.evaluate(() => { let infinite = 0; const outside: string[] = []; for (const sh of Array.from(document.styleSheets)) { let rules: CSSRuleList; try { rules = sh.cssRules; } catch { continue; } const walk = (list: CSSRuleList, inMotion: boolean) => { for (const r of Array.from(list)) { if (r instanceof CSSMediaRule) walk(r.cssRules, inMotion || /prefers-reduced-motion:\s*no-preference/.test(r.conditionText)); else if (r instanceof CSSStyleRule && /\.uo-(cover|busy|done|r\d|trend|hl|need|z\d|demo)/.test(r.selectorText) && /animation(?!-)|animation:/.test(r.cssText)) { if (/infinite/.test(r.style.animation + r.style.animationIterationCount)) infinite++; if (!inMotion && !/animation:\s*none|animation-name:\s*none/.test(r.cssText)) outside.push(r.selectorText); } } }; walk(rules, false); } return { infinite, outside }; });
    say(`STRUCTURE: infinite animation rules on the demo: ${css.infinite}; animation rules outside prefers-reduced-motion: no-preference: ${JSON.stringify(css.outside)}`);
    expect(css.infinite, 'no infinite animation').toBe(0); expect(css.outside, 'every animation sits inside prefers-reduced-motion: no-preference').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of [[1280, 900], [390, 844]] as const) for (const theme of ['dark', 'light'] as const) test(`STILL ${w} ${theme}: nothing moves while it plays; pictures about 3 s in and at the end`, async ({ browser }) => {
  setPlaces('open'); const { ctx, page } = await open(browser, 'en', w, h, theme);
  try {
    await page.goto('/upgrade', { waitUntil: 'commit' }); await page.waitForSelector('[data-testid="upgrade-buy"]', { timeout: 40_000 });
    /* when the page's own height is settled (prices in), start sampling; the read keeps playing about 7 s from its first paint */
    const pos = () => page.evaluate(() => { /* LAYOUT positions (offsetLeft/Top up the chain), not rectangles: a row that slides up 8 px by transform is the design, a box that is pushed to another place is a move */ const r = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; if (!e) return null; let x = 0, y = 0; for (let n: HTMLElement | null = e; n; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop; } return [x, y, e.offsetWidth, e.offsetHeight]; }; return { title: r('.uo-title'), plan: r('[data-testid="upgrade-plan-annual"]'), buy: r('[data-testid="upgrade-buy"]'), pic: r('.uo-pic'), read: r('.uo-read'), under: r('.uo-under'), next: r('.uo-cmp'), shift: ((window as unknown as { __ls: number[] }).__ls ?? []).reduce((a, b) => a + b, 0), srcs: (window as unknown as { __lsSrc: string[] }).__lsSrc.slice() }; });
    if (w < 500) { await page.evaluate(() => { const d = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; window.scrollTo(0, d.getBoundingClientRect().top + window.scrollY - 70); }); await page.waitForTimeout(150); }   /* on a phone the read is held until 40% is visible: bring it into view, the play starts then */
    const first = await pos(); let moved = 0; let shot3: Buffer | null = null; const t0 = Date.now();
    while (Date.now() - t0 < 9_000) {
      const p = await pos(); for (const k of ['title', 'plan', 'buy', 'pic', 'read', 'under', 'next'] as const) if (JSON.stringify(p[k]) !== JSON.stringify(first[k])) { moved++; say(`STILL ${w} ${theme}: ${k} moved from ${JSON.stringify(first[k])} to ${JSON.stringify(p[k])} at ${Date.now() - t0} ms`); }
      if (!shot3) { const ct = await page.evaluate(() => { const a = document.getAnimations().find((x) => (x as CSSAnimation).animationName === 'uo-up' && ((x.effect as KeyframeEffect).target as HTMLElement).classList.contains('uo-r2')); return a ? Number(a.currentTime) : -1; }); if (ct >= 2_900) { const box = await page.locator('[data-testid="upgrade-demo"]').boundingBox(); shot3 = await page.screenshot({ clip: box ? { x: Math.max(0, box.x - 10), y: Math.max(0, box.y - 10), width: Math.min(w, box.width + 20), height: box.height + 20 } : undefined, fullPage: true }).catch(() => null); if (shot3) await test.info().attach(`mid-${w}-${theme}`, { body: shot3, contentType: 'image/png' }); const vp = await page.screenshot({ fullPage: false }).catch(() => null); if (vp) await test.info().attach(`midvp-${w}-${theme}`, { body: vp, contentType: 'image/png' }); } }
      await page.waitForTimeout(200);
    }
    const end = await pos(); say(`STILL ${w} ${theme}: ${moved} layout positions changed while it played; layout shift before the sampling ${first.shift.toFixed(4)}, during it ${(end.shift - first.shift).toFixed(4)} (the page's own late shifts, named below); a picture about 3 s in was taken: ${!!shot3}`);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400); const full = await page.screenshot({ fullPage: true }); await test.info().attach(`final-${w}-${theme}`, { body: full, contentType: 'image/png' });
    const demoOnly = await page.locator('[data-testid="upgrade-demo"]').screenshot().catch(() => null); if (demoOnly) await test.info().attach(`final-demo-${w}-${theme}`, { body: demoOnly, contentType: 'image/png' });
    expect(moved, 'nothing on the page moves while the read plays').toBe(0); const during = end.srcs.slice(first.srcs.length); say(`STILL ${w} ${theme}: what shifted while it played: ${JSON.stringify([...new Set(during)])}`); expect(during.filter((x) => /IN THE DEMO/.test(x)), 'nothing in the demo block (chart, read, caption, Play again) shifted while it plays').toEqual([]); expect(shot3 !== null, 'a picture about 3 s into the read').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

test('SIDEWAYS: no sideways scroll at 320 with the new top, en, ko, zh, ru', async ({ browser }) => {
  setPlaces('open'); const bad: string[] = [];
  for (const lang of ['en', 'ko', 'zh', 'ru'] as const) for (const theme of ['dark', 'light'] as const) {
    const { ctx, page } = await open(browser, lang, 320, 740, theme);
    try { await goTop(page); await page.waitForTimeout(8_500); const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); say(`SIDEWAYS ${lang} ${theme} 320: ${over} px`); if (over > 1) bad.push(`${lang} ${theme}: ${over}`); } finally { await ctx.close().catch(() => {}); }
  }
  expect(bad, 'sideways scroll at 320').toEqual([]);
});

for (const theme of ['dark', 'light'] as const) test(`REDUCED ${theme}: no cover, no running animation, the finished read, no Play again, the caption stays`, async ({ browser }) => {
  setPlaces('open'); const { ctx, page } = await open(browser, 'en', 1280, 900, theme, { reduced: true });
  try {
    await goTop(page); await page.waitForTimeout(1_500);
    const r = await page.evaluate(() => { const demo = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; const cover = demo.querySelector('.uo-cover') as HTMLElement; const again = demo.querySelector('[data-testid="upgrade-demo-again"]') as HTMLElement; const op = (s: string) => parseFloat(getComputedStyle(demo.querySelector(s) as Element).opacity); const running = document.getAnimations().filter((a) => !!((a.effect as KeyframeEffect | null)?.target as HTMLElement | null)?.closest?.('[data-testid="upgrade-demo"]') && a.playState === 'running').length; return { coverDisplay: getComputedStyle(cover).display, againDisplay: getComputedStyle(again).display, running, done: op('.uo-done'), r1: op('.uo-r1'), r2: op('.uo-r2'), r3: op('.uo-r3'), r4: op('.uo-r4'), z1: op('.uo-z1'), need: op('.uo-need'), caption: (demo.querySelector('.uo-under > span') as HTMLElement).innerText, trendOffset: getComputedStyle(demo.querySelector('.uo-trend') as Element).strokeDashoffset, busy: op('.uo-busy') }; });
    say(`REDUCED ${theme}: cover display ${r.coverDisplay}; Play again display ${r.againDisplay}; running animations ${r.running}; opacities done ${r.done} rows ${r.r1}/${r.r2}/${r.r3}/${r.r4} zones ${r.z1} need line ${r.need}; trend dash offset ${r.trendOffset}; busy line ${r.busy}; caption "${r.caption}"`);
    const shot = await page.locator('[data-testid="upgrade-demo"]').screenshot().catch(() => null); if (shot) await test.info().attach(`reduced-${theme}`, { body: shot, contentType: 'image/png' });
    expect(r.coverDisplay, 'no cover').toBe('none'); expect(r.againDisplay, 'Play again is not shown').toBe('none'); expect(r.running, 'nothing runs').toBe(0);
    for (const v of [r.done, r.r1, r.r2, r.r3, r.r4, r.z1, r.need]) expect(v, 'the finished read stands at once').toBeGreaterThan(0.2); expect(r.busy, 'the busy line is not shown').toBe(0); expect(r.caption.length, 'the caption stays').toBeGreaterThan(5);
  } finally { await ctx.close().catch(() => {}); }
});

test('AGAIN: Play again by keyboard (Enter and Space) restarts the read once, and it ends finished', async ({ browser }) => {
  setPlaces('open'); const { ctx, page } = await open(browser, 'en', 1280, 900, 'dark'); const bad: string[] = [];
  try {
    await goTop(page); await page.waitForTimeout(8_500);
    const running = () => page.evaluate(() => document.getAnimations().filter((a) => !!((a.effect as KeyframeEffect | null)?.target as HTMLElement | null)?.closest?.('[data-testid="upgrade-demo"]') && a.playState === 'running').length);
    const doneNow = () => page.evaluate(() => { const d = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; return parseFloat(getComputedStyle(d.querySelector('.uo-done') as Element).opacity) > 0.9 && parseFloat(getComputedStyle(d.querySelector('.uo-r4') as Element).opacity) > 0.9; });
    say(`AGAIN: before: running ${await running()}, finished read ${await doneNow()}`); expect(await doneNow(), 'the read has finished before Play again').toBe(true);
    for (const key of ['Enter', 'Space'] as const) {
      await page.locator('[data-testid="upgrade-demo-again"]').focus(); const focused = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-testid'));
      await page.keyboard.press(key); await page.waitForTimeout(400); const during = await running(); const busyShown = await page.evaluate(() => { const d = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; return parseFloat(getComputedStyle(d.querySelector('.uo-done') as Element).opacity) < 0.9; });
      await page.waitForTimeout(8_000); const after = await doneNow(); const left = await running();
      say(`AGAIN ${key}: focus was on ${focused}; 0.4 s after: running ${during}, finished line hidden again ${busyShown}; 8 s later: finished ${after}, running ${left}`);
      if (focused !== 'upgrade-demo-again') bad.push(`${key}: focus`); if (during === 0) bad.push(`${key}: nothing restarted`); if (!busyShown) bad.push(`${key}: the read did not go back to the start`); if (!after || left !== 0) bad.push(`${key}: it did not end finished and still`);
    }
  } finally { await ctx.close().catch(() => {}); }
  expect(bad, 'Play again by keyboard').toEqual([]);
});

test('PHONE: below the fold the read is held at the start and plays once 40% is visible', async ({ browser }) => {
  setPlaces('open'); const { ctx, page } = await open(browser, 'en', 390, 600, 'dark');
  try {
    await goTop(page); await page.waitForTimeout(1_500);
    const st = await page.evaluate(() => { const d = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; const b = d.getBoundingClientRect(); const vis = Math.max(0, Math.min(b.bottom, window.innerHeight) - Math.max(b.top, 0)) / b.height; return { wait: d.classList.contains('wait'), visible: Math.round(vis * 100), top: Math.round(b.top), doneOpacity: parseFloat(getComputedStyle(d.querySelector('.uo-done') as Element).opacity) }; });
    say(`PHONE: 1.5 s in, ${st.visible}% of the block is on screen; held at the start (class wait): ${st.wait}; the finished line shows opacity ${st.doneOpacity}`);
    await page.locator('[data-testid="upgrade-demo"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
    const after = await page.evaluate(() => { const d = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; return { wait: d.classList.contains('wait') }; }); await page.waitForTimeout(8_000);
    const end = await page.evaluate(() => { const d = document.querySelector('[data-testid="upgrade-demo"]') as HTMLElement; return { wait: d.classList.contains('wait'), done: parseFloat(getComputedStyle(d.querySelector('.uo-done') as Element).opacity) }; });
    say(`PHONE: after scrolling it into view the hold is ${after.wait ? 'still on' : 'released'}; 8.5 s later the finished line shows opacity ${end.done}`);
    if (st.visible < 40) { expect(st.wait, 'held at the start while less than 40% is on screen').toBe(true); expect(st.doneOpacity, 'nothing is finished while held').toBeLessThan(0.1); }
    expect(after.wait, 'released once 40% is visible').toBe(false); expect(end.done, 'it plays and ends finished').toBeGreaterThan(0.9);
  } finally { await ctx.close().catch(() => {}); }
});

test('NOJS: without JavaScript the read is finished (if the page draws it without JavaScript)', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 }, baseURL: baseURL ?? undefined }); const page = await ctx.newPage();
  try {
    await page.goto('/upgrade', { waitUntil: 'load' }); await page.waitForTimeout(9_000);
    const r = await page.evaluate(() => 1).catch(() => 0); void r;
    const html = await page.content(); const there = /data-testid="upgrade-demo"/.test(html);
    say(`NOJS: the demo block is in the page's HTML without JavaScript: ${there}; the cover class in it: ${/uo-cover/.test(html)}`);
    if (there) { const op = async (s: string) => parseFloat(await page.locator(s).first().evaluate((e) => getComputedStyle(e).opacity)); const o = { done: await op('.uo-done'), r4: await op('.uo-r4'), cover: await page.locator('.uo-cover').first().evaluate((e) => getComputedStyle(e).transform) }; say(`NOJS: after 9 s the finished line opacity ${o.done}, last row ${o.r4}, cover transform ${o.cover}`); expect(o.done, 'the read ends finished without JavaScript').toBeGreaterThan(0.9); expect(o.r4).toBeGreaterThan(0.9); }
  } finally { await ctx.close().catch(() => {}); }
});

/* COVER (PM, 27 Dec): about 0.5 s in, the cover has the same colour as the page beside it, to its edges, in dark and light, at 390 and 1280. The picture is read from a screenshot: the strip just ABOVE the picture's box (the page) against the strip just INSIDE it where the cover still lies. */
for (const [w, h] of [[1280, 900], [390, 844]] as const) for (const theme of ['dark', 'light'] as const) test(`COVER ${w} ${theme}: about 0.5 s in the cover has the page's colour to its edges`, async ({ browser }) => {
  setPlaces('open'); const { ctx, page } = await open(browser, 'en', w, h, theme);
  try {
    await page.goto('/upgrade', { waitUntil: 'commit' }); await page.waitForSelector('[data-testid="upgrade-demo"]', { timeout: 40_000 });
    if (w < 500) await page.evaluate(() => { const pic = document.querySelector('.uo-pic') as HTMLElement; window.scrollTo(0, pic.getBoundingClientRect().top + window.scrollY - 120); });   /* on a phone the read is held until 40% is visible: scrolled to, it starts from the top */
    let got: { t: number; coverLeft: number; box: { x: number; y: number; w: number; h: number } } | null = null;
    for (let i = 0; i < 400 && !got; i++) {
      got = await page.evaluate(() => { const a = document.getAnimations().find((x) => (x as CSSAnimation).animationName === 'uo-wipe'); if (!a) return null; a.pause(); a.currentTime = 500; const t = Number(a.currentTime);   /* FROZEN at 500 ms: a frame caught in flight depended on the runner speed (the cover moved on between the read and the screenshot) */ const pic = document.querySelector('.uo-pic') as HTMLElement; const r = pic.getBoundingClientRect(); const c = (document.querySelector('.uo-cover') as HTMLElement).getBoundingClientRect(); return { t: Math.round(t), coverLeft: Math.round(c.left), box: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } }; });
      if (!got) await page.waitForTimeout(40);
    }
    if (!got) { say(`COVER ${w} ${theme}: the wipe animation was not caught between 450 and 800 ms`); expect(got, 'the wipe was caught').not.toBeNull(); return; }
    /* the shot is taken at once; the time it was caught at is printed, the cover's left edge tells how much of the picture is still covered */
    const clip = { x: Math.max(0, Math.min(w - 80, got.box.x + got.box.w - 90)), y: Math.max(0, got.box.y - 8), width: 80, height: 16 };
    const buf = await page.screenshot({ clip }); await test.info().attach(`cover-${w}-${theme}`, { body: buf, contentType: 'image/png' });
    const full = await page.screenshot(); await test.info().attach(`cover-frame-${w}-${theme}`, { body: full, contentType: 'image/png' });
    const sharp = (await import('sharp')).default; const raw = await sharp(buf).raw().toBuffer({ resolveWithObject: true }); const { width, height, channels } = raw.info;
    const avg = (y0: number, y1: number) => { const s = [0, 0, 0]; let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * channels; s[0] += raw.data[i]; s[1] += raw.data[i + 1]; s[2] += raw.data[i + 2]; n++; } return s.map((v) => Math.round(v / n)); };
    const above = avg(0, 5), inside = avg(10, height); const d = Math.max(...above.map((v, k) => Math.abs(v - inside[k])));
    say(`COVER ${w} ${theme}: caught ${got.t} ms in; the cover's left edge at x ${got.coverLeft} (the sample strip starts at x ${clip.x}); the page just above the picture rgb(${above.join(',')}); the cover just inside its top edge rgb(${inside.join(',')}); largest difference ${d} of 255`);
    expect(got.coverLeft, 'the cover still lies over the sampled strip').toBeLessThanOrEqual(clip.x);
    expect(d, 'the cover has the same colour as the page beside it').toBeLessThanOrEqual(3);
  } finally { await ctx.close().catch(() => {}); }
});
