/* Item 74 (QA): English phrases a Korean visitor still sees on the deployed qa site, signed in (language Korean) and on /ko. Read only: every write is answered by the test, the
 * service worker is blocked, and the fixture's rows are compared before and after. */
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { AUTH_READY, signedInContext } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 1_500_000, retries: 0 });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };

async function fixtureRows() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''; expect(new URL(url).hostname.split('.')[0], 'dev project only').toBe('wdtjhrilakoitfcezxpx');
  const sb = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: process.env.E2E_USER_A_EMAIL ?? '', password: process.env.E2E_USER_A_PASSWORD ?? '' }); expect(error?.message ?? null).toBeNull();
  const one = async (t: string) => { const r = await sb.from(t).select('*').eq('user_id', data.user!.id).maybeSingle(); expect(r.error?.message ?? null, t).toBeNull(); return r.data; };
  return { settings: await one('lhq_dev_user_settings'), onboarding: await one('lhq_dev_user_onboarding') };
}

const PAGES = ['/ko', '/dashboard', '/arena', '/markets', '/briefing', '/scanner', '/liq', '/funding', '/news', '/correlation', '/calc', '/journal', '/alerts', '/settings', '/research', '/econ-calendar', '/upgrade', '/about', '/help', '/faq', '/learn', '/privacy', '/terms'];

test('Korean: English phrases still on screen', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixtures');
  const before = await fixtureRows();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ko'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|api)\//, async (route) => {
    const req = route.request(); const path = new URL(req.url()).pathname; const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method()) && !/\/rpc\//.test(path);
    if (req.method() === 'OPTIONS' && /\/rest\//.test(path)) return route.fulfill({ status: 204, headers: CORS });
    if (write) return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(path === '/api/settings' ? { accepted: [], rejected: [], settings: null } : []) });
    if (req.method() === 'GET' && /user_settings$/.test(path)) { const r = await route.fetch(); const body = await r.json().catch(() => null); const set = (x: Record<string, unknown>) => ({ ...x, language: 'ko' }); return route.fulfill({ response: r, json: Array.isArray(body) ? body.map(set) : body ? set(body) : body }); }
    return route.fallback();
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  for (const path of PAGES) {
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(8_000);
      const got = await page.evaluate(() => {
        const NAMES = /\b(LiquidityHQ|LiquidityAI|Binance|Bybit|Coinbase|Hyperliquid|TradingView|CoinGecko|CoinDesk|CoinTelegraph|CoinMarketCap|Finnhub|Telegram|Google|Alternative\.me|The Block|Al Jazeera|Fear & Greed|Pine Script|Public API|REST API|BTC|ETH|SOL|USDT|USD|JPY|EMA\d*|RSI|MACD|ATR|VWAP|FVG|OI|CVD|PnL|FOMC|CPI)\b/gi;
        const out: string[] = []; let hangul = 0;
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement; const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
          if (!el || !text || el.closest('script,style,noscript,.news-ticker,[class*="nfeed"],[class*="news-"],[class*="headline"]')) continue;
          const r = el.getBoundingClientRect(); const s = getComputedStyle(el); if (!r.width || !r.height || s.visibility === 'hidden' || s.display === 'none') continue;
          if (/[가-힣]/.test(text)) { hangul++; continue; }
          if (/[A-Za-z]{3,}[ \-/][A-Za-z]{2,}/.test(text.replace(NAMES, ' ').replace(/\s+/g, ' ').trim())) out.push(text.slice(0, 90));
        }
        return { hangul, english: [...new Set(out)] };
      });
      console.log(`[KO] ${path}: ${got.hangul} Korean text pieces, ${got.english.length} English phrases`);
      for (const line of got.english.slice(0, 25)) console.log(`[KO]   ${path} | ${line}`);
    } catch (e) { console.log(`[KO] ${path}: could not read (${String(e).slice(0, 100)})`); }
  }
  await ctx.close();
  const after = await fixtureRows(); expect(after.settings).toEqual(before.settings); expect(after.onboarding).toEqual(before.onboarding); console.log('[KO] fixture rows unchanged');
});
