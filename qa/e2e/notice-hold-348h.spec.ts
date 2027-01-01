import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { FIXTURES, signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* ROW 348, IN A BROWSER (PM, 1 Jan): the notice rows' room is held from the first paint when this device remembers them (lib/noticeHold.ts, components/NoticeRows.tsx, the head script in components/RootDocument.tsx). Runner build, local database, phone windows 360 x 800 and 390 x 844 with touch, /arena?coin=btc&tf=1h, the synthetic price feed installed.
 *   H0 which fixture (B, T, C) shows a notice row on this build is found first and printed; none = "case not reached"
 *   H1 SECOND LOAD (the first load remembers the rows' height in localStorage "lhq_notice_hold"): layout shift (PerformanceObserver layout-shift, no recent input) under 0.05 over the load, and the chart keeps its height (from the first frame that has it to 9 s later, at most 2 px)
 *   H2 the row closed (its x), then a reload: the key is gone, no held room (html[data-notice-hold] never set) and no empty strip (the rows' wrapper is 0 px in every sample)
 *   H3 another ACCOUNT on the same device (the key names Free account's id, the page is Pro's) and another LANGUAGE (the key says ru, the page en): no hold at any sample, and the chart keeps its height
 *   H4 the plan read answers 500 (GET user_subscriptions): the held room is gone within 5 s (the cap) plus 1 s
 *   H5 PRO: nothing is held on the first or second load and nothing is remembered
 * Samples are taken every 100 ms from the first script of the page for 9 s. Control on the release build: H1 red (no hold, layout shift). Dispatch-only. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const KEY = 'lhq_notice_hold';
const URL_ARENA = '/arena?coin=btc&tf=1h';
type Sample = { t: number; hold: boolean; nr: number; chart: number; nh: string };
const SAMPLER = () => {
  const w = window as unknown as { __cls: number; __samples: Array<{ t: number; hold: boolean; nr: number; chart: number; nh: string }> };
  w.__cls = 0; w.__samples = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no support */ }
  const t0 = performance.now();
  const id = setInterval(() => {
    const t = performance.now() - t0; const d = document.documentElement;
    w.__samples.push({ t, hold: d.hasAttribute('data-notice-hold'), nr: Math.round(document.querySelector('.notice-rows')?.getBoundingClientRect().height ?? -1), chart: Math.round(document.querySelector('.klc-canvas')?.getBoundingClientRect().height ?? 0), nh: d.style.getPropertyValue('--notice-h') });
    if (t > 12_000) clearInterval(id);
  }, 100);
};
async function ctxFor(browser: Parameters<typeof signedInContext>[0], who: 'a' | 'b' | 'c' | 't', w: number, h: number, seed?: { uid: string; h: number; lang: string }) {
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  if (seed) await ctx.addInitScript(([k, s, ww]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ uid: s.uid, h: s.h, w: ww, lang: s.lang })); } catch { /* private */ } }, [KEY, seed, w] as [string, typeof seed, number]);
  await ctx.addInitScript(SAMPLER);
  return ctx;
}
async function load(ctx: BrowserContext, path = URL_ARENA) {
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await gotoSignedIn(page, path); await page.waitForTimeout(9500);
  const r = await page.evaluate((k) => { const x = window as unknown as { __cls: number; __samples: Array<{ t: number; hold: boolean; nr: number; chart: number; nh: string }> }; return { cls: x.__cls, samples: x.__samples, key: localStorage.getItem(k), nr: Math.round(document.querySelector('.notice-rows')?.getBoundingClientRect().height ?? -1) }; }, KEY);
  return { page, ...r };
}
const chartSpan = (s: Sample[]) => { const c = s.filter((x) => x.chart > 0).map((x) => x.chart); return c.length ? { first: c[0], last: c[c.length - 1], min: Math.min(...c), max: Math.max(...c) } : null; };
const holdMs = (s: Sample[]) => { const on = s.filter((x) => x.hold); return on.length ? { from: Math.round(on[0].t), to: Math.round(on[on.length - 1].t) } : null; };

