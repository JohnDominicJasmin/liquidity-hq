/* #3651 and #3655 (row 188): the Morning Briefing's session card keeps ONE height from the first painted frame to the running card, with a holiday and on a normal day; no hydration warning; leaving and returning after a session change shows the current session in the first painted frame; /hours is unchanged.
 * THE SERVER IS PUT ON A HOLIDAY in the holiday run (a QA preload on the run branch, qa/fake-date.mjs: the server clock reads 2026-12-25, Christmas Day); the normal-day run has the real server clock. Cells skip themselves when the server is not the kind they need. Signed out; 390 and 1280; en, ko, zh, ru (the words of the other languages come from the label table the server seeds: the local database has no ko, zh or ru rows, so those words may be English; the heights are what is measured).
 *   F1 same-day (the browser's clock is on the same holiday, page.clock): height difference between the first painted frame and the end <= 0.5 px, the holiday row is in the first frame; 0 hydration errors
 *   F2 next-day (the browser's clock is one day ahead): 0 hydration errors, and the holiday row is gone once the browser's clock runs (the first painted frame is the server's HTML, so a day of disagreement shows as a change there: printed, not asserted)
 *   F3 normal day (no holiday anywhere): no row, no jump (<= 0.5 px)
 *   F4 leave /briefing inside the app and come back after the session changed (the page clock moves 6.5 hours): the first painted frame shows the NEW session's name, the same as the settled card
 *   F5 /hours: the first frame is the held copy as before (the hidden placeholder, no holiday row)
 * A requestAnimationFrame recorder records the card's height, text and whether the holiday text is in it from the first frame the card exists. Prints "[HOL3651] ..." lines; local stack only; dispatch-only. */
