/* Throwaway (QA): Journal and Alerts redesign against the approved picture. 390 / 768 / 1280, dark and light, every state. Pro fixture A, every write answered by the test.
 * Files in qa/.shots: ja-<page>-<state>-<width>-<theme>.png. Prints [J] lines with measurements and the visible text. */
import { test, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.describe.configure({ timeout: 1_500_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const J = (s: string) => console.log('[J] ' + s);
const flat = (s: string, n = 700) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };
const D = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const TRADES = [
  { id: 'qa-t1', user_id: 'qa', coin: 'BTC', direction: 'LONG', setup_type: 'Squeeze', entry_price: 65000, stop_loss: 64000, take_profit: 67000, position_size_usd: 5000, leverage: 8, notes: 'Shorts crowded under 65k, waiting for the squeeze.', result: 'OPEN', exit_price: null, pnl_usd: null, pnl_r: null, created_at: D(1), session: 'Pre-NY' },
  { id: 'qa-t2', user_id: 'qa', coin: 'BTC', direction: 'LONG', setup_type: 'Breakout', entry_price: 62000, stop_loss: 61000, take_profit: 65000, position_size_usd: 5000, leverage: 5, notes: 'Took the retest of the range high.', result: 'WIN', exit_price: 65000, pnl_usd: 300, pnl_r: 3, created_at: D(26), session: 'London' },
  { id: 'qa-t3', user_id: 'qa', coin: 'ETH', direction: 'SHORT', setup_type: 'Reversal', entry_price: 3420, stop_loss: 3480, take_profit: 3300, position_size_usd: 2000, leverage: 3, notes: '', result: 'LOSS', exit_price: 3480, pnl_usd: -120, pnl_r: -1, created_at: D(50), session: 'New York' },
];

type Mode = { trades?: 'rows' | 'empty' | 'hold' | 'error'; alerts?: 'real' | 'empty'; telegram?: boolean; prefsError?: boolean };

async function world(browser: import('@playwright/test').Browser, width: number, theme: 'dark' | 'light', mode: Mode) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : width < 1000 ? 1024 : 900 }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('qa')); } catch { /* private */ } });
  await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api)(\/|\?|$)/, async (route: Route) => {
    const rq = route.request(); const u = new URL(rq.url()); const m = rq.method(); const p = u.pathname;
    const obj = (rq.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (p.endsWith('/auth/v1/token')) return route.fallback();
    if (isPaidAiPath(p + u.search) && !(m === 'GET' && (p === '/api/grok' || p === '/api/grok-chat'))) return route.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' });
    if (m === 'GET' && p.endsWith('_trades')) {
      if (mode.trades === 'hold') return;   /* never answered: the page stays loading */
      if (mode.trades === 'error') return route.fulfill({ status: 500, contentType: 'application/json', headers: CORS, body: JSON.stringify({ message: 'qa error' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, 'content-range': '0-2/3' }, body: JSON.stringify(mode.trades === 'empty' ? [] : TRADES) });
    }
    if (m === 'GET' && p === '/api/price-alerts' && mode.alerts === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ alerts: [] }) });
    if (m === 'GET' && p === '/api/alert-prefs' && mode.prefsError) return route.fulfill({ status: 500, contentType: 'application/json', headers: CORS, body: '{}' });
    if (m === 'GET' && mode.telegram && (p.endsWith('_user_settings') || p === '/api/settings')) {
      const res = await route.fetch(); const text = await res.text();
      try { const j = JSON.parse(text); const patch = (o: Record<string, unknown>) => ({ ...o, telegram_chat_id: '123456789' });
        const body = Array.isArray(j) ? j.map(patch) : j && typeof j === 'object' && 'settings' in j ? { ...j, settings: patch(j.settings ?? {}) } : patch(j);
        return route.fulfill({ response: res, body: JSON.stringify(obj && Array.isArray(body) ? body[0] : body) }); } catch { return route.fulfill({ response: res, body: text }); }
    }
    if (['GET', 'HEAD', 'OPTIONS'].includes(m) || /\/rpc\//.test(p)) return route.fallback();
    return route.fulfill({ status: m === 'OPTIONS' ? 204 : 200, contentType: 'application/json', headers: CORS, body: m === 'OPTIONS' ? '' : '[]' });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  page.on('dialog', async (d) => { J(`BROWSER DIALOG ${d.type()}: ${flat(d.message(), 160)}`); await d.dismiss().catch(() => {}); });
  return { ctx, page };
}
const measure = (page: Page) => page.evaluate(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const vis = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && b.bottom > 0 && b.top < vh; };
  const controls = Array.from(document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch]')).filter(vis);
  const inl = (e: Element) => e.tagName === 'A' && !!e.closest('p, li, span') && ((e.parentElement?.textContent ?? '').trim().length > (e.textContent ?? '').trim().length + 6);
  const small = controls.filter((c) => { const b = c.getBoundingClientRect(); return !inl(c) && !c.closest('[aria-hidden=true]') && b.height < 44; }).map((c) => ((c.getAttribute('aria-label') ?? c.textContent ?? c.tagName) as string).replace(/\s+/g, ' ').trim().slice(0, 18) + ':' + Math.round(c.getBoundingClientRect().width) + 'x' + Math.round(c.getBoundingClientRect().height));
  const fixed = Array.from(document.querySelectorAll('body *')).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed' || parseFloat(cs.opacity) < 0.1 || cs.pointerEvents === 'none') return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.width < vw * 0.9 && b.height < vh * 0.4 && !e.closest('[role=dialog], [role=alertdialog], .dlg-sheet'); });
  const covered: string[] = [];
  for (const f of fixed) { const fb = f.getBoundingClientRect(); for (const c of controls) { if (f.contains(c) || c.contains(f)) continue; const cb = c.getBoundingClientRect(); const ix = Math.max(0, Math.min(fb.right, cb.right) - Math.max(fb.left, cb.left)), iy = Math.max(0, Math.min(fb.bottom, cb.bottom) - Math.max(fb.top, cb.top)); if (ix * iy > 0.2 * cb.width * cb.height) covered.push(((f.getAttribute('aria-label') ?? (f as HTMLElement).className ?? 'fixed') as string).toString().slice(0, 18) + ' over ' + ((c.getAttribute('aria-label') ?? c.textContent ?? c.tagName) as string).replace(/\s+/g, ' ').trim().slice(0, 18)); } }
  return { sideways: document.documentElement.scrollWidth - vw, nSmall: small.length, small: small.slice(0, 5), covered: covered.slice(0, 4) };
});
async function shoot(page: Page, pg: string, state: string, width: number, theme: string) {
  await page.waitForTimeout(1_200);
  const text = await page.locator('main').first().innerText().catch(() => '');
  J(`${pg} ${state} ${width} ${theme} | ${JSON.stringify(await measure(page))} | ${flat(text)}`);
  await page.screenshot({ path: `qa/.shots/ja-${pg}-${state}-${width}-${theme}.png`, timeout: 20_000 }).catch((e) => J(`shot failed ${state}: ${String(e).slice(0, 80)}`));
}
const go = async (page: Page, path: string, wait = 9_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };

