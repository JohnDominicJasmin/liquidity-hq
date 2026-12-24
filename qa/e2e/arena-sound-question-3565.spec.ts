/* QA: THE FIRST-VISIT SOUND QUESTION COMES AFTER THE ASK BUTTON (PR #3565, app/globals.css only; tracker #1263).
 * Expected values come from the PR text ("How to test (QA)"), not from the CSS: on a first visit the question ("Play a sound on new signals and big moves?")
 * arrives about a second after the page appears. From 981 px it must sit UNDER the Ask LiquidityAI button, so the button never moves when it arrives
 * (the old behaviour: 98 px down, layout shift 0.013 at 981 px). Phones and tablets are "where it was before": shown, and not on top of the button.
 *
 * Signed out, EMPTY storage (a new browser context per case = a first visit), the page's own controls only. No network stub; the question is the page's own.
 * A requestAnimationFrame sampler installed before the page loads records the Ask button's box (in page coordinates) and the question's box on every frame,
 * so "before" and "after" are two real frames, not two guesses.
 *
 * CASES, 4 widths x 2 themes = 8 tests:
 *   981x800 and 1440x900 (desktop), dark and light
 *     D1  the question appears on a first visit (it is found within 45 s);
 *     D2  the Ask button's top and left in the frame the question first appears equal those in the frame before it (+-1 px): it did not move;
 *     D3  the question is UNDER the button: its top is at or below the button's bottom (-1 px);
 *     D4  the button's box with the question showing equals its box before the question (+-1 px) after the page settles;
 *     D5  after choosing Allow (dark) or Not now (light) the question is gone from the page and the button is at its old place (+-1 px).
 *   768x1024 and 390x844 (tablet, phone), dark and light
 *     P1  the question appears and is visible; P2 it does not overlap the Ask button (when that button is on this screen); P3 after the answer it is gone.
 *       The above/below side is PRINTED, not asserted: the PR says only "where it was before".
 * Prints one line per case: `[SOUND3565] <w>x<h> <theme>: {...}`.
 *
 * PLANTED DEFECT (what turns what red). The change is the one rule in app/globals.css, `.arena-ws-rail > [data-pane="ai-read"][data-seq="1"] ... { order: 1000 }`.
 *   Put `order: 90` back (the value on dev): at 981 and 1440 D2 goes red (shift of about 98 px), D3 goes red (the question is above the button) and D4 goes red;
 *   at 768 and 390 nothing changes, so P1-P3 stay green on dev AND on the PR head (that is the "unchanged" half of the PR text, a control not a defect catcher).
 * RUN (the lead dispatches it; red on dev, green on the head, desktop project):
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-sound-question-3565 -f project=desktop */
import { test, expect, type Page } from '@playwright/test';

test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

const VPS: Array<{ w: number; h: number; desktop: boolean }> = [
  { w: 981, h: 800, desktop: true }, { w: 1440, h: 900, desktop: true },
  { w: 768, h: 1024, desktop: false }, { w: 390, h: 844, desktop: false },
];
const THEMES = ['dark', 'light'] as const;
const say = (s: string) => console.log(s);

type Box = [left: number, top: number, bottom: number, right: number];
type Frame = { t: number; a: Box | null; p: Box | null };

