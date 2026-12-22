/* THROWAWAY probe: the DOM facts of the desktop Arena layout draft at 1440 x 864 and 981 x 800 (Pro and Free). Not for merge. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.skip(!process.env.QA_SWEEP, 'dispatch-only');
for (const who of ['a', 'b'] as const) for (const [w, h] of [[1440, 864], [981, 800]] as const) test(`LP ${who} ${w}`, async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(15_000);
    const r = await page.evaluate(() => {
      const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      const parts = Array.from(document.querySelectorAll('[data-arena-part]')).map((e) => { const r = e.getBoundingClientRect(); return `${e.getAttribute('data-arena-part')}${vis(e) ? '' : '(hidden)'}:${Math.round(r.left)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}`; });
      const tids = Array.from(document.querySelectorAll('[data-testid]')).filter(vis).map((e) => e.getAttribute('data-testid')).filter((x, i, a) => a.indexOf(x) === i).slice(0, 60);
      const verdicts = Array.from(document.querySelectorAll('[data-verdict]')).map((e) => `${e.getAttribute('data-verdict')}=${(e.textContent ?? '').replace(/\s+/g, ' ').trim()}`);
      const toolbar = Array.from(document.querySelectorAll('[data-arena-part="chart-controls"] button')).filter(vis).map((e) => `${(e.textContent ?? '').trim().slice(0, 14)}[${e.getAttribute('aria-pressed')}]`);
      const panels = ['arena-panel-ai-read', 'arena-panel-confluence', 'arena-panel-ema', 'arena-panel-timeframes', 'arena-panel-strategy'].map((id) => { const e = document.getElementById(id); return e ? `${id}:${vis(e) ? 'vis' : 'hid'}:${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top + scrollY)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}` : `${id}:ABSENT`; });
      const head = document.querySelector('.arena-head') as HTMLElement | null;
      const strat = Array.from(document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy]')).filter(vis).map((e) => e.getAttribute('data-arena-strategy'));
      const runBtns = Array.from(document.querySelectorAll('button')).filter(vis).map((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim()).filter((t) => /^(Quick|Deep|Ask LiquidityAI|Set Alert|Ask AI)/i.test(t));
      const tabs = Array.from(document.querySelectorAll('[role="tab"]')).filter(vis).map((e) => `${(e.textContent ?? '').trim()}@${Math.round(e.getBoundingClientRect().left)}`);
      return { docH: document.documentElement.scrollHeight, vh: innerHeight, headPos: head ? getComputedStyle(head).position : null, headTop: head ? Math.round(head.getBoundingClientRect().top) : null, verdicts, toolbar, panels, strat, runBtns, tabs, tids, parts };
    });
    console.log(`[LAYOUTPROBE] ${who} ${w}: ${JSON.stringify(r)}`);
  } finally { await ctx.close().catch(() => {}); }
});
