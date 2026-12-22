/* OVERLAY COST (Dev + PM, 2026-12-22; #1263 box "Arena chart overlay drawing costs about 10% of the main thread"): a CDP CPU profile of /arena?coin=btc&tf=15m at 1280 x 800, signed out, read-only (GETs only; a synthetic exchange feed is injected in the page so the chart ticks as it does live; nothing is written).
 * Per case ("liq off", then "liq on" when the Liq control exists and is enabled): wait 12 s, (click Liq, wait 4 s), then Profiler.start with a 500 us interval for 10 s.
 *   [OVERLAY] <case>: {"total_ms","idle_ms","busy_ms","busy_pct","named":{"<function>":ms inclusive}, "top":[inclusive top 18], "minified":bool}
 * named = inclusive ms of _drawOverlay, updateOverlay, timestampToDataIndex and View.draw when those names survive the build ("minified": true means the names are gone: the top list then shows (anon) frames).
 * Asserts nothing: read by a person. Caveat: the runner has no live exchange feed and no GPU; the synthetic ticker stands in, so compare builds with each other (production against the qa build), not with a laptop. */
import { test } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: measures a deployed site (E2E_BASE_URL) or the runner build (a matrix_* input)');

for (const liq of [false, true]) test(`OV liq ${liq ? 'on' : 'off'}`, async ({ browser }, ti) => {
  test.setTimeout(150_000);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('theme', 'dark'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page);
  const cdp = await ctx.newCDPSession(page);
  try {
    const hl: Array<{ ready: boolean; bands: number }> = []; page.on('response', async (r) => { if (/\/api\/hl-levels/.test(r.url()) && r.status() === 200) { try { const j = await r.json() as { ready?: boolean; bands?: unknown[] }; hl.push({ ready: !!j.ready, bands: Array.isArray(j.bands) ? j.bands.length : 0 }); } catch { /* not json */ } } });
    await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(12_000);
    /* FORCE the Liq layer to the case's state and say what it was before: the case is only valid when aria-pressed reads the wanted value AND, for 'on', the liquidation bands were really served (the levels route ready with bands) */
    const btn = page.locator('[data-arena-part="chart-controls"] button, .klc-toolbar button, .klc-tool-btn').filter({ hasText: /^\s*Liq\b/i }).first();
    let liqNote = 'no Liq control found'; let before: string | null = null; let after: string | null = null;
    if (await btn.count()) {
      before = await btn.getAttribute('aria-pressed');
      const want = liq ? 'true' : 'false';
      if (await btn.isDisabled().catch(() => false)) liqNote = 'Liq control disabled (no liquidation data)';
      else { for (let k = 0; k < 3 && (await btn.getAttribute('aria-pressed')) !== want; k++) { await btn.click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(1500); } after = await btn.getAttribute('aria-pressed'); liqNote = after === want ? 'forced to ' + want : 'COULD NOT FORCE ' + want + ' (reads ' + after + ')'; }
    }
    await page.waitForTimeout(4000);
    const info = await page.evaluate(() => ({ canvases: document.querySelectorAll('canvas').length, nodes: document.getElementsByTagName('*').length }));
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
    await page.waitForTimeout(10_000);
    const { profile } = await cdp.send('Profiler.stop') as { profile: { nodes: Array<{ id: number; callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number }; children?: number[] }>; samples: number[]; timeDeltas: number[] } };
    const nodes = new Map(profile.nodes.map((n) => [n.id, n])); const parent = new Map<number, number>(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    const name = (n: { callFrame: { functionName: string; url: string; lineNumber: number } }) => `${n.callFrame.functionName || '(anon)'}@${(n.callFrame.url || '').split('/').pop()}:${n.callFrame.lineNumber}`;
    const incl = new Map<string, number>(); let total = 0, idle = 0;
    profile.samples.forEach((id, i) => { const d = profile.timeDeltas[i] || 0; total += d; const n0 = nodes.get(id)!; if (/^\(idle\)/.test(n0.callFrame.functionName)) { idle += d; return; } const seen = new Set<string>(); let cur: number | undefined = id; while (cur !== undefined) { const k = name(nodes.get(cur)!); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + d); } cur = parent.get(cur); } });
    const named: Record<string, number> = {}; for (const w of ['_drawOverlay', 'updateOverlay', 'timestampToDataIndex', 'View.draw', 'draw']) { let sum = 0; for (const [k, v] of incl) if (k.split('@')[0] === w || (w === 'View.draw' && /^(View\.)?draw$/.test(k.split('@')[0]))) sum = Math.max(sum, v); if (sum) named[w] = Math.round(sum / 1000); }
    const top = [...incl.entries()].filter(([k]) => !/^\(root\)|^\(program\)|^\(idle\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `${(v / 1000).toFixed(0)} ms ${k}`);
    const minified = !Object.keys(named).some((k) => k !== 'draw');
    console.log(`[OVERLAY] liq ${liq ? 'on' : 'off'}: ${JSON.stringify({ liqNote, pressedBefore: before, pressedAfter: after, hlLevels: hl.slice(-2), canvases: info.canvases, nodes: info.nodes, total_ms: Math.round(total / 1000), idle_ms: Math.round(idle / 1000), busy_ms: Math.round((total - idle) / 1000), busy_pct: Math.round(((total - idle) / total) * 1000) / 10, named, minified, top })}`);
    void ti;
  } finally { await ctx.close().catch(() => {}); }
});
