/* #3657 CVD, the whole way from candles to chip (PM, 27 Dec). The runner build's server answers the exchange reads from the stand-in (qa/syntheticMarket.mjs); with QA_CVD_CASES set it shapes the last 4 CLOSED 15-minute candles of a symbol
 * (price moves pct from the first open to the last close; takers buy or sell on balance). Nothing is served ready-made to the page. Per coin and width: the Arena Signals tab's Whale CVD chip (its words), the page's own snapshot read,
 * and the hour's net taker flow worked out HERE by hand from the same candles. Prints "[CVD3657] ..." lines; pictures attached. Local stack only; dispatch-only; AI fenced; nothing is written. */
import { test, expect } from '@playwright/test';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { serveShippedWords } from './_shippedLabels';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (s: string) => console.log(`[CVD3657] ${s}`);
const INIT = (lang: string) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); } catch { /* private */ } };
const SYM: Record<string, string> = { btc: 'BTCUSDT', eth: 'ETHUSDT', pepe: '1000PEPEUSDT' };
type Page = import('@playwright/test').Page;
function readBody(price: number) {
  return { usage: { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 }, result: { signal: 'BULLISH', confidence: 62, entryLow: null, entryHigh: null, tp: null, sl: null, levels: [], fixedLevels: { below: Math.round(price * 0.99), above: Math.round(price * 1.01) }, chartAnalysis: 'fixture analysis', patterns: [], reasoning: 'fixture reasoning', catalysts: [], waitFor: 'fixture', bias: 'NEUTRAL', raidSetup: null, raidTarget: null, raidTrigger: null, analyzedAt: Date.now(), tf: '1h', session: 'fixture', priceAtAnalysis: price } };
}
/** the AI is a stand-in (a fixed read), so the Arena card that carries the flow chips (av-fchip) is drawn; the chips themselves are computed by the page from its own data */
async function quickRead(page: Page) {
  await page.route('**/api/grok**', async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 0, quick_limit: 50, deep_used: 0, deep_limit: 20 } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(readBody(65_000)) })));
}
async function chips(page: Page) {
  await page.locator('button.arena-quick-btn').first().click({ timeout: 10_000 }).catch(() => undefined); await page.waitForSelector('.av-fchip', { timeout: 25_000 }).catch(() => undefined); await page.waitForTimeout(1_500);
  return page.evaluate(() => [...document.querySelectorAll('.av-fchip')].map((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return { text: ((e as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim(), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), cut: (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1 }; }));
}

const cvdTexts = (page: Page) => page.evaluate(() => {
  const out: Array<{ text: string; parent: string; x: number; y: number; w: number; h: number }> = []; const RE = /\bCVD\b|net flow|net buying|net selling|smart (buyers|sellers)/i;
  for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
    const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent || '').join(' ').replace(/\s+/g, ' ').trim(); if (!own || own.length > 140 || !RE.test(own)) continue;
    const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue; const p = e.parentElement;
    out.push({ text: own, parent: ((p?.innerText || p?.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 200), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
});
/** the hour's net taker flow by hand: the last 4 CLOSED candles of the rows the server was given; taker buys minus taker sells in quote currency = 2 x takerBuyQuote - quoteVolume */
function byHand(rows: Array<Array<string | number>>, now: number) {
  const closed = rows.filter((r) => Number(r[6]) < now); const last4 = closed.slice(-4); if (last4.length < 4) return null;
  const net = last4.reduce((a, r) => a + (2 * Number(r[10]) - Number(r[7])), 0); const pct = (Number(last4[3][4]) / Number(last4[0][1]) - 1) * 100;
  const direction = pct >= 1.5 && net < 0 ? 'bearish' : pct <= -1.5 && net > 0 ? 'bullish' : 'none';
  return { net, pct, direction, from: new Date(Number(last4[0][0])).toISOString().slice(11, 16), to: new Date(Number(last4[3][6])).toISOString().slice(11, 16) };
}
for (const w of [1280, 390] as const) for (const coin of ['btc', 'eth', 'pepe'] as const) test(`CVD ${coin} ${w}: candles to chip`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark' }); await ctx.addInitScript(INIT, 'en');
  const page = await ctx.newPage(); await installPaidAiFence(page); await quickRead(page);
  try {
    say(`CVD ${coin} ${w}: runner cases ${process.env.QA_CVD_CASES || '(none: the stand-in default candles)'}`);
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(14_000);
    const sig = page.getByRole('tab', { name: /^Signals$/ }).or(page.getByText(/^Signals$/)).first(); if (await sig.count()) { await sig.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(2_500); } else say(`CVD ${coin} ${w}: no Signals tab found`);
    const now = Date.now(); const rowsRes = await page.request.get(`/api/market/klines?source=binance-futures&symbol=${SYM[coin].replace(/^1000/, '')}&interval=15m&limit=49`).then((r) => r.json()).catch(() => null) as Array<Array<string | number>> | null;
    const hand = rowsRes && Array.isArray(rowsRes) ? byHand(rowsRes, now) : null;
    say(`CVD ${coin} ${w}: by hand from the ${rowsRes ? rowsRes.length : 0} candles the server was given (last 4 closed, ${hand?.from}-${hand?.to} UTC): net taker flow ${hand ? Math.round(hand.net).toLocaleString('en-US') : 'n/a'}, price ${hand ? hand.pct.toFixed(2) : 'n/a'}%, so ${hand?.direction ?? 'n/a'}`);
    const snap = await page.request.get('/api/market/snapshot').then((r) => r.json()).catch(() => null) as { klines?: Record<string, Record<string, unknown>> } | null;
    const mine = snap?.klines ? (snap.klines[coin] ?? snap.klines[coin.toUpperCase()] ?? snap.klines[SYM[coin]] ?? snap.klines[SYM[coin].replace(/^1000/, '')]) : null;
    say(`CVD ${coin} ${w}: the site's own snapshot read: ${mine ? JSON.stringify(Object.fromEntries(Object.entries(mine).filter(([k]) => /cvd|sellers|taker/i.test(k)))) : `no entry (keys ${JSON.stringify(Object.keys(snap?.klines ?? {}).slice(0, 8))})`}`);
    const fc = await chips(page); const cvdChip = fc.find((c) => /CVD/i.test(c.text)); say(`CVD ${coin} ${w}: flow chips on the read card: ${JSON.stringify(fc.map((c) => c.text))}; the Whale CVD chip: ${cvdChip ? JSON.stringify(cvdChip) : 'NOT FOUND'}`);
    if (cvdChip) { const card = page.locator('.arena-signal-card').first(); const cs = await card.screenshot().catch(() => null); if (cs) await test.info().attach(`cvd-${coin}-${w}-card`, { body: cs, contentType: 'image/png' }); await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, cvdChip.y - 200)); await page.waitForTimeout(400); const cl = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: Math.min(900, w < 500 ? 844 : 900) } }).catch(() => null); if (cl) await test.info().attach(`cvd-${coin}-${w}-chip-view`, { body: cl, contentType: 'image/png' }); }
    if (coin === 'pepe' && cvdChip) {
      /* WHAT-IF with the SHIPPED words: the chip element the page drew, its text swapped for each language's migration words (the page itself runs in English here); is the chip whole, on one line, inside the card? */
      const words: Record<string, { k?: string; u?: string }> = {}; for (const f of readdirSync('supabase/migrations').filter((x) => /\.sql$/.test(x)).sort()) for (const m of readFileSync(`supabase/migrations/${f}`, 'utf8').matchAll(/\('(ARENA_FCHIP_WHALE_CVD|CVD_UNAVAILABLE)'\s*,\s*'(en|ko|zh|ru|ar)'\s*,\s*'((?:[^']|'')*)'\)/g)) { const l = (words[m[2]] ??= {}); if (m[1] === 'ARENA_FCHIP_WHALE_CVD') l.k = m[3].replace(/''/g, "'"); else l.u = m[3].replace(/''/g, "'"); }
      const res = await page.evaluate((ws) => { const chip = [...document.querySelectorAll('.av-fchip')].find((e) => /CVD/i.test((e as HTMLElement).innerText)) as HTMLElement | undefined; if (!chip) return null; const card = chip.closest('.arena-signal-card') as HTMLElement | null; const orig = chip.innerHTML; const out: Record<string, unknown> = {}; for (const [l, v] of Object.entries(ws)) { chip.innerHTML = `<span>\u2022</span> ${v.k ?? ''} <b>${v.u ?? ''}</b>`; const r = chip.getBoundingClientRect(), c = card?.getBoundingClientRect(); out[l] = { text: chip.innerText.replace(/\s+/g, ' ').trim(), w: Math.round(r.width), h: Math.round(r.height), cut: chip.scrollWidth > chip.clientWidth + 1, rightOfCard: c ? Math.round(r.right - c.right) : null, rightOfWindow: Math.round(r.right - window.innerWidth) }; } chip.innerHTML = orig; return out; }, words);
      say(`CVD pepe 390 what-if with the shipped words (the chip as drawn is 27 px high on one line): ${JSON.stringify(res)}`);
    }
    const texts = await cvdTexts(page); say(`CVD ${coin} ${w}: ${texts.length} texts name CVD`); for (const t of texts.slice(0, 6)) say(`CVD ${coin} ${w}:   "${t.text}" in "${t.parent}" at ${t.x},${t.y} ${t.w}x${t.h}`);
    const full = await page.screenshot({ fullPage: false }).catch(() => null); if (full) await test.info().attach(`cvd-${coin}-${w}-page`, { body: full, contentType: 'image/png' });
    const first = texts.find((t) => t.y > 0 && t.y < (w < 500 ? 800 : 880)); if (first) { const clip = { x: 0, y: Math.max(0, first.y - 70), width: w, height: 170 }; const shot = await page.screenshot({ clip }).catch(() => null); if (shot) await test.info().attach(`cvd-${coin}-${w}-chip`, { body: shot, contentType: 'image/png' }); }
    if (coin !== 'pepe') expect(rowsRes && rowsRes.length > 10, 'CONTROL: the server answered the 15-minute candles').toBeTruthy();
    /* THE VERDICT: the chip says what the hand sum says (this is what is red on the build that reads the last 200 trades): bearish / bullish / flat; PEPE has no taker split, so its chip says unavailable */
    if (coin !== 'pepe' && hand) { expect(cvdChip, `the Whale CVD chip is drawn for ${coin}`).toBeTruthy(); expect(cvdChip?.text ?? '', `by hand ${hand.direction} (${hand.pct.toFixed(2)}%, net ${Math.round(hand.net)}): the chip`).toMatch(hand.direction === 'bearish' ? /bearish/i : hand.direction === 'bullish' ? /bullish/i : /flat/i); }
    if (coin === 'pepe') { expect(cvdChip, 'PEPE: the Whale CVD chip is drawn').toBeTruthy(); expect(cvdChip?.text ?? '', 'PEPE has no taker split: the chip says so').toMatch(/unavailable/i); }
  } finally { await ctx.close().catch(() => {}); }
});
/* PEPE in Russian, the longest text: the chip's word must not be cut */
test('CVD pepe ru 390: "unavailable" is whole', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); await ctx.addInitScript(INIT, 'ru'); const page = await ctx.newPage(); await installPaidAiFence(page); await serveShippedWords(page, 'ru');
  try {
    await page.goto('/arena?coin=pepe&tf=1h', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(14_000);
    const sig = page.getByRole('tab', { name: /^(Signals|Сигналы)$/ }).or(page.getByText(/^(Signals|Сигналы)$/)).first(); if (await sig.count()) { await sig.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(2_500); }
    const hits = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && /CVD|недоступн/i.test(e.textContent || '') && (e.textContent || '').length < 80).map((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return { text: (e.textContent || '').trim(), scrollW: (e as HTMLElement).scrollWidth, clientW: (e as HTMLElement).clientWidth, x: Math.round(r.x), w: Math.round(r.width), right: Math.round(r.right) }; }));
    say(`CVD pepe ru 390: ${JSON.stringify(hits.slice(0, 6))}; any text cut (scrollWidth > clientWidth): ${hits.some((h) => h.scrollW > h.clientW + 1)}; any past the window edge (right > 390): ${hits.some((h) => h.right > 390)}`);
    const shot = await page.screenshot().catch(() => null); if (shot) await test.info().attach('cvd-pepe-ru-390-page', { body: shot, contentType: 'image/png' });
    expect(hits.length, 'ru: the PEPE chip is drawn').toBeGreaterThan(0); expect(hits.some((h) => h.scrollW > h.clientW + 1 || h.right > 390), 'ru: the chip text is not cut and not past the window edge').toBe(false);
  } finally { await ctx.close().catch(() => {}); }
});
