/* THE ARENA CHART MATRIX (QA, #3096 and the owner's wider ask): one coin per run, every timeframe chip, and per timeframe: every strategy in the set, every indicator alone and every pair, every chart layer.
 * Each cell reads the CHART'S OWN STATE through a handle added in this throwaway ref only (never merged): overlay count per group, indicator names, bar count, whether the canvas is blank.
 * The candles are the PRODUCTION site's real candles (proxied by the test); funding, open interest and the like are the CI stand-ins. Prints [MX] JSON lines. */
import { test, type Browser, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const SIDE: string = 'after';
const COIN: string = 'btc';
const TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', '1M'];
const ONLY_TFS: string = '2h,4h';
test.describe.configure({ timeout: 3_300_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const out = (o: unknown) => console.log(`[MX] ${JSON.stringify(o)}`);
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const NOISE = /WebSocket|net::ERR|Failed to load resource|favicon|status of (401|403|429|503)|ERR_BLOCKED|ERR_FAILED|ResizeObserver|Download the React DevTools|\/api\/(grok|briefing)|the server responded with a status of/i;

async function setup(browser: Browser) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route('**/api/market/klines**', async (route) => {
    const u = new URL(route.request().url());
    try { const r = await fetch(`https://liquidity-hq.com${u.pathname}${u.search}`, { signal: AbortSignal.timeout(25_000) }); const body = await r.text(); await route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }); }
    catch { await route.fallback(); }
  });
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return json(route, 200, { ok: true });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  return { ctx, page };
}

type State = { handle: boolean; bars: number; groups: Record<string, number>; ind: string[]; blank: boolean };
const read = (page: Page): Promise<State> => page.evaluate(() => {
  type C = { getOverlays: (f?: object) => Array<{ groupId?: string; points?: unknown[]; name?: string }>; getIndicators?: (f?: object) => Array<{ name: string }>; getDataList?: () => unknown[] };
  const c = (window as unknown as { __qaChart?: C }).__qaChart;
  if (!c) return { handle: false, bars: 0, groups: {}, ind: [], blank: true };
  const groups: Record<string, number> = {}; for (const o of c.getOverlays() ?? []) { const g0 = o.groupId ?? '(none)'; const g = g0.startsWith('overlay_') ? 'unnamed' : g0; groups[g] = (groups[g] ?? 0) + 1; if (g === 'strategy_overlay') { const kind = o.name === 'strategyPolyline' ? ((o.points?.length ?? 0) >= 2 ? 'strat_lines' : 'strat_tags') : `strat_${o.name ?? 'other'}`; groups[kind] = (groups[kind] ?? 0) + 1; } }
  let ind: string[] = []; try { ind = (c.getIndicators?.() ?? []).map((i) => i.name).sort(); } catch { /* none */ }
  const cv = Array.from(document.querySelectorAll('canvas')).sort((a, b) => b.width * b.height - a.width * a.height)[0] as HTMLCanvasElement | undefined;
  let blank = true; if (cv) { try { const x = cv.getContext('2d'); const seen = new Set<string>(); for (let i = 0; i < 600 && seen.size < 6; i++) { const d = x!.getImageData(Math.floor(Math.random() * cv.width), Math.floor(Math.random() * cv.height), 1, 1).data; seen.add(`${d[0]},${d[1]},${d[2]},${d[3]}`); } blank = seen.size < 3; } catch { blank = false; } }
  return { handle: true, bars: c.getDataList?.().length ?? 0, groups, ind, blank };
});
const same = (a: State, b: State) => JSON.stringify(a.ind) === JSON.stringify(b.ind) && (a.groups.strategy_overlay ?? 0) === (b.groups.strategy_overlay ?? 0);
const diff = (a: State, b: State) => { const g: Record<string, string> = {}; for (const k of new Set([...Object.keys(a.groups), ...Object.keys(b.groups)])) if ((a.groups[k] ?? 0) !== (b.groups[k] ?? 0)) g[k] = `${a.groups[k] ?? 0}>${b.groups[k] ?? 0}`; return { ind: a.ind.join('|') === b.ind.join('|') ? null : `${a.ind.join('|')} > ${b.ind.join('|')}`, groups: Object.keys(g).length ? g : null }; };

