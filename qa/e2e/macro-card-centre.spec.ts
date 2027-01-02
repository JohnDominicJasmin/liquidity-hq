/* THE GLOBAL MACRO CONTEXT CARD IN THE CENTRE OF THE DASHBOARD (owner's order of 2 Jan 2027; Dev's branch fix/macro-card-in-the-centre-and-its-close-day). Hosted: ci.yml with base_url = the dev test site, desktop project.
 * EACH CASE opens /dashboard twice: FIRST with a clean browser store (a fresh context), SECOND in a new tab of the same context, with the stored reading (localStorage lhq_macro_context). Cases: 1280 and 390, each as Pro (account A) and as Free (account B), and signed out at 1280.
 * PRINTED per visit ([MACRO] lines): the card's height and data-state at its FIRST paint and when SETTLED (and every state change with its time), its place (the block before it must be the Market Read section, and the block after), the layout shift in the first 15 s (total, and how much of it comes from nodes BELOW the card: a shift entry counts as "below" in the share of its sources whose previous top lay at or under the card's top), sideways scroll yes/no.
 * HARD (problems fail the run): the page opens (HTTP 200) and the card is in it within 30 s; the block before the card is the Market Read; no sideways scroll; as Pro the card settles on data-state "ready" and as Free / signed out on "locked"; no "-0.00%" anywhere in the card; DXY, VIX, Gold, Oil (WTI) and 10Y Yield each show a change (10Y: a second percentage beside its value); the close-day stamps are the NEW YORK weekday of each quote older than 4 hours, worked out HERE from the stored quote times (Thu for 31 Dec), never from the app's own code.
 * PICTURES (attached and written to qa/pictures): the whole first screen and the card alone, 1280 and 390, Pro and Free. The Pro pictures are for the owner: taken from the page as it is, the account's name and address are masked where the page shows them (the mask list is printed); no test wording is added to the page. */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.E2E_BASE_URL || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only: a hosted run (base_url set) or the local-database workflow (local build)');
const SITE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the cell sets its own windows'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[MACRO] ${s}`);
const problems: string[] = [];
const STALE_AFTER_MS = 4 * 3600_000;

/** runs before the page's own scripts: the layout-shift recorder and a per-frame sampler of the card (height, data-state, top) */
const observers = () => {
  const w = window as unknown as { __ls: Array<{ v: number; t: number; input: boolean; src: Array<{ py: number; cy: number }> }>; __m: { first: unknown; last: { s: string | null; top: number } | null; trans: unknown[] } };
  w.__ls = []; w.__m = { first: null, last: null, trans: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; startTime: number; hadRecentInput: boolean; sources?: Array<{ previousRect: DOMRect; currentRect: DOMRect }> }>) w.__ls.push({ v: e.value, t: Math.round(e.startTime), input: e.hadRecentInput, src: (e.sources ?? []).map((s) => ({ py: Math.round(s.previousRect.y), cy: Math.round(s.currentRect.y) })) }); }).observe({ type: 'layout-shift', buffered: true } as PerformanceObserverInit); } catch { /* not supported */ }
  const tick = () => { const el = document.querySelector('.macro-main-card'); if (el) { const r = el.getBoundingClientRect(); const rec = { t: Math.round(performance.now()), h: Math.round(r.height), top: Math.round(r.top + window.scrollY), s: el.getAttribute('data-state') }; if (!w.__m.first) w.__m.first = rec; if (!w.__m.last || w.__m.last.s !== rec.s) w.__m.trans.push(rec); w.__m.last = rec; } if (performance.now() < 20_000) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};
