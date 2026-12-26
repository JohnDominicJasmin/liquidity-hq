/* #1263 comment 8003640007 (PM, 26 Dec: measurement 2): the texts the chart draws for the read's level lines, the strategy zones and the read's band after #3560 stand on an OPAQUE ground, not on the chart library's own blue, in the dark and the light theme. Every canvas fillText of the chart is recorded with the ground it stands on (the fill of the rounded rectangle drawn just before it: its colour and the alpha in force) and the text's own colour. A ground counts as opaque when its alpha is 1 (a colour with no alpha channel, or rgba(...,1)) and the context's globalAlpha is 1; "the library's blue" is #1677FF (rgb 22,119,255), the default chip of a klinecharts text.
 * One stubbed Quick read (AI stubbed: nothing billed) draws level lines and one band; the strategies supply_demand and fvg draw zones. Dark and light, 1280. Prints "[GROUND1263] ..." lines (text, ground, alpha, text colour, verdict per text) and fails on any text with a transparent ground or on the library's blue. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { synthTickerData } from '../syntheticMarket.mjs';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[GROUND1263] ${s}`);
const live = () => Number(synthTickerData('BTCUSDT').c);
type Rec = { text: string; ground: string | null; groundAlpha: number | null; textColor: string; globalAlpha: number };
const init = () => {
  try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
  const w = window as unknown as { __grounds: Map<string, Rec> }; w.__grounds = new Map();
  const proto = CanvasRenderingContext2D.prototype; let rect: { x: number; y: number; w: number; h: number } | null = null; let lastFill: { rect: { x: number; y: number; w: number; h: number }; color: string; alpha: number } | null = null;
  const rr = (proto as unknown as { roundRect?: (...a: number[]) => void }).roundRect; if (rr) (proto as unknown as { roundRect: (...a: number[]) => void }).roundRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, h: number, ...rest: number[]) { rect = { x, y, w: wd, h }; return rr.call(this, x, y, wd, h, ...rest); };
  const rc = proto.rect; proto.rect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, h: number) { rect = { x, y, w: wd, h }; return rc.call(this, x, y, wd, h); };
  const bp = proto.beginPath; proto.beginPath = function (this: CanvasRenderingContext2D) { rect = null; return bp.call(this); };
  const fl = proto.fill; proto.fill = function (this: CanvasRenderingContext2D, ...a: unknown[]) { if (rect) lastFill = { rect, color: String(this.fillStyle), alpha: this.globalAlpha }; return (fl as (...x: unknown[]) => void).apply(this, a); };
  const fr = proto.fillRect; proto.fillRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, h: number) { lastFill = { rect: { x, y, w: wd, h }, color: String(this.fillStyle), alpha: this.globalAlpha }; return fr.call(this, x, y, wd, h); };
  const ft = proto.fillText; proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, ...rest: unknown[]) {
    try { if (typeof text === 'string' && text.length > 1) { const near = lastFill && x >= lastFill.rect.x - 6 && x <= lastFill.rect.x + lastFill.rect.w + 6 && y >= lastFill.rect.y - 8 && y <= lastFill.rect.y + lastFill.rect.h + 8; w.__grounds.set(`${text}|${Math.round(x)}|${Math.round(y)}`, { text, ground: near ? lastFill!.color : null, groundAlpha: near ? lastFill!.alpha : null, textColor: String(this.fillStyle), globalAlpha: this.globalAlpha }); if (w.__grounds.size > 4000) w.__grounds.clear(); } } catch { /* never break the page */ }
    return (ft as (...a: unknown[]) => void).call(this, text, x, y, ...rest);
  };
};
function readBody(price: number, raid: string) {
  return { usage: { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 }, result: { signal: 'BULLISH', confidence: 62, entryLow: null, entryHigh: null, tp: null, sl: null,
    levels: [{ price: Math.round(price * 0.985), type: 'support', label: 'S1' }, { price: Math.round(price * 0.97), type: 'support', label: 'S2' }, { price: Math.round(price * 1.015), type: 'resistance', label: 'R1' }, { price: Math.round(price * 1.03), type: 'resistance', label: 'R2' }],
    fixedLevels: { below: Math.round(price * 0.99), above: Math.round(price * 1.01) }, chartAnalysis: 'fixture analysis', patterns: [], reasoning: 'fixture reasoning', catalysts: [], waitFor: 'fixture', bias: 'NEUTRAL', raidSetup: null, raidTarget: raid, raidTrigger: null, analyzedAt: Date.now(), tf: '15m', session: 'fixture', priceAtAnalysis: price } };
}
const grounds = (page: Page) => page.evaluate(() => [...((window as unknown as { __grounds: Map<string, unknown> }).__grounds?.values() ?? [])]) as Promise<Rec[]>;
const parse = (c: string | null): { r: number; g: number; b: number; a: number } | null => { if (!c) return null; const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim()); if (m) return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16), a: m[2] ? parseInt(m[2], 16) / 255 : 1 }; const n = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?\s*\)$/i.exec(c.trim()); return n ? { r: +n[1], g: +n[2], b: +n[3], a: n[4] === undefined ? 1 : +n[4] } : null; };
const isLibBlue = (c: { r: number; g: number; b: number } | null) => !!c && c.r === 22 && c.g === 119 && c.b === 255;
const LABEL = /\b(S[12]|R[12]|Support|Resistance|Supply|Demand|FVG|Fair|raid|liquidit|cluster|zone|Entry|Stop|Target)\b|\$\d/i;

