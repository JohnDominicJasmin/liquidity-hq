/* #115 (QA): page speed of every sitemap page on a deployed site, signed out, as a first-time visitor. Three loads per page, the median is reported.
 * LCP with its element; CLS (the standard worst 5-second window) with what moved, also WITHOUT the feed status pill, which only appears here because Binance refuses the
 * runner's socket; TBT (main-thread blocking after first paint) as the stand-in for INP, which needs real taps. Read-only: every non-GET is answered by the test. */
import { test, type Browser } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

export const PAGES = ['/', '/ko', '/zh', '/ru', '/learn', '/about', '/contact', '/faq', '/upgrade', '/terms', '/privacy', '/refund', '/disclaimer', '/changelog', '/help', '/security', '/status', '/accessibility', '/playbook', '/scanner', '/markets', '/liq', '/funding', '/news', '/econ-calendar', '/correlation', '/hours', '/calc'];

export type Profile = { hidePill?: boolean; pages?: string[]; name: string; width: number; height: number; mobile: boolean; latency: number; down: number; up: number; cpu: number };

type Sample = { fcp: number; lcp: number; lcpEl: string; cls: number; clsNoPill: number; moved: string; tbt: number };

async function load(browser: Browser, p: Profile, path: string): Promise<Sample> {
  const ctx = await browser.newContext({ viewport: { width: p.width, height: p.height }, isMobile: p.mobile, hasTouch: p.mobile, deviceScaleFactor: p.mobile ? 2 : 1 });
  try {
    await ctx.addInitScript(() => {
      const w = window as unknown as { __v: { fcp: number; lcp: number; lcpEl: string; shifts: { t: number; v: number; src: string; pill: boolean }[]; tasks: { s: number; d: number }[] } };
      w.__v = { fcp: 0, lcp: 0, lcpEl: '', shifts: [], tasks: [] };
      const name = (n: unknown) => { const e = n as HTMLElement | null; if (!e || !e.tagName) return '?'; const cls = typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${cls}`; };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') w.__v.fcp = e.startTime; }).observe({ type: 'paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { startTime: number; element?: HTMLElement; url?: string }[]) { w.__v.lcp = e.startTime; const el = e.element; w.__v.lcpEl = `${name(el)} ${e.url ? e.url.split('/').pop()!.slice(0, 40) : `"${(el?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 40)}"`}`; } }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { startTime: number; value: number; hadRecentInput: boolean; sources?: { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] }[]) { if (e.hadRecentInput) continue; const src = e.sources ?? []; const pill = !!document.querySelector('.feed-status-chip') && src.some((s) => { const el = s.node as HTMLElement | undefined; return Math.abs(s.currentRect.top - s.previousRect.top) > 0 && Math.abs(s.currentRect.top - s.previousRect.top) < 60 && !!el; }); w.__v.shifts.push({ t: e.startTime, v: e.value, src: src.slice(0, 2).map((s) => `${name(s.node)} y${Math.round(s.previousRect.top)}>${Math.round(s.currentRect.top)}`).join(', '), pill }); } }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__v.tasks.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
    });
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    /* CLS pass: the feed status pill is kept from drawing. It only exists here because Binance refuses the runner's socket. */
    if (p.hidePill) await ctx.addInitScript(() => { const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); }; if (document.head) add(); else new MutationObserver((_, o) => { if (document.head) { add(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: p.latency, downloadThroughput: p.down, uploadThroughput: p.up });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    await page.goto(path, { waitUntil: 'load', timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(12_000);
    return await page.evaluate(() => {
      const v = (window as unknown as { __v: { fcp: number; lcp: number; lcpEl: string; shifts: { t: number; v: number; src: string; pill: boolean }[]; tasks: { s: number; d: number }[] } }).__v;
      const worst = (list: { t: number; v: number }[]) => { let best = 0, sum = 0, first = 0, last = 0; for (const s of list) { if (sum && (s.t - last > 1000 || s.t - first > 5000)) sum = 0; if (!sum) first = s.t; sum += s.v; last = s.t; best = Math.max(best, sum); } return best; };
      const top = [...v.shifts].sort((a, b) => b.v - a.v)[0];
      const pillShown = document.querySelector('.feed-status-chip');
      const pillTop = pillShown?.getBoundingClientRect().top ?? -1;
      const noPill = pillShown && pillTop >= 0 ? v.shifts.filter((s) => !s.pill) : v.shifts;
      return { fcp: Math.round(v.fcp), lcp: Math.round(v.lcp), lcpEl: v.lcpEl, cls: Number(worst(v.shifts).toFixed(3)), clsNoPill: Number(worst(noPill).toFixed(3)), moved: top ? `${top.v.toFixed(3)} at ${Math.round(top.t)}ms: ${top.src}` : '', tbt: Math.round(v.tasks.filter((t) => t.s >= v.fcp).reduce((a, t) => a + Math.max(0, t.d - 50), 0)) };
    });
  } finally { await ctx.close().catch(() => {}); }
}

export function run(p: Profile) {
  test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
  test.describe.configure({ timeout: 600_000, retries: 0 });
  for (const path of p.pages ?? PAGES) {
    test(`CWV ${p.name} ${path}`, async ({ browser }) => {
      const samples: Sample[] = [];
      for (let i = 0; i < 3; i++) samples.push(await load(browser, p, path));
      const median = (k: 'fcp' | 'lcp' | 'cls' | 'clsNoPill' | 'tbt') => [...samples].map((s) => s[k]).sort((a, b) => a - b)[1];
      const midLcp = samples.find((s) => s.lcp === median('lcp'))!;
      const midCls = samples.find((s) => s.cls === median('cls'))!;
      console.log(`[CWV] ${JSON.stringify({ profile: p.name, path, fcp: median('fcp'), lcp: median('lcp'), lcpEl: midLcp.lcpEl, cls: median('cls'), clsNoPill: median('clsNoPill'), moved: midCls.moved, tbt: median('tbt'), lcpAll: samples.map((s) => s.lcp), clsAll: samples.map((s) => s.cls) })}`);
    });
  }
}
