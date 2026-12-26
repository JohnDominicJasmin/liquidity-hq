/* QA: #3507 "used-up counts, the 429 read cell, the setup chip, the chart drag bar" (Dev + PM, 2026-12-23). Pro fixture A, dispatch-only (QA_SWEEP).
 *   U1 used up (GET /api/grok answers quick 50/50, deep 10/10): at 390 and 768 a tap on Quick or Deep from another tab makes ZERO POSTs, opens the Read tab, shows the counts line below the app bar, and the buttons are aria-disabled and not disabled;
 *      at 1440 the line is not shown; the look: at 390 background, colour and opacity equal the same button with `disabled` (away and hovered, dark and light); from 981 the background equals it but the TEXT is the muted colour (differs from Ask LiquidityAI, 4.5:1 on its ground, icon opacity 0.5)
 *   U2 a 429 on the read: counts 49/9, tap Quick, the answer is 429 RATE_LIMIT: the AI read cell does not say "Unavailable"
 *   U3 the drag bar `div.klc-resize-handle`: 28 px high at 390 / 640 / 768, 16 px from 981; the chart block and the tab strip do not move (466.8 / 687.3 at 390 x 844 since #3566, was 379 / 599.5 since #3570 and 371 / 589.5 before it; 568 / 792.5 at 768 x 1024, as Dev measured on dev); arrows and a drag change the height
 *   U4 layout shift over a load and the seven tabs at 768 (360 / 390 / 430 are P6-P7 of arena-phone-layout)
 * NOT covered here: the setup chip's two places (needs the data path: funding 0.1%, long ratio 0.72, a 2-touch resistance within 0.8%); its absence from the toolbar up to 640 px and the six timeframes are P12 of arena-phone-layout. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

const tabOf = (page: Page, id: string) => page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${id}"]`).first();
const quickOf = (page: Page) => page.locator('button.arena-quick-btn').first();
const deepOf = (page: Page) => page.locator('button.arena-quick-btn + button').first();
/* a used-up button is aria-disabled, and Playwright's click() treats aria-disabled as disabled and waits for it forever: the tap is a REAL mouse click at the button's centre instead */
const tapAt = async (page: Page, loc: import('@playwright/test').Locator) => { await loc.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {}); const b = await loc.boundingBox(); if (!b) throw new Error('no box to tap'); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };

async function open(browser: import('@playwright/test').Browser, w: number, h: number, theme: 'dark' | 'light', usage: { qu: number; ql: number; du: number; dl: number }) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const posts: string[] = [];
  await page.route('**/api/grok', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: usage.qu, quick_limit: usage.ql, deep_used: usage.du, deep_limit: usage.dl } }) });
    posts.push(route.request().postData() ?? '');
    return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'RATE_LIMIT', error: 'rate limited', usage: { quick_used: usage.ql, quick_limit: usage.ql, deep_used: usage.dl, deep_limit: usage.dl } }) });
  });
  await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
  return { ctx, page, posts };
}

const styleOf = (page: Page, which: 'quick' | 'deep') => (which === 'quick' ? quickOf(page) : deepOf(page)).evaluate((el) => {
  const b = el as HTMLButtonElement; const read = () => { const s = getComputedStyle(b); const ico = b.querySelector('.arena-ico') as SVGElement | null; return { bg: s.backgroundColor, color: s.color, op: s.opacity, icoOp: ico ? getComputedStyle(ico).opacity : null }; };
  const used = read(); const aria = b.getAttribute('aria-disabled'); const cls = b.className;
  b.removeAttribute('aria-disabled'); b.classList.remove('arena-used-up'); b.disabled = true; const plain = read(); b.disabled = false; if (aria != null) b.setAttribute('aria-disabled', aria); b.className = cls;
  return { used, plain, aria, hasDisabled: b.hasAttribute('disabled'), cls, title: b.getAttribute('title') ?? '' };
});
const lum = (c: string) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

