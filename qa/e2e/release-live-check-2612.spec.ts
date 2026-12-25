/* THE POST-DEPLOY LIVE CHECK OF THE RELEASE OF 2026-12-25 (v2026.12.25, the first entry of lib/changelog.ts): ONE EXPECTED RESULT PER LINE OF THAT ENTRY.
 * READ-ONLY ON PRODUCTION, SIGNED OUT: GETs only (pages, /api/labels, /api/version, /api/telegram/bot-info, static scripts), keys pressed on the page's own buttons, local storage in the visitor's own browser.
 * It never touches a paid AI route, never sets E2E_ALLOW_BILLED_CALLS, signs in as nobody, and writes nothing anywhere. Dispatch-only: it skips unless E2E_BASE_URL is set.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f 'spec=release-live-check-2612|arena-phone-toolbar-3570' -f base_url=https://liquidity-hq.com -f project=desktop
 *   (arena-phone-toolbar-3570 is the existing read-only spec for lines 4 and 5, so it is dispatched with this one and not copied here.)
 * EXPECTED VALUES COME FROM THE PRs' OWNER-APPROVED WORDING (the PR text, the migration's rows, the changelog line), NEVER FROM WHAT PRODUCTION SAYS. Every check PRINTS `[LIVE2612] <case>: OK|BROKEN|INFO <what it saw>` before it is judged; a test fails
 * when any check of it is BROKEN. INFO is a thing that cannot be seen from here, said out loud rather than passed.
 *
 * FREE AND PRO: the fixture accounts do not exist on production, and nothing here signs in. So these CANNOT be checked here, and are by eye with a real Free and a real Pro account (or the owner's own):
 *   - line 1 (a device clock that is ahead): needs a signed-in session and a changed clock; here only that the code is SHIPPED (the sign-in library's clock helper is in the served scripts)
 *   - the Pro-only cells: the Confluence card (line 11, the perps sentence), a strategy card with a fired call (lines 9 and 10: "ended" words, plain numbers), the AI read's N/A (line 7), Draw structure, Pro layers unlocked
 *   - the Upgrade page's pay form and the plan the renewal sentence names (line 17) when it needs a signed-in account; the Alerts page's one-tap link when the page asks for sign-in (line 16)
 * What a signed-out visitor sees IS the Free experience of every locked thing (locks, "Pro" words, the plan gate), so those are checked here.
 *
 * THE TABLE (line of the changelog -> case -> what to see -> how):
 *  L01 device clock #3530            L01   the served scripts carry the clock helper (a string only #3530 adds)                                               script; behaviour: by hand, a signed-in browser with the clock +2 h
 *  L02 loads with less movement      L02   /arena signed out, en 390 / 981 / 1280 / 1440 / 1920 and ru, ko, zh at 1280, ru 390: layout shift <= 0.1; main column left and width constant from first paint to the Arena body; the header keeps its height from its first frame (981 and up)   script
 *  L03 taller chart #3566            L03   fresh storage: chart 320 px at 1280x800, 360 at 1440x900, 307 at 1366x768, 380 at 390x844, 360 at 360x800; verdict and strategy rows on the first screen at 390x844 and 1366x768; a dragged height (500) survives a reload   script
 *  L04 phone header #3570            (existing spec arena-phone-toolbar-3570: H1 to H7 and P at 320/360/390/430)                                              script, dispatched together
 *  L05 phone toolbar #3570           (existing spec arena-phone-toolbar-3570: T1 to T7 and B1 to B3)                                                          script, dispatched together
 *  L06 keyboard and Pro words #3575  L06   390 and 360, DOGE (Pro layers locked): both buttons say aria-haspopup=dialog; Enter puts the focus on the first row; Shift+Tab goes back to the button and the list stays open; Escape closes it with the focus on the button; "Support and resistance Pro" and "Liquidation clusters Pro" are the only two switch names that end in Pro   script
 *  L07 five verdicts at 320 #3524    L07   320, 360, 390 en: five cells, each inside the window, no sideways scroll; a cell whose full text says Unavailable shows N/A on the phone and the full word on desktop (looked for; not forced)   script (N/A only when a read is down), by eye otherwise
 *  L08 Russian two rows #3572        L08   ru at 320 and 360: the verdict row is wrapped (data-vfit), as tall as --vrow-h, under 30 px between its lowest word and the market line; ru at 390 and en, ko, zh at 320/360: no wrap, no strip; a triangle stays on its word's line   script
 *  L09 VWAP ended #3564              L09   the two sentences "Buy ended: price closed back below VWAP." and "Sell ended: price closed back above VWAP." in the label table, in ko, zh, ru their own words   script (the words); the card changing on a break: by eye on a coin with a VWAP call
 *  L10 reason numbers #3526          L10   no "$" before a candle count, a funding or an OI figure anywhere on the Arena page text (looked for; vacuous when no such call is fired, and said so)   script (negative scan), unit tests and by eye
 *  L11 perps sentence, currency #3522 L11  the three PERP_SPOT_EXPLAIN sentences exist in ko, zh, ru in their own script and in English as the old words   script (labels); on the Confluence card and in the structure line: by eye with Pro
 *  L12 sound question #3565          L12   981x900 and 1440x900, first visit: the Ask AI button's top does not move in the frame the sound question arrives or after; the question is under it   script
 *  L13 chart text #3560              L13   pictures of the chart at 390 and 1280, dark and light (qa/.shots/live2612-*.png)   by eye: zone and band labels have no blue chip
 *  L14 news bar buttons #3527        L14   1440, 768, 390: the bar is 25 px, both buttons inside it, the last pixel of each is the button, each at least 24 x 24 (a red story is stood in inside the browser; nothing is written)   script
 *  L15 Morning Briefing #3553        L15   /briefing with the language cookie: the server's own page is in that language (ru, ko, zh) and English for en; layout shift <= 0.1 at 390 / 768 / 1280 / 1440; the countdown card keeps its height from its first frame   script
 *  L16 Telegram link #3559           L16   /api/telegram/bot-info answers 200 ok with a bot name and no token; the Alerts page's link to that bot when it shows one   script
 *  L17 Upgrade #3567                 L17   the renewal sentences (monthly, yearly, every 2 weeks), the email line without its cancel sentence, the refund notes; no "All sales are final" and no "Payments are final"; the page at 390 / 768 / 1280   script
 *  L18 Terms #3531                   L18   the Termination body in the label table has the md5s the PR lists; /terms in English ends the section with the two approved sentences   script
 *  C0  the changelog itself          C0    /changelog shows the 18 lines in order above the 2026-12-24 entry                                                    script
 *  SW  every page, language, width, theme   SW  Arena, News, Alerts, Upgrade, Terms in en, ko, zh, ru x 390, 768, 1280 x dark, light: served, no sideways scroll, real text on the page (the Journal is hidden: 307 to /dashboard)   script
 * WHAT THIS CANNOT PROVE: how anything LOOKS (L13 and the colours of L04 are by eye), a real Free or Pro account, what a screen reader says, or a purchase. */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { getGuarded } from './_shared';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

