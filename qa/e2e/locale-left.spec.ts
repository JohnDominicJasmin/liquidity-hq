/* #1185 item 74 follow-up (QA): English still showing on production in Korean, Chinese and Russian: landing, /learn, /privacy, with the footer. Signed out, read only.
 * Phrases that #2926 / #2927 translate (their English values, read from this ref's label rows) are counted apart. */
import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 600_000, retries: 0 });
const covered = ['supabase/migrations/20261208d_labels_footer_events_privacy.sql', 'supabase/migrations/20261208e_labels_learn_glossary.sql']
  .flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\('[A-Z0-9_]+','en','((?:[^']|'')*)'\)/g)].map((m) => m[1].replace(/''/g, "'")));
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const known = new Set(covered.map(norm));

test('English left in ko, zh, ru', async ({ browser }) => {
  console.log(`[L] ${known.size} English texts are covered by #2926 / #2927`);
  for (const lang of ['ko', 'zh', 'ru']) {
    const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage();
    for (const path of [`/${lang}`, '/learn', '/privacy']) {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(7_000);
      for (const summary of await page.locator('footer summary, footer [aria-expanded="false"]').all()) await summary.click({ timeout: 3_000 }).catch(() => {});
      await page.waitForTimeout(1_000);
      const got = await page.evaluate((l) => {
        const own = l === 'ko' ? /[가-힣]/ : l === 'zh' ? /[一-鿿]/ : /[Ѐ-ӿ]/;
        const NAMES = /\b(LiquidityHQ|LiquidityAI|Binance|Bybit|Coinbase|Hyperliquid|TradingView|CoinGecko|CoinDesk|CoinTelegraph|CoinMarketCap|Finnhub|Telegram|Google|Cloudflare|Supabase|PostHog|Whop|Alternative\.me|Fear & Greed|Pine Script|REST API|BTC|ETH|SOL|USDT|USD|EMA\d*|RSI|MACD|ATR|VWAP|FVG|OI|CVD|PnL|FOMC|CPI)\b/gi;
        const out: string[] = []; let local = 0;
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement; const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
          if (!el || !text || el.closest('script,style,noscript,.news-ticker')) continue;
          const r = el.getBoundingClientRect(); const s = getComputedStyle(el); if (!r.width || !r.height || s.visibility === 'hidden' || s.display === 'none') continue;
          if (own.test(text)) { local++; continue; }
          if (/@|^https?:/.test(text)) continue;
          if (/[A-Za-z]{3,}[ \-/][A-Za-z]{2,}/.test(text.replace(NAMES, ' ').replace(/\s+/g, ' ').trim())) out.push(text);
        }
        return { local, english: [...new Set(out)] };
      }, lang);
      const left = got.english.filter((t) => !known.has(norm(t)));
      console.log(`[L] ${lang} ${path}: ${got.local} texts in the language, ${got.english.length} in English, ${got.english.length - left.length} of those covered by #2926/#2927, ${left.length} left`);
      for (const t of left.slice(0, 20)) console.log(`[L]   ${lang} ${path} | ${t.slice(0, 110)}`);
    }
    await ctx.close();
  }
});
