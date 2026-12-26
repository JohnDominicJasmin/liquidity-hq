/* LIVE READ OF THE RELEASE'S TEXT ROWS, SIGNED OUT, READ ONLY (PM, 26 Dec, v2026.12.26): the rows' sentences as the pages SHOW them, in en, ko, zh and ru.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=live-read-1226 -f base_url=https://liquidity-hq.com -f project=desktop
 * Only GETs of public pages and /api/econ-calendar; nothing clicked, typed or sent.
 *   T1 for each language: every text row of the release's migrations that has no {placeholder} (terms termination and refund 3531 / row 12, upgrade refund notes and renewal terms, calendar and hours C4 rows 31 / 33, public pages, the trial rows N3b / row 92)
 *      is looked for on the pages it can be on (/terms /refund /faq /help /upgrade /econ-calendar /hours /news /): found or MISSING per row (key names and counts only, no sentence text in the log), and the Russian Terms refund sentences are printed to be READ
 *   T2 /econ-calendar from the API and in the page, in two time zones: no future event has an Actual; the page says NOW only for an event that started (printed with the next event's time); each shown time equals the event's time in the zone of the visitor
 *   T3 /upgrade and /refund in four languages: the text segments the rows name are printed (renewal, refund, trial) so a person can read them */
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0, timeout: 600_000 });
const LANGS = ['en', 'ko', 'zh', 'ru'] as const;
const MIGRATIONS = ['20261223b_labels_terms_termination_refund.sql', '20261224d_labels_upgrade_refund_notes.sql', '20261224e_labels_upgrade_renewal_terms.sql', '20261225b_labels_calendar_hours.sql', '20261225b_labels_public_pages.sql', '20261225r_labels_group_n.sql'];
const PAGES = ['/terms', '/refund', '/faq', '/help', '/upgrade', '/econ-calendar', '/hours', '/news', '/'];
const norm = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
type Row = { file: string; key: string; lang: string; text: string };
const rows: Row[] = [];
for (const f of MIGRATIONS) { const sql = readFileSync(`supabase/migrations/${f}`, 'utf8'); for (const m of sql.matchAll(/\('([A-Z0-9_]+)',\s*'([a-z]{2})',\s*'((?:[^']|'')*)'\)/g)) rows.push({ file: f, key: m[1], lang: m[2], text: m[3].replace(/''/g, "'") }); }
const textOf = async (browser: import('@playwright/test').Browser, lang: string, path: string) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
  const page = await ctx.newPage();
  try { await page.goto(path, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(7000); return norm(await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('[title],[aria-label]')].map((e) => `${e.getAttribute('title') ?? ''} ${e.getAttribute('aria-label') ?? ''}`).join(' '))); }
  catch { return ''; } finally { await ctx.close().catch(() => {}); }
};

for (const lang of LANGS) test(`T1 text rows on the pages, ${lang}`, async ({ browser }) => {
  const want = rows.filter((r) => r.lang === lang && !/\{[a-zA-Z_]+\}/.test(r.text) && r.text.length >= 12);
  const pages: Record<string, string> = {}; for (const p of PAGES) pages[p] = await textOf(browser, lang, p);
  const byFile: Record<string, { total: number; found: number; missing: string[] }> = {};
  for (const r of want) { const e = (byFile[r.file] ??= { total: 0, found: 0, missing: [] }); e.total++; const hit = Object.values(pages).some((t) => t.includes(norm(r.text))); if (hit) e.found++; else e.missing.push(r.key); }
  console.log(`[LIVEREAD] T1 ${lang}: page text lengths ${JSON.stringify(Object.fromEntries(Object.entries(pages).map(([p, t]) => [p, t.length])))}`);
  for (const [f, e] of Object.entries(byFile)) console.log(`[LIVEREAD] T1 ${lang} ${f}: ${e.found} of ${e.total} rows found on a page${e.missing.length ? `; NOT FOUND: ${e.missing.join(' ')}` : ''}`);
  if (lang === 'ru') { const t = pages['/terms'] + ' ' + pages['/refund']; const sentences = t.split(/(?<=[.!?])\s+/).filter((s) => /возврат|вернут|возвращ/i.test(s)).slice(0, 8); console.log(`[LIVEREAD] T1 ru Terms and refund sentences with "refund / returned":\n  ${sentences.join('\n  ')}`); }
  expect(want.length, 'CONTROL: rows to look for').toBeGreaterThan(10);
});