mkdirSync('qa/.shots', { recursive: true });
const TAG = '[LIVE2612]';
const BASE = process.env.E2E_BASE_URL ?? '';
const LANGS = ['en', 'ko', 'zh', 'ru'] as const;
type Lang = (typeof LANGS)[number];
const THEMES = ['dark', 'light'] as const;

type Say = (c: string, ok: boolean, detail?: unknown) => void;
function checks(label: string): { say: Say; info: (c: string, detail: unknown) => void; bad: string[] } {
  const bad: string[] = [];
  const show = (d: unknown) => (typeof d === 'string' ? d : JSON.stringify(d));
  return {
    bad,
    say: (c, ok, detail = '') => { console.log(`${TAG} ${label} ${c}: ${ok ? 'OK' : 'BROKEN'} ${show(detail)}`); if (!ok) bad.push(`${c} ${show(detail)}`.slice(0, 420)); },
    info: (c, detail) => { console.log(`${TAG} ${label} ${c}: INFO ${show(detail)}`); },
  };
}
const done = (label: string, bad: string[]) => expect(bad, `checks BROKEN (${label}):\n${bad.join('\n')}`).toEqual([]);
/** text compared the way a reader reads it: curly quotes and dashes flattened, spaces collapsed */
const norm = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();

/** a fresh visitor: nothing stored but the language, the theme and a refused analytics consent; the language also as the cookie the server reads */
async function visitor(browser: Browser, o: { w: number; h: number; theme?: 'dark' | 'light'; lang?: Lang; phone?: boolean; cookie?: boolean; sampler?: boolean }): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: o.w, height: o.h }, colorScheme: o.theme ?? 'dark', ...(o.phone ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([th, l]) => { try { localStorage.setItem('theme', th); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, [o.theme ?? 'dark', o.lang ?? 'en']);
  if (o.cookie !== false && (o.lang ?? 'en') !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: o.lang as string, url: BASE }]);
  if (o.sampler) await ctx.addInitScript(SAMPLER);
  return { ctx, page: await ctx.newPage() };
}
const go = async (page: Page, path: string, settleMs = 6000) => { const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(settleMs); return res; };

/* ── one sampler for the movement checks: every frame from before any page script, plus the page's layout shift ── */
type Frame = { t: number; head: number | null; mainL: number | null; mainW: number | null; ws: boolean; sc: number | null; q: boolean; askTop: number | null; askBottom: number | null; qTop: number | null };
const SAMPLER = () => {
  const w = window as unknown as { __lv: Frame[]; __cls: number };
  w.__lv = []; w.__cls = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true } as PerformanceObserverInit); } catch { /* no layout-shift entries */ }
  const rect = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  const loop = () => {
    const head = rect(document.querySelector('.arena-head')); const main = rect(document.querySelector('main.app-content')); const sc = rect(document.querySelector('div.sc-wrap'));
    const ask = Array.from(document.querySelectorAll('[data-arena-part="ask-entry"]')).map((e) => rect(e)).find((r) => r) ?? null; const q = rect(document.querySelector('[data-testid="arena-sound-prompt"]'));
    w.__lv.push({ t: performance.now(), head: head ? Math.round(head.height * 10) / 10 : null, mainL: main ? Math.round(main.left * 10) / 10 : null, mainW: main ? Math.round(main.width * 10) / 10 : null, ws: !!document.querySelector('.arena-ws'), sc: sc ? Math.round(sc.height * 10) / 10 : null,
      q: !!q, askTop: ask ? Math.round((ask.top + window.scrollY) * 10) / 10 : null, askBottom: ask ? Math.round((ask.bottom + window.scrollY) * 10) / 10 : null, qTop: q ? Math.round((q.top + window.scrollY) * 10) / 10 : null });
    if (w.__lv.length < 2400) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};
const readSampler = (page: Page) => page.evaluate(() => { const w = window as unknown as { __lv: Frame[]; __cls: number }; return { frames: w.__lv, cls: Math.round(w.__cls * 1000) / 1000 }; });
const spread = (xs: number[]) => (xs.length ? Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10 : 0);