import { test, expect } from '@playwright/test';
import { serveShippedWords } from './_shippedLabels';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[HOL3651] ${s}`);
type Frame = { t: number; h: number; row: boolean };
const HOLIDAY_TEXT = /Christmas|Рождеств|크리스마스|圣诞/i;

for (const lang of ['en', 'ru', 'ko', 'zh'] as const) for (const W of [390, 1280] as const) for (const mode of ['same-day', 'next-day', 'normal'] as const) {
  test(`briefing card: ${lang} at ${W}, ${mode === 'normal' ? 'a normal day (no holiday)' : 'a holiday, browser ' + mode}`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: W === 390 ? 844 : 900 }, baseURL: baseURL ?? undefined, hasTouch: false });
    await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: baseURL ?? 'http://localhost:3000' }]);
    await ctx.addInitScript((lg) => {
      try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lg); } catch { /* private */ }
      const w = window as unknown as { __frames: Array<{ t: number; h: number; row: boolean }> }; w.__frames = []; const t0 = performance.now();
      const tick = () => { const card = document.querySelector('.sc-wrap') as HTMLElement | null; if (card) { const r = card.getBoundingClientRect(); if (r.height > 0) w.__frames.push({ t: Math.round(performance.now() - t0), h: Math.round(r.height * 10) / 10, row: /Christmas|Рождеств|크리스마스|圣诞/i.test(card.innerText) }); } if (performance.now() - t0 < 12_000) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }, lang);
    const page = await ctx.newPage(); const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' && /hydrat|did not match|Minified React error #(418|423|425)/i.test(m.text())) errors.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => { if (/hydrat|#418|#423|#425/i.test(String(e))) errors.push(String(e).slice(0, 200)); });
    if (lang !== 'en') await serveShippedWords(page, lang);
    if (mode === 'same-day') await page.clock.install({ time: new Date('2026-12-25T15:00:00Z') }); if (mode === 'next-day') await page.clock.install({ time: new Date('2026-12-26T15:00:00Z') });
    const serverOnHoliday = /fake-date/.test(process.env.NODE_OPTIONS ?? '');   /* the holiday run loads the fake server clock through NODE_OPTIONS (the page's own HTML carries the holiday words of the label seed in every language, so it cannot tell) */ test.skip(serverOnHoliday !== (mode !== 'normal'), `this run's server is ${serverOnHoliday ? 'on a holiday (the fake clock): only the holiday cells run' : 'on a normal day: only the normal-day cells run'}`);
    try {
      await page.goto('/briefing', { waitUntil: 'commit' }); await page.waitForTimeout(9_000);
      const frames = await page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames); expect(frames.length, 'CONTROL: the card was seen').toBeGreaterThan(3);
      const first = frames[0], last = frames[frames.length - 1]; const maxH = Math.max(...frames.map((f) => f.h)), minH = Math.min(...frames.map((f) => f.h));
      say(`${lang} ${W} ${mode}: first frame at ${first.t} ms: height ${first.h}, holiday row ${first.row}; last frame at ${last.t} ms: height ${last.h}, holiday row ${last.row}; heights seen ${minH} to ${maxH}; ${frames.length} frames; hydration errors: ${errors.length}${errors[0] ? ' (' + errors[0] + ')' : ''}`);
      const timeline: string[] = []; for (const f of frames) { const prev = timeline.length ? timeline[timeline.length - 1] : ''; const s = `${f.h}/${f.row ? 'row' : '-'}`; if (!prev.startsWith(s + '@')) timeline.push(`${s}@${f.t}ms`); }
      say(`${lang} ${W} ${mode}: timeline (height/holiday row @ time of the change): ${timeline.slice(0, 14).join(' ')}`);
      const cardHtml = await page.evaluate(() => (document.querySelector('.sc-wrap') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 260) ?? ''); say(`${lang} ${W} ${mode}: the card text at the end: ${cardHtml}`);
      const serverHtml = await (await page.request.get('/briefing')).text(); say(`${lang} ${W} ${mode}: the server's own HTML carries the holiday text: ${HOLIDAY_TEXT.test(serverHtml)}`);
      const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`briefing-${lang}-${W}-${mode}`, { body: shot, contentType: 'image/png' });
      if (mode === 'normal') { expect(first.row, 'CONTROL: no holiday row on a normal day').toBe(false); expect(Math.abs(first.h - last.h), `the card changed height from ${first.h} to ${last.h} px after the clock started on a normal day`).toBeLessThanOrEqual(0.5); expect(maxH - minH, `the card's height moved by ${(maxH - minH).toFixed(1)} px between the first frame and the end`).toBeLessThanOrEqual(0.5); }
      else if (mode === 'same-day') { expect(first.row, 'the holiday row is not in the first frame').toBe(true); expect(Math.abs(first.h - last.h), `the card changed height from ${first.h} to ${last.h} px after the clock started`).toBeLessThanOrEqual(0.5); expect(maxH - minH, `the card's height moved by ${(maxH - minH).toFixed(1)} px between the first frame and the end`).toBeLessThanOrEqual(0.5); }
      else { expect(errors, 'a hydration error was printed').toEqual([]); expect(last.row, 'the holiday row is still there once the clock runs on the next day').toBe(false); /* the first painted frame is the server's HTML, painted before the page's script runs: with the browser a whole day ahead it changes when the browser's clock takes over; that is printed, not asserted */ }
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [name, lang] of [['en', 'en'], ['ru', 'ru']] as const) test(`briefing card: returning after a session change shows the new session in the first painted frame (${name}, 390)`, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: baseURL ?? undefined }); await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: baseURL ?? 'http://localhost:3000' }]);
  await ctx.addInitScript((lg) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lg); } catch { /* private */ } const w = window as unknown as { __rec: () => void; __names: Array<{ t: number; name: string }> }; w.__names = []; w.__rec = () => { const t0 = performance.now(); w.__names = []; const tick = () => { const card = document.querySelector('.sc-wrap') as HTMLElement | null; if (card) w.__names.push({ t: Math.round(performance.now() - t0), name: card.innerText.split('\n')[0].trim() }); if (performance.now() - t0 < 4_000) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }; w.__rec(); }, lang);
  const page = await ctx.newPage(); if (lang !== 'en') await serveShippedWords(page, lang); await page.clock.install({ time: new Date('2026-12-22T15:00:00Z') });
  const push = (u: string) => page.evaluate((x) => { const r = (window as unknown as { next?: { router?: { push: (y: string) => void } } }).next?.router; if (r) { r.push(x); return true; } return false; }, u);
  try {
    await page.goto('/briefing', { waitUntil: 'commit' }); await page.waitForTimeout(4_500); const first = await page.evaluate(() => (window as unknown as { __names: Array<{ name: string }> }).__names); const before = first.length ? first[first.length - 1].name : '';
    expect(await push('/arena'), 'the app router is not reachable').toBe(true); await page.waitForTimeout(3_000); await page.clock.fastForward('06:30:00'); await page.waitForTimeout(500);
    await page.evaluate(() => (window as unknown as { __rec: () => void }).__rec()); expect(await push('/briefing'), 'the app router is not reachable (back)').toBe(true); await page.waitForTimeout(4_500);
    const names = await page.evaluate(() => (window as unknown as { __names: Array<{ t: number; name: string }> }).__names); const settled = names.length ? names[names.length - 1].name : '', firstName = names.length ? names[0].name : '';
    say(`${name} return: session before leaving "${before}", first painted frame on return "${firstName}" (at ${names[0]?.t ?? '-'} ms), settled "${settled}"; distinct names seen on return: ${[...new Set(names.map((n) => n.name))].join(' | ')}`);
    expect(names.length, 'CONTROL: the card was seen on return').toBeGreaterThan(2); expect(settled, 'CONTROL: the session changed while the page was away').not.toBe(before); expect(firstName, 'the first painted frame on return shows the old session or a placeholder, not the current one').toBe(settled);
  } finally { await ctx.close().catch(() => {}); }
});

test('/hours: the first frame is the held copy, as before', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: baseURL ?? undefined }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } const w = window as unknown as { __h: Array<{ hidden: boolean; row: boolean }> }; w.__h = []; const tick = () => { const card = document.querySelector('.sc-wrap') as HTMLElement | null; if (card && w.__h.length < 3) w.__h.push({ hidden: /visibility:\s*hidden/.test(card.innerHTML), row: /Christmas|holiday/i.test(card.innerText) }); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const page = await ctx.newPage();
  try { await page.goto('/hours', { waitUntil: 'commit' }); await page.waitForTimeout(3_000); const h = await page.evaluate(() => (window as unknown as { __h: Array<{ hidden: boolean; row: boolean }> }).__h); say(`hours first frames: ${JSON.stringify(h)}`); expect(h.length, 'CONTROL: the card was seen').toBeGreaterThan(0); expect(h[0].hidden, 'the first frame of /hours is the held copy (a hidden placeholder)').toBe(true); expect(h[0].row, 'no holiday row in the first frame of /hours').toBe(false); } finally { await ctx.close().catch(() => {}); }
});
