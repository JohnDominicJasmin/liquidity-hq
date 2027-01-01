/* ROW 371 / #3799 (PM, 1 Jan 2027): TOP STORIES LEADS WITH THE MARKET. News with a stubbed feed (the page's own two reads: /api/news/recent and the news table), a whale transfer sent as the browser's own whale-trade event.
 *   1  one gun-law story (the newest), two crypto or markets stories, one war story, one whale: the first and big card is the newest MARKET story, then the other market story, then the whale, then the war story; the gun-law story is never first
 *   2  the gun-law and war cards carry no Bullish or Bearish; the crypto story with a clear word does
 *   3  no market story at all: the tab is not empty (the war card and the whale card stay) and shows no error
 *   4  390 px: the big card does not overflow the screen
 * Cells: 1280 and 390 px, dark. Prints "[NEWS3799] ..." lines. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[NEWS3799] ${s}`);
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const row = (key: string, headline: string, min: number, severity: string | null, source = 'QA Wire') => ({ dedup_key: `qa-3799-${key}`, headline, source, published_at: ago(min), severity, cat: 'markets', link: null, image: null });
const GUN = 'New gun regulation passes state senate';
const CRYPTO_A = 'Bitcoin ETF approved as inflows hit record high';
const MACRO_B = 'Fed minutes show split on rate path as bond yields climb';
const WAR = 'Russia and Ukraine agree prisoner exchange after talks';
const ALL = () => [row('gun', GUN, 1, 'red'), row('a', CRYPTO_A, 6, 'purple'), row('b', MACRO_B, 20, 'amber'), row('war', WAR, 3, 'red')];
const NO_MARKET = () => [row('gun', GUN, 1, 'red'), row('war', WAR, 3, 'red')];

async function open(page: Page, rows: () => unknown[]) {
  await page.route((u) => u.pathname === '/api/news/sources', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: 13, failing: 0 }) }));
  await page.route((u) => u.pathname === '/api/news/recent', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: rows(), readAt: new Date().toISOString(), stale: false }) }));
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows()) }));
  await page.goto('/news', { waitUntil: 'commit' }); await page.waitForTimeout(9_000);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('whale-trade', { detail: { id: 9001, symbol: 'BTC', side: 'BUY', usdValue: 5_400_000, price: 61_000, qty: 88.5, ts: Date.now() } })));
  await page.waitForTimeout(1500);
  const top = page.getByRole('tab', { name: /top stories/i }).first(); if (await top.count()) { await top.click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(1500); }
}
/** the card that holds this headline: the nearest ancestor that is wide enough to be a card and holds no other headline of the set */
const card = (page: Page, headline: string, others: string[]) => page.evaluate(([h, oth]) => {
  const all = Array.from(document.querySelectorAll('h1,h2,h3,h4,p,span,a')).filter((e) => (e.textContent ?? '').trim().startsWith(h.slice(0, 40))); const el = all[all.length - 1]; if (!el) return null;
  let c: Element | null = el; while (c && c.parentElement) { const t = c.parentElement.textContent ?? ''; if (oth.some((o) => t.includes(o.slice(0, 40))) || c.parentElement === document.body) break; c = c.parentElement; }
  const r = (c ?? el).getBoundingClientRect(); const order = Array.from(document.body.querySelectorAll('*')).indexOf(c ?? el); return { order, top: Math.round(r.top + window.scrollY), left: Math.round(r.left), right: Math.round(r.right), height: Math.round(r.height), text: ((c ?? el).textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 400) };
}, [headline, others] as const);
const SENT = /\b(bullish|bearish)\b/i;

for (const w of [1280, 390]) test(`Top stories at ${w} px: the market leads, the gun and war cards carry no sentiment, the big card fits`, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: 'dark', baseURL: baseURL ?? undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); const problems: string[] = [];
  try {
    await open(page, ALL); const names = [CRYPTO_A, MACRO_B, WAR, GUN];
    const [a, b, war, gun] = await Promise.all(names.map((n) => card(page, n, names.filter((x) => x !== n))));
    const whale = await page.evaluate(() => { const e = Array.from(document.querySelectorAll('h1,h2,h3,h4,article')).reverse().find((x) => /88\.500/.test(x.textContent ?? '')); return e ? Array.from(document.body.querySelectorAll('*')).indexOf(e) : null; });
    say(`${w}px: order in the page A ${a?.order} B ${b?.order} whale ${whale} war ${war?.order} gun ${gun?.order} (tops A ${a?.top} B ${b?.top} war ${war?.top}); A "${a?.text.slice(0, 120)}"; gun "${gun?.text.slice(0, 120)}"; war "${war?.text.slice(0, 120)}"`);
    if (!a || !b) problems.push(`1: a market story is missing from Top stories (A ${!!a}, B ${!!b})`);
    else {
      if (!(a.order < b.order)) problems.push(`1: the newest market story is not first (A ${a.order}, B ${b.order})`);
      if (whale == null) problems.push('1: the whale card is not on the page'); else if (!(b.order < whale)) problems.push(`1: the whale card (${whale}) comes before the second market story (${b.order})`);
      if (war && whale != null && !(whale < war.order)) problems.push(`1: the war card (${war.order}) comes before the whale card (${whale})`);
      if (gun && gun.order < a.order) problems.push(`1: the gun-law story (${gun.order}) stands above the newest market story (${a.order})`);
    }
    if (a && !SENT.test(a.text)) problems.push('2: the crypto story with a clear word carries no Bullish or Bearish'); if (gun && SENT.test(gun.text)) problems.push('2: the gun-law card carries Bullish or Bearish'); if (war && SENT.test(war.text)) problems.push('2: the war card carries Bullish or Bearish');
    if (w === 390 && a) { const vw = await page.evaluate(() => window.innerWidth); const sw = await page.evaluate(() => document.documentElement.scrollWidth); if (a.right > vw + 1 || sw > vw) problems.push(`4: the big card overflows at 390 px (card right ${a.right}, screen ${vw}, page width ${sw})`); }
    await page.screenshot({ path: `qa/pictures/news3799-${w}.png`, fullPage: false }).catch(() => undefined);
  } finally { await ctx.close().catch(() => undefined); }
  const ctx2 = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: 'dark', baseURL: baseURL ?? undefined });
  await ctx2.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page2 = await ctx2.newPage();
  try {
    await open(page2, NO_MARKET); const names = [WAR, GUN]; const war = await card(page2, WAR, [GUN]); const text = await page2.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    const whale = await page2.evaluate(() => !!Array.from(document.querySelectorAll('h1,h2,h3,h4,article')).find((x) => /88\.500/.test(x.textContent ?? '')));
    say(`${w}px no market story: war card ${!!war}, whale card ${whale}; error text ${/couldn.t load|try again|retry/i.test(text)}`); void names;
    if (!war) problems.push('3: with no market story the war card is gone from Top stories'); if (!whale) problems.push('3: with no market story the whale card is gone');
    if (/couldn.t load|something went wrong/i.test(text)) problems.push('3: with no market story the tab shows an error');
  } finally { await ctx2.close().catch(() => undefined); }
  expect(problems, problems.join('\n')).toEqual([]);
});