for (const theme of ['dark', 'light'] as const) test(`overlay texts stand on an opaque ground, not the library's blue (${theme}, 1280)`, async ({ browser }) => {
  await clearSavedStrategyOfA();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme }); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  let price = 0; await page.route('**/api/grok**', async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 0, quick_limit: 50, deep_used: 0, deep_limit: 20 } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(readBody(price, `liquidations cluster ${Math.round(live() * 0.95)}-${Math.round(live() * 0.96)}`)) })));
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9_000);
    try { const snap = await (await page.request.get('/api/market/snapshot')).json() as { ticker?: { btc?: { price?: number } } }; price = snap.ticker?.btc?.price ?? live(); } catch { price = live(); }
    const seen: Array<{ phase: string; r: Rec }> = [];
    await page.locator('button.arena-quick-btn').first().click(); await expect(page.locator('[data-arena-part="drawn-from"]')).toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(3_000);
    for (const r of await grounds(page)) seen.push({ phase: 'read', r });
    await page.locator('[data-testid="clear-from-chart"]').click().catch(() => undefined); await page.waitForTimeout(1_500);
    await openStrategyPanel(page); for (const id of ['supply_demand', 'fvg']) { await pickStrategy(page, id).catch(() => undefined); await page.waitForTimeout(4_000); for (const r of await grounds(page)) seen.push({ phase: id, r }); }
    const shot = await page.locator('[data-arena-part="chart"]').first().screenshot().catch(() => null); if (shot) await test.info().attach(`overlay-ground-${theme}`, { body: shot, contentType: 'image/png' });
    const rows = new Map<string, { phase: string; r: Rec }>(); for (const s of seen) rows.set(`${s.phase}|${s.r.text}`, s);
    const bad: string[] = []; let judged = 0;
    for (const { phase, r } of rows.values()) {
      if (!LABEL.test(r.text)) continue; const g = parse(r.ground); judged++; const opaque = !!g && g.a >= 0.999 && r.groundAlpha !== null && r.groundAlpha >= 0.999; const blue = isLibBlue(g);
      say(`${theme} ${phase}: "${r.text}" ground ${r.ground ?? 'NONE'} (alpha ${r.groundAlpha ?? '-'}) text ${r.textColor}: ${!r.ground ? 'NO GROUND' : blue ? 'LIBRARY BLUE' : opaque ? 'opaque' : 'TRANSPARENT'}`);
      if (!r.ground) continue;   /* a text with no rectangle behind it is not a "ground" case: it is listed above */
      if (blue) bad.push(`${phase} "${r.text}": the library's blue`); else if (!opaque) bad.push(`${phase} "${r.text}": ground ${r.ground} alpha ${r.groundAlpha}`);
    }
    say(`${theme}: ${judged} chart texts judged; ${bad.length} on a blue or transparent ground${bad.length ? ': ' + bad.join(' | ') : ''}`);
    expect(judged, 'CONTROL: chart texts were recorded').toBeGreaterThan(3); expect(bad, 'a chart text stands on the library blue or a transparent ground').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