test(`matrix ${COIN}`, async ({ browser }) => {
  const { ctx, page } = await setup(browser);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text().slice(0, 140)); });
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message.slice(0, 140)}`));
  const takeErr = () => errors.splice(0, errors.length);
  await page.goto(`/arena?coin=${COIN}&tf=1h`, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(17_000);
  const head = await read(page);
  out({ k: 'load', coin: COIN, handle: head.handle, bars: head.bars, ind: head.ind, groups: head.groups, title: (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 80), err: takeErr() });
  if (!head.handle) { await ctx.close(); return; }
  /* the four chart layers are switches (role=switch, aria-checked), not pressed buttons */
  const layerChip = (name: string) => page.locator('button.strat-layer-chip:visible').filter({ hasText: name }).first();
  const layerOff = async () => { for (const name of ['EMA ribbon', 'RSI', 'S/R', 'Liq clusters']) { const b = layerChip(name); if (await b.count() && (await b.getAttribute('aria-checked')) === 'true') { await b.click().catch(() => {}); await page.waitForTimeout(800); } } };
  const sel = page.locator('[data-testid="strategy-set-select"]').first();
  const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? '').trim() }))).catch(() => [] as { v: string; t: string }[]);
  const indIds = await page.locator('[data-testid^="strategy-indicator-"]').evaluateAll((els) => els.map((e) => (e.getAttribute('data-testid') ?? '').replace('strategy-indicator-', ''))).catch(() => [] as string[]);
  const pairs: [string, string][] = []; for (let i = 0; i < indIds.length; i++) for (let j = i + 1; j < indIds.length; j++) pairs.push([indIds[i], indIds[j]]);
  out({ k: 'inventory', coin: COIN, strategies: opts.map((o) => o.t), indicators: indIds, pairs: pairs.length });
  const chip = (id: string) => page.locator(`[data-testid="strategy-indicator-${id}"]`).first();
  const layerBtn = (name: string) => layerChip(name);

  const tfs = ONLY_TFS === 'all' ? TFS : ONLY_TFS.split(',');
  for (const tf of tfs) {
    const tb = page.getByRole('button', { name: tf, exact: true }).first();
    if (!(await tb.count())) { out({ k: 'tf', coin: COIN, tf, result: 'no chip' }); continue; }
    await tb.click({ timeout: 5_000 }).catch(() => {}); await page.waitForTimeout(5_500);
    await layerOff(); await sel.selectOption(opts[0]?.v ?? '').catch(() => {}); await page.waitForTimeout(1_500);
    const s0 = await read(page); takeErr();
    out({ k: 'tf', coin: COIN, tf, bars: s0.bars, blank: s0.blank, ind: s0.ind, groups: s0.groups });
    const cell = async (kind: string, item: string, on: () => Promise<unknown>, off: () => Promise<unknown>) => {
      await on().catch(() => {}); await page.waitForTimeout(2_300); const son = await read(page); const eon = takeErr();
      await off().catch(() => {}); await page.waitForTimeout(1_500); const soff = await read(page); const eoff = takeErr();
      const chipState = same(s0, soff) ? null : await Promise.all(indIds.map(async (id) => `${id}:${await chip(id).getAttribute('aria-pressed')}/${await chip(id).getAttribute('aria-checked')}/${await chip(id).getAttribute('class')}`)); out({ k: 'cell', coin: COIN, tf, kind, item, drew: diff(s0, son), left: same(s0, soff) ? null : diff(s0, soff), chipState, bars: son.bars, blankOn: son.blank, blankOff: soff.blank, err: [...eon, ...eoff].slice(0, 3) });
    };
    for (const o of opts.slice(1)) await cell('strategy', o.t.slice(0, 36), () => sel.selectOption(o.v), () => sel.selectOption(opts[0].v));
    for (const id of indIds) await cell('indicator', id, () => chip(id).click(), () => chip(id).click());
    for (const [a, b] of pairs) await cell('pair', `${a}+${b}`, async () => { await chip(a).click(); await chip(b).click(); }, async () => { await chip(a).click(); await chip(b).click(); });
    for (const name of ['EMA ribbon', 'RSI', 'S/R', 'Liq clusters']) await cell('layer', name, () => layerBtn(name).click(), () => layerBtn(name).click());
    /* strategy to strategy, then to another timeframe: nothing of the first is left */
    if (opts.length > 2) { await sel.selectOption(opts[1].v).catch(() => {}); await page.waitForTimeout(2_000); await sel.selectOption(opts[2].v).catch(() => {}); await page.waitForTimeout(2_000); const sw = await read(page); await sel.selectOption(opts[0].v).catch(() => {}); await page.waitForTimeout(1_500); out({ k: 'switch', coin: COIN, tf, from: opts[1].t.slice(0, 30), to: opts[2].t.slice(0, 30), strategyOverlays: sw.groups.strategy_overlay ?? 0, err: takeErr().slice(0, 2) }); }
  }
  await ctx.close();
});
