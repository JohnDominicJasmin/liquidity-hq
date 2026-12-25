import { test, expect, type Page, type Request } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* ROWS 116 (Q4) AND 123 (Q11): THE TELEGRAM DISCONNECT. WRITTEN RULE (commit 63faddb0d): Q4 the disconnect that waits for the undo toast is sent even when the page is left within the 6 seconds (token fetched when the person confirms, request sent with keepalive); Q11 after the server confirmed the disconnect the card never says Connected again, even when the settings read that follows answers the old chat id.
 *   D1 (Q4) Pro account with a linked chat (the settings read is rewritten): press Disconnect, confirm, leave the page after 1 s: a DELETE of /api/telegram/link-code with the account's token goes out within 5 s
 *   D2 (Q11) the same, stay on the page: after the 6 s the DELETE is answered {ok:true}; the next settings read still answers the OLD chat id: the card does not say Connected, and the Connect button is back
 *   D0 CONTROL: before pressing anything the card says Connected
 * Runner build, dispatch-only. NOTHING REAL: the DELETE is a stand-in, the settings read is rewritten in flight, no Telegram call exists. */
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const CHAT = '424242';

async function arrange(page: Page, deletes: Array<{ at: number; auth: string | null }>) {
  await installPaidAiFence(page); await installSyntheticSocket(page);
  await page.route(/\/rest\/v1\/[a-z_]*user_settings/, async (r) => {   /* the account has a linked chat, in EVERY read (the late answer of Q11 is the same old answer) */
    if (r.request().method() !== 'GET') return r.fallback();
    const res = await r.fetch(); let body: unknown; try { body = await res.json(); } catch { return r.fulfill({ response: res }); }
    const set = (row: unknown) => { if (row && typeof row === 'object') (row as Record<string, unknown>).telegram_chat_id = CHAT; };
    if (Array.isArray(body)) { if (!body.length) body.push({}); body.forEach(set); } else set(body);
    return r.fulfill({ response: res, body: JSON.stringify(body), contentType: 'application/json' });
  });
  const t0 = Date.now(); const seen = new Set<string>();
  page.context().on('request', (rq: Request) => { if (rq.method() === 'DELETE' && /\/api\/telegram\/link-code/.test(rq.url())) deletes.push({ at: Date.now() - t0, auth: rq.headers()['authorization'] ?? null }); void seen; });   /* the request EVENT: a request sent while the page unloads is seen here even if the route never gets to answer it */
  await page.route('**/api/telegram/link-code', async (r) => { if (r.request().method() === 'DELETE') { return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }); } return r.fallback(); });
  await gotoSignedIn(page, '/alerts'); await page.waitForTimeout(6000);
}
/* THE CARD'S OWN STATUS: `.ax-status.on` is Connected, `.ax-status.off` is Not connected (a text match on "connected" also matched "Not connected": the first version of this check was red on the clean code for that reason) */
const card = (page: Page) => page.locator('.ax-status.on').first();
async function pressDisconnect(page: Page) {
  const first = page.getByRole('button', { name: /disconnect/i }).first(); await expect(first, 'no Disconnect button on the linked card').toBeVisible({ timeout: 15_000 }); await first.click(); await page.waitForTimeout(600);
  const confirm = page.getByRole('button', { name: /disconnect/i }).last(); await confirm.click(); await page.waitForTimeout(400);
}

test('D1 1280: the disconnect is sent even when the page is left within the 6 seconds (Q4)', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init); const page = await ctx.newPage(); const deletes: Array<{ at: number; auth: string | null }> = [];
  try {
    await arrange(page, deletes); await expect(card(page), 'CONTROL: the card does not say Connected before the test').toBeVisible({ timeout: 10_000 });
    await pressDisconnect(page); await page.waitForTimeout(1000); const before = deletes.length;
    await page.goto('/news', { waitUntil: 'domcontentloaded' }).catch(() => {}); await page.waitForTimeout(5000);
    const sent = deletes.length > before || deletes.length > 0; const withToken = deletes.some((d) => !!d.auth);
    console.log(`[Q4] D1: DELETE requests seen ${deletes.length} (before leaving: ${before}), with the account token: ${withToken}; at ms ${deletes.map((d) => d.at).join(', ')}`);
    expect(before, 'CONTROL: the disconnect was sent at once, so leaving the page proves nothing').toBe(0); expect(sent, 'leaving the page within the 6 s dropped the disconnect').toBe(true); expect(withToken, 'the disconnect went out without the account token').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

test('D2 1280: after a confirmed disconnect the card never says Connected again, even when the next settings read still shows the chat (Q11)', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init); const page = await ctx.newPage(); const deletes: Array<{ at: number; auth: string | null }> = [];
  try {
    await arrange(page, deletes); await expect(card(page), 'CONTROL: the card does not say Connected before the test').toBeVisible({ timeout: 10_000 });
    await pressDisconnect(page); await page.waitForTimeout(9000);   /* the toast's six seconds, the DELETE, the settings refresh with the OLD chat id */
    const connectedBack = await card(page).isVisible().catch(() => false); const connectBtn = await page.getByRole('button', { name: /connect telegram/i }).first().isVisible().catch(() => false);
    console.log(`[Q11] D2: DELETEs ${deletes.length}; the card says Connected again: ${connectedBack}; Connect Telegram button visible: ${connectBtn}`);
    expect(deletes.length, 'CONTROL: the disconnect was never sent').toBeGreaterThanOrEqual(1); expect(connectedBack, 'the card said Connected again after the server confirmed the disconnect').toBe(false); expect(connectBtn, 'the Connect Telegram button is not back').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
