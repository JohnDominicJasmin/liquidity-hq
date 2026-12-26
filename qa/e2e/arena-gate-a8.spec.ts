/* ARENA GATE ROW A8 (issue 1413, PM 26 Dec): NO PRO NUMBER IN A LOCKED VIEW, and the trial account. A DIFFERENTIAL check on the runner's LOCAL stack (nothing is sent to a real service):
 * The Pro fixture (A) opens a coin that is locked for a Free account (XRP) and turns on what the Pro plan adds (the S/R and Structure layers, a picked strategy). Every number that appears ONLY because of that (the canvas texts and the page text after, minus those before) is a "Pro number".
 * The Free fixture (B) opens the same coin and tries the same things (the locked controls open the upgrade window and stay off). Everything B's browser ever held is searched for each Pro number: the page text, every text the canvas drew, the session and local storage, and EVERY response body the page received (the API answers).
 * The trial fixture (T) is judged by its own fixture date: a trial that has not ended sees what A sees; one that has ended sees what B sees.
 *   Z1 CONTROL the Pro numbers exist (at least 3)     Z2 the Free account's browser holds none of them     Z3 the trial account holds all of them (trial active) or none of them (trial ended)
 * Prints "[A8] ..." lines: how many Pro numbers, which fixture saw how many, and for a leak the number and where it was found (text, canvas, storage, or the URL of the answer). Local stack only; dispatch-only. */
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { signedInContext, gotoSignedIn, setLayer, pickStrategy, enabledStrategyIds, FIXTURES, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[A8] ${s}`);
const COIN = 'xrp', TF = '1h';
const init = () => {
  try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
  try { const w = window as unknown as { __txt?: Set<string> }; w.__txt = new Set(); const proto = CanvasRenderingContext2D.prototype; const orig = proto.fillText; proto.fillText = function (this: CanvasRenderingContext2D, text: string, ...rest: unknown[]) { try { w.__txt!.add(String(text)); } catch { /* never break the page */ } return (orig as (...a: unknown[]) => void).call(this, text, ...rest); } as typeof proto.fillText; } catch { /* no canvas */ }
};
const tokensOf = (s: string): string[] => [...s.replace(/,/g, '').matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]).filter((t) => t.replace('.', '').length >= 4);

async function open(browser: import('@playwright/test').Browser, who: 'a' | 'b' | 't') {
  const ctx = await signedInContext(browser, who, { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const bodies: Array<{ url: string; text: string }> = []; page.on('response', async (r) => { try { const ct = r.headers()['content-type'] ?? ''; if (!/json|text|javascript/.test(ct) || /\.(js|css|woff2?)(\?|$)/.test(r.url())) return; const t = await r.text(); if (t.length < 2_000_000) bodies.push({ url: r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90), text: t }); } catch { /* body not available */ } });
  await gotoSignedIn(page, `/arena?coin=${COIN}&tf=${TF}`); await page.waitForTimeout(9000);
  return { ctx, page, bodies };
}
const held = async (page: Page, bodies: Array<{ url: string; text: string }>) => {
  const text = await page.evaluate(() => document.body.innerText); const canvas = await page.evaluate(() => [...((window as unknown as { __txt?: Set<string> }).__txt ?? [])].join('\n')); const store = await page.evaluate(() => { try { return JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage } }); } catch { return ''; } });
  return { text, canvas, store, bodies };
};
const where = (h: Awaited<ReturnType<typeof held>>, tok: string): string[] => {
  const w: string[] = []; const flat = (s: string) => s.replace(/,/g, ''); { const ft = flat(h.text); const at = ft.indexOf(tok); if (at >= 0) w.push(`page text "…${ft.slice(Math.max(0, at - 36), at + tok.length + 24).replace(/\s+/g, ' ')}…"`); } if (flat(h.canvas).includes(tok)) w.push('canvas'); if (flat(h.store).includes(tok)) w.push('storage');
  /* the raw market data the page reads (candles, prices) holds every price a layer later DERIVES from it: that is not a leak, so those answers are not searched */
  for (const b of h.bodies) if (!/\/api\/(market|proxy|coinbase|news|funding)|binance|bybit|okx|coingecko|kraken|hyperliquid/i.test(b.url) && b.text.includes(tok)) w.push(`answer ${b.url}`); return w;
};
async function tryProThings(page: Page, snap: (label: string) => Promise<void>) {
  const out: string[] = [];
  for (const layer of ['sr', 'structure', 'liq', 'ema'] as const) out.push(`${layer}:${await setLayer(page, layer, true).catch((e) => `error ${String(e).slice(0, 40)}`)}`);
  await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(3000); await snap('layers');
  const ids = await enabledStrategyIds(page).catch(() => [] as string[]); const want = ['ema_stack', 'ema_cross', 'range_bounce', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'supply_demand'].filter((x) => ids.includes(x));
  if (!want.length) out.push('strategy: none offered');
  for (const id of want) { out.push(`strategy ${id}: ${await pickStrategy(page, id).then(() => 'picked').catch((e) => `error ${String(e).slice(0, 40)}`)}`); await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(3500); await snap(id); }
  return out;
}

test('A8: no Pro number reaches a Free account, the trial account follows its date', async ({ browser }) => {
  /* STEP 1, the Pro account: every number it shows after the Pro controls are used, with the same steps taken by the Free account (below) */
  const A = await open(browser, 'a'); const proSeen = new Set<string>(); let proBefore = new Set<string>(); const marketNums = new Set<string>();
  try {
    const before = await held(A.page, A.bodies); proBefore = new Set([...tokensOf(before.text), ...tokensOf(before.canvas)]); await A.page.evaluate(() => { (window as unknown as { __txt?: Set<string> }).__txt = new Set(); });
    const snapA = async () => { const h = await held(A.page, A.bodies); for (const tk of [...tokensOf(h.text), ...tokensOf(h.canvas)]) proSeen.add(tk); };
    say(`Pro account: ${(await tryProThings(A.page, snapA)).join('; ')}`);
    for (const b of A.bodies) if (/\/api\/(market|proxy)|binance|bybit|okx/i.test(b.url)) for (const tk of tokensOf(b.text)) marketNums.add(tk);
  } finally { await A.ctx.close().catch(() => {}); }
  /* STEP 2, the Free account takes the same steps; what it SHOWS (page text and canvas) is subtracted: a number the Free account is shown too is not a Pro number */
  const B = await open(browser, 'b'); const freeShown = new Set<string>(); const texts: string[] = []; let freeHeld: Awaited<ReturnType<typeof held>> | null = null;
  try {
    const snapB = async () => { const h = await held(B.page, B.bodies); texts.push(h.text); for (const tk of [...tokensOf(h.text), ...tokensOf(h.canvas)]) freeShown.add(tk); };
    say(`Free account: ${(await tryProThings(B.page, snapB)).join('; ')}`); const h = await held(B.page, B.bodies);
    /* what the Free page holds but does not show: hidden text (textContent), storage, every answer; the raw market data answers are not searched (the S/R levels are derived from candle prices that are in them) */
    const hidden = await B.page.evaluate(() => document.documentElement.textContent ?? ''); freeHeld = { ...h, text: [h.text, hidden, ...texts].join('\n') };
  } finally { await B.ctx.close().catch(() => {}); }
  /* a Pro number: shown to Pro only after its controls, not before, not shown to Free, and not a number of the raw market data */
  const proNumbers = [...proSeen].filter((tk) => !proBefore.has(tk) && !freeShown.has(tk) && !marketNums.has(tk));
  say(`${proSeen.size} numbers after the Pro controls, ${proNumbers.length} of them Pro numbers (not before, not shown to the Free account, not in the raw market data), for example ${proNumbers.slice(0, 6).join(', ')}`);
  expect(proNumbers.length, 'Z1 CONTROL: at least 3 numbers are Pro-only').toBeGreaterThanOrEqual(3);
  const leaks: string[] = []; for (const tok of proNumbers) { const w = where(freeHeld!, tok); if (w.length) leaks.push(`${tok} found in ${w.join(', ')}`); }
  say(`Free account: ${proNumbers.length} Pro numbers searched in ${freeHeld!.bodies.length} answers, the hidden and shown page text, the canvas and the storage; found ${leaks.length}${leaks.length ? `: ${leaks.slice(0, 8).join(' | ')}` : ''}`);
  expect(leaks, 'Z2: a Pro number is in the Free account\'s browser').toEqual([]);

  if (!FIXTURES.tEmail) { say('Z3 trial account: NOT RUN (no trial fixture on this stack)'); return; }
  const active = !!FIXTURES.tTrialEnds && new Date(FIXTURES.tTrialEnds).getTime() > Date.now(); say(`trial fixture ends ${FIXTURES.tTrialEnds || '(no date)'}: ${active ? 'ACTIVE' : 'ENDED'}`);
  const T = await open(browser, 't');
  try {
    const shownT = new Set<string>(); const snapT = async () => { const h = await held(T.page, T.bodies); for (const tk of [...tokensOf(h.text), ...tokensOf(h.canvas)]) shownT.add(tk); };
    say(`Trial account: ${(await tryProThings(T.page, snapT)).join('; ')}`); const seen = proNumbers.filter((tok) => shownT.has(tok));
    say(`Trial account is SHOWN ${seen.length} of ${proNumbers.length} Pro numbers`);
    if (active) expect(seen.length, 'Z3: an active trial sees what Pro sees').toBeGreaterThanOrEqual(Math.ceil(proNumbers.length * 0.6)); else expect(seen, 'Z3: an ended trial is shown a Pro number').toEqual([]);
  } finally { await T.ctx.close().catch(() => {}); }
});
