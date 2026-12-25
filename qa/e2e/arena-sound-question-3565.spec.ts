/* QA: THE FIRST-VISIT SOUND QUESTION COMES AFTER THE ASK BUTTON (PR #3565, app/globals.css only; tracker #1263). Written from the PR text and Dev's written conditions on the PR (comment 8054495745), never from the CSS:
 *   WHAT MOVES: the Ask AI entry (data-arena-part="ask-entry", the .arena-ask-rail button) at the bottom of the right-hand column, and the block under it (.strat-sect). The sound question (data-testid="arena-sound-prompt", 92 px + 10 px margin = 98 px)
 *   arrives directly above it, about 1.2 to 1.4 s after the page loads (when the settings are ready, NOT at the first paint), and on dev pushes Ask AI 98 px down. With the PR the question sits UNDER the button and nothing moves.
 *   WHEN: 981 px wide and up; the visitor never answered (a fresh browser, signed out: every case here is a NEW context with empty storage, so each is a first visit); Ask AI on screen (top about 736 at 981x900, 708 at 1440x900).
 * HOW IT IS MEASURED: a requestAnimationFrame sampler installed before any page script records, in every frame, the Ask entry's box, every visible .strat-sect top and the question's box (page coordinates); a layout-shift observer records the page's shifts.
 *   "Before" is the last frame in which Ask AI was on screen and the question was not; "at" is the first frame with the question; "settled" is 2 s later; "after the answer" is 1.5 s after the click. So the compare is between real frames, not two guesses.
 * CASES (each a new signed-out context, BTC 1h, English): 981x900 and 1440x900 x dark and light = 4 desktop tests; 768x1024 and 390x844 x dark and light = 4 tablet/phone tests ("where it was before": a control, green on dev and on the head).
 *   Desktop: dark answers "Not now", light answers "Allow" (the PR: "after choosing yes or no, the question is gone and the button is where it was").
 *   D0  precondition: Ask AI was on screen in an EARLIER frame than the one the question first appears in, so "before" and "after" are two different frames (the runner build shows the question 0.5 to 0.8 s after load, one or two frames after the column's content arrives; a laptop after 1.2 to 1.4 s);
 *   D1  the Ask entry's top and left in the frame the question first appears equal those in the frame before (+-1 px);
 *   D2  with the question showing and the page settled, the Ask entry is within 1 px of where it was before;
 *   D3  the question is UNDER the Ask entry (its top at or below the entry's bottom, -1 px);
 *   R1  (REST) every visible .strat-sect is within 1 px of where it was in the frame before the question appeared (dev: +30 px at 981, +48 at 1440);
 *   R2  (REST) the layout shift reported in the frame the question first appears (shifts starting from 20 ms before to 50 ms after its first frame; the broader window is printed) is at most 0.001 (dev measured 0.008 at 981, 0.004 at 1440);
 *   D5  after the answer the question is gone and the Ask entry is within 1 px of where it was before.
 *   Tablet and phone: P1 the question appears and is visible; P2 it does not overlap the Ask entry (when that entry is on this screen); P3 it is gone after the answer. The side (above/below) is PRINTED, not asserted: the PR says "where it was before".
 * TWO TESTS PER DESKTOP CASE, because they answer two different questions: "ASK" (D0 to D3 and D5: the Ask entry does not move and the question is under it, which is what the PR text and picture 7 say) and "REST" (nothing else on screen moves when the question arrives: the
 *   .strat-sect blocks of the strategy panel and the layout shift, which is what the PR's CSS comment says: "nothing that is on screen moves"). Tablet and phone have the one test (P1 to P3).
 * Prints `[SOUND3565] <w>x<h> <theme>: {...}` with the before / at / settled / after boxes, the .strat-sect tops and the layout shift.
 * PLANTED DEFECT: `order: 1000` back to `order: 90` in the one rule of app/globals.css (that is dev): D1 goes red (+98 px at the frame the question appears), D2, D3 (the question is above) and D4 too, at 981 and 1440 only. 768 and 390 do not change. */
import { test, expect, type Page } from '@playwright/test';

test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

const VPS: Array<{ w: number; h: number; desktop: boolean }> = [
  { w: 981, h: 900, desktop: true }, { w: 1440, h: 900, desktop: true },
  { w: 768, h: 1024, desktop: false }, { w: 390, h: 844, desktop: false },
];
const THEMES = ['dark', 'light'] as const;
const say = (s: string) => console.log(s);

type Box = number[];   // [left, top, bottom, right], page coordinates
type Frame = { t: number; ask: Box | null; q: Box | null; strat: number[] };
type Shift = { t: number; v: number; input: boolean };

