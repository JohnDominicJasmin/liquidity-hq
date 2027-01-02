/* Visual sign-off evidence for the combined group-1..4 release, captured on a GitHub runner against
 * the deployed qa site (never the owner's laptop). PM reviews the PNGs.
 *
 *   gh workflow run ci.yml --ref <branch> -f e2e=true -f spec=qa/e2e/signoff-shots.spec.ts \
 *     -f base_url=https://liquidity-hq-qa.onrender.com -f screenshots=true -f project=desktop
 *
 * PUBLIC ARTIFACT RULES: it is signed in as fixtures A (Pro) and B (Free), so the account email is
 * BLURRED (a stylesheet in _auth.ts) AND masked on every shot, and only /arena is shot - never an
 * account or settings page. Draw Structure is served a stubbed proposal so no AI call is billed.
 *
 * WHAT IT CANNOT PROVE: layout correctness. It produces images; PM judges them. Where a state cannot
 * be forced deterministically (the landing "N of 3 signals" partial), the spec logs what the Setup
 * row actually said instead of claiming the state. */
import { installSyntheticSocket } from './_fixtures';
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { fulfillDrawAnswer, DRAW_NAMES } from './_drawStructureAnswer';

const DIR = 'qa/.shots';
const themes = ['dark', 'light'] as const;
const mask = (p: Page) => [p.locator('.tnav-drop-email'), p.locator('text=/@/')];
const shot = async (p: Page, name: string) => {
  mkdirSync(DIR, { recursive: true });
  await p.screenshot({ path: `${DIR}/${name}.png`, mask: mask(p), maskColor: '#000000' });
};
const tf = async (p: Page, label: string) => {
  const b = p.getByRole('button', { name: new RegExp(`^${label}$`) }).first();
  if (await b.count()) { await b.click({ timeout: 10_000 }).catch(() => {}); await p.waitForTimeout(6_000); return true; }
  /* AT 390 THE TIMEFRAME BUTTONS CAN BE OFF-SCREEN OR OUTSIDE A CLIPPED TOOLBAR (run 43258462022: Draw Structure was
     absent because the 1h click never landed and the default timeframe does not offer it). A DOM click needs no
     visibility, so fall back to it on the chart's own timeframe button. */
  const dom = p.locator('.klc-tf-btn', { hasText: new RegExp(`^${label}$`) }).first();
  if (await dom.count()) { await dom.click({ timeout: 10_000 }); await p.waitForTimeout(6_000); return true; }
  return false;
};

