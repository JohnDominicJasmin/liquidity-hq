/* #3667 (row 233): the "more to the right" fade at the end of the News tabs, the Coin buzz row, the chat's quick prompts and the correlation matrix. Same spec on dev and on the PR head (lib/useMoreToRight.ts exists = PR head).
 *   F1  /news at 320, 390, 768, 1280, 1440, dark and light: every scrolling row: fits = no fade; overflows = fade shown while there is more, gone at the end of the scroll, back when scrolled back; the colour of the fade's last column equals the page's own colour
 *   F2  the chat's quick-prompt row (panel opened) the same; its fade ends in the PANEL's colour
 *   F3  /correlation (Pro): the matrix fade shown only while the grid has more to the right
 *   F4  Arabic /news at 390: the row starts at its right end: no fade there
 *   F5  the page colour of other pages is unchanged (printed: landing, upgrade, arena, dark and light)
 * On dev the same measurements are printed and nothing is asserted except the control that the rows exist; on the PR head the rules above are asserted. Prints "[FADE3667] ...". Pictures go into the report. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[FADE3667] ${s}`);
const AFTER = existsSync('lib/useMoreToRight.ts'); const TAG = AFTER ? 'PR head' : 'dev'; const SIDE = AFTER ? 'after' : 'before';
const INIT = (lang: string) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); } catch { /* private */ } };
const SIZES: Array<[number, number]> = [[320, 700], [390, 844], [768, 900], [1280, 900], [1440, 900]];
type St = { i: number; kind: string; room: number; left: number; more: boolean; opacity: number; box: { x: number; y: number; w: number; h: number } | null };
/** every scrolling row with a fade on the page: outer box (.hscroll-fade-outer or .corr-grid-outer), its scrolling row, the fade's opacity as drawn */
const states = (page: Page): Promise<St[]> => page.evaluate(() => {
  const outs = [...document.querySelectorAll('.hscroll-fade-outer, .corr-grid-outer')] as HTMLElement[];
  return outs.map((o, i) => { const corr = o.classList.contains('corr-grid-outer'); const row = (corr ? o.querySelector('.corr-grid-wrap') : o.firstElementChild) as HTMLElement | null; const fade = corr ? null : (o.querySelector('.hscroll-fade') as HTMLElement | null);
    const op = corr ? parseFloat(getComputedStyle(o, '::after').opacity) : fade ? parseFloat(getComputedStyle(fade).opacity) : NaN; const r = o.getBoundingClientRect();
    return { i, kind: corr ? 'matrix' : (o.closest('.gchat-panel') ? 'chat' : 'news'), room: row ? Math.round(row.scrollWidth - row.clientWidth) : 0, left: row ? Math.round(row.scrollLeft) : 0, more: o.classList.contains('more'), opacity: Math.round(op * 100) / 100, box: r.width ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null };
  });
});
const scrollRow = (page: Page, i: number, to: 'end' | 'start') => page.evaluate(([idx, dir]) => { const o = [...document.querySelectorAll('.hscroll-fade-outer, .corr-grid-outer')][idx as number] as HTMLElement; const row = (o.classList.contains('corr-grid-outer') ? o.querySelector('.corr-grid-wrap') : o.firstElementChild) as HTMLElement; row.scrollLeft = dir === 'end' ? row.scrollWidth : 0; }, [i, to] as const);
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const parse = (c: string) => (/(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(c) ?? []).slice(1, 4).map(Number);
const diff = (a: number[], b: number[]) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
/** the colour of the fade's right-most column against the colour it should melt into */
async function endColour(page: Page, s: St, want: number[], name: string) {
  if (!s.box) return null; const clip = { x: Math.max(0, s.box.x + s.box.w - 2), y: Math.max(0, s.box.y + 2), width: 1, height: Math.max(1, Math.min(s.box.h - 4, 20)) };
  const sharp = (await import('sharp')).default; const raw = await sharp(await page.screenshot({ clip })).raw().toBuffer({ resolveWithObject: true }); const { width, height, channels } = raw.info;
  const px = [0, 0, 0]; for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) px[k] += raw.data[(y * width + x) * channels + k] / (width * height);
  const got = px.map(Math.round); const d = diff(got, want); say(`${name}: the fade's last column rgb(${got.join(',')}), the colour behind it rgb(${want.join(',')}), difference ${d} of 255`); return d;
}
async function shoot(page: Page, s: St | undefined, name: string) { if (!s?.box) return; const clip = { x: Math.max(0, s.box.x - 6), y: Math.max(0, s.box.y - 10), width: Math.min(1440, s.box.w + 12), height: s.box.h + 20 }; await test.info().attach(`fade-${SIDE}-${name}`, { body: await page.screenshot({ clip }), contentType: 'image/png' }); }

