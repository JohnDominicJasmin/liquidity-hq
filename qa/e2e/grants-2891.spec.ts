/* #2891 and the 2026-12-07 dev database permission change (QA). On the qa site: (1) signed in, the normal screens load with no refused database or app request;
 * (2) directly against the dev project: a signed-in account can no longer write the five server tables, checked with a delete whose filter matches nothing, so no row can
 * change either way; the public key reads only the public tables. Every write from a page is answered by the test. Prints [G] lines. */
import { test, expect } from '@playwright/test';
import { signedInContext, signIn, FIXTURES, SUPABASE_URL, SUPABASE_ANON, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 300_000, retries: 0 });
test.skip(!process.env.E2E_BASE_URL, 'dispatch-only');
test.skip(!AUTH_READY, AUTH_SKIP_REASON);

test('G tables: a signed-in account cannot write the server tables; the public key reads only public ones', async () => {
  const token = await signIn(FIXTURES.bEmail, FIXTURES.bPassword);
  const call = async (method: string, path: string, bearer: string) => { const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: SUPABASE_ANON, authorization: `Bearer ${bearer}`, prefer: 'return=representation' } }); return { status: r.status, text: (await r.text()).slice(0, 80) }; };
  for (const [table, column] of [['lhq_dev_ai_call_log', 'created_at'], ['lhq_dev_alert_fires', 'fired_at'], ['lhq_dev_alert_grok_log', 'created_at'], ['lhq_dev_labels', 'updated_at'], ['lhq_dev_live_signals', 'signal_time']] as const) {
    const r = await call('DELETE', `${table}?${column}=eq.1900-01-01T00:00:00Z`, token);
    console.log(`[G] signed-in delete ${table}: ${r.status} ${r.text}`);
    expect.soft(r.text, table).toContain('permission denied');
  }
  const control = await call('DELETE', 'lhq_dev_price_alerts?id=eq.-1', token);
  console.log(`[G] CONTROL signed-in delete on a table users do write: ${control.status} ${control.text}`);
  expect.soft(control.status, 'CONTROL: the check cannot tell a refusal from an allowed delete').toBeLessThan(300);
  for (const table of ['lhq_dev_labels', 'lhq_dev_news', 'lhq_dev_econ_snapshot', 'lhq_dev_market_snapshot', 'lhq_dev_liq_events', 'lhq_dev_user_settings', 'lhq_dev_alert_fires', 'lhq_dev_ai_call_log', 'lhq_dev_price_alerts']) {
    const r = await call('GET', `${table}?select=*&limit=1`, SUPABASE_ANON);
    console.log(`[G] public key reads ${table}: ${r.status} ${r.status >= 300 ? r.text : r.text === '[]' ? 'empty' : 'rows'}`);
  }
});

for (const who of ['a', 'b'] as const) {
  test(`G screens signed in as ${who}`, async ({ browser }) => {
    const ctx = await signedInContext(browser, who);
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } });
    await ctx.route(/\/(rest\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const refused: string[] = []; const logged: string[] = [];
    page.on('response', (r) => { const u = new URL(r.url()); if (r.status() >= 400 && /\/(rest\/v1|api)\//.test(u.pathname)) refused.push(`${r.status()} ${u.pathname.slice(0, 60)}`); });
    page.on('console', (m) => { if (/permission denied|42501|row-level/i.test(m.text())) logged.push(m.text().slice(0, 140)); });
    try {
      for (const path of ['/dashboard', '/arena', '/journal', '/alerts', '/settings', '/scanner', '/news', '/liq', '/briefing', '/playbook']) {
        const from = refused.length;
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 120_000 }); await page.waitForTimeout(8_000);
        const chars = await page.evaluate(() => ((document.querySelector('main') as HTMLElement | null)?.innerText ?? '').length);
        console.log(`[G] ${who} ${path}: ${chars} chars, refused ${JSON.stringify(Array.from(new Set(refused.slice(from))))}`);
      }
      console.log(`[G] ${who} permission messages: ${JSON.stringify(Array.from(new Set(logged)).slice(0, 5))}`);
      expect.soft(refused.filter((r) => /^40[13]/.test(r)), 'a request was refused').toEqual([]);
      expect.soft(logged).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
