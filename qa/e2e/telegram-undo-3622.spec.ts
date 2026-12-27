/* #3622 (row 116 / Q4, next release; PM 26 Dec): THE DISCONNECT IS SENT AT THE CONFIRM, AND UNDO PUTS THE LINK BACK. Written now, RUN AFTER THE LAUNCH. LOOKING AT THE ROW, not at the request (Playwright may not report a request a page sends while it unloads).
 * Local stack only (the account's row in the runner's LOCAL database gets a made-up telegram_chat_id; the DELETE route writes two local tables and sends nothing to Telegram); dispatch-only (the local-database workflow).
 *   a) the row is empty a moment after the confirm, with the page still open (the DELETE went out AT the confirm; it used to wait for the 6 s)
 *   b) confirm and leave at once by an address change, by closing the tab (Playwright, then a real CDP Page.close), by a click on a menu link: the row is empty (the cell that lost 4 of 10 before), x3 for the address change
 *   c) Undo within the 6 s: the row holds the SAME chat id again, and a reload shows Connected
 *   d) Connect Telegram within the 6 s means Undo: the same chat id again, and no new link code row is made
 *   e) the DELETE held for 3 s: an Undo pressed meanwhile waits (no put-back before the answer), then the chat id is back
 *   f) the DELETE refused (500): the card is Connected again with "Could not disconnect" and the toast is gone; the row still holds the chat
 *   g) Undo refused (the row moved to another chat in between): "Could not undo" is shown and the row is NOT overwritten
 *   h) the six seconds pass, nothing pressed: the row stays empty (the time-up step sends nothing, and nothing brings the link back) */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const CHAT = '424242';