for (const tz of ['Asia/Manila', 'America/New_York']) test(`T2 econ calendar in ${tz}`, async ({ browser, request }) => {
  const api = await request.get('/api/econ-calendar'); const j = await api.json() as { events: Array<{ name: string; isoDate: string; actual?: string }> }; const now = Date.now();
  const future = j.events.filter((e) => Date.parse(e.isoDate) > now), past = j.events.filter((e) => Date.parse(e.isoDate) <= now);
  console.log(`[LIVEREAD] T2 ${tz}: API ${j.events.length} events, ${future.length} future, ${past.length} past; future events carrying an Actual: ${future.filter((e) => e.actual).length}; next event ${future[0]?.isoDate}`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: tz }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage();
  try { await page.goto('/econ-calendar', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000);
    const text = await page.evaluate(() => document.body.innerText); const times = [...text.matchAll(/\b(\d{2}:\d{2}) ([A-Z]{2,5}|GMT[+-]\d+|UTC[+-]?\d*)/g)].map((m) => `${m[1]} ${m[2]}`);
    const fmt = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz });
    const expected = new Set(j.events.map((e) => fmt(e.isoDate))); const shown = new Set(times.map((t) => t.split(' ')[0]));
    const wrong = [...shown].filter((t) => !expected.has(t));
    console.log(`[LIVEREAD] T2 ${tz}: times shown ${[...new Set(times)].slice(0, 6).join(' | ')}; expected for the events ${[...expected].slice(0, 6).join(' ')}; shown times with no event at that time in this zone: ${wrong.length ? wrong.join(' ') : 'none'}`);
    const nowHits = (text.match(/\bNOW\b/g) ?? []).length; console.log(`[LIVEREAD] T2 ${tz}: the word NOW appears ${nowHits} times; events that started in the last 30 minutes: ${past.filter((e) => now - Date.parse(e.isoDate) < 30 * 60_000).length}`);
    expect(future.filter((e) => e.actual).length, 'a future event carries an Actual').toBe(0); expect(wrong, 'a time on the page is not an event time in the visitor\'s zone').toEqual([]);
    if (past.filter((e) => now - Date.parse(e.isoDate) < 30 * 60_000).length === 0) expect(nowHits, 'NOW is shown with no event started').toBe(0);
  } finally { await ctx.close().catch(() => {}); }
});

for (const lang of LANGS) test(`T3 /upgrade and /refund text, ${lang}`, async ({ browser }) => {
  for (const p of ['/upgrade', '/refund']) { const t = await textOf(browser, lang, p); const keep = t.split(/(?<=[.!?。])\s+/).filter((s) => /renew|refund|trial|cancel|14|갱신|환불|체험|取消|退款|续订|试用|продл|возврат|пробн|отмен/i.test(s)).slice(0, 12); console.log(`[LIVEREAD] T3 ${lang} ${p} (${t.length} chars), ${keep.length} sentences about renewal / refund / trial:\n  ${keep.join('\n  ').slice(0, 2500)}`); }
});

/* T4 the SEO explainer rows of 20261225b_labels_public_pages.sql (SEO_ECON_*): T1 found them on /econ-calendar in English but not in ko, zh, ru. Print, per language, the rows' first 60 characters next to whether the page text has them, and the last 700 characters of the page. */
for (const lang of ['ko', 'zh', 'ru'] as const) test(`T4 /econ-calendar explainer rows, ${lang}`, async ({ browser }) => {
  const t = await textOf(browser, lang, '/econ-calendar');
  const mine = rows.filter((r) => r.lang === lang && r.file === '20261225b_labels_public_pages.sql' && /^SEO_ECON_/.test(r.key));
  for (const r of mine) { const probe = norm(r.text).slice(0, 40); console.log(`[LIVEREAD] T4 ${lang} ${r.key}: whole row on page ${t.includes(norm(r.text))}; first 40 characters on page ${t.includes(probe)}; row starts "${probe}"`); }
  console.log(`[LIVEREAD] T4 ${lang}: page text ends "${t.slice(-700)}"`);
});

/* T5 (PM, 26 Dec: the sweep no longer reports the Binance spot socket, so a visitor's live prices need their own check): /markets signed out for 40 s on the runner: does the BTC price change over 30 s, and is it within 0.3 % of an exchange (Coinbase spot, public, read at the same moment)? */
test('T5 /markets: the BTC price changes within 30 s and stays within 0.3 % of Coinbase', async ({ browser, request }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage();
  try {
    await page.goto('/markets', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(10_000);
    const read = () => page.evaluate(() => { const btn = [...document.querySelectorAll('.mkt-row-btn')].find((b) => (b as HTMLElement).innerText.trim() === 'BTC') as HTMLElement | undefined; let row: HTMLElement | null = btn ?? null; while (row && row.parentElement && row.parentElement.querySelectorAll('.mkt-row-btn').length === 1) row = row.parentElement; const cell = row?.querySelector('.mkt-price') as HTMLElement | null; const text = (cell?.innerText ?? '').replace(/\s+/g, ' ').trim(); const n = Number(text.replace(/[^0-9.]/g, '')); return { text: text.slice(0, 40), price: Number.isFinite(n) && n > 1000 ? n : null }; });
    const a = await read(); const prices: Array<number | null> = [a.price]; const t0 = Date.now();
    for (let i = 0; i < 6; i++) { await page.waitForTimeout(6_000); prices.push((await read()).price); }
    const cb = await request.get('https://api.coinbase.com/v2/prices/BTC-USD/spot').then((r) => r.json()).catch(() => null) as { data?: { amount?: string } } | null; const ref = cb?.data?.amount ? Number(cb.data.amount) : null;
    const last = prices[prices.length - 1]; const distinct = new Set(prices.filter((p) => p != null)).size;
    console.log(`[LIVEREAD] T5 /markets BTC row "${a.text}"; prices over ${Math.round((Date.now() - t0) / 1000)} s: ${JSON.stringify(prices)}; distinct ${distinct}; Coinbase spot ${ref}; difference ${last && ref ? (((last - ref) / ref) * 100).toFixed(3) + ' %' : 'not read'}`);
    expect(last, 'no BTC price on /markets').not.toBeNull(); expect(distinct, 'the BTC price did not change in 36 s').toBeGreaterThan(1);
    if (ref && last) expect(Math.abs((last - ref) / ref) * 100, 'the BTC price is more than 0.3 % from Coinbase').toBeLessThan(0.3);
  } finally { await ctx.close().catch(() => {}); }
});
