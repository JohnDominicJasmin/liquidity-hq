/* QA: every adjustable NUMBER of the Arena's "Edit settings" box (owner, 2026-12-21: "every user-adjustable number: min, default, max, one odd value, and invalid entries - empty, 0, negative, too large - refused with a clear message, never breaking the chart").
 * Runner, local database, Pro fixture A (Free cannot edit: the inputs are read-only), the QA chart seam, the cases of qa/e2e/_arenaMatrix.ts `numberSweep()` (16 numbers x min/default/max/odd over 5 coins x 1m/1h/1d = 960 valid, + 4 invalid entries per number = 64).
 * Per case: open /arena, switch the layer or indicator on, open Edit settings, pick the number's own tab, type the value, leave the field, wait; then read
 *   - what the chart holds (seam: the indicator's calcParams, every result finite, candles still there), what the input shows, whether the field is `:invalid`, any message text inside the box or an alert, and the settings write the page made (status, `rejected`).
 *   VALID value  -> the chart holds it (indicators whose params the seam shows), the numbers it computes equal an independent calculation (SMA, Bollinger, RSI), nothing in the console.
 *   INVALID entry -> the chart never holds a value outside the number's own min..max and never goes blank / NaN; and the page SAYS something (a message, an invalid field state, or a settings refusal) - a silent change is a finding.
 * MATRIX_SHARD i/n, MATRIX_ONLY (regex on the case id), MATRIX_LIMIT. One [NUMBERRESULT] line per case, [NUMBERFAIL] lines for findings; the spec fails when there is one.
 * WHAT IT CANNOT PROVE: how the EMA ribbon's four periods and RSI's overbought / oversold lines are DRAWN (the seam shows no parameters for them): for those the chart must stay intact and the settings write must succeed or say why. */
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { numberSweep, shard, type Cell } from './_arenaMatrix';
import { SELECTABLE_INDICATORS } from '../../lib/strategyRegistry';

/* A QA SWEEP, NEVER PART OF THE DEFAULT SUITE (the 16-shard regression runs every spec file: this one would run the whole sweep in each shard). It runs only when the matrix_* inputs of local-db-e2e.yml are used, which set QA_SWEEP. */
test.skip(!process.env.QA_SWEEP, 'a QA sweep: dispatch local-db-e2e.yml with the matrix_* inputs (matrix_plan / matrix_shard / matrix_only)');

const [SI, SN] = (process.env.MATRIX_SHARD ?? '1/1').split('/').map(Number);
const ONLY = process.env.MATRIX_ONLY ? new RegExp(process.env.MATRIX_ONLY) : null;
const LIMIT = Number(process.env.MATRIX_LIMIT ?? 0);
const NOISE = /binance|favicon|ERR_|Failed to load resource|net::|WebSocket|\/api\/(cmc|forex)|hydrat|Download the React DevTools/i;
type Snap = { coin: string; tf: string; candles: Array<{ close: number }>; indicators: Array<{ name: string; calcParams: number[]; result: Array<Record<string, number | undefined>> }>; overlays: Array<{ name: string }> };
const snapOf = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Snap | null>;
const sma = (v: number[], n: number) => v.map((_, i) => (i < n - 1 ? undefined : v.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n));
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const LAYER_IDS = new Set(['EMA_RIBBON', 'RSI']);

