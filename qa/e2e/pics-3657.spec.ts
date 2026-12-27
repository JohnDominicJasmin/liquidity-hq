/* #3657 pictures and numbers (PM, 27 Dec): the CVD readings on the build BEFORE (the released head) and AFTER (the PR head), dark, 1280 and 390. Prints "[PIC3657] ..." lines; the pictures are attached to the report.
 *   BTC and PEPE on /arena: every chip, line and badge that carries CVD (the texts that name it, with their parents), the page's own snapshot read for the coin (the CVD fields), and a picture of the chip row
 *   PEPE on /briefing and /markets: the CVD line / column text for the coin
 * Reads the runner build's own data (its server answers the exchange reads from the stand-in); nothing is stubbed here but AI; nothing is written. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (s: string) => console.log(`[PIC3657] ${s}`);
const INIT = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

/** every element whose OWN text names the CVD reading (CVD, net flow, net buying or selling, smart buyers or sellers), with its parent text and rect */
const cvdTexts = (page: Page) => page.evaluate(() => {
  const out: Array<{ text: string; parent: string; x: number; y: number; w: number; h: number }> = [];
  const RE = /\bCVD\b|net flow|net buying|net selling|smart (buyers|sellers)/i;
  for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
    const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent || '').join(' ').replace(/\s+/g, ' ').trim(); if (!own || own.length > 140 || !RE.test(own)) continue;
    const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0 || r.x < 0 || r.x > window.innerWidth) continue; const p = e.parentElement;
    out.push({ text: own, parent: ((p?.innerText || p?.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 160), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
});

for (const w of [1280, 390] as const) for (const coin of ['btc', 'pepe'] as const) test(`CVD ${coin} ${w}: the Arena chips and the snapshot read`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark' }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(14_000);
    /* the Signals tab of the Arena panel carries the flow chips, Whale CVD among them */
    const sig = page.getByRole('tab', { name: /^Signals$/ }).or(page.getByText(/^Signals$/)).first(); if (await sig.count()) { await sig.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(2_500); } else say(`CVD ${coin} ${w}: no Signals tab found`);
    const snapRaw = await page.request.get('/api/market/snapshot').then((r) => r.json()).catch(() => null) as { coins?: Record<string, Record<string, unknown>> } | null;
    say(`CVD ${coin} ${w}: snapshot top-level keys ${JSON.stringify(Object.keys(snapRaw ?? {}).slice(0, 12))}`); const c = (snapRaw?.coins?.[coin] ?? (snapRaw as unknown as Record<string, Record<string, Record<string, unknown>>> | null)?.metrics?.[coin] ?? null) as Record<string, unknown> | null; const fields = c ? Object.fromEntries(Object.entries(c).filter(([k]) => /cvd|sellers|taker/i.test(k))) : null;
    say(`CVD ${coin} ${w}: snapshot fields ${JSON.stringify(fields)}`);
    const texts = await cvdTexts(page);
    say(`CVD ${coin} ${w}: ${texts.length} texts name CVD`); for (const t of texts.slice(0, 8)) say(`CVD ${coin} ${w}:   "${t.text}" in "${t.parent}" at ${t.x},${t.y} ${t.w}x${t.h}`);
    const full = await page.screenshot({ fullPage: false }).catch(() => null); if (full) await test.info().attach(`cvd-${coin}-${w}-page`, { body: full, contentType: 'image/png' });
    const first = texts.find((t) => t.y > 0 && t.y < (w < 500 ? 800 : 880)); if (first) { const clip = { x: 0, y: Math.max(0, first.y - 60), width: w, height: 150 }; const shot = await page.screenshot({ clip }).catch(() => null); if (shot) await test.info().attach(`cvd-${coin}-${w}-chip`, { body: shot, contentType: 'image/png' }); }
    expect(texts.length, 'CONTROL: the page names CVD somewhere').toBeGreaterThan(0);
  } finally { await ctx.close().catch(() => {}); }
});

for (const w of [1280, 390] as const) test(`CVD pepe ${w}: /briefing, /markets, /scanner, /dashboard`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark' }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    for (const path of ['/briefing', '/markets', '/scanner', '/dashboard']) {
      await gotoSignedIn(page, path); await page.waitForTimeout(12_000);
      const texts = await cvdTexts(page); const pepe = await page.evaluate(() => [...document.querySelectorAll('tr, [role="row"], li, div')].filter((e) => (e as HTMLElement).children.length > 1 && /\bPEPE\b/.test((e as HTMLElement).innerText || '') && ((e as HTMLElement).innerText || '').length < 400).slice(0, 2).map((e) => ((e as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim()));
      say(`CVD ${path} ${w}: ${texts.length} texts name CVD: ${texts.slice(0, 5).map((t) => JSON.stringify(t.text)).join(' | ')}; PEPE rows: ${JSON.stringify(pepe)}`);
      const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`cvd-${path.slice(1)}-${w}`, { body: shot, contentType: 'image/png' });
    }
  } finally { await ctx.close().catch(() => {}); }
});
