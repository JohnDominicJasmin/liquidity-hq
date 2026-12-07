/* #2890 (QA): /news layout shift while the stories load, with a made-up news answer that arrives after 2.5 s: a full feed (30), a short one (2) and none. Branch build.
 * Standard worst 5-second window, with what moved. Prints [NS] lines. */
import { test } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 200_000, retries: 0 });

const SUBJECTS = ['Bitcoin ETF inflows', 'Federal Reserve rate path', 'SEC staking approval', 'Tether supply', 'US inflation print', 'Binance wallet incident', 'China tariff package', 'Ethereum upgrade', 'Solana outage report', 'XRP court ruling', 'Oil supply shock', 'Treasury yields', 'Nasdaq futures', 'Gold record', 'Japan yen intervention', 'Coinbase listing', 'MicroStrategy purchase', 'BlackRock filing', 'Hong Kong licence', 'EU crypto rules', 'Dogecoin ETF', 'Chainlink partnership', 'Avalanche fund', 'Stablecoin bill', 'Miner difficulty', 'Exchange reserves', 'Whale transfer', 'Options expiry', 'Funding rates', 'Liquidation wave'];
const COINS = ['Bitcoin', 'Ethereum', 'Solana', 'XRP'];
const rows = (n: number) => SUBJECTS.slice(0, n).map((s, i) => ({ dedup_key: `qa-${i}`, headline: `${s}: ${COINS[i % COINS.length]} traders react as markets move`, source: 'Reuters', published_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(), severity: 'red', cat: 'crypto', link: `https://example.test/${i}`, image: null }));

for (const count of [30, 2, 0]) for (const [name, width, height] of [['phone', 390, 844], ['laptop', 1350, 940]] as const) {
  test(`NS ${count} stories ${name}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const w = window as unknown as { __s: { t: number; v: number; src: string }[] }; w.__s = [];
      const id = (n: unknown) => { const e = n as HTMLElement | null; return e?.tagName ? `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}` : '?'; };
      new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { startTime: number; value: number; hadRecentInput: boolean; sources?: { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] }[]) if (!e.hadRecentInput) w.__s.push({ t: e.startTime, v: e.value, src: (e.sources ?? []).slice(0, 2).map((s) => `${id(s.node)} y${Math.round(s.previousRect.top)}>${Math.round(s.currentRect.top)}`).join(', ') }); }).observe({ type: 'layout-shift', buffered: true });
      const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
      if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
    });
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
      const r = route.request();
      if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      if (/\/rest\/v1\/lhq_(dev_)?news\b/.test(r.url())) { await new Promise((ok) => setTimeout(ok, 2_500)); return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify(rows(count)) }); }
      return route.fallback();
    });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await page.goto('/news', { waitUntil: 'load', timeout: 90_000 }); await page.waitForTimeout(12_000);
      const found = await page.evaluate(() => {
        const list = (window as unknown as { __s: { t: number; v: number; src: string }[] }).__s;
        let best = 0, sum = 0, first = 0, last = 0; for (const s of list) { if (sum && (s.t - last > 1000 || s.t - first > 5000)) sum = 0; if (!sum) first = s.t; sum += s.v; last = s.t; best = Math.max(best, sum); }
        const top = [...list].sort((a, b) => b.v - a.v)[0];
        return { cls: Number(best.toFixed(3)), cards: document.querySelectorAll('article.ncard-grid').length, moved: top ? `${top.v.toFixed(3)}: ${top.src}` : '' };
      });
      console.log(`[NS] ${count} stories ${name}: ${JSON.stringify(found)}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
