/* THE KEYBOARD AND SCREEN-READER CHECK OF THE TWO PHONE LISTS (PR #3570, PM 2026-12-25): the "More timeframes" list under the arrow and the "Show on the chart" (Layers) list of the Arena's phone chart toolbar.
 * Phone only (touch, a phone window), dark, 390 x 844 and 360 x 800; signed out ("out") and as the Pro fixture A ("pro", skipped when the fixture credentials are not set). Dispatch-only (E2E_BASE_URL set, or QA_SWEEP).
 * It writes nothing: it presses keys on the page's own buttons and switches, and the one switch it flips (Market structure, client state only) it flips back.
 *
 * THE EXPECTATIONS ARE THE KEYBOARD BEHAVIOUR PM STATED, NOT WHAT THE CODE HAPPENS TO DO:
 *   K1  Tab reaches the timeframe arrow, then Layers, then Fullscreen, in that order (the next Tab stop each time), left to right on the screen, every Tab stop of the toolbar visible, each with a name (the focus indicator is printed)
 *   K2  the timeframe list: Enter on the arrow opens it; focus moves into it (its first row); Tab walks its four rows in DOM order and top to bottom; Escape closes it and focus returns to the arrow
 *   K3  the Layers list: Enter on Layers opens it; focus moves into it; Tab walks every enabled row in DOM order and top to bottom; Escape closes it and focus returns to the Layers button
 *   SR  what a screen reader is given (read from the accessibility tree with locator.ariaSnapshot(), and from the attributes):
 *       the arrow and Layers buttons carry aria-expanded "false" at rest, "true" while their list is open, "false" again after Escape (and the tree says [expanded] only while open);
 *       each list is a named dialog; every row has a name; each Layers row is a switch (role=switch with aria-checked) with a non-empty, unique name whose on/off state in the tree equals aria-checked; a switch flipped
 *       with the Space key flips its state in the tree and keeps the focus on it.
 * Every check PRINTS `[KB3570] <mode> <w>x<h> dark <case>: OK|BROKEN|INFO <what it saw>` before it is judged, and the accessibility trees are printed as `[KB3570-AT]`; a test fails when any check of it is BROKEN.
 * THE FOCUS INDICATOR (an outline or a ring) IS PRINTED, NOT JUDGED: a border or fill change would pass for one in the eye and not here.
 * WHAT THIS CANNOT PROVE: what a real screen reader (VoiceOver, TalkBack, NVDA) says. It reads the browser's accessibility tree, which is what those programs read, but not their speech, their rotor or their gestures; and a real phone's
 * on-screen keyboard is not the keyboard of a desktop browser in a phone window.
 * To run: gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-phone-lists-keyboard-3570 -f base_url=<the deployed site> -f project=desktop */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL (a deployed site) or QA_SWEEP (a runner build)');
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own phone windows'); });

const TAG = '[KB3570]';
const VPS: Array<[number, number]> = [[390, 844], [360, 800]];
const MODES = ['out', 'pro', 'free'] as const;
type Mode = (typeof MODES)[number];
const ARENA = '/arena?coin=btc&tf=15m';
/* the four timeframes behind the arrow, in the order the approved picture lists them */
const EXTRA_TFS = ['30m', '2h', '1w', '1M'];
const MAX_TABS = 150;

type Say = (c: string, ok: boolean, detail?: unknown) => void;
function checks(label: string): { say: Say; info: (c: string, detail: unknown) => void; bad: string[] } {
  const bad: string[] = [];
  const show = (d: unknown) => (typeof d === 'string' ? d : JSON.stringify(d));
  return {
    bad,
    say: (c, ok, detail = '') => { console.log(`${TAG} ${label} ${c}: ${ok ? 'OK' : 'BROKEN'} ${show(detail)}`); if (!ok) bad.push(`${c} ${show(detail)}`.slice(0, 400)); },
    info: (c, detail) => { console.log(`${TAG} ${label} ${c}: INFO ${show(detail)}`); },
  };
}