let uid = ''; let original: string | null = null;
const readChat = async (): Promise<string | null> => { const r = await rest(`${P}user_settings?user_id=eq.${uid}&select=telegram_chat_id`); const j = await r.json() as Array<{ telegram_chat_id: string | null }>; return j[0] ? (j[0].telegram_chat_id ?? '') : null; };
const writeChat = async (v: string | null) => { await rest(`${P}user_settings?user_id=eq.${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ telegram_chat_id: v }) }); };
const codeRows = async (): Promise<number> => { const r = await rest(`${P}telegram_link_codes?user_id=eq.${uid}&select=code`); return ((await r.json()) as unknown[]).length; };
test.beforeAll(async () => { uid = (await tokenOf('a')).user.id; original = await readChat(); expect(original, 'CONTROL: account A has no user_settings row on the local stack').not.toBeNull(); });
test.afterAll(async () => { if (uid && original !== null) await writeChat(original === '' ? null : original); });

async function openAlerts(browser: Browser, hold?: (page: Page) => Promise<void>) {
  await writeChat(CHAT);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  if (hold) await hold(page);
  await gotoSignedIn(page, '/alerts'); await page.waitForTimeout(6000);
  return { ctx, page };
}
async function confirm(page: Page) {
  const first = page.getByRole('button', { name: /disconnect/i }).first(); await expect(first, 'no Disconnect button: the card does not show the linked chat').toBeVisible({ timeout: 20_000 }); await first.click(); await page.waitForTimeout(600);
  await page.getByRole('button', { name: /disconnect/i }).last().click();
}
const until = async (want: string | null, ms = 10_000): Promise<string | null> => { for (let i = 0; i < ms / 250; i++) { const v = await readChat(); if (v === want || (want === '' && v === null)) return v; await new Promise((r) => setTimeout(r, 250)); } return readChat(); };

test('a) the row is empty within 3 s of the confirm, the page still open', async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { await confirm(page); const v = await until('', 3000); console.log(`[U3622] a: row ${JSON.stringify(v)} after the confirm`); expect(v, 'the DELETE did not go out at the confirm (it waited for the six seconds)').toBe(''); } finally { await ctx.close().catch(() => {}); }
});
for (const n of [1, 2, 3]) test(`b-address #${n}) confirm and leave at once by an address change: the row is empty`, async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { await confirm(page); await page.goto('/news', { waitUntil: 'domcontentloaded' }).catch(() => {}); const v = await until(''); console.log(`[U3622] b-address #${n}: row ${JSON.stringify(v)}`); expect(v, 'leaving by an address change right after the confirm dropped the disconnect').toBe(''); } finally { await ctx.close().catch(() => {}); }
});
for (const how of ['playwright close', 'cdp Page.close'] as const) test(`b-${how}) confirm and close the tab at once: the row is empty`, async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { await confirm(page); if (how === 'playwright close') await page.close({ runBeforeUnload: false }); else { const s = await ctx.newCDPSession(page); await s.send('Page.close').catch(() => {}); } const v = await until(''); console.log(`[U3622] b-${how}: row ${JSON.stringify(v)}`); expect(v, `closing the tab (${how}) right after the confirm dropped the disconnect`).toBe(''); } finally { await ctx.close().catch(() => {}); }
});
test('b-menu) confirm and leave by a click on a menu link: the row is empty', async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { await confirm(page); await page.locator('a[href="/news"]:visible').first().click(); const v = await until(''); expect(v, 'leaving by a menu link right after the confirm dropped the disconnect').toBe(''); } finally { await ctx.close().catch(() => {}); }
});
test('c) Undo within the 6 s: the row holds the same chat id again and a reload shows Connected', async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { await confirm(page); await until(''); const undo = page.getByRole('button', { name: /undo/i }).first(); await expect(undo, 'no Undo button in the toast').toBeVisible({ timeout: 5000 }); await undo.click();
    const v = await until(CHAT); console.log(`[U3622] c: row ${JSON.stringify(v)} after Undo`); expect(v, 'Undo did not put the same chat id back').toBe(CHAT);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000); await expect(page.getByRole('button', { name: /disconnect/i }).first(), 'the card does not show Connected after the put-back and a reload').toBeVisible({ timeout: 20_000 });
  } finally { await ctx.close().catch(() => {}); }
});
test('d) Connect Telegram within the 6 s means Undo: the same chat id again and no new link code row', async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { const codes0 = await codeRows(); await confirm(page); await until('');
    const connect = page.getByRole('button', { name: /connect telegram/i }).first(); await expect(connect, 'no Connect Telegram button').toBeVisible({ timeout: 5000 }); await connect.click();
    const v = await until(CHAT); const codes1 = await codeRows(); console.log(`[U3622] d: row ${JSON.stringify(v)}, link code rows ${codes0} -> ${codes1}`);
    expect(v, 'Connect Telegram within the toast did not put the same chat id back').toBe(CHAT); expect(codes1, 'a new link code was made').toBe(codes0);
  } finally { await ctx.close().catch(() => {}); }
});
test('e) the DELETE held for 3 s: an Undo pressed meanwhile waits for the answer, then the chat id is back', async ({ browser }) => {
  const order: string[] = [];
  const { ctx, page } = await openAlerts(browser, async (p) => { await p.route('**/api/telegram/link-code', async (route) => { const m = route.request().method(); order.push(`${m}@${Date.now()}`); if (m === 'DELETE') await new Promise((r) => setTimeout(r, 3000)); await route.continue(); }); });
  try { await confirm(page); await page.waitForTimeout(500); const undo = page.getByRole('button', { name: /undo/i }).first(); await expect(undo).toBeVisible({ timeout: 5000 }); await undo.click();
    const v = await until(CHAT, 15_000); console.log(`[U3622] e: order ${order.map((x) => x.split('@')[0]).join(' ')}; row ${JSON.stringify(v)}`);
    expect(order.map((x) => x.split('@')[0]), 'the put-back was sent before the DELETE had answered, or not at all').toEqual(['DELETE', 'PATCH']); expect(v, 'the chat id is not back after the late answer').toBe(CHAT);
  } finally { await ctx.close().catch(() => {}); }
});
test('f) the DELETE refused: the card is Connected again with "Could not disconnect" and the toast is gone; the row keeps the chat', async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser, async (p) => { await p.route('**/api/telegram/link-code', async (route) => { if (route.request().method() === 'DELETE') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stub"}' }); return route.continue(); }); });
  try { await confirm(page); await page.waitForTimeout(1500);
    await expect(page.getByText(/could not disconnect/i).first(), 'the refusal is not said').toBeVisible({ timeout: 8000 }); await expect(page.getByRole('button', { name: /undo/i }).first(), 'the Undo toast is still up').toBeHidden({ timeout: 8000 });
    expect(await readChat(), 'the row lost the chat although the DELETE was refused').toBe(CHAT);
  } finally { await ctx.close().catch(() => {}); }
});
test('g) Undo refused (the row moved to another chat in between): "Could not undo" is shown and the row is not overwritten', async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { await confirm(page); await until(''); await writeChat('777777');   // another chat linked in between
    const undo = page.getByRole('button', { name: /undo/i }).first(); await expect(undo).toBeVisible({ timeout: 5000 }); await undo.click(); await page.waitForTimeout(2500);
    await expect(page.getByText(/could not undo/i).first(), 'a refused put-back is not said').toBeVisible({ timeout: 8000 }); expect(await readChat(), 'the Undo overwrote the newer link').toBe('777777');
  } finally { await ctx.close().catch(() => {}); }
});
test('h) the six seconds pass with nothing pressed: the row stays empty', async ({ browser }) => {
  const { ctx, page } = await openAlerts(browser);
  try { await confirm(page); await page.waitForTimeout(9000); const v = await readChat(); expect(v, 'the row is not empty after the toast ran out').toBe(''); } finally { await ctx.close().catch(() => {}); }
});