/** the accessibility tree as Playwright prints it: `- switch "Support and resistance Pro" [checked]` */
const treeOf = async (l: Locator) => l.ariaSnapshot().catch((e: unknown) => `(no snapshot: ${String(e).slice(0, 100)})`);
function namesOf(yaml: string, role: string): string[] {
  const re = new RegExp(`^\\s*-\\s+${role}(?:\\s+"((?:[^"\\\\]|\\\\.)*)")?`);
  return yaml.split('\n').map((l) => re.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => (m[1] ?? '').replace(/\\"/g, '"').trim());
}

/** /api/labels?locale= as the database holds it (rows only, no shipped defaults): the answer is a flat map, or {labels:{...}} */
async function rawLabels(request: import('@playwright/test').APIRequestContext, locale: string): Promise<Record<string, string>> {
  const res = await getGuarded(request, `/api/labels?locale=${locale}`);
  expect(res.ok(), `/api/labels?locale=${locale} answered ${res.status()}`).toBe(true);
  const j = await res.json() as Record<string, unknown>;
  return (j.labels && typeof j.labels === 'object' ? j.labels : j) as Record<string, string>;
}
const hasScript = (locale: Lang, s: string) => ({ ko: /[가-힯]/, zh: /[一-鿿]/, ru: /[Ѐ-ӿ]/, en: /[A-Za-z]/ })[locale].test(s);

/* ═════════════ C0 and the release itself ═════════════ */
const CHANGELOG_LINES = [
  'A device clock that runs ahead no longer signs you out.',
  'The Arena moves less while it loads, on phones and desktop.',
  'The Arena chart starts taller when the page opens.',
  'On phones, the Arena header keeps the coin, price and change whole at every width, with clearer button icons.',
  'On phones, the chart toolbar shows six timeframes, a short list for the others, and one Layers list for what the chart shows.',
  'On phones, screen readers say which chart layers are Pro, and both chart lists work with a keyboard.',
  'On small phones, all five verdicts fit, also when some say N/A.',
  'In Russian on small phones, the verdicts sit in two even rows with no empty gap below them.',
  'When a VWAP reclaim call ends, the strategy card shows Wait and says why.',
  "A strategy's reason shows its candle count, funding and open interest change as plain numbers.",
  "The Arena's perps-versus-spot sentence is in your language, and the structure text names the coin's currency.",
  'On desktop, the first-visit sound question no longer pushes the Ask AI button down.',
  'Text drawn on the chart uses one readable style.',
  "The news bar's pause and hide buttons are whole at every width.",
  'The Morning Briefing opens in your language and keeps its layout while it loads.',
  'The Alerts page keeps its one-tap link to our Telegram bot, also right after an update.',
  'The Upgrade page shows when your plan renews before the payment form, with one clear wording for refunds.',
  'The Terms of Service say more clearly how termination and refunds work.',
];
const PREVIOUS_FIRST_LINE = 'On the Arena, the news bar no longer covers the top of the page.';

test('C0. the site answers, is not gated or hidden, and /changelog shows the 18 lines of this release in order above the previous entry', async ({ request, browser }) => {
  test.setTimeout(120_000);
  const { say, info, bad } = checks('C0');
  const root = await getGuarded(request, '/', { maxRedirects: 3 }); const h = root.headers();
  say('/ answers 200, no sign-in wall, not noindex', root.status() === 200 && h['www-authenticate'] === undefined && !/noindex/i.test(h['x-robots-tag'] ?? ''), { status: root.status(), wwwAuthenticate: h['www-authenticate'] ?? 'none', robots: h['x-robots-tag'] ?? 'none' });
  const ver = await getGuarded(request, '/api/version'); const vj = await ver.json().catch(() => ({})) as { commit?: string; branch?: string };
  say('/api/version names a commit', ver.status() === 200 && /^[0-9a-f]{7,40}$/.test(String(vj.commit ?? '')), { commit: vj.commit, branch: vj.branch });
  info('the commit the checks below ran against (the tag v2026.12.25 must be on it)', { commit: vj.commit });
  const { ctx, page } = await visitor(browser, { w: 1280, h: 900 });
  try {
    await go(page, '/changelog', 4000);
    const text = norm(await page.evaluate(() => document.body.innerText || ''));
    const at = CHANGELOG_LINES.map((l) => text.indexOf(norm(l)));
    const missing = CHANGELOG_LINES.filter((_, i) => at[i] < 0);
    say('all 18 lines are on /changelog', missing.length === 0, { missing });
    say('they are in the entry\'s order', at.every((v, i) => v >= 0 && (i === 0 || v > at[i - 1])), { positions: at });
    const prev = text.indexOf(norm(PREVIOUS_FIRST_LINE));
    say('the previous entry (2026-12-24.2) is below the last line of this one', prev < 0 || (at[17] >= 0 && at[17] < prev), { previousAt: prev, lastLineAt: at[17] });
    info('the entry\'s heading as printed', { tagNear: /v2026\.12\.\d+(\.\d+)?/.exec(text.slice(Math.max(0, at[0] - 160), Math.max(0, at[0])))?.[0] ?? null });
  } finally { await ctx.close().catch(() => {}); }
  done('C0', bad);
});

/* ═════════════ L01 the device clock (#3530) ═════════════ */
test('L01. the served scripts carry the device-clock helper of #3530 (shipped; the behaviour needs a signed-in browser and a changed clock)', async ({ browser }) => {
  test.setTimeout(120_000);
  const { say, info, bad } = checks('L01');
  const { ctx, page } = await visitor(browser, { w: 1280, h: 900 });
  const scripts: string[] = [];
  page.on('response', async (r) => { try { if (r.request().resourceType() === 'script' && r.ok()) scripts.push(await r.text()); } catch { /* a body that cannot be read is not a script we can search */ } });
  try {
    await go(page, '/arena', 9000);
    const all = scripts.join('\n');
    /* a control that must be there on any build: the sign-in library's own session key shape, so an empty scan cannot read as "not shipped" */
    say('CONTROL: the scan read real script text (the sign-in library is in it)', scripts.length > 5 && all.length > 200_000 && /sb-|supabase/i.test(all), { scripts: scripts.length, characters: all.length });
    say('#3530 is in the served scripts: the storage probe key the clock helper\'s storage wrapper writes', all.includes('lhq_storage_probe'), { found: all.includes('lhq_storage_probe') });
    info('what this does not prove', 'that a signed-in browser with the clock +2 h stays signed in over 8 reloads (by hand: PR #3530 "What QA asserts")');
  } finally { await ctx.close().catch(() => {}); }
  done('L01', bad);
});

/* ═════════════ L02 less movement while the Arena loads (#3548, #3551) ═════════════ */
const MOVE: Array<[Lang, number, number]> = [['en', 390, 844], ['en', 981, 900], ['en', 1280, 800], ['en', 1440, 900], ['en', 1920, 1080], ['ru', 1280, 800], ['ko', 1280, 800], ['zh', 1280, 800], ['ru', 390, 844]];
for (const [lang, w, h] of MOVE) test(`L02 ${lang} ${w}x${h}: the Arena moves less while it loads`, async ({ browser }) => {
  test.setTimeout(150_000);
  const { say, info, bad } = checks(`L02 ${lang} ${w}x${h}`);
  const { ctx, page } = await visitor(browser, { w, h, lang, phone: w < 600, sampler: true });
  try {
    await go(page, '/arena?coin=btc&tf=15m', 9000);
    const { frames, cls } = await readSampler(page);
    say('layout shift over the load is at most 0.1 (the PRs\' own bar, "page layout shift under 0.1")', cls <= 0.1, { cls });
    if (w >= 981) {
      const heads = frames.filter((f) => f.head !== null).map((f) => f.head as number);
      say('#3551: the header keeps its height from its first frame (80 or 52 px, never both)', heads.length > 5 && spread(heads) <= 1, { frames: heads.length, first: heads[0], min: Math.min(...heads), max: Math.max(...heads) });
    }
    if (w >= 981 && lang === 'en') {
      const before = frames.filter((f) => f.mainL !== null && !f.ws);
      info('frames with the page frame drawn before the Arena body', before.length);
      if (before.length > 0) say('#3548: the page frame (main column) has the same left and width from its first frame until the Arena body arrives', spread(before.map((f) => f.mainL as number)) <= 1 && spread(before.map((f) => f.mainW as number)) <= 1, { frames: before.length, left: [before[0].mainL, before[before.length - 1].mainL], width: [before[0].mainW, before[before.length - 1].mainW] });
      else info('#3548: the Arena body was already there at the first sampled frame, so the frame could not move before it', { firstFrame: frames[0] });
    }
  } finally { await ctx.close().catch(() => {}); }
  done(`L02 ${lang} ${w}x${h}`, bad);
});

/* ═════════════ L03 the chart starts taller (#3566) ═════════════ */
const START: Array<[number, number, number, string]> = [[1280, 800, 320, '40% of 800'], [1440, 900, 360, '40% of 900'], [1366, 768, 307.2, '40% of 768'], [390, 844, 379.8, '45% of 844'], [360, 800, 360, '45% of 800']];
for (const [w, h, want, why] of START) test(`L03 ${w}x${h}: the chart starts ${want} px tall (${why}), the rows stay on the first screen, a dragged height survives a reload`, async ({ browser }) => {
  test.setTimeout(150_000);
  const { say, bad } = checks(`L03 ${w}x${h}`);
  const { ctx, page } = await visitor(browser, { w, h, phone: w < 600 });
  try {
    await go(page, '/arena?coin=btc&tf=15m', 7000);
    await expect(page.locator('.klc-canvas').first(), 'no chart on the page').toBeVisible({ timeout: 60_000 });
    const m = await page.evaluate(() => { const r = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return e ? e.getBoundingClientRect() : null; }; const c = r('.klc-canvas'); const v = r('[data-arena-part="verdict-row"]'); const s = r('[data-arena-part="strategy-picker"]'); return { canvas: c ? Math.round(c.height * 10) / 10 : null, verdictBottom: v ? Math.round(v.bottom) : null, strategyBottom: s ? Math.round(s.bottom) : null, vh: innerHeight }; });
    say(`the chart is ${want} px tall at a first visit (45% of the window on a phone, 40% on a desktop, never below the old rule)`, m.canvas !== null && Math.abs(m.canvas - want) <= 1.5, { measured: m.canvas, want });
    if ((w === 390 && h === 844) || (w === 1366 && h === 768)) {
      say('the verdict row is on the first screen', m.verdictBottom !== null && m.verdictBottom <= m.vh, { bottom: m.verdictBottom, window: m.vh });
      say('the strategy row is on the first screen', m.strategyBottom !== null && m.strategyBottom <= m.vh, { bottom: m.strategyBottom, window: m.vh });
    }
    if (w === 1280) {
      await page.evaluate(() => { try { localStorage.setItem('lhq_chart_height', '500'); } catch { /* private */ } });
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(7000);
      const kept = await page.evaluate(() => Math.round(((document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().height ?? -1) * 10) / 10);
      say('a height the visitor set (500, kept in this browser) is the height after a reload', Math.abs(kept - 500) <= 4, { kept });
    }
  } finally { await ctx.close().catch(() => {}); }
  done(`L03 ${w}x${h}`, bad);
});

/* ═════════════ L06 the phone lists: Pro words and the keyboard (#3575) ═════════════ */
for (const [w, h] of [[390, 844], [360, 800]] as Array<[number, number]>) test(`L06 ${w}x${h}: both chart lists say dialog, a locked layer says Pro, Shift+Tab goes back to the button, Escape closes`, async ({ browser }) => {
  test.setTimeout(150_000);
  const { say, info, bad } = checks(`L06 ${w}x${h}`);
  const { ctx, page } = await visitor(browser, { w, h, phone: true });
  const bar = page.locator('[data-arena-part="chart-controls"]').first();
  const active = () => page.evaluate(() => { const e = document.activeElement as HTMLElement | null; return { cls: (e?.getAttribute('class') ?? '').slice(0, 80), inMenu: !!e?.closest('.klc-pmenu'), name: (e?.getAttribute('aria-label') || e?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60) }; });
  try {
    await go(page, '/arena?coin=doge&tf=1h', 6000);   /* DOGE: not BTC, ETH or SOL, so the Pro layers are locked for a visitor (the PR's own coin) */
    await expect(bar, 'no chart toolbar').toBeVisible({ timeout: 60_000 });
    for (const [which, btnSel, menuSel, firstRowIs] of [['Layers', '.klc-layers-btn', '.klc-pmenu-layers', /ema ribbon/i], ['More timeframes', '.klc-more-btn', '.klc-pmenu-tf', /30/]] as const) {
      const btn = bar.locator(btnSel).first(); const menu = bar.locator(menuSel);
      say(`${which}: aria-haspopup is "dialog" (it said "true", which means a menu)`, (await btn.getAttribute('aria-haspopup')) === 'dialog', { value: await btn.getAttribute('aria-haspopup') });
      await btn.focus(); await page.keyboard.press('Enter');
      await expect(menu, `${which}: the list did not open on Enter`).toHaveCount(1, { timeout: 8000 });
      await page.waitForTimeout(400);
      const first = await active();
      say(`${which}: Enter puts the focus on the first row of the list`, first.inMenu && firstRowIs.test(first.name), first);
      if (which === 'Layers') {
        const names = namesOf(await treeOf(menu), 'switch');
        const pro = names.filter((n) => /\bPro$/.test(n));
        say('Layers: the locked switches are named with Pro: Support and resistance Pro, Liquidation clusters Pro, and only those', pro.length === 2 && pro.some((n) => /^Support and resistance Pro$/.test(n)) && pro.some((n) => /^Liquidation clusters Pro$/.test(n)), { switches: names });
        say('Layers: EMA ribbon, RSI and Market structure are named as before (no Pro)', ['EMA ribbon', 'RSI', 'Market structure'].every((n) => names.includes(n)), { switches: names });
      }
      await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(300);
      const back = await active();
      say(`${which}: Shift+Tab on the first row goes back to the button that opened the list`, !back.inMenu && back.cls.includes(btnSel.slice(1)), back);
      say(`${which}: the list is still open after Shift+Tab`, (await menu.count()) === 1, { lists: await menu.count() });
      await page.keyboard.press('Tab'); await page.waitForTimeout(200);
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      const esc = await active();
      say(`${which}: Escape closes the list and the focus is on its button`, (await menu.count()) === 0 && esc.cls.includes(btnSel.slice(1)), { lists: await menu.count(), focus: esc });
    }
    info('what this does not prove', 'what a screen reader says (the accessibility tree is read, not the speech)');
  } finally { await ctx.close().catch(() => {}); }
  done(`L06 ${w}x${h}`, bad);
});

/* ═════════════ L07 five verdicts fit at 320 (#3524) and L08 Russian two rows (#3572) ═════════════ */
type VRow = { cells: Array<{ id: string; l: number; r: number; text: string; full: string }>; scroll: number; vw: number; rowH: number | null; vfit: string | null; vrowH: number | null; gap: number | null; markEnds: string[] };
const verdictRow = (page: Page): Promise<VRow> => page.evaluate(() => {
  const vw = innerWidth; const row = (document.querySelector('.arena-head > .arena-verdicts') ?? document.querySelector('[data-arena-part="verdict-row"]')) as HTMLElement | null;
  const cells = row ? Array.from(row.querySelectorAll('[data-verdict]')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => { const r = e.getBoundingClientRect(); const el = e as HTMLElement; return { id: el.getAttribute('data-verdict') ?? '', l: Math.round(r.left * 10) / 10, r: Math.round(r.right * 10) / 10, text: (el.innerText || '').replace(/\s+/g, ' ').trim(), full: (el.textContent || '').replace(/\s+/g, ' ').trim() }; }) : [];
  const strip = document.querySelector('.arena-mkt-strip') as HTMLElement | null;
  let low = 0; if (row) for (const t of Array.from(row.querySelectorAll('.arena-verdict-text'))) { const r = (t as HTMLElement).getBoundingClientRect(); if (r.width > 0) low = Math.max(low, r.bottom); }
  const marks: string[] = [];
  if (row) for (const t of Array.from(row.querySelectorAll('.arena-verdict-text'))) {
    const el = t as HTMLElement; const s = (el.innerText || '').trim(); if (!/^[▲▼]/.test(s)) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const nodes: Text[] = []; let n: Node | null; while ((n = walker.nextNode())) { if ((n.textContent ?? '').trim()) nodes.push(n as Text); }
    if (!nodes.length) continue; const a = document.createRange(); a.setStart(nodes[0], (nodes[0].textContent ?? '').search(/\S/)); a.setEnd(nodes[0], (nodes[0].textContent ?? '').search(/\S/) + 1);
    const lastNode = nodes[nodes.length - 1]; const b = document.createRange(); b.setStart(lastNode, Math.max(0, (lastNode.textContent ?? '').trimEnd().length - 1)); b.setEnd(lastNode, (lastNode.textContent ?? '').trimEnd().length);
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); marks.push(Math.abs((ra.top + ra.bottom) / 2 - (rb.top + rb.bottom) / 2) <= 4 ? 'same line' : `different lines (${Math.round(ra.top)} vs ${Math.round(rb.top)})`);
  }
  const rh = row ? row.getBoundingClientRect().height : null; const vr = row ? parseFloat(getComputedStyle(row).getPropertyValue('--vrow-h')) : NaN;
  return { cells, scroll: document.documentElement.scrollWidth, vw, rowH: rh === null ? null : Math.round(rh * 10) / 10, vfit: row ? row.getAttribute('data-vfit') : null, vrowH: Number.isFinite(vr) ? vr : null, gap: row && strip && low ? Math.round((strip.getBoundingClientRect().top - low) * 10) / 10 : null, markEnds: marks };
});
for (const [w, h] of [[320, 700], [360, 780], [390, 844]] as Array<[number, number]>) test(`L07 en ${w}: five verdicts fit; N/A where a read is down`, async ({ browser }) => {
  test.setTimeout(120_000);
  const { say, info, bad } = checks(`L07 en ${w}`);
  const { ctx, page } = await visitor(browser, { w, h, phone: true });
  try {
    await go(page, '/arena?coin=btc&tf=1h', 9000);
    const v = await verdictRow(page);
    say('five verdict cells are on the page', v.cells.length === 5, { ids: v.cells.map((c) => c.id) });
    say('every cell is inside the window (the row does not run past the right edge)', v.cells.every((c) => c.l >= -0.5 && c.r <= v.vw + 0.5), { vw: v.vw, edges: v.cells.map((c) => [c.l, c.r]) });
    say('no sideways scroll of the page', v.scroll <= v.vw + 1, { scrollWidth: v.scroll, vw: v.vw });
    const down = v.cells.filter((c) => /unavailable/i.test(c.full));
    if (down.length === 0) info('no cell says Unavailable right now, so N/A cannot be seen here (by eye with the AI read blocked, or arena-verdict-nodata-3524 on a runner build)', v.cells.map((c) => c.text));
    else say('every cell whose full word is Unavailable shows N/A on a phone', down.every((c) => /\bN\/A\b/.test(c.text)), down);
  } finally { await ctx.close().catch(() => {}); }
  done(`L07 en ${w}`, bad);
});
test('L07 desktop 1280: a cell that is down keeps the full word Unavailable', async ({ browser }) => {
  test.setTimeout(120_000);
  const { say, info, bad } = checks('L07 en 1280');
  const { ctx, page } = await visitor(browser, { w: 1280, h: 800 });
  try {
    await go(page, '/arena?coin=btc&tf=1h', 9000);
    const v = await verdictRow(page); const down = v.cells.filter((c) => /unavailable/i.test(c.full));
    say('five cells', v.cells.length === 5, { ids: v.cells.map((c) => c.id) });
    if (down.length === 0) info('no cell says Unavailable right now: nothing to compare', v.cells.map((c) => c.text)); else say('desktop shows the full word, not N/A', down.every((c) => /unavailable/i.test(c.text) && !/^N\/A$/.test(c.text)), down);
  } finally { await ctx.close().catch(() => {}); }
  done('L07 en 1280', bad);
});

for (const [lang, w, h] of [['ru', 320, 700], ['ru', 360, 780], ['ru', 390, 844], ['en', 320, 700], ['en', 360, 780], ['ko', 320, 700], ['ko', 360, 780], ['zh', 320, 700], ['zh', 360, 780]] as Array<[Lang, number, number]>) test(`L08 ${lang} ${w}: the verdict row keeps the height its words need, no empty strip, a mark stays with its word`, async ({ browser }) => {
  test.setTimeout(120_000);
  const { say, info, bad } = checks(`L08 ${lang} ${w}`);
  const { ctx, page } = await visitor(browser, { w, h, lang, phone: true });
  try {
    await go(page, '/arena?coin=btc&tf=1h', 10000);
    const v = await verdictRow(page);
    say('five cells inside the window', v.cells.length === 5 && v.cells.every((c) => c.l >= -0.5 && c.r <= v.vw + 0.5), { cells: v.cells.length, vw: v.vw });
    if (lang === 'ru' && w <= 360) {
      say('Russian at 320 and 360: the five do not fit side by side, so the row is wrapped (data-vfit="wrap")', v.vfit === 'wrap', { vfit: v.vfit });
      say('the row is as tall as --vrow-h (within 1 px)', v.vrowH !== null && v.rowH !== null && Math.abs(v.rowH - v.vrowH) <= 1, { rowHeight: v.rowH, vrowH: v.vrowH });
    } else {
      say('one line of five: no wrapped row', v.vfit !== 'wrap', { vfit: v.vfit });
      say('the row is one line (at most 70 px: 54 px, or 70 in the rare case the PR names)', v.rowH !== null && v.rowH <= 70, { rowHeight: v.rowH });
    }
    say('no empty strip: under 30 px from the lowest verdict word to the market line', v.gap !== null && v.gap < 30, { gap: v.gap });
    say('a triangle (the Timeframes verdict) is on its word\'s line', v.markEnds.every((m) => m === 'same line'), { marks: v.markEnds });
    if (v.markEnds.length === 0) info('no verdict with a triangle is showing right now', v.cells.map((c) => c.text));
  } finally { await ctx.close().catch(() => {}); }
  done(`L08 ${lang} ${w}`, bad);
});

/* ═════════════ L09 / L11 / L16 / L17 / L18: the words, from the label table the pages read ═════════════ */
test('L09. the VWAP "ended" sentences: the owner-approved English, and the other languages in their own script', async ({ request }) => {
  const { say, bad } = checks('L09');
  const en = await rawLabels(request, 'en');
  /* new keys have no row until the migration: the page then shows the shipped default, which is the same words */
  const buy = en.STRAT_VWAP_ENDED_BUY ?? 'Buy ended: price closed back below VWAP.'; const sell = en.STRAT_VWAP_ENDED_SELL ?? 'Sell ended: price closed back above VWAP.';
  say('English: "Buy ended: price closed back below VWAP."', norm(buy) === 'Buy ended: price closed back below VWAP.', { row: en.STRAT_VWAP_ENDED_BUY !== undefined });
  say('English: "Sell ended: price closed back above VWAP."', norm(sell) === 'Sell ended: price closed back above VWAP.', { row: en.STRAT_VWAP_ENDED_SELL !== undefined });
  for (const l of ['ko', 'zh', 'ru'] as const) {
    const t = await rawLabels(request, l);
    say(`${l}: both sentences are rows in the table, in ${l} script and not the English words (migration 20261224c applied)`, ['STRAT_VWAP_ENDED_BUY', 'STRAT_VWAP_ENDED_SELL'].every((k) => typeof t[k] === 'string' && hasScript(l, t[k]) && norm(t[k]) !== norm(en[k] ?? (k.endsWith('BUY') ? buy : sell))), { buy: t.STRAT_VWAP_ENDED_BUY !== undefined, sell: t.STRAT_VWAP_ENDED_SELL !== undefined });
  }
  done('L09', bad);
});

test('L10. no "$" in front of a candle count, a funding or an open-interest figure anywhere on the Arena page (looked for; vacuous when no such call is fired)', async ({ browser }) => {
  test.setTimeout(150_000);
  const { say, info, bad } = checks('L10');
  const PATTERN = /for \$\d+ candles|funding \$-?\d|OI (up|down) \$-?\d|open interest (up|down) \$-?\d/i;
  for (const [w, h, coin] of [[1280, 800, 'btc'], [390, 844, 'eth']] as Array<[number, number, string]>) {
    const { ctx, page } = await visitor(browser, { w, h, phone: w < 600 });
    try {
      await go(page, `/arena?coin=${coin}&tf=1h`, 9000);
      const text = await page.evaluate(() => document.body.innerText || '');
      const hit = PATTERN.exec(text);
      say(`${coin} ${w}: no "$" before a candle count, funding or OI figure in the page text`, !hit, { hit: hit?.[0] ?? null });
      const reasons = (text.match(/candles|funding|open interest/gi) ?? []).length;
      info(`${coin} ${w}: how much text could have carried it (0 means the scan saw no CVD or squeeze reason at all)`, { wordsSeen: reasons });
    } finally { await ctx.close().catch(() => {}); }
  }
  info('what carries the real proof', 'the unit tests of lib/strategies/reason.ts and a CVD or squeeze call on the card (by eye, Free or Pro, when one fires)');
  done('L10', bad);
});

test('L11. the perps-versus-spot sentences exist in ko, zh and ru in their own script; English keeps the old words', async ({ request }) => {
  const { say, bad } = checks('L11');
  const en = await rawLabels(request, 'en');
  say('English: the "spot" sentence is the old words', /^Futures trading is unusually quiet at .+ its usual share\. More of this move is people actually buying the coin\.$/.test(norm(en.PERP_SPOT_EXPLAIN_SPOT ?? '')), { value: en.PERP_SPOT_EXPLAIN_SPOT });
  say('English: the other two sentences exist', typeof en.PERP_SPOT_EXPLAIN_PERP === 'string' && typeof en.PERP_SPOT_EXPLAIN_NORMAL === 'string', { perp: en.PERP_SPOT_EXPLAIN_PERP, normal: en.PERP_SPOT_EXPLAIN_NORMAL });
  for (const l of ['ko', 'zh', 'ru'] as const) {
    const t = await rawLabels(request, l);
    say(`${l}: PERP_SPOT_EXPLAIN_PERP, _SPOT and _NORMAL are in ${l} script, not English`, ['PERP_SPOT_EXPLAIN_PERP', 'PERP_SPOT_EXPLAIN_SPOT', 'PERP_SPOT_EXPLAIN_NORMAL'].every((k) => typeof t[k] === 'string' && hasScript(l, t[k]) && !/Futures trading/.test(t[k])), { keys: ['PERP_SPOT_EXPLAIN_PERP', 'PERP_SPOT_EXPLAIN_SPOT', 'PERP_SPOT_EXPLAIN_NORMAL'].map((k) => typeof t[k]) });
  }
  done('L11', bad);
});

test('L16. /api/telegram/bot-info gives the bot\'s name and no token; the Alerts page links to that bot when it shows a link', async ({ request, browser }) => {
  test.setTimeout(120_000);
  const { say, info, bad } = checks('L16');
  const res = await getGuarded(request, '/api/telegram/bot-info'); const body = await res.text(); let j: { ok?: boolean; username?: string; first_name?: string; webhook_ok?: boolean } = {};
  try { j = JSON.parse(body); } catch { /* reported below */ }
  say('answers 200 with ok true', res.status() === 200 && j.ok === true, { status: res.status(), ok: j.ok });
  say('a bot username of the allowed shape and a first name', /^[A-Za-z0-9_]{3,64}$/.test(j.username ?? '') && typeof j.first_name === 'string' && j.first_name.length > 0, { username: j.username, firstName: j.first_name });
  say('no bot token in the answer', !/\d{6,}:[A-Za-z0-9_-]{30,}/.test(body), { bytes: body.length });
  info('x-data-stale (set when the answer came from the stored name, "1")', res.headers()['x-data-stale'] ?? 'absent');
  const { ctx, page } = await visitor(browser, { w: 390, h: 844, phone: true });
  try {
    await go(page, '/alerts', 6000);
    const links = await page.evaluate(() => Array.from(document.querySelectorAll('a[href*="t.me/"]')).map((a) => (a as HTMLAnchorElement).href));
    if (links.length === 0) info('the Alerts page shows no Telegram link to a signed-out visitor (it may ask for sign-in first): the link itself is by eye with an account', { finalPath: new URL(page.url()).pathname });
    else say('the Alerts page\'s link points at that bot', links.some((l) => j.username && l.toLowerCase().includes(`t.me/${j.username.toLowerCase()}`)), { links });
  } finally { await ctx.close().catch(() => {}); }
  done('L16', bad);
});

test('L17. the Upgrade words: renewal sentences, the email line without its cancel sentence, the refund notes, and no "final" wording', async ({ request, browser }) => {
  test.setTimeout(150_000);
  const { say, info, bad } = checks('L17');
  const en = await rawLabels(request, 'en');
  const get = (k: string) => norm(en[k] ?? '');
  say('monthly: "Renews at <price> every month until you cancel in Settings. You keep Pro until the paid time ends."', /^Renews at \S+ every month until you cancel in Settings\. You keep Pro until the paid time ends\.$/.test(get('UPGRADE_RENEWAL_NOTE_MONTHLY')), { row: en.UPGRADE_RENEWAL_NOTE_MONTHLY !== undefined });
  say('yearly: "... every year until you cancel ..."', /^Renews at \S+ every year until you cancel in Settings\. You keep Pro until the paid time ends\.$/.test(get('UPGRADE_RENEWAL_NOTE_ANNUAL')), { row: en.UPGRADE_RENEWAL_NOTE_ANNUAL !== undefined });
  say('every 2 weeks: "... every 2 weeks until you cancel ..."', /^Renews at \S+ every 2 weeks until you cancel in Settings\. You keep Pro until the paid time ends\.$/.test(get('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY')), { row: en.UPGRADE_RENEWAL_NOTE_FORTNIGHTLY !== undefined });
  say('the email line: "You\'ll pay as {email}: Pro unlocks automatically, and Whop uses this email for receipts." and nothing after it', get('UPGRADE_WHOP_EMAIL_SENTENCE') === "You'll pay as {email}: Pro unlocks automatically, and Whop uses this email for receipts.", { value: en.UPGRADE_WHOP_EMAIL_SENTENCE });
  say('the note under the form (the refund wording)', get('UPGRADE_PURCHASE_TERMS_NOTE') === 'Your subscription starts once your payment is recorded and runs for the period you chose. The Refund Policy covers cancellation, billing errors and the EU right of withdrawal.', { value: en.UPGRADE_PURCHASE_TERMS_NOTE });
  say('the two checkout notes (the refund wording)', get('UPGRADE_WHOP_FINAL_NOTE') === "Part-used billing periods aren't generally refunded. See our Refund Policy." && get('UPGRADE_WHOP_CHECKOUT_NOTE') === "You'll finish paying on Whop. Part-used billing periods aren't generally refunded - see our Refund Policy.", { final: en.UPGRADE_WHOP_FINAL_NOTE, checkout: en.UPGRADE_WHOP_CHECKOUT_NOTE });
  const finalWords = Object.entries(en).filter(([k, v]) => /^UPGRADE_/.test(k) && /all sales are final|payments are final/i.test(v)).map(([k]) => k);
  say('no Upgrade label says "All sales are final" or "Payments are final"', finalWords.length === 0, { keys: finalWords });
  for (const l of ['ko', 'zh', 'ru'] as const) {
    const t = await rawLabels(request, l);
    say(`${l}: the three renewal notes are rows in ${l} script`, ['UPGRADE_RENEWAL_NOTE_MONTHLY', 'UPGRADE_RENEWAL_NOTE_ANNUAL', 'UPGRADE_RENEWAL_NOTE_FORTNIGHTLY'].every((k) => typeof t[k] === 'string' && hasScript(l, t[k])), { rows: ['UPGRADE_RENEWAL_NOTE_MONTHLY', 'UPGRADE_RENEWAL_NOTE_ANNUAL', 'UPGRADE_RENEWAL_NOTE_FORTNIGHTLY'].map((k) => typeof t[k]) });
  }
  for (const [w, h] of [[390, 844], [768, 1024], [1280, 800]] as Array<[number, number]>) {
    const { ctx, page } = await visitor(browser, { w, h, phone: w < 600 });
    try {
      await go(page, '/upgrade', 6000);
      const text = norm(await page.evaluate(() => document.body.innerText || ''));
      say(`${w}: the page has no "All sales are final" and no "Payments are final"`, !/all sales are final|payments are final/i.test(text), { characters: text.length });
      say(`${w}: no sideways scroll`, (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)), { path: new URL(page.url()).pathname });
      const renews = /Renews at .+ until you cancel in Settings\. You keep Pro until the paid time ends\./.test(text);
      const refundAt = text.search(/part-used billing periods|The Refund Policy covers/i);
      if (renews) say(`${w}: the renewal sentence is on the page, before the pay form's refund notes`, refundAt < 0 || text.indexOf('Renews at') < refundAt, { at: text.indexOf('Renews at'), refundNotesAt: refundAt });
      else info(`${w}: the renewal sentence is not on the signed-out page (the pay form needs an account); by eye with Free and Pro`, { path: new URL(page.url()).pathname });
    } finally { await ctx.close().catch(() => {}); }
  }
  done('L17', bad);
});

