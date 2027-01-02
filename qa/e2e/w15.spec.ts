/* RUN BRANCH ONLY (never merged), PM 2 Jan 2027: does BTC 15m signed out show its Buy and Sell words, and when? Read-only. */
import { test, type Page } from '@playwright/test';
import { textRecorderInit } from './_textRecorder';
test.skip(!process.env.E2E_BASE_URL, 'hosted only');
test.describe.configure({ retries: 0, timeout: 400_000 });
const BASE = (process.env.E2E_BASE_URL ?? '').replace(/\/$/, '');
const look = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; y0: number }>; __LHQ_QA_CHART__?: { get: () => Record<string, unknown> } };
  const t = [...(w.__lhqTexts?.values() ?? [])];
  const words = t.filter((d) => /^(Buy|Sell)\b/.test(d.text.trim())).map((d) => `${d.text.trim()}@${Math.round(d.x0)},${Math.round(d.y0)}`);
  const axis = t.filter((d) => /^(\d\d:\d\d|\d\d?\/\d\d?.*|\d\d-\d\d.*)$/.test(d.text.trim())).map((d) => `${d.text.trim()}@${Math.round(d.x0)}`);
  const body = document.body.innerText; const strip = (document.querySelector('[data-verdict="strategy"]') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? '';
  let seam = 'absent'; try { const g = w.__LHQ_QA_CHART__?.get(); if (g) seam = JSON.stringify(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, Array.isArray(v) ? v.length : v]))).slice(0, 500); } catch { seam = 'error'; }
  let marks = ''; try { const g = w.__LHQ_QA_CHART__?.get() as { overlays?: Array<{ name?: string; points?: Array<{ timestamp?: number }>; extendData?: unknown }> } | undefined; marks = JSON.stringify((g?.overlays ?? []).filter((o) => /sig|mark|buy|sell/i.test(String(o.name))).slice(-8).map((o) => [o.name, o.points?.[0]?.timestamp ? new Date(o.points[0].timestamp).toISOString().slice(5, 16) : null, JSON.stringify(o.extendData ?? '').slice(0, 90)])); } catch { /* none */ }
  return { words, texts: t.length, axis: axis.slice(0, 12), loading: /Loading/.test(body), loadingText: (body.match(/Loading[^\n]{0,20}/) ?? [''])[0], notShown: (body.match(/[^\n]*not shown[^\n]*/i) ?? [''])[0], strip, seam, marks };
});
test('W15', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, baseURL: BASE, colorScheme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage();
  page.on('response', (r) => { if (/\/api\/market\/klines|\/api\/signals|\/api\/ema/.test(r.url())) console.log(`[W15] ${r.status()} ${r.url().replace(BASE, '').slice(0, 150)}`); });
  for (const tf of ['15m', '15m', '30m', '5m', '1h']) {
    const t0 = Date.now(); await page.goto(`/arena?coin=btc&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    for (const s of [6, 12, 20, 32]) { await page.waitForTimeout(Math.max(0, t0 + s * 1000 - Date.now())); console.log(`[W15] ${tf} at ${s}s ${JSON.stringify(await look(page))}`); }
  }
  await ctx.close();
});