/** Installed before any page script. One sample per frame. */
const SAMPLER = () => {
  const w = window as unknown as { __snd: Frame[]; __cls: Shift[] };
  w.__snd = []; w.__cls = [];
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean }>) w.__cls.push({ t: e.startTime, v: e.value, input: !!e.hadRecentInput }); })
      .observe({ type: 'layout-shift', buffered: true } as PerformanceObserverInit);
  } catch { /* no layout-shift entries in this browser: D4 then reads 0 and says so */ }
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const box = (e: Element | null | undefined): Box | null => {
    if (!e) return null; const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null;
    return [r.left + window.scrollX, r.top + window.scrollY, r.bottom + window.scrollY, r.right + window.scrollX].map((x) => Math.round(x * 10) / 10);
  };
  const loop = () => {
    const ask = Array.from(document.querySelectorAll('[data-arena-part="ask-entry"]')).find(vis) ?? null;
    const q = document.querySelector('[data-testid="arena-sound-prompt"]');
    const strat = Array.from(document.querySelectorAll('.strat-sect')).filter(vis).map((e) => Math.round((e.getBoundingClientRect().top + window.scrollY) * 10) / 10);
    w.__snd.push({ t: performance.now(), ask: box(ask), q: box(q), strat });
    if (w.__snd.length < 6000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

const read = (page: Page) => page.evaluate(() => { const w = window as unknown as { __snd: Frame[]; __cls: Shift[] }; return { frames: w.__snd, shifts: w.__cls }; });
const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;
const d = (a: number, b: number) => Math.round((a - b) * 10) / 10;
/** the biggest move of any .strat-sect top between two frames (same count required; a different count is reported as null) */
const stratMove = (a: Frame, b: Frame): number | null => (a.strat.length === b.strat.length && a.strat.length > 0 ? Math.max(...a.strat.map((x, i) => Math.abs(b.strat[i] - x))) : null);

type Run = { vp: { w: number; h: number; desktop: boolean }; theme: 'dark' | 'light'; before: Frame | null; at: Frame; settled: Frame; after: Frame; tq: number; cls: number; clsWide: number; arrival: Shift[]; choice: string; stratInfo: unknown; changes: unknown[]; overlap: boolean; };

async function run(browser: import('@playwright/test').Browser, vp: { w: number; h: number; desktop: boolean }, theme: 'dark' | 'light'): Promise<Run> {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, colorScheme: theme, ...(vp.w <= 430 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript((th) => {
    try { localStorage.setItem('theme', th); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ }
  }, theme);
  await ctx.addInitScript(SAMPLER);
  const page = await ctx.newPage();
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 90_000 });
    const q = page.locator('[data-testid="arena-sound-prompt"]');
    await expect(q, 'D1/P1: the sound question never appeared on a first visit (empty storage, signed out)').toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(2000);   // settle with the question showing
    const { frames: fr, shifts } = await read(page);
    const iq = fr.findIndex((f) => f.q !== null);
    expect(iq, 'the sampler never saw the question').toBeGreaterThanOrEqual(0);
    let ib = -1; for (let i = iq - 1; i >= 0; i--) if (fr[i].ask) { ib = i; break; }
    const before = ib >= 0 ? fr[ib] : null, at = fr[iq], settled = fr[fr.length - 1];
    const tq = at.t;
    const wide = shifts.filter((s) => !s.input && s.t >= tq - 300 && s.t <= tq + 700);
    const arrival = shifts.filter((s) => !s.input && s.t >= tq - 20 && s.t <= tq + 50);
    const sum = (a: Shift[]) => Math.round(a.reduce((s, x) => s + x.v, 0) * 1000) / 1000;
    const stratInfo = await page.evaluate(() => Array.from(document.querySelectorAll('.strat-sect')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => { const r = e.getBoundingClientRect(); return { cls: e.className, left: Math.round(r.left), w: Math.round(r.width), top: Math.round(r.top + window.scrollY), h: Math.round(r.height), parent: e.parentElement ? (e.parentElement.className || e.parentElement.tagName).toString().slice(0, 40) : null }; }));
    const choice = theme === 'dark' ? 'arena-sound-notnow' : 'arena-sound-allow';
    await page.locator(`[data-testid="${choice}"]`).click();
    await expect(q, `D5/P3: the question is still on the page after choosing (${choice})`).toHaveCount(0, { timeout: 15_000 });
    await page.waitForTimeout(1500);
    const after = (await read(page)).frames.slice(-1)[0];
    const overlap = !!(settled.ask && settled.q && settled.ask[0] < settled.q[3] - 0.5 && settled.q[0] < settled.ask[3] - 0.5 && settled.ask[1] < settled.q[2] - 0.5 && settled.q[1] < settled.ask[2] - 0.5);
    const changes: unknown[] = [];
    for (let i = 1; i < fr.length && changes.length < 14; i++) { const a = fr[i - 1], b = fr[i]; if (JSON.stringify(a.strat) !== JSON.stringify(b.strat) || (a.ask?.[1] ?? null) !== (b.ask?.[1] ?? null)) changes.push([Math.round(b.t), b.ask ? b.ask[1] : null, b.strat, b.q !== null]); }
    return { vp, theme, before, at, settled, after, tq, cls: sum(arrival), clsWide: sum(wide), arrival, choice, stratInfo, changes, overlap };
  } finally { await ctx.close().catch(() => {}); }
}

