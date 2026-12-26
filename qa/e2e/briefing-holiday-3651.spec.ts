/* #3651 (row 188): on a market holiday the Morning Briefing's session card draws its holiday row in the FIRST frame, so it does not grow when its clock starts.
 * THE SERVER IS PUT ON A HOLIDAY: the run branch loads qa/fake-date.mjs into the Next server (the server clock reads 2026-12-25, Christmas Day), so /briefing is rendered on a holiday. Signed out, 390 x 844, English and Russian (the words of the Russian row come from the label table the server seeds: the local database has no Russian rows, so those words may be English; the heights are what is measured).
 *   F1 the browser's clock is on the SAME holiday (page.clock): the card's height in the first frame equals its height after the clock starts (difference at most 1 px), and the holiday row is there in the first frame
 *   F2 the browser is on the NEXT day (the real clock): no hydration error is printed (React's "did not match" / minified #418, #423, #425), the holiday row is in the first frame (the server's value), and it goes away once the clock runs
 * A requestAnimationFrame recorder (an init script) records the card's height and whether the holiday text is in it from the first frame the card exists. Prints "[HOL3651] ..." lines; local stack only; dispatch-only. */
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
    if (mode === 'same-day') await page.clock.install({ time: new Date('2026-12-25T15:00:00Z') });
    const serverOnHoliday = HOLIDAY_TEXT.test(await (await page.request.get('/briefing')).text()); test.skip(serverOnHoliday !== (mode !== 'normal'), `this run's server is ${serverOnHoliday ? 'on a holiday (the fake clock): only the holiday cells run' : 'on a normal day: only the normal-day cells run'}`);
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
      if (mode === 'normal') { expect(first.row, 'CONTROL: no holiday row on a normal day').toBe(false); expect(Math.abs(first.h - last.h), `the card changed height from ${first.h} to ${last.h} px after the clock started on a normal day`).toBeLessThanOrEqual(1); expect(maxH - minH, `the card's height moved by ${(maxH - minH).toFixed(1)} px between the first frame and the end`).toBeLessThanOrEqual(1); }
      else if (mode === 'same-day') { expect(first.row, 'the holiday row is not in the first frame').toBe(true); expect(Math.abs(first.h - last.h), `the card changed height from ${first.h} to ${last.h} px after the clock started`).toBeLessThanOrEqual(1); expect(maxH - minH, `the card's height moved by ${(maxH - minH).toFixed(1)} px between the first frame and the end`).toBeLessThanOrEqual(1); }
      else { expect(errors, 'a hydration error was printed').toEqual([]); expect(first.row, 'the holiday row is not in the first frame (the server\'s value)').toBe(true); expect(last.row, 'the holiday row is still there once the clock runs on the next day').toBe(false); }
    } finally { await ctx.close().catch(() => {}); }
  });
}