for (const theme of ['dark', 'light'] as const) for (const w of [390, 768, 1440]) test(`U1 ${w} ${theme}: used-up Quick and Deep: no request, Read tab, the counts line, and the look`, async ({ browser }) => {
  test.setTimeout(300_000);
  const { ctx, page, posts } = await open(browser, w, w < 500 ? 844 : w < 1000 ? 1024 : 900, theme, { qu: 50, ql: 50, du: 10, dl: 10 });
  try {
    const problems: string[] = [];
    const q = await styleOf(page, 'quick'); const d = await styleOf(page, 'deep');
    console.log(`[U1] ${w} ${theme} quick ${JSON.stringify(q)} deep ${JSON.stringify(d)}`);
    for (const [name, s] of [['Quick', q], ['Deep', d]] as const) {
      if (s.aria !== 'true') problems.push(`${name}: aria-disabled is "${s.aria}", expected "true"`);
      if (s.hasDisabled) problems.push(`${name}: carries the disabled attribute (a used-up button must stay tappable)`);
      if (!/arena-used-up/.test(s.cls)) problems.push(`${name}: no arena-used-up class`);
      if (!/50\/50|10\/10/.test(s.title) || !/Resets/i.test(s.title)) problems.push(`${name}: title lacks the counts or "Resets": "${s.title}"`);
      if (s.used.bg !== s.plain.bg) problems.push(`${name}: background ${s.used.bg} differs from a disabled button's ${s.plain.bg}`);
      if (w < 981) { if (s.used.color !== s.plain.color || s.used.op !== s.plain.op) problems.push(`${name}: colour/opacity ${s.used.color}/${s.used.op} differ from a disabled button's ${s.plain.color}/${s.plain.op} (up to 980 px they must be equal)`); }
      else {
        const ask = await page.getByRole('button', { name: /ask liquidityai/i }).first().evaluate((e) => getComputedStyle(e).color);
        if (s.used.color === ask) problems.push(`${name}: the used-up text colour equals Ask LiquidityAI's (${ask}); it must be the muted one`);
        if (s.used.icoOp != null && Math.abs(Number(s.used.icoOp) - 0.5) > 0.06) problems.push(`${name}: icon opacity ${s.used.icoOp}, expected 0.5`);
        if (ratio(s.used.color, s.used.bg === 'rgba(0, 0, 0, 0)' ? (theme === 'dark' ? 'rgb(14, 17, 22)' : 'rgb(255, 255, 255)') : s.used.bg) < 4.5) problems.push(`${name}: text ${s.used.color} on ${s.used.bg} is under 4.5:1`);
      }
    }
    // hovered: the same comparison
    await quickOf(page).hover({ timeout: 8_000 }).catch(() => {}); const qh = await styleOf(page, 'quick');
    if (qh.used.bg !== qh.plain.bg) problems.push(`Quick hovered: background ${qh.used.bg} differs from a disabled one ${qh.plain.bg}`);
    if (w < 981 && (qh.used.color !== qh.plain.color || qh.used.op !== qh.plain.op)) problems.push(`Quick hovered: colour/opacity differ from a disabled button's`);
    await page.mouse.move(2, 2);
    // the tap: from another tab at a phone width
    if (w < 981) {
      await tabOf(page, 'market').click(); await page.waitForTimeout(700);
      for (const [name, btn] of [['Quick', quickOf(page)], ['Deep', deepOf(page)]] as const) {
        await tabOf(page, 'market').click(); await page.waitForTimeout(500);
        await tapAt(page, btn); await page.waitForTimeout(1200);
        if ((await tabOf(page, 'ai-read').getAttribute('aria-selected')) !== 'true') problems.push(`${name}: the tap did not open the Read tab`);
        const line = page.getByTestId('arena-usedup-line');
        if (!(await line.isVisible().catch(() => false))) problems.push(`${name}: the counts line is not visible`);
        else {
          const txt = ((await line.innerText()) ?? '').replace(/\s+/g, ' '); if (!/Quick 50\/50/.test(txt) || !/Deep 10\/10/.test(txt) || !/Resets/i.test(txt)) problems.push(`the counts line says "${txt}"`);
          const top = await line.evaluate((e) => Math.round(e.getBoundingClientRect().top)); const bar = await page.evaluate(() => { let b = 0; for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (getComputedStyle(e).position !== 'fixed') continue; const r = e.getBoundingClientRect(); if (r.width > innerWidth * 0.6 && r.height > 20 && r.height < 140 && r.top <= 2) b = Math.max(b, Math.round(r.bottom)); } return b; });
          if (top < bar - 2) problems.push(`${name}: the counts line starts at ${top}, under the app bar (${bar})`);
        }
      }
    } else {
      if (await page.getByTestId('arena-usedup-line').isVisible().catch(() => false)) problems.push('the counts line is shown from 981 px (they are beside the buttons already)');
      await tapAt(page, quickOf(page)).catch(() => {}); await page.waitForTimeout(1000);
    }
    if (posts.length) problems.push(`${posts.length} POST(s) to /api/grok after taps on used-up buttons`);
    console.log(`[U1] ${w} ${theme} problems ${JSON.stringify(problems)}`);
    expect(problems).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

test('U2 390: a 429 on the read keeps the AI read cell\'s old word ("Not run yet"), not "Unavailable"', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page, posts } = await open(browser, 390, 844, 'dark', { qu: 49, ql: 50, du: 9, dl: 10 });
  try {
    const cell = page.locator('[data-arena-part="verdict-row"] [data-verdict="ai"]').first();
    const before = ((await cell.innerText()) ?? '').replace(/\s+/g, ' '); await quickOf(page).click({ timeout: 8_000 }); await page.waitForTimeout(6000);
    const after = ((await cell.innerText()) ?? '').replace(/\s+/g, ' '); console.log(`[U2] posts ${posts.length} cell before "${before}" after "${after}"`);
    expect(posts.length, 'the tap made no request at 49/50').toBeGreaterThan(0);
    expect(after, 'the AI read cell says Unavailable after a 429').not.toMatch(/unavailable/i);
  } finally { await ctx.close().catch(() => {}); }
});