for (const [w, h] of SIZES) for (const theme of ['dark', 'light'] as const) test(`F1 /news ${w} ${theme}: ${TAG}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme }); await ctx.addInitScript(INIT, 'en'); await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_theme', t); localStorage.setItem('theme', t); } catch { /* none */ } }, theme);
  const page = await ctx.newPage();
  try {
    await page.goto('/news', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6_000); await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); await page.waitForTimeout(500);
    const st = (await states(page)).filter((s) => s.kind === 'news'); const bg = parse(await bodyBg(page)); say(`${w} ${theme} ${TAG}: /news rows ${JSON.stringify(st.map((s) => ({ room: s.room, left: s.left, more: s.more, opacity: s.opacity })))}; page colour rgb(${bg.join(',')})`);
    expect(st.length, 'CONTROL: the news page has a scrolling row with a fade').toBeGreaterThanOrEqual(1);
    const fitsShown = st.filter((s) => s.room <= 1 && s.opacity > 0); say(`${w} ${theme} ${TAG}: rows that fit but still show a fade: ${fitsShown.length}`);
    for (const s of st) {
      if (AFTER) { if (s.room <= 1) { expect(s.opacity, `row ${s.i} fits: no fade`).toBe(0); expect(s.more, `row ${s.i} fits: no .more`).toBe(false); } else {
        expect(s.opacity, `row ${s.i} overflows (room ${s.room}) at its start: the fade shows`).toBe(1); await endColour(page, s, bg, `${w} ${theme} row ${s.i}`).then((d) => { if (d != null) expect(d, `row ${s.i}: the fade melts into the page colour`).toBeLessThanOrEqual(8); });
        await scrollRow(page, s.i, 'end'); await page.waitForTimeout(500); expect((await states(page)).filter((x) => x.kind === 'news')[s.i].opacity, `row ${s.i} at its end: no fade`).toBe(0); await scrollRow(page, s.i, 'start'); await page.waitForTimeout(500); expect((await states(page)).filter((x) => x.kind === 'news')[s.i].opacity, `row ${s.i} scrolled back: the fade returns`).toBe(1); } }
      else if (s.room > 1) await endColour(page, s, bg, `${w} ${theme} row ${s.i} (dev)`);
    }
    if (st[0] && (w === 1280 || w === 390)) await shoot(page, st[0], `news-${w}-${theme}`);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of SIZES) for (const theme of ['dark', 'light'] as const) test(`F2 chat prompts ${w} ${theme}: ${TAG}`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme }); await ctx.addInitScript(INIT, 'en'); const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    await gotoSignedIn(page, '/news'); await page.waitForTimeout(5_000); const fab = page.locator('button.gchat-fab').first(); if ((await fab.count()) && (await fab.isVisible().catch(() => false))) await fab.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(1_200);
    if (!(await page.locator('.gchat-panel.gchat-open').count())) { const ask = page.getByRole('link', { name: /Ask AI/i }).or(page.getByRole('button', { name: /Ask AI/i })).first(); if (await ask.count()) await ask.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(1_500); }
    expect(await page.locator('.gchat-panel.gchat-open').count(), 'CONTROL: the chat panel is OPEN, not only in the page').toBeGreaterThanOrEqual(1);
    const st = (await states(page)).filter((s) => s.kind === 'chat'); const panel = await page.evaluate(() => { const p = document.querySelector('.gchat-panel'); return p ? getComputedStyle(p).backgroundColor : null; });
    say(`${w} ${theme} ${TAG}: chat quick rows ${JSON.stringify(st.map((s) => ({ room: s.room, left: s.left, more: s.more, opacity: s.opacity })))}; panel colour ${panel}`);
    expect(st.length, 'CONTROL: the chat panel opened and has its quick-prompt row').toBeGreaterThanOrEqual(1);
    for (const s of st) { if (AFTER) { if (s.room <= 1) expect(s.opacity, 'fits: no fade').toBe(0); else expect(s.opacity, 'overflows: the fade shows').toBe(1); } if (s.room > 1 && panel) {
      /* the colour behind the fade is the PANEL's own pixel just left of the row (the panel's background is a gradient in light, so its top colour is not the colour at the row) */
      let want = parse(panel); if (s.box && s.box.y >= 6) { const sharp = (await import('sharp')).default; const raw = await sharp(await page.screenshot({ clip: { x: s.box.x + s.box.w - 3, y: s.box.y - 4, width: 1, height: 1 } })).raw().toBuffer(); want = [raw[0], raw[1], raw[2]]; }
      const d = await endColour(page, s, want, `${w} ${theme} chat`); if (AFTER && d != null) expect(d, 'the chat fade melts into the panel behind it').toBeLessThanOrEqual(8);
    } }
    if (st[0] && (w === 1280 || w === 390)) await shoot(page, st[0], `chat-${w}-${theme}`);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of [[390, 844], [1280, 900]] as Array<[number, number]>) for (const theme of ['dark', 'light'] as const) test(`F3 /correlation ${w} ${theme}: ${TAG}`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme }); await ctx.addInitScript(INIT, 'en'); const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    await gotoSignedIn(page, '/correlation'); await page.waitForTimeout(8_000); const st = (await states(page)).filter((s) => s.kind === 'matrix');
    say(`${w} ${theme} ${TAG}: matrix ${JSON.stringify(st.map((s) => ({ room: s.room, left: s.left, more: s.more, opacity: s.opacity })))}`); expect(st.length, 'CONTROL: the matrix is on the page').toBeGreaterThanOrEqual(1);
    for (const s of st) { if (AFTER) { if (s.room <= 1) expect(s.opacity, 'the matrix fits: no fade').toBe(0); else { expect(s.opacity, 'more to the right: the fade shows').toBe(1); await scrollRow(page, s.i, 'end'); await page.waitForTimeout(500); expect((await states(page)).filter((x) => x.kind === 'matrix')[0].opacity, 'at its end: gone').toBe(0); } } }
    if (st[0]) await shoot(page, st[0], `matrix-${w}-${theme}`);
  } finally { await ctx.close().catch(() => {}); }
});

test(`F4 /news right-to-left 390 (the page set to rtl; no Arabic is offered here): ${TAG}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); await ctx.addInitScript(INIT, 'ar'); const page = await ctx.newPage();
  try {
    await page.goto('/news', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6_000); await page.evaluate(() => { document.documentElement.setAttribute('dir', 'rtl'); document.body.style.direction = 'rtl'; window.dispatchEvent(new Event('resize')); /* the row re-reads on its own scroll, size or content change: nudge it so the new direction is read, as a real page load in rtl would */ document.querySelectorAll('.hscroll-fade-outer *').forEach((el) => { if (el.scrollWidth > el.clientWidth + 1) el.dispatchEvent(new Event('scroll')); }); }); await page.waitForTimeout(1_500); const st = (await states(page)).filter((s) => s.kind === 'news'); const dir = await page.evaluate(() => getComputedStyle(document.body).direction);
    say(`390 ar ${TAG}: direction ${dir}; rows ${JSON.stringify(st.map((s) => ({ room: s.room, left: s.left, more: s.more, opacity: s.opacity })))}`); expect(st.length, 'CONTROL: the row is there').toBeGreaterThanOrEqual(1);
    expect(dir, 'CONTROL: the page is right-to-left').toBe('rtl'); if (AFTER) for (const s of st) if (s.room > 1) expect(s.opacity, 'right-to-left: at the start (the right end) there is no fade').toBe(0);
    if (st[0]) await shoot(page, st[0], 'news-ar-390');
  } finally { await ctx.close().catch(() => {}); }
});

test(`F5 page colours: ${TAG}`, async ({ browser }) => {
  for (const theme of ['dark', 'light'] as const) for (const p of ['/', '/upgrade', '/news', '/login']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: theme }); await ctx.addInitScript(INIT, 'en'); await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_theme', t); localStorage.setItem('theme', t); } catch { /* none */ } }, theme); const page = await ctx.newPage();
    try { await page.goto(p, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(3_000); await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); await page.waitForTimeout(300); say(`PAGECOLOUR ${theme} ${p}: body ${await bodyBg(page)}; html ${await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)}`); } finally { await ctx.close().catch(() => {}); }
  }
});
