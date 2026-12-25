import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

/* ROW 116 (Q4), LOOKING AT THE RESULT, NOT AT THE REQUEST (PM, 26 Dec: Playwright may not report a request a page sends while it unloads). WRITTEN RULE (commit 63faddb0d): a person who confirms Disconnect and leaves within the 6 seconds of the undo toast IS disconnected: the toast's flush on pagehide sends the DELETE (token fetched at the confirm, keepalive).
 * The account's row in the runner's LOCAL database gets a telegram_chat_id; there is NO route stand-in on the settings read or on /api/telegram/link-code; the DELETE route writes two local tables and sends nothing to Telegram. After the confirm the cell leaves the page and then reads the ROW.
 *   a) leave by an address change (page.goto /news)         b) close the tab (page.close, then a real CDP Page.close)         c) leave by a click on a menu link inside the app
 *   d) CONTROL: press Undo within the 6 s, then leave: the row KEEPS the chat id            0) CONTROL: 1 s after the confirm the row still holds the chat id (the disconnect waits for the 6 s)
 * Local stack only; the chat id is a made-up number and the account's own value is put back at the end. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const CHAT = '424242';
let uid = ''; let original: string | null = null;
const readChat = async (): Promise<string | null> => { const r = await rest(`${P}user_settings?user_id=eq.${uid}&select=telegram_chat_id`); const j = await r.json() as Array<{ telegram_chat_id: string | null }>; return j[0] ? (j[0].telegram_chat_id ?? '') : null; };
const writeChat = async (v: string | null) => { await rest(`${P}user_settings?user_id=eq.${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ telegram_chat_id: v }) }); };
test.beforeAll(async () => { uid = (await tokenOf('a')).user.id; original = await readChat(); expect(original, 'CONTROL: account A has no user_settings row on the local stack').not.toBeNull(); });
test.afterAll(async () => { if (uid && original !== null) await writeChat(original === '' ? null : original); });

async function confirmDisconnect(browser: Browser) {
  await writeChat(CHAT);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init); await ctx.addInitScript(() => { addEventListener('pagehide', () => { try { localStorage.setItem('qa_pagehide', String(Date.now())); } catch { /* none */ } }); });   /* a mark written at once when the page is hidden: read from a second page, it says whether pagehide fired at all (PM, 26 Dec) */ const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await gotoSignedIn(page, '/alerts'); await page.waitForTimeout(6000);
  const first = page.getByRole('button', { name: /disconnect/i }).first(); await expect(first, 'no Disconnect button: the card does not show the linked chat').toBeVisible({ timeout: 20_000 }); await first.click(); await page.waitForTimeout(600);
  await page.getByRole('button', { name: /disconnect/i }).last().click(); await page.waitForTimeout(1000);
  return { ctx, page };
}
/** did pagehide fire on the page that was left or closed? read from a second page of the same browser context */
const pagehideMark = async (ctx: import('@playwright/test').BrowserContext): Promise<string> => { try { const p2 = await ctx.newPage(); await p2.goto('/faq', { waitUntil: 'domcontentloaded' }); const v = await p2.evaluate(() => localStorage.getItem('qa_pagehide')); await p2.close().catch(() => {}); return v ? 'pagehide fired' : 'NO pagehide mark'; } catch { return 'mark unreadable'; } };
const settle = async (): Promise<string | null> => { for (let i = 0; i < 20; i++) { const v = await readChat(); if (v === '' || v === null) return v; await new Promise((r) => setTimeout(r, 500)); } return await readChat(); };

for (const n of [1, 2, 3, 4, 5]) test(`0+a #${n}: confirm, the row still holds the chat after 1 s; leave by an address change: within 10 s the row is empty`, async ({ browser }) => {
  const { ctx, page } = await confirmDisconnect(browser);
  try { const control = await readChat(); await page.goto('/news', { waitUntil: 'domcontentloaded' }).catch(() => {}); const after = await settle(); const mark = await pagehideMark(ctx);
    console.log(`[Q4] a #${n}: row 1 s after the confirm "${control}", after leaving by address and up to 10 s "${after}"; ${mark}`); expect(control, 'CONTROL: the disconnect was already done 1 s after the confirm').toBe(CHAT); expect(after, 'leaving by an address within the 6 s dropped the disconnect: the chat id is still stored').toBe('');
  } finally { await ctx.close().catch(() => {}); }
});
for (const how of ['playwright close', 'cdp Page.close', 'window.close()'] as const) test(`b (${how}): confirm, close the tab: within 10 s the row is empty`, async ({ browser }) => {
  const { ctx, page } = await confirmDisconnect(browser);
  try { const control = await readChat();
    if (how === 'playwright close') await page.close({ runBeforeUnload: false }); else if (how === 'cdp Page.close') { const s = await ctx.newCDPSession(page); await s.send('Page.close').catch(() => {}); } else await page.evaluate(() => window.close()).catch(() => {});
    const after = await settle(); const mark = await pagehideMark(ctx); console.log(`[Q4] b (${how}): row before closing "${control}", after closing and up to 10 s "${after}"; ${mark}`); expect(control).toBe(CHAT); expect(after, `closing the tab (${how}) within the 6 s dropped the disconnect`).toBe('');
  } finally { await ctx.close().catch(() => {}); }
});
test('c: confirm, leave by a click on a menu link inside the app: within 10 s the row is empty', async ({ browser }) => {
  const { ctx, page } = await confirmDisconnect(browser);
  try { const control = await readChat(); await page.locator('a[href="/news"]:visible').first().click(); const after = await settle(); const mark = await pagehideMark(ctx);
    console.log(`[Q4] c (${mark}): row before the click "${control}", after the click and up to 10 s "${after}"`); expect(control).toBe(CHAT); expect(after, 'leaving by a click on a menu link within the 6 s dropped the disconnect').toBe('');
  } finally { await ctx.close().catch(() => {}); }
});
test('d CONTROL: confirm, press Undo within the 6 s, leave: the row keeps the chat id', async ({ browser }) => {
  const { ctx, page } = await confirmDisconnect(browser);
  try { const undo = page.getByRole('button', { name: /undo/i }).first(); await expect(undo, 'no Undo button in the toast').toBeVisible({ timeout: 5000 }); await undo.click(); await page.waitForTimeout(500); await page.goto('/news', { waitUntil: 'domcontentloaded' }).catch(() => {}); await page.waitForTimeout(8000);
    const after = await readChat(); console.log(`[Q4] d: row after Undo and leaving "${after}"`); expect(after, 'Undo did not keep the chat id').toBe(CHAT);
  } finally { await ctx.close().catch(() => {}); }
});