/** a phone window in dark; signed out (a plain context) or as the Pro fixture A (the same helper the other signed-in phone specs use) */
async function openPhone(browser: Browser, mode: Mode, w: number, h: number): Promise<{ ctx: BrowserContext; page: Page }> {
  const init = () => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } };
  if (mode === 'out') {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, colorScheme: 'dark' });
    await ctx.addInitScript(init);
    return { ctx, page: await ctx.newPage() };
  }
  const ctx = await signedInContext(browser, mode === 'free' ? 'b' : 'a', { viewport: { width: w, height: h }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await installPaidAiFence(page);
  await installSyntheticSocket(page);
  return { ctx, page };
}

const bar = (page: Page) => page.locator('[data-arena-part="chart-controls"]').first();
const menuOf = (page: Page) => bar(page).locator('.klc-pmenu');
const arrowBtn = (page: Page) => bar(page).locator('.klc-more-btn').first();
const layersBtn = (page: Page) => bar(page).locator('.klc-layers-btn').first();
const fsBtn = (page: Page) => bar(page).locator('.klc-fullscreen-btn').first();

async function toArena(page: Page, mode: Mode) {
  /* a Free account has S/R and Liquidation locked on a coin outside BTC, ETH and SOL (lib/signalCoinGate.ts FREE_SIGNAL_COINS): XRP, so the locked rows exist and their names can be judged */
  const url = mode === 'free' ? '/arena?coin=xrp&tf=15m' : ARENA;
  if (mode === 'out') await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  else await gotoSignedIn(page, url);
  await expect(bar(page), 'the chart toolbar is not on the page').toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(5000);
}

/** one Tab stop, as the page sees it right after the key */
type Stop = {
  tag: string; role: string | null; cls: string; name: string; expanded: string | null; checked: string | null; pressed: string | null; disabled: boolean;
  inToolbar: boolean; inMenu: boolean; menuKind: string; row: number; yInMenu: number | null; tfText: string;
  l: number; t: number; r: number; w: number; h: number; shown: boolean; outline: string; shadow: string;
};
const stopOf = (page: Page): Promise<Stop> => page.evaluate((): Stop => {
  const e = document.activeElement as HTMLElement | null;
  const blank: Stop = { tag: 'none', role: null, cls: '', name: '', expanded: null, checked: null, pressed: null, disabled: false, inToolbar: false, inMenu: false, menuKind: '', row: -1, yInMenu: null, tfText: '', l: 0, t: 0, r: 0, w: 0, h: 0, shown: false, outline: '', shadow: '' };
  if (!e || e === document.body || e === document.documentElement) return { ...blank, tag: e ? e.tagName.toLowerCase() : 'none' };
  const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
  const menu = e.closest('.klc-pmenu') as HTMLElement | null; const mr = menu ? menu.getBoundingClientRect() : null;
  const rows = menu ? Array.from(menu.querySelectorAll<HTMLElement>('button:not([disabled])')) : [];
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    tag: e.tagName.toLowerCase(), role: e.getAttribute('role'), cls: (e.getAttribute('class') ?? '').slice(0, 90),
    name: (e.getAttribute('aria-label') || e.innerText || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48),
    expanded: e.getAttribute('aria-expanded'), checked: e.getAttribute('aria-checked'), pressed: e.getAttribute('aria-pressed'), disabled: (e as HTMLButtonElement).disabled === true,
    inToolbar: !!e.closest('[data-arena-part="chart-controls"]'), inMenu: !!menu,
    menuKind: menu ? (menu.classList.contains('klc-pmenu-tf') ? 'tf' : menu.classList.contains('klc-pmenu-layers') ? 'layers' : 'other') : '',
    row: menu ? rows.indexOf(e) : -1, yInMenu: menu && mr ? round(r.top - mr.top + menu.scrollTop) : null,
    tfText: (e.querySelector('b')?.textContent ?? '').trim(),
    l: round(r.left), t: round(r.top), r: round(r.right), w: round(r.width), h: round(r.height),
    shown: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight,
    outline: `${cs.outlineStyle} ${cs.outlineWidth}`, shadow: cs.boxShadow,
  };
});
const brief = (s: Stop | null) => (s ? { tag: s.tag, cls: s.cls.slice(0, 44), name: s.name, expanded: s.expanded, checked: s.checked, inMenu: s.inMenu, row: s.row, shown: s.shown, l: s.l, t: s.t } : null);
const isArrow = (s: Stop) => s.cls.includes('klc-more-btn');
const isLayers = (s: Stop) => s.cls.includes('klc-layers-btn');
const isFs = (s: Stop) => s.cls.includes('klc-fullscreen-btn');

/** poll a condition (a check must not be judged on a frame that has not rendered yet) */
async function until(fn: () => Promise<boolean>, ms = 3000, step = 100): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) { try { if (await fn()) return true; } catch { /* the page is between two frames */ } if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, step)); }
}

/** from the top of the page with nothing focused: Tab until `want`, recording every stop */
async function tabTo(page: Page, want: (s: Stop) => boolean, max = MAX_TABS): Promise<{ hit: Stop | null; stops: Stop[] }> {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur?.(); window.scrollTo(0, 0); });
  const stops: Stop[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const s = await stopOf(page); stops.push(s);
    if (want(s)) return { hit: s, stops };
  }
  return { hit: null, stops };
}