type Visit = { status: number; first: { t: number; h: number; s: string | null } | null; settled: { h: number; s: string | null }; trans: Array<{ t: number; h: number; s: string | null }>; prev: string; next: string; prevIsMarketRead: boolean; cls: number; below: number; sideways: boolean; text: string; stamps: string[]; asOf: Record<string, number | null> | null };
async function visit(page: Page, open: (p: Page) => Promise<number>): Promise<Visit | null> {
  await page.addInitScript(observers); const status = await open(page);
  if (status !== 200) throw new Error(`the page did not open (HTTP ${status})`);
  const card = page.locator('.macro-main-card').first();
  try { await card.waitFor({ state: 'attached', timeout: 30_000 }); } catch { throw new Error('the page did not open (HTTP 200 but the macro card is not in the page after 30 s)'); }
  await page.waitForFunction(() => { const s = document.querySelector('.macro-main-card')?.getAttribute('data-state'); return !!s && s !== 'loading'; }, undefined, { timeout: 40_000 }).catch(() => undefined);   /* settled = no longer loading */
  await page.waitForFunction(() => performance.now() > 15_500, undefined, { timeout: 30_000 }).catch(() => undefined);   /* the whole first 15 s are in */
  return page.evaluate(() => {
    const w = window as unknown as { __ls: Array<{ v: number; t: number; input: boolean; src: Array<{ py: number }> }>; __m: { first: { t: number; h: number; s: string | null } | null; last: { s: string | null; top: number; h: number } | null; trans: Array<{ t: number; h: number; s: string | null }> } };
    const el = document.querySelector('.macro-main-card') as HTMLElement; const r = el.getBoundingClientRect(); const top = Math.round(r.top + window.scrollY); const prev = el.previousElementSibling as HTMLElement | null, next = el.nextElementSibling as HTMLElement | null;
    const within = w.__ls.filter((e) => !e.input && e.t <= 15_000); let cls = 0, below = 0; for (const e of within) { cls += e.v; const n = e.src.length; if (n) below += e.v * (e.src.filter((s) => s.py >= top - 1).length / n); }
    const cache = (() => { try { const raw = localStorage.getItem('lhq_macro_context'); const j = raw ? JSON.parse(raw) as { data?: { asOf?: Record<string, number | null> } } : null; return j?.data?.asOf ?? null; } catch { return null; } })();
    return { status: 200, first: w.__m.first, settled: { h: Math.round(r.height), s: el.getAttribute('data-state') }, trans: w.__m.trans, prev: (prev?.className?.toString() ?? '') + ' | ' + (prev?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 60), next: (next?.className?.toString() ?? '') + ' | ' + (next?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 60), prevIsMarketRead: !!prev && prev.matches('section.mr, .mr'), cls: Math.round(cls * 1000) / 1000, below: Math.round(below * 1000) / 1000, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, text: el.innerText, stamps: [...el.querySelectorAll('[data-testid="macro-stamp"]')].map((e) => (e as HTMLElement).innerText.trim()), asOf: cache } as Visit;
  });
}
const NY_DAY = (ms: number) => new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/New_York' });
function judge(label: string, who: 'pro' | 'free' | 'out', v: Visit) {
  say(`${label}: first paint h=${v.first?.h ?? '?'} state=${v.first?.s ?? '?'} at ${v.first?.t ?? '?'} ms; settled h=${v.settled.h} state=${v.settled.s}; changes ${JSON.stringify(v.trans)}; before the card: ${JSON.stringify(v.prev)}; after: ${JSON.stringify(v.next)}; layout shift first 15 s ${v.cls} of which from nodes below the card ${v.below}; sideways scroll ${v.sideways ? 'YES' : 'no'}`);
  if (!v.prevIsMarketRead) problems.push(`${label}: the block before the card is not the Market Read (${v.prev})`); if (v.sideways) problems.push(`${label}: the page scrolls sideways`);
  const want = who === 'pro' ? 'ready' : 'locked'; if (v.settled.s !== want) problems.push(`${label}: settled on data-state "${v.settled.s}", wanted "${want}"`);
  if (who !== 'pro') return;
  const text = v.text; if (/-0\.00%/.test(text)) problems.push(`${label}: "-0.00%" is printed in the card`);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean); const pct = /[+\-−]?\d+\.\d{2}%/g;
  for (const [name, re, need] of [['DXY', /^DXY$/i, 1], ['VIX', /^VIX$/i, 1], ['Gold', /^Gold$/i, 1], ['Oil (WTI)', /^Oil \(WTI\)$/i, 1], ['10Y Yield', /^10Y Yield$/i, 2]] as Array<[string, RegExp, number]>) {
    const at = lines.findIndex((l) => re.test(l)); if (at < 0) { problems.push(`${label}: no "${name}" reading in the card`); continue; }
    const near = lines.slice(at, at + 5).join(' '); const toks = near.match(pct) ?? []; say(`${label}: ${name}: ${JSON.stringify(lines.slice(at, at + 4))}`);
    if (toks.length < need) problems.push(`${label}: ${name} shows no change (${JSON.stringify(lines.slice(at, at + 4))})`);
  }
  if (v.asOf) { const now = Date.now(); const expected = Object.values(v.asOf).filter((x): x is number => typeof x === 'number' && x > 0 && now - x > STALE_AFTER_MS).map(NY_DAY).sort(); const got = v.stamps.map((s) => /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/.exec(s)?.[1] ?? '?').sort();
    say(`${label}: close-day stamps ${JSON.stringify(v.stamps)}; expected New York days from the stored quote times ${JSON.stringify(expected)}`); if (JSON.stringify(expected) !== JSON.stringify(got)) problems.push(`${label}: the close-day stamps ${JSON.stringify(got)} are not the New York days of the quotes ${JSON.stringify(expected)}`);
  } else say(`${label}: no stored reading to work the close days from`);
}
async function pictures(page: Page, who: string, w: number) {
  /* the account's name and address are masked where the page shows them; nothing is added to the page */
  const maskSel = ['[data-testid*="user" i]', '[data-testid*="account" i]', '[class*="avatar" i]', '[class*="user-email" i]', '[class*="usermenu" i]', 'header [class*="email" i]']; const masks = maskSel.map((s) => page.locator(s)); const counts = await Promise.all(masks.map((m) => m.count().catch(() => 0)));
  say(`pictures ${who} ${w}: masked elements per selector ${JSON.stringify(Object.fromEntries(maskSel.map((s, i) => [s, counts[i]])))}`);
  const screen = await page.screenshot({ mask: masks, maskColor: '#888' }); writeFileSync(`${DIR}/macro-${who}-${w}-screen.png`, screen); await test.info().attach(`macro ${who} ${w} first screen`, { body: screen, contentType: 'image/png' });
  const card = await page.locator('.macro-main-card').first().screenshot({ mask: masks, maskColor: '#888' }).catch(() => null); if (card) { writeFileSync(`${DIR}/macro-${who}-${w}-card.png`, card); await test.info().attach(`macro ${who} ${w} card`, { body: card, contentType: 'image/png' }); }
}
/** A Pro visit with the two macro routes answered by the test (a local build has no market numbers and no AI text, so the card would be hidden): 'text' = numbers and the AI text; 'notext' = numbers, the text failed (empty). Quote times are Thursday 31 Dec 2026, 21:00 UTC, so the close stamps read Thu. */
const QUOTE_AT = Date.UTC(2026, 11, 31, 21, 0);
const MACRO_BODY = (text: boolean) => JSON.stringify({ dxy: 98.42, dxyChg: -0.31, vix: 17.69, vixChg: 5.17, gold: 4312, goldChg: 1.56, oil: 58.4, oilChg: 5.6, tnx: 4.17, tnxChg: 0.4, goldOilRatio: 73.8, asOf: { dxy: QUOTE_AT, vix: QUOTE_AT, gold: QUOTE_AT, oil: QUOTE_AT, tnx: QUOTE_AT }, analysis: text ? 'MACRO_SIGNAL:\nRISK_OFF\n\nMACRO_ANALYSIS:\nThe dollar is softer while volatility rose on the day; gold and oil both rose.\n\nCRYPTO_IMPLICATIONS:\nRisk assets can stay under pressure while volatility is bid; a weaker dollar helps at the margin.\n\nWATCH_LEVEL:\nDXY 98.00' : '' });
async function runCase(browser: Browser, label: string, who: 'pro' | 'free' | 'out', w: number, h: number, phone: boolean, stub: 'text' | 'notext' | null = null) {
  const opts = { viewport: { width: w, height: h }, theme: 'dark' as const, ...(phone ? { context: { hasTouch: true, isMobile: true } } : {}) };
  const ctx = who === 'out' ? await browser.newContext({ viewport: { width: w, height: h }, baseURL: SITE(), colorScheme: 'dark' }) : await signedInContext(browser, who === 'pro' ? 'a' : 'b', opts);
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  if (stub) await ctx.route(/\/api\/macro-context/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: MACRO_BODY(stub === 'text') }));
  const open = async (p: Page) => { if (who === 'out') { const r = await p.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 60_000 }); return r?.status() ?? 0; } await gotoSignedIn(p, '/dashboard'); return 200; };
  try {
    const p1 = await ctx.newPage(); const v1 = await visit(p1, open); if (v1) judge(`${label} FIRST (clean store)`, who, v1); if (v1 && who !== 'out') await pictures(p1, label.replace(/\s+/g, '-'), w);
    const p2 = await ctx.newPage(); const v2 = await visit(p2, open); if (v2) { judge(`${label} SECOND (stored reading)`, who, v2); if (who === 'pro' && v2.first && v2.first.s !== 'ready') problems.push(`${label} SECOND: with the stored reading the card's FIRST paint is "${v2.first.s}", wanted "ready"`); }
  } catch (e) { problems.push(`${label}: ${(e as Error).message}`); } finally { await ctx.close().catch(() => undefined); }
}
for (const [w, h, phone] of [[1280, 900, false], [390, 844, true]] as Array<[number, number, boolean]>) for (const who of ['pro', 'free'] as const) test(`M. ${who} at ${w}`, async ({ browser }) => { await runCase(browser, `${who} ${w}`, who, w, h, phone); });
for (const [w, h, phone] of [[1280, 900, false], [390, 844, true]] as Array<[number, number, boolean]>) for (const stub of ['text', 'notext'] as const) test(`M. pro at ${w}, macro routes answered: ${stub === 'text' ? 'numbers and AI text' : 'numbers, the text failed'}`, async ({ browser }) => { await runCase(browser, `pro ${w} ${stub}`, 'pro', w, h, phone, stub); });
test('M. signed out at 1280', async ({ browser }) => { await runCase(browser, 'signed out 1280', 'out', 1280, 900, false); });
test('RESULT', async () => { say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