test.describe('sign-off shots', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.describe.configure({ timeout: 180_000 });

  /* Landing hero: signed out, 4 widths x 2 themes. Logs the Setup row text so the partial state is
     reported, not assumed. */
  for (const theme of themes) {
    for (const width of [390, 768, 1024, 1280]) {
      test(`landing hero ${width}px ${theme}`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 } });
        await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
        const p = await ctx.newPage();
        await p.goto('/', { waitUntil: 'domcontentloaded' });
        await p.locator('.lp-hero-h1').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
        await p.waitForTimeout(4_000);
        const setup = await p.evaluate(() => {
          const t = document.body.innerText.replace(/\s+/g, ' ');
          const m = t.match(/Setup[^A-Za-z]{0,6}[0-9]+[^.]{0,40}/i);
          return { setup: m ? m[0] : 'no Setup row text found', nOf3: /\d of 3 signals/i.test(t) };
        });
        console.log(`[landing ${width} ${theme}] ${JSON.stringify(setup)}`);
        await shot(p, `landing-${width}-${theme}`);
        await ctx.close();
      });
    }
  }

  /* Arena Strategy panel, Free (B) and Pro (A), both themes. */
  for (const who of ['a', 'b'] as const) {
    for (const theme of themes) {
      test(`arena strategy panel ${who === 'a' ? 'Pro' : 'Free'} ${theme}`, async ({ browser }) => {
        const ctx = await signedInContext(browser, who, { viewport: { width: 1280, height: 1000 }, theme });
        const p = await ctx.newPage();
        await installPaidAiFence(p);
        await gotoSignedIn(p, '/arena');
        await p.locator('.strat-panel').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
        await p.waitForTimeout(4_000);
        await shot(p, `strategy-${who === 'a' ? 'pro' : 'free'}-${theme}`);
        await ctx.close();
      });
    }
  }

  /* Weekly and monthly chart (Pro), with whatever note the page shows above 1d. */
  /* The timeframe buttons are labelled '1w' and '1M' (KLineProChart TFS). Matched case-SENSITIVELY and
     exactly: '1W' found nothing, and a case-insensitive '1M' would also match '1m' (one minute). */
  for (const label of ['1w', '1M']) {
    test(`arena chart ${label}`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' });
      const p = await ctx.newPage();
      await installPaidAiFence(p);
      await gotoSignedIn(p, '/arena');
      await p.waitForTimeout(6_000);
      const clicked = await tf(p, label);
      console.log(`[chart ${label}] timeframe button found and clicked: ${clicked}`);
      expect(clicked, `the ${label} timeframe button was not found, so nothing below was measured`).toBe(true);
      /* The ceiling note and the disabled run buttons (PM, 2026-11-12). Signals, the AI read and Draw
         Structure cover up to 1D; above it the chart is context only. Three claims: the note is
         visible, it says so, and Quick and Deep cannot be run (title "Covers up to the 1D chart ...",
         arena/page.tsx:218). */
      /* 2 Jan 2027 (row 368, PM): the ribbon RUNS on 1W and 1M, so the ceiling note is gone on purpose. What stands: no note, the ribbon's cell of the top row has a reading or its honest "not enough candles" words (never empty, never loading for ever), and Quick and Deep stay disabled (they cover up to 1D). */
      const note = p.getByTestId('signal-above-ceiling');
      await expect(note, `the above-1D note is on ${label}: it is gone on purpose since row 368`).toHaveCount(0);
      const ribbonCell = p.locator('[data-arena-part="verdict-row"] [data-verdict="ema"] .arena-verdict-text').first();
      await expect.poll(async () => ((await ribbonCell.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(), { timeout: 30_000, intervals: [1_000], message: `the ribbon's cell of the top row on ${label} stays empty or on loading` }).not.toMatch(/^\s*$|^\s*(loading|…|\.\.\.)/i);
      const ribbonText = ((await ribbonCell.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(); console.log(`[chart ${label}] the ribbon's cell says ${JSON.stringify(ribbonText)}`);
      expect(ribbonText, `the ribbon's cell on ${label} still says loading`).not.toMatch(/^(loading|…|\.\.\.)/i);
      await expect(p.locator('button.arena-quick-btn').first(), `Quick must be disabled on ${label}`).toBeDisabled();
      await expect(p.getByRole('button', { name: /Deep Research/i }).first(), `Deep must be disabled on ${label}`).toBeDisabled();
      await shot(p, `chart-${label.toLowerCase()}`);
      await ctx.close();
    });
  }

  /* Draw Structure labels, both themes, with a STUBBED proposal (nothing billed). */
  for (const theme of themes) for (const width of [1280, 390]) {
    test(`draw structure labels ${width}px ${theme}`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width === 390 ? 844 : 1000 }, theme });
      const p = await ctx.newPage();
      await installPaidAiFence(p); await installSyntheticSocket(p); /* a live synthetic feed: with the runner's blocked sockets the feed-status chip appears after a few seconds and shifts the page 35 px, which slides the coin bar under a resting pointer and its hover flyout covers the chart toolbar (tracker #3454 line 4) */
      let intercepted = 0;
      await p.route('**/api/draw-structure', async (route) => {
        intercepted += 1;
        /* row 359: the answer is { shapes, tooFew, coin, tf }, built from the candles the chart sent (qa/e2e/_drawStructureAnswer.ts) */
        await fulfillDrawAnswer(route);
      });
      await gotoSignedIn(p, '/arena');
      await p.waitForTimeout(6_000);
      await tf(p, '1h');
      /* #3502: up to 640 px the toolbar's own tool buttons are not drawn; the Layers list holds Draw Structure (4h and 1d), so open it first (a person does; #3570) */
      let btn = p.getByRole('button', { name: /Draw Structure/i }).first();
      if (width <= 640 && !(await btn.count())) { const more = p.locator('.klc-layers-btn').first(); if (await more.isVisible().catch(() => false)) { await more.click({ timeout: 8_000 }); await p.waitForTimeout(800); btn = p.getByRole('button', { name: /Draw Structure/i }).first(); console.log(`[draw structure ${width} ${theme}] Layers opened, Draw Structure count=${await btn.count()} menu=${JSON.stringify(await p.locator('.klc-more-menu, [role=menu]').allInnerTexts().catch(() => []))}`.slice(0, 400)); } }
      await btn.scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => {});
      console.log(`[draw structure ${width} ${theme}] button count=${await btn.count()} tfButtons=${await p.locator('.klc-tf-btn').count()} activeTf=${JSON.stringify(await p.locator('.klc-tf-btn.on').allInnerTexts())}`);
      if (await btn.count()) { await btn.click({ timeout: 10_000 }).catch(() => {}); await p.waitForTimeout(5_000); }
      console.log(`[draw structure ${width} ${theme}] stub intercepted ${intercepted} call(s)`);
      /* A proposal label must be on screen BEFORE the shot, otherwise the image proves nothing about
         #2165: "Could not read the chart" is a different state wearing the same screenshot. */
      /* AT 640 PX AND BELOW THE TOOLBAR'S OWN COPY OF THE ITEMS IS HIDDEN (#3502/#3570): the visible rows are in the Layers list (.klc-pmenu); .first() on the whole page found the hidden one (25 Dec, PM read the picture: "Trend line, 3 touches" was on screen). */
      const itemSel = width <= 640 ? '.klc-pmenu .klc-draw-item' : '.klc-draw-item';
      await expect(p.locator(itemSel, { hasText: new RegExp(Object.values(DRAW_NAMES).join('|'), 'i') }).first(),
        'no structure label rendered - the stub was rejected (see the response shape) or the call never fired').toBeVisible({ timeout: 15_000 });
      if (width <= 640) {
        /* the proposed lines (the stub answers two shapes: Double top and Bullish rectangle, row 359) and Clear can be REACHED in the list: scrolled to, each one lies inside the window */
        const rows = p.locator('.klc-pmenu .klc-draw-item'); const n = await rows.count();
        expect(n, 'the Layers list shows fewer than the proposed lines').toBeGreaterThanOrEqual(Object.keys(DRAW_NAMES).length);
        for (let i = 0; i < Object.keys(DRAW_NAMES).length; i++) { await rows.nth(i).scrollIntoViewIfNeeded({ timeout: 5_000 }); const b = await rows.nth(i).boundingBox(); expect(b && b.y >= 0 && b.y + b.height <= 844, `line ${i + 1} of the list cannot be reached on the phone (box ${JSON.stringify(b)})`).toBe(true); }
        const clear = p.locator('.klc-pmenu').getByRole('button', { name: /clear/i }).first(); await clear.scrollIntoViewIfNeeded({ timeout: 5_000 }); const cb = await clear.boundingBox();
        expect(cb && cb.y >= 0 && cb.y + cb.height <= 844, `Clear cannot be reached in the list (box ${JSON.stringify(cb)})`).toBe(true);
      }
      const sfx = width === 1280 ? '' : `-${width}`;
      await shot(p, `draw-structure${sfx}-${theme}`);
      /* THE REAL DISMISS (#2192): Escape closes the menu, the lines stay. The button shows the lines are
         still there (class "on" while proposals exist) and aria-expanded is false. */
      await p.keyboard.press('Escape');
      await expect(p.locator('.klc-draw-menu')).toBeHidden({ timeout: 5_000 });
      /* #3570: up to 640 px Draw Structure is a row in the Layers list and Escape closes that whole list (focus goes back to Layers), so the row is gone and has no "on" state to read */
      if (width > 640) {
        await expect(btn, 'the lines are gone after Escape: the button is no longer "on"').toHaveClass(/\bon\b/);
        await expect(btn).toHaveAttribute('aria-expanded', 'false');
      }
      await p.waitForTimeout(1_500);
      await shot(p, `draw-structure-closed${sfx}-${theme}`);
      await ctx.close();
    });
  }

  /* Strategy indicator chips (#2184: full names), Pro, 390/768/1280 x both themes. The shot is the panel
     itself so a clipped or wrapped name is visible; each chip's text and overflow is also logged. */
  for (const theme of themes) for (const width of [390, 768, 1280]) {
    test(`strategy chips ${width}px ${theme}`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: 1000 }, theme });
      const p = await ctx.newPage();
      await installPaidAiFence(p);
      await gotoSignedIn(p, '/arena'); await openStrategyPanel(p);
      const panel = p.locator('.strat-panel').first();
      await panel.waitFor({ state: 'visible', timeout: 30_000 });
      await p.waitForTimeout(4_000);
      const m = await p.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        chips: Array.from(document.querySelectorAll('.strat-ind-chip')).map(c => {
          const n = c.querySelector('.strat-ind-name') as HTMLElement | null;
          return { name: (n?.textContent ?? '').trim(), clipped: !!n && n.scrollWidth > n.clientWidth + 1 };
        }),
      }));
      console.log(`[chips ${width} ${theme}] scrollWidth=${m.sw} ` + m.chips.map(c => `${c.name}${c.clipped ? '(CLIPPED)' : ''}`).join(' | '));
      expect(m.chips.length, 'no indicator chips rendered').toBeGreaterThan(0);
      await panel.scrollIntoViewIfNeeded();
      mkdirSync(DIR, { recursive: true });
      await panel.screenshot({ path: `${DIR}/chips-${width}-${theme}.png`, mask: mask(p), maskColor: '#000000' });
      await ctx.close();
    });
  }

  /* FAB gutter (#2190): the Ask AI button against the Chart Layers rows at 390 and 768, both themes. Logs every
     element inside the Strategy panel whose box intersects the FAB's box, so the 72px gutter is MEASURED, not
     eyeballed, and shoots the viewport with Chart Layers in view. */
  for (const theme of themes) for (const width of [390, 768]) {
    test(`fab gutter ${width}px ${theme}`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: 900 }, theme });
      const p = await ctx.newPage();
      await installPaidAiFence(p);
      await gotoSignedIn(p, '/arena'); await openStrategyPanel(p);
      await p.locator('.strat-panel').first().waitFor({ state: 'visible', timeout: 30_000 });
      await p.waitForTimeout(4_000);
      const heading = p.getByText(/chart layers/i).first();
      await heading.scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => {});
      await p.waitForTimeout(1_000);
      const m = await p.evaluate(() => {
        const fab = Array.from(document.querySelectorAll('button')).find(b => /ask ai/i.test(b.textContent ?? ''));
        const fr = fab?.getBoundingClientRect();
        if (!fab || !fr) return { fab: null, hits: [] as string[] };
        const hits: string[] = [];
        document.querySelectorAll('.strat-panel *').forEach(el => {
          if (el.children.length > 0 && !(el as HTMLElement).innerText) return;
          const t = (el.textContent ?? '').trim();
          if (!t || el.children.length > 0) return;
          const r = el.getBoundingClientRect();
          if (r.width && r.height && r.left < fr.right && r.right > fr.left && r.top < fr.bottom && r.bottom > fr.top) hits.push(t.slice(0, 30));
        });
        return { fab: { l: Math.round(fr.left), t: Math.round(fr.top), w: Math.round(fr.width), h: Math.round(fr.height) }, hits };
      });
      console.log(`[fab ${width} ${theme}] fab=${JSON.stringify(m.fab)} overlappingText=${JSON.stringify(m.hits)}`);
      await shot(p, `fab-gutter-${width}-${theme}`);
      await ctx.close();
    });
  }
});