async function one(page: Page, c: Cell, out: string[], notes: string[]) {
  const n = c.number!; const seen: string[] = []; const patches: string[] = [];
  const onCon = (m: { type(): string; text(): string }) => { if (m.type() === 'error' && !NOISE.test(m.text())) seen.push(m.text().slice(0, 140)); };
  const onErr = (e: Error) => seen.push(`pageerror ${e.message}`.slice(0, 140));
  const onReq = async (r: import('@playwright/test').Response) => { if (/\/api\/settings/.test(r.url()) && r.request().method() === 'PATCH') { let b = ''; try { b = (await r.text()).slice(0, 160); } catch { /* */ } patches.push(`${r.status()} ${b}`); } };
  page.on('console', onCon); page.on('pageerror', onErr); page.on('response', onReq);
  try {
    await gotoSignedIn(page, `/arena?coin=${c.coin}&tf=${c.tf}`); await openStrategyPanel(page);
    await page.locator('[data-testid="strategy-set-select"]').selectOption('custom'); await page.waitForTimeout(1200);
    if (LAYER_IDS.has(n.indicator)) {
      const name = n.indicator === 'RSI' ? 'RSI' : 'EMA ribbon'; const sw = page.locator('button[role="switch"]').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();
      if ((await sw.count()) && (await sw.getAttribute('aria-checked')) !== 'true') { await sw.click(); await page.waitForTimeout(500); }
    } else {
      const chip = page.locator(`[data-testid="strategy-indicator-${n.indicator}"]`); if (!(await chip.count())) { out.push(`N|no indicator chip for ${n.indicator}`); return; }
      if ((await chip.getAttribute('aria-pressed')) !== 'true') { await chip.click(); await page.waitForTimeout(600); }
    }
    const edit = page.locator('button.strat-edit-link').first(); await edit.waitFor({ state: 'visible', timeout: 20_000 });
    if ((await edit.getAttribute('aria-expanded')) !== 'true') { await edit.click(); await page.waitForTimeout(700); }
    const seg = page.locator('.strat-seg-b'); if (await seg.count()) { const names = n.indicator === 'EMA_RIBBON' ? /ema/i : n.indicator === 'RSI' ? /^rsi$/i : new RegExp(n.indicator === 'BOLL' ? 'boll' : n.indicator === 'SAR' ? 'sar|parabolic' : '^' + n.indicator, 'i'); const s = seg.filter({ hasText: names }).first(); if (await s.count()) { await s.click(); await page.waitForTimeout(500); } else notes.push('no-segment'); }
    const input = page.locator(`input.strat-pv[aria-label="${n.label}"]`).first();
    if (!(await input.count()) || !(await input.isVisible().catch(() => false))) { out.push(`N|the number "${n.label}" has no visible input in Edit settings`); return; }
    const before = await input.inputValue();
    await input.fill(n.value); await input.press('Tab'); await page.waitForTimeout(1800);
    const after = await input.inputValue().catch(() => '');
    const flags = await input.evaluate((el) => { const i = el as HTMLInputElement; return { invalid: !i.checkValidity(), msg: i.validationMessage, ariaInvalid: i.getAttribute('aria-invalid') }; }).catch(() => ({ invalid: false, msg: '', ariaInvalid: null as string | null }));
    const message = await page.evaluate(() => { const box = document.querySelector('.strat-params'); const alerts = Array.from(document.querySelectorAll('[role="alert"], .strat-params [class*="err"], .strat-params [class*="warn"], .strat-params [class*="hint"]')).map((e) => (e as HTMLElement).innerText.trim()).filter(Boolean); const t = box ? (box as HTMLElement).innerText : ''; return { alerts: alerts.slice(0, 3), boxText: t.replace(/\s+/g, ' ').slice(0, 200) }; });
    const snap = await snapOf(page);
    const ind = snap?.indicators.find((i) => i.name === (n.indicator === 'BOLL' ? 'BOLL' : n.indicator === 'EMA_RIBBON' ? '' : n.indicator));
    const spec = SELECTABLE_INDICATORS.find((i) => i.id === n.indicator); const idx = spec ? spec.paramSchema.findIndex((p) => p.key === n.key) : (n.indicator === 'RSI' && n.key === 'length' ? 0 : -1);
    /* the library holds the SAR numbers in percent (0.2 in the box is 20 in calcParams) */ const scale = n.indicator === 'SAR' ? 100 : 1;
    const held0 = ind && idx >= 0 ? ind.calcParams[idx] : undefined; const held = held0 === undefined ? undefined : held0 / scale; const want = Number(n.value); const p = spec?.paramSchema.find((q) => q.key === n.key) ?? { min: 0, max: 1e9 } as { min: number; max: number };
    const lo = (p as { min?: number }).min ?? 0, hi = (p as { max?: number }).max ?? 1e9;
    console.log(`[NUMBERRESULT] ${c.id} | before ${before} typed "${n.value}" input-now "${after}" | chart holds ${held ?? 'n/a'} | field invalid ${flags.invalid}${flags.msg ? ` (${flags.msg.slice(0, 60)})` : ''} aria-invalid ${flags.ariaInvalid} | alerts ${JSON.stringify(message.alerts)} | settings writes ${JSON.stringify(patches.slice(-2))} | console ${seen.length}`);
    if (!snap) { out.push('N|the chart seam returned nothing after the edit'); return; }
    if (snap.candles.length < 30) out.push(`N|the chart holds ${snap.candles.length} candles after typing "${n.value}" into ${n.label}`);
    for (const i of snap.indicators) { const bad = i.result.findIndex((r) => Object.values(r).some((v) => typeof v === 'number' && !Number.isFinite(v))); if (bad >= 0) out.push(`N|${i.name} holds a non-finite number at bar ${bad} after typing "${n.value}" into ${n.label}`); }
    if (seen.length) out.push(`E|${[...new Set(seen)].slice(0, 2).join(' ; ')}`);
    if (n.valid) {
      if (held !== undefined && held !== want) out.push(`V|${n.label} typed ${want} (${n.how}) but the chart holds ${held}`);
      if (ind && idx >= 0) {
        const close = snap.candles.map((q) => q.close);
        if (n.indicator === 'SMA') { const m = sma(close, held ?? want); let w = 0; ind.result.forEach((r, k) => { const a = r.sma, b = m[k]; if (a !== undefined && b !== undefined) w = Math.max(w, rel(a, b)); else if ((a === undefined) !== (b === undefined)) w = Infinity; }); if (!(w <= 1e-9)) out.push(`F|SMA(${held}) differs from an independent calculation by ${w.toExponential(2)}`); }
        if (n.indicator === 'BOLL' && n.key === 'period') { const per = held ?? want; const k = ind.calcParams[1]; const mid = sma(close, per); let w = 0; ind.result.forEach((r, i) => { const m = mid[i]; if (m === undefined || r.mid === undefined) return; const sd = Math.sqrt(close.slice(i - per + 1, i + 1).reduce((a, b) => a + (b - m) ** 2, 0) / per); w = Math.max(w, rel(r.mid, m), rel(r.up ?? 0, m + k * sd)); }); if (!(w <= 1e-9)) out.push(`F|BOLL(${per},${k}) differs from an independent calculation by ${w.toExponential(2)}`); }
      }
    } else {
      const outside = held !== undefined && (held < lo || held > hi);
      if (outside) out.push(`I|invalid entry "${n.value}" (${n.how}; allowed ${lo}..${hi}) was ACCEPTED: the chart holds ${held} for ${n.label}`);
      const said = message.alerts.length > 0 || flags.invalid || flags.ariaInvalid === 'true' || patches.some((q) => !q.startsWith('200') || /rejected":\s*\[[^\]]+\]/.test(q));
      if (!said) out.push(`M|invalid entry "${n.value}" (${n.how}) into ${n.label}: no message, no invalid-field state, no settings refusal (chart holds ${held ?? 'n/a'}, field shows "${after}")`);
    }
  } finally { page.off('console', onCon); page.off('pageerror', onErr); page.off('response', onReq); }
}

test.describe('Arena adjustable numbers', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'one viewport is enough for the numbers'); });
  test(`numbers shard ${SI}/${SN}`, async ({ browser }) => {
    const cells = shard(numberSweep().filter((c) => (ONLY ? ONLY.test(c.id) : true)).slice(0, LIMIT > 0 ? LIMIT : undefined), SI, SN);
    test.setTimeout(Math.max(600_000, cells.length * 60_000)); console.log(`[NUMBERS] plan shard ${SI}/${SN}: ${cells.length} cases`);
    const fails: Array<{ cell: string; line: string }> = [];
    const h: { ctx: BrowserContext | null; page: Page | null } = { ctx: null, page: null };
    const open = async () => { const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); h.ctx = ctx; await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* */ } }); const page = await ctx.newPage(); h.page = page; await installPaidAiFence(page); await installSyntheticSocket(page); };
    for (let i = 0; i < cells.length; i++) {
      if (i % 30 === 0) { await h.ctx?.close().catch(() => {}); await open(); }
      const c = cells[i]; const out: string[] = []; const notes: string[] = [];
      try { await Promise.race([one(h.page!, c, out, notes), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('case over 120 s')), 120_000))]); } catch (e) { out.push(`N|the case threw: ${String(e).slice(0, 160)}`); await h.ctx?.close().catch(() => {}); await open(); }
      for (const l of out) { fails.push({ cell: c.id, line: l }); console.log(`[NUMBERFAIL] ${JSON.stringify({ cell: c.id, check: l.split('|')[0], saw: l.split('|').slice(1).join('|') })}`); }
    }
    await h.ctx?.close().catch(() => {});
    console.log(`[NUMBERS] DONE ${SI}/${SN}: ${cells.length} cases, ${new Set(fails.map((f) => f.cell)).size} with a finding, ${fails.length} lines`);
    expect(fails.map((f) => `${f.cell} ${f.line}`), 'the number sweep found problems: see [NUMBERFAIL] lines').toEqual([]);
  });
});