for (const vp of VPS) {
  for (const theme of THEMES) {
    const kind = vp.desktop ? 'ASK' : 'PHONE';
    test(`${kind} ${vp.w}x${vp.h} ${theme}: first-visit sound question ${vp.desktop ? 'is under the Ask entry, which does not move' : 'is shown and clear of the Ask entry'}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const r = await run(browser, vp, theme); const { before, at, settled, after } = r;
      const askTop = (f: Frame) => (before?.ask && f.ask ? d(f.ask[1], before.ask[1]) : null);
      const askLeft = (f: Frame) => (before?.ask && f.ask ? d(f.ask[0], before.ask[0]) : null);
      say(`[SOUND3565] ${kind} ${vp.w}x${vp.h} ${theme}: ${JSON.stringify({ questionAtMs: Math.round(r.tq), before: before?.ask ?? null, atAppear: at.ask, settledAsk: settled.ask, question: settled.q, askAfterAnswer: after.ask, askTopShiftAtAppear: askTop(at), askTopShiftSettled: askTop(settled), askTopShiftAfterAnswer: askTop(after), questionBelowAsk: settled.ask && settled.q ? settled.q[1] >= settled.ask[2] - 1 : null, questionAboveAsk: settled.ask && settled.q ? settled.q[2] <= settled.ask[1] + 1 : null, overlap: r.overlap, choice: r.choice })}`);
      if (vp.desktop) {
        expect(before, 'D0: Ask AI was not on screen in any frame before the question: "did not move" cannot be measured (a window shorter than about 760 px has it below the fold)').not.toBeNull();
        expect(at.t - before!.t, `D0: no earlier frame with Ask AI and without the question (${Math.round(at.t - before!.t)} ms): before and after are one frame`).toBeGreaterThan(0);
        expect(at.ask, 'D1: Ask AI was not on screen in the frame the question appeared').not.toBeNull();
        expect(near(askTop(at)!, 0), `D1: the Ask entry moved ${askTop(at)} px (top) in the frame the question appeared; dev moves it +98`).toBe(true);
        expect(near(askLeft(at)!, 0), `D1: the Ask entry moved ${askLeft(at)} px sideways`).toBe(true);
        expect(settled.ask, 'D2: Ask AI is not on screen with the question showing').not.toBeNull();
        expect(near(askTop(settled)!, 0) && near(askLeft(settled)!, 0), `D2: settled with the question showing, the Ask entry is ${askTop(settled)} px (top) / ${askLeft(settled)} px (left) from where it was`).toBe(true);
        expect(settled.q![1] >= settled.ask![2] - 1, `D3: the question (top ${settled.q![1]}) is not under the Ask entry (bottom ${settled.ask![2]})`).toBe(true);
        expect(after.ask, 'D5: no Ask entry after the answer').not.toBeNull();
        expect(near(askTop(after)!, 0) && near(askLeft(after)!, 0), `D5: after the answer the Ask entry is ${askTop(after)} px (top) from where it was before the question`).toBe(true);
      } else {
        expect(settled.q, 'P1: the question has no box on this screen').not.toBeNull();
        expect(r.overlap, `P2: the question overlaps the Ask entry (question ${JSON.stringify(settled.q)}, entry ${JSON.stringify(settled.ask)})`).toBe(false);
      }
    });
    if (vp.desktop) test(`REST ${vp.w}x${vp.h} ${theme}: nothing else on screen moves when the question arrives (strategy panel blocks, layout shift)`, async ({ browser }) => {
      test.setTimeout(150_000);
      const r = await run(browser, vp, theme); const { before, at } = r;
      const sm = before ? stratMove(before, at) : null;
      say(`[SOUND3565] REST ${vp.w}x${vp.h} ${theme}: ${JSON.stringify({ questionAtMs: Math.round(r.tq), stratBefore: before?.strat, stratAtAppear: at.strat, stratSettled: r.settled.strat, stratAfterAnswer: r.after.strat, stratMoveAtAppear: sm, layoutShiftAtArrival: r.cls, layoutShift300to700: r.clsWide, shiftEntriesAtArrival: r.arrival.map((s) => [Math.round(s.t), s.v]), stratInfo: r.stratInfo, changes: r.changes })}`);
      expect(before, 'R0: no frame before the question to compare with').not.toBeNull();
      expect(sm, 'R1: the .strat-sect blocks changed in number or are missing, so their move cannot be compared').not.toBeNull();
      expect(sm!, `R1: a .strat-sect moved ${sm} px in the frame the question appeared (dev: +30 at 981, +48 at 1440); stratBefore ${JSON.stringify(before!.strat)} -> ${JSON.stringify(at.strat)}`).toBeLessThanOrEqual(1);
      expect(r.cls, `R2: the frame the question appeared in reports a layout shift of ${r.cls} (dev 0.008 / 0.004)`).toBeLessThanOrEqual(0.001);
    });
  }
}
