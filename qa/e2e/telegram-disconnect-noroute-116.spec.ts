import { test, expect, type Browser, type BrowserContext } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

/* ROW 116 (Q4), THE SAME LOOK AT THE ROW, WITH NO page.route, NO routeWebSocket AND NO context.route (PM, 26 Dec: any page.route makes Playwright pause every request of the page, so a request sent at pagehide could be lost by the TOOL). The chat id sits in the account's row in the runner's local database; Disconnect is confirmed; the page is left; the ROW is read. Per try it prints: the row, the pagehide mark, and the FETCH mark (an init script wraps window.fetch, notes the time, whether an Authorization header and keepalive are on a DELETE of /api/telegram/link-code, and then calls the real fetch with the same arguments).
 * Tries: a (leave by address change) x10, window.close() x10, CDP Page.close x5. The paid AI is not touched: /alerts calls none by itself and the chat is never opened. Local stack only, dispatch-only. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const CHAT = '424242';
let uid = ''; let original: string | null = null;
const readChat = async (): Promise<string | null> => { const r = await rest(`${P}user_settings?user_id=eq.${uid}&select=telegram_chat_id`); const j = await r.json() as Array<{ telegram_chat_id: string | null }>; return j[0] ? (j[0].telegram_chat_id ?? '') : null; };
const writeChat = async (v: string | null) => { await rest(`${P}user_settings?user_id=eq.${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ telegram_chat_id: v }) }); };
test.beforeAll(async () => { uid = (await tokenOf('a')).user.id; original = await readChat(); expect(original, 'CONTROL: account A has no user_settings row on the local stack').not.toBeNull(); });
test.afterAll(async () => { if (uid && original !== null) await writeChat(original === '' ? null : original); });

async function confirmDisconnect(browser: Browser) {
  await writeChat(CHAT);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.addInitScript(() => {
    addEventListener('pagehide', () => { try { localStorage.setItem('qa_pagehide', String(Date.now())); } catch { /* none */ } });
    const orig = window.fetch;
    window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
      try { const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url; const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
        if (/\/api\/telegram\/link-code/.test(url) && method === 'DELETE') { const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)); localStorage.setItem('qa_fetch', JSON.stringify({ t: Date.now(), auth: h.has('authorization'), keepalive: !!init?.keepalive })); } } catch { /* never break the page */ }
      return orig.apply(this, arguments as unknown as [RequestInfo | URL, RequestInit?]);
    } as typeof window.fetch;
  });
  const page = await ctx.newPage();   /* NO route of any kind on this page or context */
  await gotoSignedIn(page, '/alerts'); await page.waitForTimeout(6000);
  const first = page.getByRole('button', { name: /disconnect/i }).first(); await expect(first, 'no Disconnect button: the card does not show the linked chat').toBeVisible({ timeout: 20_000 }); await first.click(); await page.waitForTimeout(600);
  await page.getByRole('button', { name: /disconnect/i }).last().click(); await page.waitForTimeout(1000);
  return { ctx, page };
}
const settle = async (): Promise<string | null> => { for (let i = 0; i < 20; i++) { const v = await readChat(); if (v === '' || v === null) return v; await new Promise((r) => setTimeout(r, 500)); } return await readChat(); };
const marks = async (ctx: BrowserContext): Promise<string> => { try { const p2 = await ctx.newPage(); await p2.goto('/faq', { waitUntil: 'domcontentloaded' }); const m = await p2.evaluate(() => ({ ph: localStorage.getItem('qa_pagehide'), f: localStorage.getItem('qa_fetch') })); await p2.close().catch(() => {}); return `pagehide ${m.ph ? 'fired' : 'MISSING'}; fetch mark ${m.f ?? 'MISSING'}`; } catch { return 'marks unreadable'; } };

/* window.close() was dropped (PM, 26 Dec): a page no script opened may not close itself, so no pagehide ran and the timer did the disconnect: green with any code. Added: a click on a menu link (a user leaving inside the app) and a script navigation (location.href) to tell the tool's page.goto from a real leaving. */
const TRIES: Array<[string, number]> = [['address change', 10], ['menu link click', 10], ['script navigation', 10], ['cdp Page.close', 5]];
for (const [how, n] of TRIES) for (let i = 1; i <= n; i++) test(`${how} #${i}: confirm, leave within the 6 s, within 10 s the row is empty (no routes)`, async ({ browser }) => {
  const { ctx, page } = await confirmDisconnect(browser);
  try {
    const control = await readChat();
    if (how === 'address change') await page.goto('/news', { waitUntil: 'domcontentloaded' }).catch(() => {});
    else if (how === 'menu link click') await page.locator('a[href="/news"]:visible').first().click().catch(() => {});
    else if (how === 'script navigation') await page.evaluate(() => { location.href = '/news'; }).catch(() => {});
    else { const s = await ctx.newCDPSession(page); await s.send('Page.close').catch(() => {}); }
    const after = await settle(); const m = await marks(ctx);
    console.log(`[Q4N] ${how} #${i}: row before "${control}", after "${after}"; ${m}`);
    expect(control, 'CONTROL: the disconnect was already done 1 s after the confirm').toBe(CHAT); expect(after, `${how}: the chat id is still stored after leaving within the 6 s`).toBe('');
  } finally { await ctx.close().catch(() => {}); }
});