const TERMINATION_MD5: Record<string, string> = { en: '2db06b0c26992d5a81569e8b9c9abc4f', ko: '58d36c363e10c0adc4eeefcc10fddca0', ru: '5eb9500646996d62c455b7f2ae6667b0', zh: '16c4650a67245efef62687c87f882912' };
const TERMINATION_EN = ['If we terminate or suspend your account for a breach of these Terms, you are not entitled to a refund of the current billing period.', 'If we withdraw the service entirely, we will refund the unused portion of any period you have paid for.'];
test('L18. the Terms: the Termination row has the md5s the PR lists, and /terms in English ends the section with the two approved sentences', async ({ request, browser }) => {
  test.setTimeout(150_000);
  const { say, info, bad } = checks('L18');
  for (const l of Object.keys(TERMINATION_MD5)) {
    const t = await rawLabels(request, l); const v = t.TERMS_SECTION_TERMINATION_BODY ?? '';
    const md5 = createHash('md5').update(v, 'utf8').digest('hex');
    say(`${l}: TERMS_SECTION_TERMINATION_BODY is the row the migration writes (md5 ${TERMINATION_MD5[l].slice(0, 8)}...)`, md5 === TERMINATION_MD5[l], { md5, characters: v.length });
  }
  const { ctx, page } = await visitor(browser, { w: 1280, h: 900 });
  try {
    await go(page, '/terms', 4000);
    const text = norm(await page.evaluate(() => document.body.innerText || ''));
    for (const [i, s] of TERMINATION_EN.entries()) say(`/terms (English) has the approved sentence ${i + 1}`, text.includes(norm(s)), { at: text.indexOf(norm(s)) });
    say('the two sentences follow each other, in that order', text.indexOf(norm(TERMINATION_EN[0])) >= 0 && text.indexOf(norm(TERMINATION_EN[1])) === text.indexOf(norm(TERMINATION_EN[0])) + norm(TERMINATION_EN[0]).length + 1, {});
    info('legal wording of ko, zh, ru is AI-drafted (the PR says so): for PM, not for a script', Object.keys(TERMINATION_MD5));
  } finally { await ctx.close().catch(() => {}); }
  done('L18', bad);
});

