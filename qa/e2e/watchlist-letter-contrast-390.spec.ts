/* ROW 390 (owner, 2 Jan 2027, live): in the Dashboard watchlist the setup letter F is drawn in the background colour (BTC, ETH, SOL, XRP, BNB in his picture, since 8 December). THE CELL: each letter A, B, C, D, F and "-" in the watchlist, both themes, normal row and selected row: the letter's ink against the row's REAL ground (the badge's own background where the page still paints one, else the row's, stacked over the page) must be at least 4.5. Signed out (nothing is written: a real watchlist row is cloned in the page, its badge set to each grade with the same class and the same inline colours the component gives that grade: lib/marketStore.ts computeCoinHealth + lib/healthGradeA11y.ts healthChipStyle), 1280. Then the badges that really stand in the list are measured too.
 * RED on today's live code for F and for nothing else (PM's rule): the table prints all 24 values so that "for nothing else" is read, not claimed. This cell proves no unit test (it opens the deployed page only). */
import { test, expect, type Page } from '@playwright/test';
import { measureElement, sweepPage } from './_contrast';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 300_000, mode: 'serial' });
const say = (s: string) => console.log(`[LETTERS] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const table: string[] = []; const problems: string[] = [];
const GRADES: Array<{ g: string; cls: string; color: string; invert: boolean }> = [
  { g: 'A', cls: 'grade-a', color: 'var(--amber)', invert: false }, { g: 'B', cls: 'grade-b', color: 'var(--green-2)', invert: false }, { g: 'C', cls: 'grade-c', color: 'var(--txt2)', invert: false },
  { g: 'D', cls: 'grade-d', color: 'var(--orange)', invert: false }, { g: 'F', cls: 'grade-f', color: 'var(--txt2)', invert: true }, { g: '-', cls: 'grade-c', color: 'var(--txt2)', invert: false },
];
async function open(page: Page, theme: 'dark' | 'light') {
  await page.addInitScript({ content: `window.__measure = ${measureElement.toString()}; window.__sweep = ${sweepPage.toString()};` });
  await page.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq-design-mode', 'terminal'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }, theme);
  const r = await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 60_000 }); if ((r?.status() ?? 0) !== 200) throw new Error(`the page did not open (HTTP ${r?.status()})`);
  await page.locator('[data-testid="csb2-coin-list"] .csb2-card').first().waitFor({ state: 'attached', timeout: 40_000 }).catch(() => { throw new Error('the page did not open (HTTP 200 but no watchlist row after 40 s)'); }); await page.waitForTimeout(6000);
}
for (const theme of ['dark', 'light'] as const) test(`letters in the watchlist, ${theme} theme`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, baseURL: BASE(), colorScheme: theme }); const page = await ctx.newPage();
  try {
    await open(page, theme); const actual = await page.evaluate(() => document.documentElement.getAttribute('data-theme')); if (actual && actual !== theme) problems.push(`${theme}: the page is in the "${actual}" theme`);
    const rows = await page.evaluate((grades) => {
      const w = window as unknown as { __measure: (el: Element) => { ratio: number; ink: string; ground: string; image: boolean } };
      const list = document.querySelector('[data-testid="csb2-coin-list"]') as HTMLElement; const base = list.querySelector('.csb2-card') as HTMLElement; const out: Array<{ g: string; sel: boolean; ratio: number; ink: string; ground: string }> = [];
      for (const sel of [false, true]) for (const x of grades) {
        const c = base.cloneNode(true) as HTMLElement; c.classList.toggle('csb2-sel', sel); const b = c.querySelector('.csb2-health-badge') as HTMLElement; b.className = `csb2-health-badge ${x.cls}`; b.textContent = x.g;
        const chip = x.invert ? `background: ${x.color}; color: var(--bg0);` : `background: color-mix(in srgb, ${x.color} 13%, transparent); color: ${x.color};`;
        b.setAttribute('style', `font-weight: 800; line-height: 1; padding: 2px 4px; border-radius: 0; ${chip} border: 1px solid var(--bdr); flex-shrink: 0;`);
        list.appendChild(c); const m = w.__measure(b); out.push({ g: x.g, sel, ratio: m.ratio, ink: m.ink, ground: m.ground }); c.remove();
      }
      return out;
    }, GRADES);
    for (const r of rows) { table.push(`${theme.padEnd(5)} ${r.sel ? 'selected' : 'normal  '} ${r.g}  ink ${r.ink} on ${r.ground}: ${r.ratio}${r.ratio < 4.5 ? '  < 4.5' : ''}`); if (r.ratio < 4.5) problems.push(`${theme} ${r.sel ? 'selected' : 'normal'} row, letter ${r.g}: ${r.ratio} (ink ${r.ink} on ${r.ground})`); }
    const real = await page.evaluate(() => { const w = window as unknown as { __measure: (el: Element) => { ratio: number; ink: string; ground: string } }; return Array.from(document.querySelectorAll('[data-testid="csb2-coin-list"] .csb2-health-badge')).map((b) => { const m = w.__measure(b); return { t: (b.textContent ?? '').trim(), coin: (b.closest('.csb2-card')?.querySelector('.csb2-name') as HTMLElement | null)?.innerText ?? '?', ratio: m.ratio }; }); });
    say(`${theme}: the ${real.length} letters that really stand in the list: ${JSON.stringify(real.map((r) => `${r.coin} ${r.t} ${r.ratio}`))}`); for (const r of real) if (r.ratio < 4.5) problems.push(`${theme}: the real letter ${r.t} on ${r.coin} is ${r.ratio}`);
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say('TABLE (ink on the row\'s real ground, ratio; a line marked < 4.5 is a fail):\n' + table.join('\n')); say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