for (const [w, h] of [[360, 800], [390, 844]] as const) test(`H0-H5 (348) ${w}x${h}: the notice rows' room is held on the second load and only then`, async ({ browser }) => {
  const problems: string[] = [];
  /* H0: the Free fixture that shows a notice row */
  let acct: 'b' | 't' | 'c' | null = null; const found: string[] = [];
  for (const who of ['b', 't', 'c'] as const) {
    const email = who === 'b' ? FIXTURES.bEmail : who === 'c' ? FIXTURES.cEmail : FIXTURES.tEmail; if (!email) { found.push(`${who}: no credentials`); continue; }
    const ctx = await ctxFor(browser, who, w, h);
    try { const r = await load(ctx); found.push(`${who}: rows ${r.nr} px, key ${r.key}`); if (r.nr > 0 && !acct) acct = who; } catch (e) { found.push(`${who}: ${(e as Error).message.slice(0, 80)}`); } finally { await ctx.close(); }
  }
  console.log(`[HOLD] ${w}x${h} H0: ${found.join(' | ')} -> using ${acct}`);
  expect(acct, `CASE NOT REACHED: no Free fixture shows a notice row on this build (${found.join(' | ')})`).not.toBeNull();
  const who = acct!;
  /* H1 and H2 on one device (one context keeps its localStorage) */
  const dev = await ctxFor(browser, who, w, h); let uid = ''; let h1Last = 0;
  try {
    const first = await load(dev); await first.page.close();
    const stored = first.key ? (JSON.parse(first.key) as { uid: string; h: number; w: number; lang: string }) : null; uid = stored?.uid ?? '';
    console.log(`[HOLD] ${w}x${h} first load: rows ${first.nr} px, key ${first.key}, cls ${first.cls.toFixed(3)}, hold ${JSON.stringify(holdMs(first.samples))}`);
    const second = await load(dev); const cs = chartSpan(second.samples);
    console.log(`[HOLD] ${w}x${h} H1 second load: cls ${second.cls.toFixed(3)}, chart ${JSON.stringify(cs)}, hold ${JSON.stringify(holdMs(second.samples))}, rows at the end ${second.nr} px, key ${second.key}`);
    await second.page.screenshot({ path: `qa/pictures/hold-second-${w}.png` }).catch(() => undefined);
    if (!(second.cls < 0.05)) problems.push(`H1: layout shift ${second.cls.toFixed(3)} on the second load (limit 0.05)`);
    if (!cs || cs.max - cs.min > 2) problems.push(`H1: the chart height moved: ${JSON.stringify(cs)}`);
    h1Last = cs?.last ?? 0;
    /* H2: close the row, reload */
    const close = second.page.locator('.notice-rows button[aria-label*="lose" i], .notice-rows button[aria-label*="ismiss" i], .notice-rows [data-testid*="close" i], .notice-rows button:has-text("×"), .notice-rows button:has-text("✕")').first();
    if (await close.count() === 0) problems.push('H2: no close button found in the notice rows (case not reached)');
    else {
      await close.click().catch(() => undefined); await second.page.waitForTimeout(1500);
      const keyAfter = await second.page.evaluate((k) => localStorage.getItem(k), KEY); await second.page.close();
      const third = await load(dev); const holdOn = holdMs(third.samples); const maxNr = Math.max(...third.samples.filter((x) => x.nr >= 0).map((x) => x.nr), 0);
      console.log(`[HOLD] ${w}x${h} H2 after closing: key after close ${keyAfter}, reload: hold ${JSON.stringify(holdOn)}, widest notice-rows ${maxNr} px, cls ${third.cls.toFixed(3)}`);
      if (keyAfter) problems.push(`H2: the remembered height stayed after the row was closed (${keyAfter})`);
      if (holdOn) problems.push(`H2: room held after the row was closed (${JSON.stringify(holdOn)})`);
      if (maxNr > 0) problems.push(`H2: an empty strip: the rows' wrapper is ${maxNr} px with no row`);
      await third.page.close();
    }
  } finally { await dev.close(); }
  /* H3: another account, another language on the same device */
  if (uid) {
    for (const [label, seed, who2] of [['another account (key names the Free account, page is Pro)', { uid, h: 67, lang: 'en' }, 'a'], ['another language (key says ru, page en)', { uid, h: 67, lang: 'ru' }, who]] as Array<[string, { uid: string; h: number; lang: string }, 'a' | 'b' | 'c' | 't']>) {
      const c = await ctxFor(browser, who2, w, h, seed);
      try { const r = await load(c); const cs = chartSpan(r.samples); console.log(`[HOLD] ${w}x${h} H3 ${label}: hold ${JSON.stringify(holdMs(r.samples))}, chart ${JSON.stringify(cs)}, cls ${r.cls.toFixed(3)}`);
        if (who2 === 'a' && holdMs(r.samples)) problems.push(`H3 (${label}): room held for another account: ${JSON.stringify(holdMs(r.samples))}`);
        if (who2 !== 'a' && holdMs(r.samples)) problems.push(`H3 (${label}): room held for another language: ${JSON.stringify(holdMs(r.samples))}`);
        /* another account (Pro): the chart never moves. another language: nothing is held, so the chart may settle once, and must settle at the height of the settled page (the second load's) */
        if (who2 === 'a') { if (!cs || cs.max - cs.min > 2) problems.push(`H3 (${label}): wrong chart height: ${JSON.stringify(cs)}`); } else if (!cs || Math.abs(cs.last - h1Last) > 2) problems.push(`H3 (${label}): the chart ends at ${cs?.last} px, the settled page has ${h1Last} px`); } finally { await c.close(); }
    }
    /* H4: the plan read answers 500: the held room is gone within 5 s (+1) */
    const c4 = await ctxFor(browser, who, w, h, { uid, h: 67, lang: 'en' });
    try {
      await c4.route('**/rest/v1/*user_subscriptions*', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"stand-in: plan read refused"}' }) : r.fallback()));
      const r = await load(c4); const hm = holdMs(r.samples);
      console.log(`[HOLD] ${w}x${h} H4 plan read 500: hold ${JSON.stringify(hm)}, rows at the end ${r.nr} px, chart ${JSON.stringify(chartSpan(r.samples))}`);
      if (hm && hm.to > 6000) problems.push(`H4: the held room lasted ${hm.to} ms with the plan read refused (cap 5,000 ms)`);
      if (r.samples.some((x) => x.hold && x.t > 6000)) problems.push('H4: the room is still held after 6 s');
    } finally { await c4.close(); }
    /* H4b: the plan read NEVER answers: the cap ends the hold: gone within 5 s (+1) */
    const c4b = await ctxFor(browser, who, w, h, { uid, h: 67, lang: 'en' });
    try {
      await c4b.route('**/rest/v1/*user_subscriptions*', async (r) => { if (r.request().method() !== 'GET') return r.fallback(); await new Promise<void>(() => { /* never answers */ }); });
      const r = await load(c4b); const hm = holdMs(r.samples);
      console.log(`[HOLD] ${w}x${h} H4b plan read never answers: hold ${JSON.stringify(hm)}, chart ${JSON.stringify(chartSpan(r.samples))}`);
      if (!hm) problems.push('H4b case not reached: no room was held at all');
      else if (hm.to > 6000) problems.push(`H4b: the held room lasted ${hm.to} ms with a plan read that never answers (cap 5,000 ms)`);
    } finally { await c4b.close(); }
  } else problems.push('H3/H4 not reached: the first load remembered no height (control build: there is no hold)');
  /* H6 (PM, 1 Jan): a TURNED PHONE: the height was remembered at this width (portrait), the page is opened again at the landscape width (844 x ${w}): nothing held, no empty strip, and the chart settles at most once */
  if (uid) {
    const c6 = await ctxFor(browser, who, w, h, { uid, h: 67, lang: 'en' });
    try {
      await c6.addInitScript(() => { try { /* the seed above names the portrait width; this page is wider */ } catch { /* private */ } });
      const first = await c6.newPage(); await first.setViewportSize({ width: 844, height: w }); await installPaidAiFence(first); await installSyntheticSocket(first);
      await gotoSignedIn(first, URL_ARENA); await first.waitForTimeout(9500);
      const r6 = await first.evaluate((k) => { const x = window as unknown as { __cls: number; __samples: Array<{ t: number; hold: boolean; nr: number; chart: number; nh: string }> }; return { cls: x.__cls, samples: x.__samples, key: localStorage.getItem(k), iw: window.innerWidth }; }, KEY);
      const distinct = [...new Set(r6.samples.filter((x) => x.chart > 0).map((x) => x.chart))];
      console.log(`[HOLD] ${w}x${h} H6 turned phone (window now ${r6.iw} wide): hold ${JSON.stringify(holdMs(r6.samples))}, widest rows wrapper before the rows' own arrival ${Math.max(...r6.samples.filter((x) => x.t < 1500 && x.nr >= 0).map((x) => x.nr), 0)} px, distinct chart heights ${JSON.stringify(distinct)}, cls ${r6.cls.toFixed(3)}, key now ${r6.key}`);
      if (holdMs(r6.samples)) problems.push(`H6: room held after the phone was turned: ${JSON.stringify(holdMs(r6.samples))}`);
      if (distinct.length > 2) problems.push(`H6: the chart height changed ${distinct.length} times: ${JSON.stringify(distinct)}`);
      await first.screenshot({ path: `qa/pictures/hold-turned-${w}.png` }).catch(() => undefined);
    } finally { await c6.close(); }
  }
  /* H5: Pro */
  const pro = await ctxFor(browser, 'a', w, h);
  try {
    const one = await load(pro); await one.page.close(); const two = await load(pro);
    console.log(`[HOLD] ${w}x${h} H5 Pro: load 1 hold ${JSON.stringify(holdMs(one.samples))} key ${one.key}; load 2 hold ${JSON.stringify(holdMs(two.samples))} key ${two.key}, rows ${two.nr} px`);
    if (holdMs(one.samples) || holdMs(two.samples)) problems.push('H5: room held for a Pro account');
    if (one.key || two.key) problems.push(`H5: a Pro account remembered a height (${two.key})`);
  } finally { await pro.close(); }
  console.log(`[HOLD] ${w}x${h}: problems: ${problems.length ? problems.join(' || ') : 'none'}`);
  expect(problems, problems.join('\n')).toEqual([]);
});
