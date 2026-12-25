/* THE ARENA'S LEFT COLUMN DOES NOT MOVE WHILE THE SETTINGS LOAD (owner: "does not move while settings load"). Desktop, 981 x 900, 1280 x 800, 1440 x 900, dark, signed out, a fresh visitor. Dispatch-only (E2E_BASE_URL or QA_SWEEP).
 * Written before the fix: RED on dev (the second block of the strategy panel, `.strat-sect` #2 of `.strat-panel`, at x = 32, moves +30.2 px at 981 and +48.4 px at 1440 in the frame the first-visit sound question arrives; same on dev and on #3565's head), green when it is fixed.
 * Helper 2's measuring (origin/test/zz-h2-3565p, arena-sound-question-3565.spec.ts REST R1) is reused: a requestAnimationFrame sampler installed before any page script records, in every frame, the top of every visible `.strat-sect` (page coordinates) and whether the question
 * (`[data-testid="arena-sound-prompt"]`) is on the page. That spec asks "does anything move when the question arrives"; this one asks the owner's own sentence: from the first frame the whole panel is there until the page has settled, does any block move.
 *
 *   A  FIRST VISIT (the question arrives about a second after the page, when the settings are ready): every `.strat-sect` top, from the first frame in which all of them are drawn to 4 s after the question appeared, stays within 1 px of where it was in that first frame.
 *   B  THE QUESTION ANSWERED BEFORE THE PAGE LOADS (lhq_settings_v1 carries arena_sound: false, so the question never comes): the same measure, so the panel's OWN content arriving is told apart from the question's row.
 *   THE CAUSE IS PRINTED, whichever way it goes: for A the frame in which the first move happens against the frame the question appears in (`movedInTheFrameOfTheQuestion`, `movedBeforeTheQuestion`); for B whether anything moves without a question.
 *   A red A with a green B says: the mover is the question's row (the column's rows are distributed again when it arrives), not the panel's own content. A red B says: the panel's own content moves as the settings arrive, with no question at all.
 * Prints `[LEFTCOL] <w>x<h> <case>: {...}` with the tops at the first frame, the largest move, the frame it happened in and the question's frame. */
import { test, expect, type Page } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL (a deployed site) or QA_SWEEP (a runner build)');
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

const SIZES: Array<[number, number]> = [[981, 900], [1280, 800], [1440, 900]];
type Frame = { t: number; tops: number[]; xs: number[]; q: boolean; kids: string[][] };
const SAMPLER = () => {
  const w = window as unknown as { __lc: Frame[] };
  w.__lc = [];
  const loop = () => {
    const els = Array.from(document.querySelectorAll('.strat-sect')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    /* what is INSIDE each block, so the one that grows can be named: every child and grandchild with its height */
    const kids = els.map((e) => Array.from(e.querySelectorAll(':scope > *, :scope > * > *')).filter((k) => { const r = k.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).slice(0, 40).map((k) => `${k.tagName.toLowerCase()}.${String((k as HTMLElement).className ?? '').split(/\s+/).filter(Boolean).slice(0, 2).join('.')}${(k as HTMLElement).dataset?.testid ? `[${(k as HTMLElement).dataset.testid}]` : ''}:${Math.round(k.getBoundingClientRect().height * 10) / 10}`));
    w.__lc.push({ t: performance.now(), tops: els.map((e) => Math.round((e.getBoundingClientRect().top + window.scrollY) * 10) / 10), xs: els.map((e) => Math.round(e.getBoundingClientRect().left * 10) / 10), q: !!document.querySelector('[data-testid="arena-sound-prompt"]'), kids });
    if (w.__lc.length < 3000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};
const analyse = (frames: Frame[]) => {
  const final = frames[frames.length - 1].tops.length;
  const first = frames.findIndex((f) => f.tops.length === final && final > 0);
  const base = first >= 0 ? frames[first] : null;
  const iq = frames.findIndex((f) => f.q);
  let worst = 0; let worstAt = -1; let firstMoveAt = -1;
  if (base) for (let i = first; i < frames.length; i++) {
    const f = frames[i]; if (f.tops.length !== final) continue;
    const m = Math.max(...f.tops.map((x, k) => Math.abs(x - base.tops[k])));
    if (m > 1 && firstMoveAt < 0) firstMoveAt = i;
    if (m > worst) { worst = m; worstAt = i; }
  }
  const rounded = Math.round(worst * 10) / 10;
  return {
    final, first, baseTops: base?.tops ?? null, baseX: base?.xs ?? null, worst: rounded, worstAt, questionAt: iq, firstMoveAt,
    movedInTheFrameOfTheQuestion: iq >= 0 && firstMoveAt >= 0 && firstMoveAt >= iq && firstMoveAt <= iq + 2,
    movedBeforeTheQuestion: firstMoveAt >= 0 && (iq < 0 || firstMoveAt < iq),
    topsAtWorst: worstAt >= 0 ? frames[worstAt].tops : null, sections: final,
    /* THE ELEMENTS WHOSE HEIGHT CHANGED between the first full frame and the frame of the largest move, per block (name:height before -> after) */
    grew: worstAt >= 0 && base ? base.kids.map((bk, bi) => { const wk = frames[worstAt].kids[bi] ?? []; const pairs: string[] = []; const byName = (s: string) => s.slice(0, s.lastIndexOf(':')); const h = (s: string) => Number(s.slice(s.lastIndexOf(':') + 1)); for (const a of bk) { const b = wk.find((x) => byName(x) === byName(a)); if (b && Math.abs(h(b) - h(a)) > 0.5) pairs.push(`${byName(a)}:${h(a)}->${h(b)}`); } const gone = bk.filter((a) => !wk.some((x) => byName(x) === byName(a))).map((a) => `gone ${a}`); const added = wk.filter((b) => !bk.some((x) => byName(x) === byName(b))).map((b) => `new ${b}`); return { block: bi + 1, changed: pairs.slice(0, 12), gone: gone.slice(0, 8), added: added.slice(0, 8) }; }) : null,
  };
};
async function visit(browser: import('@playwright/test').Browser, w: number, h: number, answered: boolean) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
  await ctx.addInitScript((a) => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (a) localStorage.setItem('lhq_settings_v1', JSON.stringify({ arena_sound: false })); } catch { /* private */ } }, answered);
  await ctx.addInitScript(SAMPLER);
  const page = await ctx.newPage();
  await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 90_000 });
  return { ctx, page };
}
const read = (page: Page) => page.evaluate(() => (window as unknown as { __lc: Frame[] }).__lc);