for (const width of [768, 1280]) {
  for (const theme of ['dark', 'light'] as const) {
    test(`journal ${width} ${theme}`, async ({ browser }) => {
      for (const [state, mode] of ([['list', { trades: 'rows' }], ['empty', { trades: 'empty' }], ['loading', { trades: 'hold' }], ['error', { trades: 'error' }]] as const).filter(([k]) => k === 'list')) {
        const { ctx, page } = await world(browser, width, theme, mode);
        try {
          await go(page, '/journal', state === 'loading' ? 6_000 : 9_000);
          J(`journal ${state} opens on: ${flat(await page.locator('[role=tab][aria-selected=true]').first().innerText().catch(() => 'no selected tab'), 40)}`);
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shoot(page, 'journal', state + '-bottom', width, theme); await page.evaluate(() => window.scrollTo(0, 0));
          await shoot(page, 'journal', state, width, theme);
          if (state === 'list') {
            const del = page.getByRole('button', { name: /delete trade/i }).first(); await del.scrollIntoViewIfNeeded().catch(() => {}); await del.click().catch(() => J('delete button not found'));
            await shoot(page, 'journal', 'delete-sheet', width, theme);
            const d = page.locator('[role=alertdialog], [role=dialog]').last();
            J(`delete sheet: ${flat(await d.innerText().catch(() => ''))} | buttons ${(await d.locator('button').allInnerTexts().catch(() => [])).join(' / ')} | first focused ${await d.locator('button').first().evaluate((e) => document.activeElement === e).catch(() => 'n/a')}`);
            await page.getByRole('button', { name: /keep trade/i }).first().click().catch(() => {});
            await page.waitForTimeout(400);
            const edit = page.getByRole('button', { name: /edit trade/i }).first(); await edit.click().catch(() => J('edit button not found'));
            await shoot(page, 'journal', 'edit-form', width, theme);
            await page.keyboard.press('Escape').catch(() => {});
            await page.getByRole('button', { name: /^close trade$/i }).first().click().catch(() => J('close trade button not found'));
            await shoot(page, 'journal', 'close-form', width, theme);
          }
          if (state === 'empty') { const lt = page.getByTestId('journal-log-trade').first(); await lt.click().catch(() => J('log trade button not found')); await shoot(page, 'journal', 'log-form', width, theme); }
        } catch (e) { J(`STOPPED ${state}: ${flat(String(e), 200)}`); }
        await ctx.close();
      }
    });
    test(`alerts ${width} ${theme}`, async ({ browser }) => {
      for (const [state, mode] of ([['disconnected', {}], ['connected', { telegram: true }], ['empty', { alerts: 'empty' }], ['prefs-error', { prefsError: true }]] as const).filter(([k]) => k === 'disconnected' || k === 'connected')) {
        const { ctx, page } = await world(browser, width, theme, mode as Mode);
        try {
          await go(page, '/alerts');
          await shoot(page, 'alerts', state, width, theme);
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shoot(page, 'alerts', state + '-bottom', width, theme); if (state === 'prefs-error') { await page.getByText(/load your mute preferences/i).first().scrollIntoViewIfNeeded().catch(() => J('prefs error text not found')); await shoot(page, 'alerts', 'prefs-error-line', width, theme); } await page.evaluate(() => window.scrollTo(0, 0));
          if (state === 'disconnected') {
            const del = page.getByRole('button', { name: /delete alert|remove alert|✕/i }).first(); await del.scrollIntoViewIfNeeded().catch(() => {}); await del.click().catch(() => J('delete alert button not found'));
            await shoot(page, 'alerts', 'undo-toast', width, theme);
            const undo = page.getByRole('button', { name: /^undo$/i }).first(); J(`undo present ${await undo.count()} | toast: ${flat(await page.locator('[role=status]').allInnerTexts().then((a) => a.join(' | ')).catch(() => ''), 200)}`);
            await undo.click().catch(() => {}); await shoot(page, 'alerts', 'after-undo', width, theme);
          }
        } catch (e) { J(`STOPPED ${state}: ${flat(String(e), 200)}`); }
        await ctx.close();
      }
    });
  }
}