/* ═════════════ L12 the first-visit sound question (#3565) ═════════════ */
for (const [w, h] of [[981, 900], [1440, 900]] as Array<[number, number]>) test(`L12 ${w}x${h}: the first-visit sound question arrives under the Ask AI button and the button does not move`, async ({ browser }) => {
  test.setTimeout(150_000);
  const { say, bad } = checks(`L12 ${w}x${h}`);
  const { ctx, page } = await visitor(browser, { w, h, sampler: true });
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await expect(page.locator('[data-testid="arena-sound-prompt"]'), 'the sound question never appeared on a first visit').toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(2000);
    const { frames } = await readSampler(page);
    const iq = frames.findIndex((f) => f.q);
    let ib = -1; for (let i = iq - 1; i >= 0; i--) if (frames[i].askTop !== null) { ib = i; break; }
    say('Ask AI was on screen in an earlier frame than the one the question appears in (so "before" and "after" are two frames)', iq > 0 && ib >= 0, { questionFrame: iq, askFrame: ib });
    if (iq > 0 && ib >= 0) {
      const before = frames[ib], at = frames[iq], settled = frames[frames.length - 1];
      say('the Ask AI button has the same top in the frame the question appears (it was pushed down 98 px before the fix)', at.askTop !== null && Math.abs(at.askTop - (before.askTop as number)) <= 1, { before: before.askTop, atAppear: at.askTop });
      say('and the same top once the page has settled', settled.askTop !== null && Math.abs(settled.askTop - (before.askTop as number)) <= 1, { before: before.askTop, settled: settled.askTop });
      say('the question is under the button', settled.qTop !== null && settled.askBottom !== null && settled.qTop >= settled.askBottom - 1, { questionTop: settled.qTop, askBottom: settled.askBottom });
    }
  } finally { await ctx.close().catch(() => {}); }
  done(`L12 ${w}x${h}`, bad);
});

