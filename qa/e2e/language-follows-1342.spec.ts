/* ROW 342 T16 + T17 (PM, 2 Jan 2027): THE LANGUAGE FOLLOWS THE ACCOUNT, AND THE REVERSAL HOVER IS MEASURED IN RUSSIAN. Fixture account A is saved as "en" (its saved language is PRINTED first: the account's setting overrides localStorage, components/LanguageSync.tsx), BTC 15m on the real candles of 2 Jan (the 00:15Z bullish reversal marker, 997 candles), 390 px:
 *   T17  the header language menu: pick Russian. WITHOUT a reload: another label of the page is Russian (CONTROL), the drawn Buy / Sell words are no longer the English ones, and the hover text of the reversal marker is the Russian sentence and lies inside the window (0 to 390). After a RELOAD: still Russian (the saved language followed), the saved language is printed and is "ru". The account's language is put back to what it was.
 * The two ru label rows (CHART_RW_BULLISH / CHART_RW_BEARISH, migration 20261225h, on live since 26 Dec) are read from the migration file and written into the LOCAL labels table first (the spec refuses any non-local stack) and the 60 s label cache is waited out. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, FIXTURES, SUPABASE_URL, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { textRecorderInit } from './_textRecorder';
import { LOCAL, KEY, P, rest } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), 'local stack only: this spec writes two label rows and the language of a fixture account');
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
type Row = [number, string, string, string, string, string, number];
const REC: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-02/btcusdt-15m-2027-01-02.json', 'utf8')) as Row[];
const IV15 = 900_000, MARK_AT = Date.UTC(2027, 0, 2, 0, 15), CUT = REC.findIndex((r) => r[0] === Date.UTC(2027, 0, 2, 1, 0));
let shift = 0; const served = () => { const nowOpen = Math.floor(Date.now() / IV15) * IV15; shift = nowOpen - IV15 - REC[CUT][0]; return REC.slice(0, CUT + 2).map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row); };
type Ov = { name: string; points?: Array<{ timestamp?: number }>; pixels: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string } };
const overlays = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } } }).__LHQ_QA_CHART__?.get().overlays ?? [])) as Promise<Ov[]>;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
/** account A's saved language: read (and set when `to` is given, undefined = leave) through the account's own token */
async function savedLanguage(to?: string | null): Promise<{ before: string | null; after: string | null }> {
  const grant = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.aEmail, password: FIXTURES.aPassword }) });
  const g = (await grant.json()) as { access_token?: string; user?: { id?: string } }; if (!g.access_token || !g.user?.id) throw new Error(`account A could not sign in: HTTP ${grant.status}`);
  const url = `${SUPABASE_URL}/rest/v1/${P}user_settings?user_id=eq.${g.user.id}`; const h = { apikey: ANON, Authorization: `Bearer ${g.access_token}`, 'Content-Type': 'application/json' };
  const read = async () => { const r = await fetch(`${url}&select=language`, { headers: h }); const b = (await r.json()) as Array<{ language?: string | null }>; return Array.isArray(b) && b[0] ? (b[0].language ?? null) : null; };
  const before = await read(); if (to !== undefined) { const p = await fetch(url, { method: 'PATCH', headers: { ...h, Prefer: 'return=minimal' }, body: JSON.stringify({ language: to }) }); if (!p.ok) throw new Error(`could not set the language of account A: HTTP ${p.status}`); }
  return { before, after: await read() };
}
let original: string | null = null;
test.beforeAll(async () => {
  test.setTimeout(300_000); const sql = readFileSync('supabase/migrations/20261225h_labels_rsi_reversal_hover.sql', 'utf8').replace(/\r\n/g, '\n');
  const all = [...sql.matchAll(/^\s*\('([A-Z0-9_]+)','ru','((?:[^']|'')*)'\)[,;]?\s*$/gm)].map((m) => ({ key: m[1], locale: 'ru', value: m[2].replace(/''/g, "'") })); const rows = [...new Map(all.map((r) => [r.key, r])).values()]; expect(rows.length, 'CONTROL: the migration holds the two ru rows').toBe(2);
  const r = await rest(`${P}labels?on_conflict=key,locale`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) }); console.log(`[T17] the two ru rows written to the local labels table: ${r.status}`); expect(r.ok).toBe(true);
  const s = await savedLanguage('en'); original = s.before; console.log(`[T17] account A's saved language: was ${JSON.stringify(s.before)}, set to ${JSON.stringify(s.after)} for the run`); await new Promise((res) => setTimeout(res, 70_000));
});
test.afterAll(async () => { await savedLanguage(original).then((s) => console.log(`[T17] account A's saved language put back: ${JSON.stringify(s.after)}`)).catch(() => undefined); });