// 390 x 844 re-anchored 2026-12-25 for #3570 (phone header and toolbar, pictures 11 and 12): the chart block was 8 px taller (371 to 379) and the tab strip 10 px lower (589.5 to 599.5); measured on the PR head, run 51706629558. 768 is unchanged (tab strip within 2 px).
// 390 x 844 re-anchored again 2026-12-25 for #3566 (the chart starts taller: up to 640 px wide the canvas is max(old rule, 45svh); at 844 the canvas goes from 292 to 379.8, so everything under it moves down 87.8 px): chart block 379 -> 466.8, tab strip 599.5 -> 687.3. The numbers are the arithmetic of the PR's CSS rule and were MEASURED, signed in as the Pro fixture A, on dev df8b391ae (run 51718983836): 466.8 and 687.3, the drag bar 28 px, aria-valuenow 380. 768 x 1024 is above 640 px, so the new rule does not apply: 568 and 794.5 there, as before.
const BASE: Record<string, { wrap: number; tab: number }> = { '390x844': { wrap: 466.8, tab: 687.3 }, '768x1024': { wrap: 568, tab: 792.5 } };
for (const [w, h] of [[390, 844], [640, 900], [768, 1024], [981, 900], [1440, 900]] as Array<[number, number]>) test(`U3 ${w}x${h}: the drag bar height, nothing below it moves, arrows and drag change the height`, async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page } = await open(browser, w, h, 'dark', { qu: 3, ql: 50, du: 1, dl: 10 });
  try {
    const hd = page.locator('div.klc-resize-handle').first(); await expect(hd, 'no drag bar').toBeVisible();
    const m = await page.evaluate(() => { const hdl = document.querySelector('div.klc-resize-handle') as HTMLElement; const wrap = document.querySelector('.klc-wrap') as HTMLElement | null; const tab = document.querySelector('[data-arena-tab="ai-read"]') as HTMLElement | null; return { handle: Math.round(hdl.getBoundingClientRect().height), wrap: wrap ? Math.round(wrap.getBoundingClientRect().height * 10) / 10 : null, tab: tab ? Math.round(tab.getBoundingClientRect().top * 10) / 10 : null, role: hdl.getAttribute('role'), now: hdl.getAttribute('aria-valuenow') }; });
    console.log(`[U3] ${w}x${h} ${JSON.stringify(m)}`);
    const want = w <= 980 ? 28 : 16; expect(m.handle, `the drag bar is ${m.handle} px, expected ${want}`).toBe(want);
    const b = BASE[`${w}x${h}`]; if (b) { expect(Math.abs((m.wrap ?? 0) - b.wrap), `the chart block is ${m.wrap}, dev measured ${b.wrap}`).toBeLessThanOrEqual(2); if (m.tab != null) expect(Math.abs(m.tab - b.tab), `the tab strip is at ${m.tab}, dev measured ${b.tab}`).toBeLessThanOrEqual(2); }
    await hd.focus(); const n0 = Number(await hd.getAttribute('aria-valuenow')); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(500); const n1 = Number(await hd.getAttribute('aria-valuenow'));
    expect(n1, `ArrowDown did not change the height (aria-valuenow ${n0} to ${n1})`).not.toBe(n0);
    const box = await hd.boundingBox(); expect(box, 'no box for the drag bar').toBeTruthy();
    const h0 = await page.evaluate(() => Math.round((document.querySelector('.klc-wrap') as HTMLElement).getBoundingClientRect().height));
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2); await page.mouse.down(); await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + 60, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(500);
    const h1 = await page.evaluate(() => Math.round((document.querySelector('.klc-wrap') as HTMLElement).getBoundingClientRect().height));
    expect(h1, `a drag of 60 px did not change the chart height (${h0} to ${h1})`).not.toBe(h0);
  } finally { await ctx.close().catch(() => {}); }
});

test('U4 768: layout shift over a load and the seven tabs is at most 0.1', async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 768, height: 1024 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } const win = window as unknown as { __cls: number }; win.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) win.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    for (const id of ['ai-read', 'strategy', 'ribbon', 'signals', 'times', 'market', 'history']) { await tabOf(page, id).click(); await page.waitForTimeout(700); }
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls); console.log(`[U4] 768 cls ${cls.toFixed(4)}`);
    expect(cls, `layout shift ${cls.toFixed(3)}`).toBeLessThanOrEqual(0.1);
  } finally { await ctx.close().catch(() => {}); }
});