/* ═════════════ L13 chart text (#3560): pictures for the eye ═════════════ */
for (const [w, h] of [[390, 844], [1280, 800]] as Array<[number, number]>) for (const theme of THEMES) test(`L13 ${w}x${h} ${theme}: the chart, for the eye (zone and band labels have no blue chip)`, async ({ browser }) => {
  test.setTimeout(120_000);
  const { say, info, bad } = checks(`L13 ${w}x${h} ${theme}`);
  const { ctx, page } = await visitor(browser, { w, h, theme, phone: w < 600 });
  try {
    await go(page, '/arena?coin=btc&tf=1h', 9000);
    const chart = page.locator('[data-arena-part="chart"]').first();
    say('the chart is on the page and has a size', (await chart.boundingBox()) !== null, { box: await chart.boundingBox() });
    await chart.screenshot({ path: `qa/.shots/live2612-chart-${w}-${theme}.png` }).catch(() => {});
    info('by eye', `qa/.shots/live2612-chart-${w}-${theme}.png: support and resistance tags, any strategy zone or band label: plain text on the chart ground, no blue chip and no border (pick Supply and Demand, then Fair value gap, to see the zones)`);
  } finally { await ctx.close().catch(() => {}); }
  done(`L13 ${w}x${h} ${theme}`, bad);
});