test('T17. saved "en", Russian picked in the header menu on the Arena: no reload needed for the hover text and the Buy / Sell words; after a reload still Russian', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark', context: { hasTouch: false } });   /* the header language button is on the wide layout: the pick is made at 1280, then the window is made 390 wide for the hover */
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, { priceOverride: (s: string) => (s === 'BTCUSDT' ? REC[CUT + 1][4] : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['15m', '15'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = served().filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  const problems: string[] = []; const cyr = /[\u0400-\u04FF]/;
  const tooltip = async (tag: string) => {
    const all = (await overlays(page)).filter((o) => o.name === 'reversalWarning'); const at = all.filter((o) => o.points?.some((p) => p.timestamp === MARK_AT + shift)); if (!at.length) { problems.push(`${tag}: the marker of 00:15Z is not on the chart`); return null; }
    const box = await page.locator('.klc-canvas').first().boundingBox(); const px = at[0].pixels[0]; if (!box || !px || px.x == null || px.y == null) { problems.push(`${tag}: no marker pixel`); return null; }
    const x = box.x + px.x; const y = box.y + px.y + ((at[0].extendData?.dir ?? 'bullish') === 'bearish' ? -24 : 24); await page.mouse.move(x, y); await page.waitForTimeout(300);
    const tip = page.locator('div[style*="position: fixed"][style*="translateX(-50%)"]').filter({ hasText: /./ }).last(); if (!(await tip.isVisible().catch(() => false))) { problems.push(`${tag}: hovering the marker shows no tooltip`); return null; }
    const r = (await tip.boundingBox())!; const text = ((await tip.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(); console.log(`[T17] ${tag}: tooltip ${Math.round(r.x)} to ${Math.round(r.x + r.width)} of 390: ${JSON.stringify(text)}`);
    if (r.x < 0 || r.x + r.width > 390) problems.push(`${tag}: the tooltip spans ${Math.round(r.x)} to ${Math.round(r.x + r.width)} (window 0 to 390)`); return text;
  };
  const drawn = async () => { const t = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string }> }).__lhqTexts; return m ? [...m.values()].map((d) => d.text) : []; }); return t; };
  const bodyHasRussian = async () => cyr.test(await page.evaluate(() => document.body.innerText));
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000); await pickStrategy(page, 'auto'); await page.waitForTimeout(6000);
    const enWords = (await drawn()).filter((t) => /^(Buy|Sell)\b/.test(t.trim())); console.log(`[T17] English: Russian letters in the page ${await bodyHasRussian()}; drawn Buy/Sell words ${enWords.length}`);
    /* the header menu: the language button (EN), then the Russian chip */
    const head = page.locator('header, [role="banner"], nav').first(); const enBtn = page.locator('button').filter({ hasText: /^EN$/ }).first(); console.log(`[T17] language buttons named EN on the page: ${await page.locator('button').filter({ hasText: /^EN$/ }).count()}`); await enBtn.click({ timeout: 8000 }); await page.waitForTimeout(800);
    const ruChip = page.getByRole('button', { name: /Русский|^RU$/i }).first(); await page.evaluate(() => (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts?.clear());   /* the record is emptied: what it holds afterwards was drawn AFTER the pick */
    await ruChip.click({ timeout: 8000 }); void head; await page.waitForTimeout(5000);
    /* THE DRAWN BUY / SELL WORDS, at 1280 px right after the pick (the window is still wide, the marks are in view), no reload */
    const after = await drawn(); const enW = after.filter((t) => /^(Buy|Sell)\b/.test(t.trim())), ruW = after.filter((t) => cyr.test(t) && t.length < 40); console.log(`[T17] 1280 px right after the pick, no reload: English Buy/Sell words drawn ${enW.length} (before the pick: ${enWords.length}); drawn texts with Russian letters ${ruW.length}: ${JSON.stringify(ruW.slice(0, 8))}`);
    if (enW.length > 0) { const boxes = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; y0: number; x1: number; y1: number }> }).__lhqTexts; return m ? [...m.values()].filter((d) => /^(Buy|Sell)\b/.test(d.text.trim())).map((d) => ({ t: d.text, x: Math.round(d.x0), y: Math.round(d.y0) })) : []; }); const ovs = ((await overlays(page)) as Array<Ov & { extendData?: { dir?: string; past?: boolean; forming?: boolean; word?: string } }>).filter((o) => /Marker|emaSignal/.test(o.name)).map((o) => ({ n: o.name, dir: o.extendData?.dir, past: o.extendData?.past, forming: o.extendData?.forming, word: o.extendData?.word, px: o.pixels[0] ? [Math.round(o.pixels[0].x ?? -1), Math.round(o.pixels[0].y ?? -1)] : null })); console.log(`[T17] the English word(s) still drawn: ${JSON.stringify(boxes)}; the chart's mark overlays (name, dir, past, forming, word, pixel): ${JSON.stringify(ovs.slice(-8))}`); }
    /* the FINAL state of the mark overlays is what stands: a word drawn once in the gap between the language and its new words leaves an English entry in the record and is replaced later (row 385: the hollow mark redraws on the language only) */
    const finalWords = ((await overlays(page)) as Array<Ov & { extendData?: { word?: string } }>).filter((o) => /Marker|emaSignal/.test(o.name)).map((o) => o.extendData?.word ?? '').filter(Boolean); const finalEn = finalWords.filter((w) => /^(Buy|Sell)$/i.test(w));
    console.log(`[T17] FINAL state right after the pick: ${finalWords.length} mark words, English ${finalEn.length}; the record also holds ${enW.length} English Buy/Sell entr${enW.length === 1 ? 'y' : 'ies'} drawn in the gap`);
    if (enWords.length > 0 && finalEn.length > 0) problems.push(`in the final state ${finalEn.length} mark word(s) are still English: ${JSON.stringify(finalEn.slice(0, 4))}`); if (enWords.length > 0 && ruW.length === 0) problems.push('right after the pick no drawn text has Russian letters');
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(5000);
    console.log(`[T17] after the pick, NO reload: Russian letters in the page ${await bodyHasRussian()}`); if (!(await bodyHasRussian())) problems.push('no reload: no label of the page is Russian (CONTROL)');
    await page.mouse.move(5, 5); await page.waitForTimeout(500); const dr = await drawn(); const ruWords = dr.filter((t) => cyr.test(t)); const enAfter = dr.filter((t) => /^(Buy|Sell)\b/.test(t.trim())); console.log(`[T17] no reload: drawn texts with Russian letters ${ruWords.length}: ${JSON.stringify(ruWords.slice(0, 6))}; English Buy/Sell words still in the record ${enAfter.length} (the record keeps what was drawn before until the chart clears it)`);
    const ru1 = await tooltip('Russian, no reload'); if (ru1 && !/Возможный разворот/.test(ru1)) problems.push(`no reload: the hover text is not the Russian sentence: ${JSON.stringify(ru1)}`);
    const saved = await savedLanguage(); console.log(`[T17] account A's saved language after the pick: ${JSON.stringify(saved.after)}`); if (saved.after !== 'ru') problems.push(`the saved language is ${JSON.stringify(saved.after)}, not "ru"`);
    await page.reload(); await page.waitForTimeout(10_000); await pickStrategy(page, 'auto').catch(() => undefined); await page.waitForTimeout(4000); console.log(`[T17] after a reload: Russian letters in the page ${await bodyHasRussian()}`);
    if (!(await bodyHasRussian())) problems.push('after a reload the page is not Russian (the saved language did not follow)');
    const ru2 = await tooltip('Russian, after a reload'); if (ru2 && !/Возможный разворот/.test(ru2)) problems.push(`after a reload: the hover text is not the Russian sentence: ${JSON.stringify(ru2)}`);
    await page.screenshot({ path: 'qa/pictures/t17-ru-390.png' }).catch(() => undefined);
  } finally { await ctx.close().catch(() => undefined); }
  expect(problems, problems.join('\n')).toEqual([]);
});