for (const [w, h] of SIZES) {
  test(`LEFTCOL A ${w}x${h}: first visit: no block of the strategy panel moves from the first full frame to 4 s after the question arrives`, async ({ browser }) => {
    test.setTimeout(150_000);
    const { ctx, page } = await visit(browser, w, h, false);
    try {
      await expect(page.locator('[data-testid="arena-sound-prompt"]'), 'the sound question never appeared on a first visit (empty storage, signed out): nothing to measure').toBeVisible({ timeout: 45_000 });
      await page.waitForTimeout(4000);
      const frames = await read(page); const a = analyse(frames);
      console.log(`[LEFTCOL] ${w}x${h} A first visit: ${JSON.stringify(a)}`);
      expect(a.first, 'the strategy panel was never drawn in full, so there is nothing to compare').toBeGreaterThanOrEqual(0);
      expect(a.sections, 'fewer than two strategy blocks: the second block (x 32) cannot be measured').toBeGreaterThanOrEqual(2);
      expect(a.worst, `a strategy-panel block moved ${a.worst} px after the panel was first drawn in full (frame ${a.worstAt}, the question appeared in frame ${a.questionAt}; the first move was in frame ${a.firstMoveAt}); ${a.movedInTheFrameOfTheQuestion ? 'IT MOVED IN THE FRAME OF THE QUESTION: the question\'s row is the mover' : a.movedBeforeTheQuestion ? 'it moved BEFORE the question: the panel\'s own content is the mover' : 'see the numbers'}; tops ${JSON.stringify(a.baseTops)} -> ${JSON.stringify(a.topsAtWorst)}`).toBeLessThanOrEqual(1);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`LEFTCOL B ${w}x${h}: the question answered before the page loads (it never comes): no block of the strategy panel moves from the first full frame to 6 s after`, async ({ browser }) => {
    test.setTimeout(150_000);
    const { ctx, page } = await visit(browser, w, h, true);
    try {
      await page.waitForTimeout(9000);
      const questionShown = await page.locator('[data-testid="arena-sound-prompt"]').count();
      const frames = await read(page); const a = analyse(frames);
      console.log(`[LEFTCOL] ${w}x${h} B no question: ${JSON.stringify({ ...a, questionOnPage: questionShown })}`);
      expect(questionShown, 'the question is on the page although arena_sound was answered in storage: this case then measures the same thing as A').toBe(0);
      expect(a.first, 'the strategy panel was never drawn in full').toBeGreaterThanOrEqual(0);
      expect(a.worst, `with NO question a strategy-panel block moved ${a.worst} px after the panel was first drawn in full (frame ${a.worstAt}): the panel's own content is moving as the settings arrive; tops ${JSON.stringify(a.baseTops)} -> ${JSON.stringify(a.topsAtWorst)}`).toBeLessThanOrEqual(1);
    } finally { await ctx.close().catch(() => {}); }
  });
}