/* ═════════════ L14 the news bar's buttons (#3527) ═════════════ */
const TICKER_ROW = { dedup_key: 'live-2612-fixture-1', headline: 'Live check fixture: BTC breaks range on thin liquidity', source: 'Live check', published_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(), severity: 'red', cat: 'markets', link: null, image: null };
for (const [w, h] of [[1440, 900], [768, 900], [390, 844]] as Array<[number, number]>) test(`L14 ${w}: the ticker bar is 25 px and its pause and hide buttons are whole`, async ({ browser }) => {
  test.setTimeout(90_000);
  const { say, bad } = checks(`L14 ${w}`);
  const { ctx, page } = await visitor(browser, { w, h, phone: w < 600 });
  try {
    /* a red story is stood in INSIDE THE BROWSER (the news read is answered locally); nothing is sent or written */
    await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([TICKER_ROW]) }));
    await page.addInitScript(() => { try { localStorage.removeItem('lhq_ticker_dismissed_ts'); } catch { /* private */ } });
    await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page.waitForSelector('.news-ticker', { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const bar = document.querySelector('.news-ticker') as HTMLElement | null; if (!bar) return null; const b = bar.getBoundingClientRect();
      const btns = Array.from(bar.querySelectorAll('.ticker-close')) as HTMLElement[];
      return { barH: Math.round(b.height * 100) / 100, barBottom: b.bottom, buttons: btns.map((el) => { const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2; const e = document.elementFromPoint(cx, r.bottom - 0.5); return { w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100, bottom: r.bottom, hitLast: !!e && (e === el || el.contains(e)) }; }) };
    });
    say('the ticker bar is on the page (the stood-in red story shows it)', m !== null, { found: m !== null });
    if (m) {
      say('the bar is 25 px high', Math.abs(m.barH - 25) <= 0.05, { barH: m.barH });
      say('both buttons (pause and hide) are there', m.buttons.length === 2, { buttons: m.buttons.length });
      say('each button\'s bottom edge is not below the bar\'s bottom edge', m.buttons.every((b) => b.bottom <= m.barBottom + 0.01), { barBottom: m.barBottom, bottoms: m.buttons.map((b) => b.bottom) });
      say('the last pixel of each button is the button itself (its hit area is not cut off)', m.buttons.every((b) => b.hitLast), { hits: m.buttons.map((b) => b.hitLast) });
      say('each is at least 24 x 24 px', m.buttons.every((b) => b.w >= 24 && b.h >= 24), { sizes: m.buttons.map((b) => [b.w, b.h]) });
    }
  } finally { await ctx.close().catch(() => {}); }
  done(`L14 ${w}`, bad);
});