/* ── the accessibility tree, as Playwright prints it (YAML): `- button "More timeframes" [expanded]`, `- switch "Market structure" [checked]`, `- dialog "Show on the chart":` ── */
const treeOf = async (l: Locator) => (await l.ariaSnapshot().catch((e: unknown) => `(no snapshot: ${String(e).slice(0, 120)})`));
const attrsOf = (rest: string) => ({ expanded: /\[expanded(=true)?\]/.test(rest), checked: /\[checked(=true)?\]/.test(rest), pressed: /\[pressed(=true)?\]/.test(rest), disabled: /\[disabled(=true)?\]/.test(rest) });
const unq = (s: string | undefined) => (s ?? '').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
function nodesOf(yaml: string, role: string): Array<{ name: string; expanded: boolean; checked: boolean; pressed: boolean; disabled: boolean }> {
  const re = new RegExp(`^\\s*-\\s+${role}(?:\\s+"((?:[^"\\\\]|\\\\.)*)")?\\s*(.*)$`);
  return yaml.split('\n').map((l) => re.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ name: unq(m[1]), ...attrsOf(m[2] ?? '') }));
}
const printTree = (label: string, what: string, yaml: string) => console.log(`${TAG}-AT ${label} ${what}:\n${yaml.length > 3500 ? `${yaml.slice(0, 3500)}\n... (${yaml.length} characters)` : yaml}`);

/** the accessible name of a button as the tree has it (by the aria-label the button carries), and whether the tree says it is expanded */
async function buttonInTree(page: Page, btn: Locator): Promise<{ name: string; inTree: boolean; expanded: boolean; yaml: string }> {
  const name = ((await btn.getAttribute('aria-label')) ?? '').trim();
  const yaml = await treeOf(bar(page));
  const node = nodesOf(yaml, 'button').find((n) => n.name === name);
  return { name, inTree: !!node, expanded: !!node?.expanded, yaml };
}

/** Enter on the focused opener; resolves with what happened, never throws */
async function enterOpens(page: Page, opener: Locator, kind: 'tf' | 'layers') {
  await page.keyboard.press('Enter');
  const expanded = await until(async () => (await opener.getAttribute('aria-expanded')) === 'true');
  const shown = await until(async () => (await bar(page).locator(`.klc-pmenu.klc-pmenu-${kind}`).count()) === 1);
  const inside = await until(async () => (await stopOf(page)).inMenu);
  return { expanded, shown, inside, stop: await stopOf(page) };
}