/** Installed before any page script: one sample per frame of the Ask button and of the question, in PAGE coordinates (scroll added). */
const SAMPLER = () => {
  const w = window as unknown as { __snd: Array<{ t: number; a: number[] | null; p: number[] | null }> };
  w.__snd = [];
  const box = (e: Element | null | undefined): number[] | null => {
    if (!e) return null; const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null;
    return [r.left + window.scrollX, r.top + window.scrollY, r.bottom + window.scrollY, r.right + window.scrollX];
  };
  const loop = () => {
    const txt = Array.from(document.querySelectorAll('.arena-btn-txt')).find((e) => /ask liquidityai/i.test(e.textContent ?? ''));
    const btn = txt ? txt.closest('button') : null;
    const q = document.querySelector('[data-testid="arena-sound-prompt"]');
    w.__snd.push({ t: performance.now(), a: box(btn), p: box(q) });
    if (w.__snd.length < 6000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

const frames = (page: Page) => page.evaluate(() => (window as unknown as { __snd: Frame[] }).__snd);
const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;

for (const vp of VPS) {
  for (const theme of THEMES) {
    test(`${vp.w}x${vp.h} ${theme}: first-visit sound question ${vp.desktop ? 'comes after the Ask button, which does not move' : 'is shown and clear of the Ask button'}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, colorScheme: theme, ...(vp.w <= 430 ? { hasTouch: true, isMobile: true } : {}) });
      await ctx.addInitScript((th) => {
        try { localStorage.setItem('theme', th); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ }
      }, theme);
      await ctx.addInitScript(SAMPLER);
      const page = await ctx.newPage();
      try {
        await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
        const q = page.locator('[data-testid="arena-sound-prompt"]');
        await expect(q, 'D1/P1: the sound question never appeared on a first visit (empty storage, signed out)').toBeVisible({ timeout: 45_000 });
        await page.waitForTimeout(2500); // let the page settle with the question showing

        const fr = await frames(page);
        const appear = fr.findIndex((f) => f.p !== null);
        expect(appear, 'the sampler never saw the question').toBeGreaterThanOrEqual(0);
        const beforeIdx = (() => { for (let i = appear - 1; i >= 0; i--) if (fr[i].a) return i; return -1; })();
        const askBefore = beforeIdx >= 0 ? fr[beforeIdx].a : null;
        const askAtAppear = fr[appear].a;
        const last = fr[fr.length - 1];
        const askShowing = last.a; const qBox = last.p;
        const shiftAtAppear = askBefore && askAtAppear ? { dTop: Math.round((askAtAppear[1] - askBefore[1]) * 10) / 10, dLeft: Math.round((askAtAppear[0] - askBefore[0]) * 10) / 10 } : null;
        const settledShift = askBefore && askShowing ? { dTop: Math.round((askShowing[1] - askBefore[1]) * 10) / 10, dLeft: Math.round((askShowing[0] - askBefore[0]) * 10) / 10 } : null;
        const overlap = !!(askShowing && qBox && askShowing[0] < qBox[3] - 0.5 && qBox[0] < askShowing[3] - 0.5 && askShowing[1] < qBox[2] - 0.5 && qBox[1] < askShowing[2] - 0.5);
        const questionBelow = askShowing && qBox ? qBox[1] >= askShowing[2] - 1 : null;
        const questionAbove = askShowing && qBox ? qBox[2] <= askShowing[1] + 1 : null;

        // choose: Allow in dark, Not now in light ("after choosing yes or no")
        const choice = theme === 'dark' ? 'arena-sound-allow' : 'arena-sound-notnow';
        await page.locator(`[data-testid="${choice}"]`).click();
        await expect(q, `D5/P3: the question is still on the page after choosing (${choice})`).toHaveCount(0, { timeout: 15_000 });
        await page.waitForTimeout(1500);
        const after = (await frames(page)).slice(-1)[0];
        const afterShift = askBefore && after.a ? { dTop: Math.round((after.a[1] - askBefore[1]) * 10) / 10, dLeft: Math.round((after.a[0] - askBefore[0]) * 10) / 10 } : null;

        say(`[SOUND3565] ${vp.w}x${vp.h} ${theme}: ${JSON.stringify({
          askBefore, askAtAppear, askShowing, question: qBox, shiftAtAppear, settledShift, afterAnswerShift: afterShift,
          questionBelowButton: questionBelow, questionAboveButton: questionAbove, overlap, choice, buttonOnThisScreen: !!askShowing,
        })}`);

        if (vp.desktop) {
          expect(askBefore, 'D2: no frame with the Ask button was recorded before the question appeared, so "did not move" cannot be measured').not.toBeNull();
          expect(askAtAppear, 'D2: the Ask button was not on screen in the frame the question appeared').not.toBeNull();
          expect(shiftAtAppear!.dTop, `D2: the Ask button moved down/up by ${shiftAtAppear!.dTop}px in the frame the question appeared (the old behaviour is about +98)`).toBeLessThanOrEqual(1);
          expect(shiftAtAppear!.dTop).toBeGreaterThanOrEqual(-1);
          expect(Math.abs(shiftAtAppear!.dLeft), 'D2: the Ask button moved sideways').toBeLessThanOrEqual(1);
          expect(askShowing, 'D3: the Ask button is not on screen with the question showing').not.toBeNull();
          expect(questionBelow, `D3: the question is not under the Ask button (question ${JSON.stringify(qBox)}, button ${JSON.stringify(askShowing)})`).toBe(true);
          expect(near(settledShift!.dTop, 0) && near(settledShift!.dLeft, 0), `D4: with the question showing the Ask button is ${JSON.stringify(settledShift)} from where it was before`).toBe(true);
          expect(afterShift, 'D5: no Ask button after the answer').not.toBeNull();
          expect(near(afterShift!.dTop, 0) && near(afterShift!.dLeft, 0), `D5: after the answer the Ask button is ${JSON.stringify(afterShift)} from where it was before the question`).toBe(true);
        } else {
          expect(qBox, 'P1: the question has no box on this screen').not.toBeNull();
          expect(overlap, `P2: the question overlaps the Ask button (question ${JSON.stringify(qBox)}, button ${JSON.stringify(askShowing)})`).toBe(false);
        }
      } finally { await ctx.close().catch(() => {}); }
    });
  }
}