/* ═════════════ L15 the Morning Briefing (#3553) ═════════════ */
const textOfHtml = (html: string) => html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
const SCRIPT_RE: Record<Lang, RegExp> = { ko: /[가-힯]/g, zh: /[一-鿿]/g, ru: /[Ѐ-ӿ]/g, en: /[Ѐ-ӿ가-힯一-鿿]/g };
test('L15a. /briefing is drawn by the server in the visitor\'s language (the cookie), English for English', async ({ request }) => {
  const { say, info, bad } = checks('L15a');
  for (const l of LANGS) {
    const res = await getGuarded(request, '/briefing', { headers: { cookie: `lhq_lang=${l}` } });
    const html = await res.text(); const text = textOfHtml(html);
    const letters = (text.match(SCRIPT_RE[l]) ?? []).length;
    say(`${l}: answers 200`, res.status() === 200, { status: res.status() });
    if (l === 'en') say('en: no Cyrillic, Hangul or Han text in the server\'s page', letters === 0, { foreign: letters });
    else say(`${l}: the server's own page already carries ${l} text (30 letters or more) before any script runs`, letters >= 30, { letters });
    if (l === 'ru') { const cc = res.headers()['cache-control'] ?? ''; say('a page that reads the cookie is not shared from a cache (private or no-store), as the PR says', /private|no-store/i.test(cc), { cacheControl: cc }); info('the page is noindex by design (PR)', res.headers()['x-robots-tag'] ?? 'in the HTML'); }
  }
  done('L15a', bad);
});
for (const [lang, w, h] of [['ru', 390, 844], ['ru', 768, 1024], ['ru', 1280, 800], ['ru', 1440, 900], ['en', 390, 844], ['en', 1280, 800]] as Array<[Lang, number, number]>) test(`L15b ${lang} ${w}: /briefing keeps its layout while it loads`, async ({ browser }) => {
  test.setTimeout(120_000);
  const { say, bad } = checks(`L15b ${lang} ${w}`);
  const { ctx, page } = await visitor(browser, { w, h, lang, phone: w < 600, sampler: true });
  try {
    await go(page, '/briefing', 9000);
    const { frames, cls } = await readSampler(page);
    say('layout shift over the load is at most 0.1', cls <= 0.1, { cls });
    const sc = frames.filter((f) => f.sc !== null).map((f) => f.sc as number);
    say('the session countdown card keeps its height from its first frame', sc.length === 0 || spread(sc) <= 1, { frames: sc.length, min: sc.length ? Math.min(...sc) : null, max: sc.length ? Math.max(...sc) : null });
  } finally { await ctx.close().catch(() => {}); }
  done(`L15b ${lang} ${w}`, bad);
});

/* ═════════════ the Journal is hidden; and every page x language x width x theme ═════════════ */
test('SW0. the Journal is a hidden page: a GET answers a redirect to /dashboard', async ({ request }) => {
  const { say, bad } = checks('SW0');
  const res = await getGuarded(request, '/journal', { maxRedirects: 0 });
  say('/journal answers 307 or 308 to /dashboard', [307, 308].includes(res.status()) && /\/dashboard$/.test(res.headers().location ?? ''), { status: res.status(), location: res.headers().location ?? null });
  done('SW0', bad);
});

const PAGES = ['/arena', '/news', '/alerts', '/upgrade', '/terms'] as const;
const WIDTHS: Array<[number, number]> = [[390, 844], [768, 1024], [1280, 800]];
for (const lang of LANGS) for (const [w, h] of WIDTHS) for (const theme of THEMES) test(`SW ${lang} ${w} ${theme}: the five pages are served, fit the window and have real text`, async ({ browser }) => {
  test.setTimeout(240_000);
  const { say, info, bad } = checks(`SW ${lang} ${w} ${theme}`);
  const { ctx, page } = await visitor(browser, { w, h, theme, lang, phone: w < 600 });
  try {
    for (const path of PAGES) {
      const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(2500);
      const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, vw: innerWidth, text: (document.body.innerText || '').trim().length }));
      say(`${path}: answered ${res?.status()}`, !!res && res.status() === 200, { status: res?.status(), served: new URL(page.url()).pathname });
      say(`${path}: no sideways scroll`, m.scroll <= m.vw + 1, { scrollWidth: m.scroll, vw: m.vw });
      say(`${path}: real text on the page`, m.text > 200, { characters: m.text });
      if (new URL(page.url()).pathname !== path) info(`${path}: served another path (a sign-in step)`, new URL(page.url()).pathname);
    }
  } finally { await ctx.close().catch(() => {}); }
  done(`SW ${lang} ${w} ${theme}`, bad);
});