/* ═════════════ K1: Tab order of the toolbar ═════════════ */
for (const mode of MODES) for (const [w, h] of VPS) {
  const vp = `${w}x${h}`;
  test(`KB3570 ${mode} ${vp} dark: K1 Tab reaches the arrow, then Layers, then Fullscreen`, async ({ browser }) => {
    test.skip(mode !== 'out' && !AUTH_READY, AUTH_SKIP_REASON);
    test.setTimeout(300_000);
    const { say, info, bad } = checks(`${mode} ${vp} dark`);
    const { ctx, page } = await openPhone(browser, mode, w, h);
    try {
      await toArena(page, mode);
      const first = await tabTo(page, isArrow);
      say('K1 Tab reaches the timeframe arrow', !!first.hit, { tabs: first.stops.length, stopsBefore: first.stops.slice(-9).map(brief) });
      expect(first.hit, 'Tab never reached the timeframe arrow').not.toBeNull();
      const arrow = first.hit as Stop;
      await page.keyboard.press('Tab'); const layers = await stopOf(page);
      say('K1 the next Tab stop after the arrow is Layers', isLayers(layers), { arrow: brief(arrow), next: brief(layers) });
      await page.keyboard.press('Tab'); const fs = await stopOf(page);
      say('K1 the next Tab stop after Layers is Fullscreen', isFs(fs), { layers: brief(layers), next: brief(fs) });
      say('K1 left to right on the screen: arrow, then Layers, then Fullscreen', arrow.l < layers.l && layers.l < fs.l, { arrowLeft: arrow.l, layersLeft: layers.l, fullscreenLeft: fs.l });
      say('K1 the three are visible, inside the window', [arrow, layers, fs].every((s) => s.shown && s.l >= 0 && s.r <= w + 0.5), { arrow: [arrow.l, arrow.r], layers: [layers.l, layers.r], fullscreen: [fs.l, fs.r], window: w });
      /* every Tab stop of the toolbar on the way is a button a person can see */
      const hidden = [...first.stops, layers, fs].filter((s) => s.inToolbar && !s.shown).map(brief);
      say('K1 no Tab stop of the toolbar is invisible', hidden.length === 0, { hidden });
      /* where the focus is drawn, PRINTED not judged: an outline or a shadow ring is the common way, but a border or fill change is one too and is not read here */
      for (const [k, s] of [['arrow', arrow], ['Layers', layers], ['Fullscreen', fs]] as const) {
        const ring = (!/^none/.test(s.outline) && !/^0px$/.test(s.outline.split(' ').slice(1).join(' '))) || (s.shadow !== '' && s.shadow !== 'none');
        info(`K1 ${k}: an outline or a shadow ring marks the focus`, { ring, outline: s.outline, boxShadow: s.shadow });
      }
      /* names: each button has one, and no two are the same */
      const names = [arrow.name, layers.name, fs.name];
      say('K1 the three buttons have names, all different', names.every((n) => n.length > 0) && new Set(names).size === 3, { names });
      /* Shift+Tab goes back the same way */
      await page.keyboard.press('Shift+Tab'); const back1 = await stopOf(page);
      await page.keyboard.press('Shift+Tab'); const back2 = await stopOf(page);
      say('K1 Shift+Tab from Fullscreen goes to Layers, then to the arrow', isLayers(back1) && isArrow(back2), { first: brief(back1), second: brief(back2) });
      /* the buttons as the accessibility tree has them, at rest */
      const rest = await treeOf(bar(page)); printTree(`${mode} ${vp} dark`, 'the toolbar at rest', rest);
      const buttons = nodesOf(rest, 'button');
      say('SR the arrow and Layers are buttons with a name in the tree, not expanded at rest', [arrow.name, layers.name].every((n) => buttons.some((b) => b.name === n && !b.expanded)), { buttons: buttons.map((b) => b.name) });
      say('SR aria-expanded is "false" at rest on the arrow and on Layers', (await arrowBtn(page).getAttribute('aria-expanded')) === 'false' && (await layersBtn(page).getAttribute('aria-expanded')) === 'false', { arrow: await arrowBtn(page).getAttribute('aria-expanded'), layers: await layersBtn(page).getAttribute('aria-expanded') });
      const popA = await arrowBtn(page).getAttribute('aria-haspopup'); const popL = await layersBtn(page).getAttribute('aria-haspopup');
      say('SR aria-haspopup on the two buttons says "dialog" (the popup is role=dialog; "true" or "menu" tells a screen reader a menu opens)', popA === 'dialog' && popL === 'dialog', { arrow: popA, layers: popL });
      expect(bad, `checks BROKEN (${mode} ${vp}):\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* ═════════════ K2: the timeframe list ═════════════ */
for (const mode of MODES) for (const [w, h] of VPS) {
  const vp = `${w}x${h}`;
  test(`KB3570 ${mode} ${vp} dark: K2 the timeframe list opens with Enter, Tab walks its rows, Escape closes it and gives the focus back to the arrow`, async ({ browser }) => {
    test.skip(mode !== 'out' && !AUTH_READY, AUTH_SKIP_REASON);
    test.setTimeout(300_000);
    const { say, info, bad } = checks(`${mode} ${vp} dark`);
    const { ctx, page } = await openPhone(browser, mode, w, h);
    try {
      await toArena(page, mode);
      const found = await tabTo(page, isArrow);
      say('K2 Tab reaches the timeframe arrow', !!found.hit, { tabs: found.stops.length });
      expect(found.hit, 'Tab never reached the timeframe arrow').not.toBeNull();
      say('K2 aria-expanded is "false" before it is opened', (await arrowBtn(page).getAttribute('aria-expanded')) === 'false', { value: await arrowBtn(page).getAttribute('aria-expanded') });

      /* (2) Enter opens it; (3) focus goes into it */
      const opened = await enterOpens(page, arrowBtn(page), 'tf');
      say('K2 Enter on the arrow opens the timeframe list (aria-expanded "true", one list on the page)', opened.expanded && opened.shown, { expanded: await arrowBtn(page).getAttribute('aria-expanded'), lists: await menuOf(page).count() });
      expect(opened.shown, 'the timeframe list did not open').toBe(true);
      say('K2 focus moves into the list, onto its first row', opened.inside && opened.stop.menuKind === 'tf' && opened.stop.row === 0, { focus: brief(opened.stop) });
      say('K2 Layers is still "false" while the timeframe list is open (one list at a time)', (await layersBtn(page).getAttribute('aria-expanded')) === 'false', { layers: await layersBtn(page).getAttribute('aria-expanded') });
      /* Shift+Tab from the first row goes back to the arrow that opened the list (PM: not to the toolbar's last button); the list stays open (no trap, not modal) */
      await page.keyboard.press('Shift+Tab');
      const sBack2 = await stopOf(page);
      say('K2 Shift+Tab from the first row puts the focus back on the arrow, and the list stays open', isArrow(sBack2) && (await menuOf(page).count()) === 1, { focus: brief(sBack2), lists: await menuOf(page).count() });
      await page.keyboard.press('Escape'); await until(async () => (await menuOf(page).count()) === 0);
      if (!isArrow(await stopOf(page))) await arrowBtn(page).focus();
      const reopened2 = await enterOpens(page, arrowBtn(page), 'tf');
      expect(reopened2.shown, 'the timeframe list did not open again after the Shift+Tab check').toBe(true);

      /* the list in the accessibility tree */
      const open = await treeOf(bar(page)); printTree(`${mode} ${vp} dark`, 'the toolbar with the timeframe list open', open);
      const dialogs = nodesOf(open, 'dialog');
      say('SR the list is a dialog with a name', dialogs.length >= 1 && dialogs.every((d) => d.name.length > 0), { dialogs: dialogs.map((d) => d.name) });
      const armed = await buttonInTree(page, arrowBtn(page));
      say('SR the tree says the arrow is expanded while its list is open', armed.inTree && armed.expanded, { name: armed.name, inTree: armed.inTree, expanded: armed.expanded });
      const rowsInfo = await menuOf(page).locator('button:not([disabled])').evaluateAll((els) => els.map((e) => ({ name: (e.getAttribute('aria-label') || (e as HTMLElement).innerText || '').trim().replace(/\s+/g, ' ').slice(0, 48), tf: (e.querySelector('b')?.textContent ?? '').trim(), pressed: e.getAttribute('aria-pressed') })));
      say('SR the list has four rows 30m, 2h, 1w, 1M, each with a name and an aria-pressed state', JSON.stringify(rowsInfo.map((r) => r.tf)) === JSON.stringify(EXTRA_TFS) && rowsInfo.every((r) => r.name.length > 0 && (r.pressed === 'true' || r.pressed === 'false')), { rows: rowsInfo });
      const inTreeNames = nodesOf(open, 'button').map((b) => b.name).filter((n) => rowsInfo.some((r) => r.name === n));
      say('SR the four rows are in the tree with the same names', inTreeNames.length === rowsInfo.length && new Set(inTreeNames).size === rowsInfo.length, { inTree: inTreeNames, expected: rowsInfo.map((r) => r.name) });

      /* (3) Tab goes through the rows in DOM order and from top to bottom */
      const walk: Stop[] = [opened.stop];
      for (let i = 1; i < rowsInfo.length; i++) { await page.keyboard.press('Tab'); walk.push(await stopOf(page)); }
      say('K2 Tab visits the rows 30m, 2h, 1w, 1M in that order, each inside the list', walk.every((s, i) => s.inMenu && s.menuKind === 'tf' && s.row === i && s.tfText === EXTRA_TFS[i]), { visited: walk.map((s) => ({ row: s.row, tf: s.tfText, inMenu: s.inMenu })) });
      const ys = walk.map((s) => s.yInMenu ?? -1);
      say('K2 the rows are visited top to bottom', ys.every((y, i) => i === 0 || y > ys[i - 1]), { ys });

      /* (4) Escape from the last row: closed, focus on the arrow */
      await page.keyboard.press('Escape');
      const closed = await until(async () => (await menuOf(page).count()) === 0);
      const afterEsc = await stopOf(page);
      say('K2 Escape closes the timeframe list', closed, { lists: await menuOf(page).count() });
      say('K2 focus returns to the arrow that opened it', isArrow(afterEsc), { focus: brief(afterEsc) });
      say('K2 aria-expanded is "false" again after Escape', (await arrowBtn(page).getAttribute('aria-expanded')) === 'false', { value: await arrowBtn(page).getAttribute('aria-expanded') });
      const shut = await buttonInTree(page, arrowBtn(page));
      say('SR the tree no longer says the arrow is expanded after Escape', shut.inTree && !shut.expanded, { name: shut.name, inTree: shut.inTree, expanded: shut.expanded });

      /* Enter on the arrow (the focus is back on it) opens it again, and Escape straight away closes it again */
      const again = await enterOpens(page, arrowBtn(page), 'tf');
      say('K2 Enter on the arrow opens the list a second time, focus on its first row', again.expanded && again.shown && again.inside && again.stop.row === 0, { focus: brief(again.stop) });
      await page.keyboard.press('Escape');
      const closed2 = await until(async () => (await menuOf(page).count()) === 0);
      const afterEsc2 = await stopOf(page);
      say('K2 Escape from the first row closes it and the focus is on the arrow', closed2 && isArrow(afterEsc2), { lists: await menuOf(page).count(), focus: brief(afterEsc2) });

      /* what Tab does past the last row, and Escape after the focus has left the list */
      const third = await enterOpens(page, arrowBtn(page), 'tf');
      expect(third.shown, 'the timeframe list did not open a third time').toBe(true);
      let leftAt: Stop | null = null;
      for (let i = 0; i < rowsInfo.length; i++) { await page.keyboard.press('Tab'); leftAt = await stopOf(page); }
      info('K2 one Tab past the last row lands on', { focus: brief(leftAt), listStillOpen: (await menuOf(page).count()) === 1, arrowExpanded: await arrowBtn(page).getAttribute('aria-expanded') });
      await page.keyboard.press('Escape');
      const closed3 = await until(async () => (await menuOf(page).count()) === 0);
      const afterEsc3 = await stopOf(page);
      say('K2 Escape with the focus outside the list still closes it and puts the focus on the arrow', closed3 && isArrow(afterEsc3), { lists: await menuOf(page).count(), focus: brief(afterEsc3) });
      expect(bad, `checks BROKEN (${mode} ${vp}):\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* ═════════════ K3: the Layers list ═════════════ */
for (const mode of MODES) for (const [w, h] of VPS) {
  const vp = `${w}x${h}`;
  test(`KB3570 ${mode} ${vp} dark: K3 the Layers list opens with Enter, Tab walks its rows, its switches have names and states, Escape closes it and gives the focus back to Layers`, async ({ browser }) => {
    test.skip(mode !== 'out' && !AUTH_READY, AUTH_SKIP_REASON);
    test.setTimeout(300_000);
    const { say, info, bad } = checks(`${mode} ${vp} dark`);
    const { ctx, page } = await openPhone(browser, mode, w, h);
    try {
      await toArena(page, mode);
      const found = await tabTo(page, isLayers);
      say('K3 Tab reaches Layers', !!found.hit, { tabs: found.stops.length });
      expect(found.hit, 'Tab never reached the Layers button').not.toBeNull();
      say('K3 aria-expanded is "false" before it is opened', (await layersBtn(page).getAttribute('aria-expanded')) === 'false', { value: await layersBtn(page).getAttribute('aria-expanded') });

      /* (2) Enter opens it; (3) focus goes into it */
      const opened = await enterOpens(page, layersBtn(page), 'layers');
      say('K3 Enter on Layers opens the Layers list (aria-expanded "true", one list on the page)', opened.expanded && opened.shown, { expanded: await layersBtn(page).getAttribute('aria-expanded'), lists: await menuOf(page).count() });
      expect(opened.shown, 'the Layers list did not open').toBe(true);
      say('K3 focus moves into the list, onto its first enabled row', opened.inside && opened.stop.menuKind === 'layers' && opened.stop.row === 0, { focus: brief(opened.stop) });
      say('K3 the arrow is still "false" while the Layers list is open (one list at a time)', (await arrowBtn(page).getAttribute('aria-expanded')) === 'false', { arrow: await arrowBtn(page).getAttribute('aria-expanded') });
      await page.keyboard.press('Shift+Tab');
      const sBack3 = await stopOf(page);
      say('K3 Shift+Tab from the first row puts the focus back on Layers, and the list stays open', isLayers(sBack3) && (await menuOf(page).count()) === 1, { focus: brief(sBack3), lists: await menuOf(page).count() });
      await page.keyboard.press('Escape'); await until(async () => (await menuOf(page).count()) === 0);
      if (!isLayers(await stopOf(page))) await layersBtn(page).focus();
      const reopened3 = await enterOpens(page, layersBtn(page), 'layers');
      expect(reopened3.shown, 'the Layers list did not open again after the Shift+Tab check').toBe(true);

      /* what is in the list, read from the page and from the accessibility tree */
      const list = menuOf(page).first();
      const tree = await treeOf(bar(page)); printTree(`${mode} ${vp} dark`, 'the toolbar with the Layers list open', tree);
      const dialogs = nodesOf(tree, 'dialog');
      say('SR the list is a dialog with a name', dialogs.length >= 1 && dialogs.every((d) => d.name.length > 0), { dialogs: dialogs.map((d) => d.name) });
      const armed = await buttonInTree(page, layersBtn(page));
      say('SR the tree says Layers is expanded while its list is open', armed.inTree && armed.expanded, { name: armed.name, inTree: armed.inTree, expanded: armed.expanded });
      const dom = await list.locator('.klc-pmenu-switch').evaluateAll((els) => els.map((e) => {
        const nameEl = e.querySelector('.klc-pmenu-name');
        return { role: e.getAttribute('role'), checked: e.getAttribute('aria-checked'), pressed: e.getAttribute('aria-pressed'), disabled: (e as HTMLButtonElement).disabled, label: e.getAttribute('aria-label'), text: (nameEl?.textContent ?? '').trim(), locked: !!nameEl?.querySelector('svg') };
      }));
      const at = nodesOf(tree, 'switch');
      say('SR the Layers list has at least three switches (S/R, Structure, Liq at the least)', dom.length >= 3, { switches: dom.length });
      say('SR every Layers row is a switch with an on/off state: role=switch and aria-checked "true" or "false"', dom.length > 0 && dom.every((s) => s.role === 'switch' && (s.checked === 'true' || s.checked === 'false')), { rows: dom.map((s) => ({ role: s.role, checked: s.checked, pressed: s.pressed })) });
      say('SR the tree has the same number of switches as the page', at.length === dom.length, { inTree: at.length, onPage: dom.length });
      say('SR every switch has a name in the tree', at.length > 0 && at.every((s) => s.name.length > 0), { names: at.map((s) => s.name) });
      say('SR no two switches have the same name', new Set(at.map((s) => s.name)).size === at.length, { names: at.map((s) => s.name) });
      say('SR the tree reports each switch on or off as aria-checked says', at.length === dom.length && at.every((s, i) => s.checked === (dom[i].checked === 'true')), { tree: at.map((s) => s.checked), attribute: dom.map((s) => s.checked) });
      say('SR the tree names are the words on the rows', at.length === dom.length && at.every((s, i) => s.name.includes(dom[i].text) && dom[i].text.length > 0), { tree: at.map((s) => s.name), words: dom.map((s) => s.text) });
      const lockedRows = dom.map((s, i) => ({ name: at[i]?.name ?? s.text, locked: s.locked, says: /\bPro\b/.test(at[i]?.name ?? '') })).filter((x) => x.locked);
      if (mode === 'free') say('SR a Free account sees at least one locked Layers switch (otherwise the next check proves nothing)', lockedRows.length >= 1, { dom: dom.map((s) => ({ text: s.text, locked: s.locked, disabled: s.disabled })) });
      say('SR every locked Layers switch says it is Pro in its name (the lock icon is drawn only)', lockedRows.every((x) => x.says), { lockedRows });
      info('SR the rows that are locked or disabled, and what a screen reader hears of it', dom.map((s, i) => ({ name: at[i]?.name ?? s.text, locked: s.locked, disabled: s.disabled, nameSaysPro: /pro|locked|upgrade|plan/i.test(at[i]?.name ?? s.text), checkedInTree: at[i]?.checked ?? null })).filter((x) => x.locked || x.disabled));

      /* (3) Tab goes through every enabled row, in DOM order and from top to bottom */
      const expected = await list.locator('button:not([disabled])').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || '').trim().replace(/\s+/g, ' ').slice(0, 48)));
      const walk: Stop[] = [opened.stop];
      for (let i = 1; i < expected.length; i++) { await page.keyboard.press('Tab'); walk.push(await stopOf(page)); }
      say('K3 Tab visits every enabled row once, in DOM order, each inside the list', walk.every((s, i) => s.inMenu && s.menuKind === 'layers' && s.row === i && s.name === expected[i]), { expected, visited: walk.map((s) => ({ row: s.row, name: s.name, inMenu: s.inMenu })) });
      const ys = walk.map((s) => s.yInMenu ?? -1);
      say('K3 the rows are visited top to bottom', ys.every((y, i) => i === 0 || y > ys[i - 1]), { ys });

      /* a switch flipped with the key: its state changes in the page and in the tree, and the focus stays on it. Market structure is client state only; it is flipped back. */
      const idx = dom.findIndex((s, i) => /structure/i.test(at[i]?.name ?? s.text) && !s.locked && !s.disabled);
      const target = list.locator('.klc-pmenu-switch').nth(Math.max(0, idx));
      if (idx < 0) info('SR the key flip is skipped: no Market structure switch that is neither locked nor disabled (the one switch that is client state only)', { names: at.map((s) => s.name), dom });
      else {
        await target.focus();
        const placed = await stopOf(page);
        const before = await target.getAttribute('aria-checked'); const treeBefore = nodesOf(await treeOf(list), 'switch')[idx]?.checked;
        await page.keyboard.press('Space');
        const flipped = await until(async () => (await target.getAttribute('aria-checked')) !== before);
        const after = await target.getAttribute('aria-checked'); const stopAfter = await stopOf(page); const treeAfter = nodesOf(await treeOf(list), 'switch')[idx]?.checked;
        say('SR Space on a switch flips aria-checked', flipped && (after === 'true' || after === 'false') && after !== before, { switch: at[idx]?.name, before, after });
        say('SR the tree follows the flip', treeBefore === (before === 'true') && treeAfter === (after === 'true'), { treeBefore, treeAfter });
        say('SR the focus stays on the switch that was flipped, and the list stays open', stopAfter.inMenu && stopAfter.row === placed.row && stopAfter.name === placed.name && (await menuOf(page).count()) === 1, { before: brief(placed), after: brief(stopAfter) });
        await page.keyboard.press('Space');
        const restored = await until(async () => (await target.getAttribute('aria-checked')) === before);
        say('SR a second Space puts the switch back as it was', restored, { switch: at[idx]?.name, value: await target.getAttribute('aria-checked'), wanted: before });
      }

      /* (4) Escape: closed, focus on Layers, state "false" again in the page and in the tree */
      await page.keyboard.press('Escape');
      const closed = await until(async () => (await menuOf(page).count()) === 0);
      const afterEsc = await stopOf(page);
      say('K3 Escape closes the Layers list', closed, { lists: await menuOf(page).count() });
      say('K3 focus returns to the Layers button that opened it', isLayers(afterEsc), { focus: brief(afterEsc) });
      say('K3 aria-expanded is "false" again after Escape', (await layersBtn(page).getAttribute('aria-expanded')) === 'false', { value: await layersBtn(page).getAttribute('aria-expanded') });
      const shut = await buttonInTree(page, layersBtn(page));
      say('SR the tree no longer says Layers is expanded after Escape', shut.inTree && !shut.expanded, { name: shut.name, inTree: shut.inTree, expanded: shut.expanded });

      /* the focus can leave the open list with Tab; Escape after that still closes it and gives the focus to Layers */
      const again = await enterOpens(page, layersBtn(page), 'layers');
      say('K3 Enter on Layers opens the list a second time, focus on its first row', again.expanded && again.shown && again.inside && again.stop.row === 0, { focus: brief(again.stop) });
      let leftAt: Stop | null = null;
      for (let i = 0; i < expected.length; i++) { await page.keyboard.press('Tab'); leftAt = await stopOf(page); }
      info('K3 one Tab past the last row lands on', { focus: brief(leftAt), listStillOpen: (await menuOf(page).count()) === 1, layersExpanded: await layersBtn(page).getAttribute('aria-expanded') });
      await page.keyboard.press('Escape');
      const closed2 = await until(async () => (await menuOf(page).count()) === 0);
      const afterEsc2 = await stopOf(page);
      say('K3 Escape with the focus outside the list still closes it and puts the focus on Layers', closed2 && isLayers(afterEsc2), { lists: await menuOf(page).count(), focus: brief(afterEsc2) });
      expect(bad, `checks BROKEN (${mode} ${vp}):\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* ═════════════ K4: close, then reopen BEFORE the popstate of the close arrives: the list stays open (PM 2026-12-25) ═════════════
 * Closing a list takes its history step away with history.back(); the popstate that causes arrives some milliseconds later. The page's own timing is not controlled by the test, so the order is FORCED here:
 * history.back is deferred by 150 ms (an init script), the list is closed with Escape and opened again with Enter at once, so the popstate of the close arrives while the second list is open.
 * Expected: the list stays open (aria-expanded "true", one list on the page) after the popstate has arrived, ten times in a row, for both lists, at both phone widths. Signed out (no fixture needed). */
for (const [w, h] of VPS) for (const kind of ['tf', 'layers'] as const) {
  test(`KB3570 out ${w}x${h} dark: K4 a list reopened right after Escape (${kind}) stays open when the popstate of the close arrives later, ten times`, async ({ browser }) => {
    test.setTimeout(300_000);
    const { ctx, page } = await openPhone(browser, 'out', w, h);
    try {
      await ctx.addInitScript(() => { const back = history.back.bind(history); const w = window as unknown as { __backs?: number }; w.__backs = 0; history.back = () => { w.__backs = (w.__backs ?? 0) + 1; setTimeout(() => back(), 150); }; });
      await toArena(page, 'out');
      const opener = kind === 'tf' ? arrowBtn(page) : layersBtn(page);
      const found = await tabTo(page, kind === 'tf' ? isArrow : isLayers);
      expect(found.hit, `Tab never reached the ${kind} button`).not.toBeNull();
      const failures: string[] = [];
      let backsSeen = 0; let forced = 0;
      for (let i = 1; i <= 10; i++) {
        const first = await enterOpens(page, opener, kind);
        if (!first.shown) { failures.push(`round ${i}: the list did not open the first time`); break; }
        await page.keyboard.press('Escape');
        await page.keyboard.press('Enter');          /* at once: the deferred popstate of the close is still on its way */
        const backs = await page.evaluate(() => (window as unknown as { __backs?: number }).__backs ?? 0);
        const wasForced = backs > backsSeen;   /* the close skips history.back when the list opened again before its 0 ms timeout, or when the entry is not its own: such a round proves nothing and is not counted */
        if (wasForced) forced++;
        backsSeen = backs;
        await page.waitForTimeout(700);              /* it has arrived by now */
        const open = (await menuOf(page).count()) === 1 && (await opener.getAttribute('aria-expanded')) === 'true';
        console.log(`[KB3570-K4] ${w}x${h} ${kind} round ${i}: open after the late popstate = ${open}`);
        if (!open && wasForced) failures.push(`round ${i}: the list was shut by the popstate of the close (count ${await menuOf(page).count()}, aria-expanded ${await opener.getAttribute('aria-expanded')})`);
        /* leave a clean state for the next round: close it and let every popstate arrive */
        if ((await menuOf(page).count()) === 1) { await page.keyboard.press('Escape'); }
        await page.waitForTimeout(700);
        if (!isArrowOrLayers(await stopOf(page), kind)) await opener.focus();
      }
      console.log(`[KB3570-K4] ${w}x${h} ${kind}: forced rounds ${forced} of 10`);
      if (forced < 3) failures.push(`only ${forced} of 10 rounds forced the order (a deferred history.back was called): the test proves too little`);
      expect(failures, `the reopened list did not stay open:\n${failures.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
const isArrowOrLayers = (s: Stop, kind: 'tf' | 'layers') => (kind === 'tf' ? isArrow(s) : isLayers(s));
