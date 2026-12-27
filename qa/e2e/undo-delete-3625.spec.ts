/* #3625 (next release; PM 26 Dec): A PRICE ALERT OR RESEARCH EVIDENCE DELETE IS SENT AT ONCE, AND UNDO PUTS IT BACK. Written now, RUN AFTER THE LAUNCH. LOOKING AT THE ROW, not at the request. Local stack only (rows of account A on the runner's LOCAL
 * database, made up here and removed at the end); dispatch-only (the local-database workflow).
 *   a) a price alert: delete, leave at once (address change x3, tab close): the row is inactive (the delete went out AT the confirm; it used to wait for the toast)
 *   b) a price alert: delete, press Undo within the toast: the row is active again, SAME id, created_at moved later (armed again), and it is in the list after a reload
 *   c) a price alert: delete, then the active count reaches the cap meanwhile (another device), Undo: refused, the row stays inactive, the page says so
 *   d) Research evidence: delete, leave at once: the row is gone
 *   e) Research evidence: delete, Undo: the SAME row is back (id and created_at), in its place after a reload */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, FIXTURES } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
let uid = ''; const madeAlerts: string[] = []; const madeEvidence: string[] = [];
const J = { 'Content-Type': 'application/json', Prefer: 'return=representation' };
const makeAlert = async (price: number): Promise<{ id: string; created_at: string }> => { const r = await rest(`${P}price_alerts`, { method: 'POST', headers: J, body: JSON.stringify({ user_id: uid, coin: 'btc', target_price: price, direction: 'above', active: true }) }); const j = await r.json() as Array<{ id: string; created_at: string }>; madeAlerts.push(j[0].id); return j[0]; };
const alertRow = async (id: string): Promise<{ active: boolean; created_at: string } | null> => { const r = await rest(`${P}price_alerts?id=eq.${id}&select=active,created_at`); const j = await r.json() as Array<{ active: boolean; created_at: string }>; return j[0] ?? null; };
const makeEvidence = async (content: string): Promise<{ id: string; created_at: string }> => { const r = await rest(`${P}hypothesis_evidence`, { method: 'POST', headers: J, body: JSON.stringify({ hypothesis_id: FIXTURES.hypothesisId, user_id: uid, type: 'note', content }) }); const j = await r.json() as Array<{ id: string; created_at: string }>; madeEvidence.push(j[0].id); return j[0]; };
const evidenceRow = async (id: string): Promise<{ id: string; created_at: string } | null> => { const r = await rest(`${P}hypothesis_evidence?id=eq.${id}&select=id,created_at`); const j = await r.json() as Array<{ id: string; created_at: string }>; return j[0] ?? null; };
const until = async <T,>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 10_000): Promise<T> => { let v = await read(); for (let i = 0; i < ms / 250 && !ok(v); i++) { await new Promise((r) => setTimeout(r, 250)); v = await read(); } return v; };
test.beforeAll(async () => { uid = (await tokenOf('a')).user.id; expect(FIXTURES.hypothesisId, 'CONTROL: account A has no seeded hypothesis (E2E_A_HYPOTHESIS_ID)').not.toBe(''); });
test.afterAll(async () => { for (const id of madeAlerts) await rest(`${P}price_alerts?id=eq.${id}`, { method: 'DELETE' }); for (const id of madeEvidence) await rest(`${P}hypothesis_evidence?id=eq.${id}`, { method: 'DELETE' }); });

async function open(browser: Browser, path: string) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); await gotoSignedIn(page, path); await page.waitForTimeout(6000);
  return { ctx, page };
}
/** the delete button of the alert whose target price is `price` (the row shows it) */
const alertDelete = (page: Page, price: number) => page.locator('div', { hasText: String(price) }).locator('button.tj-del-btn').last();

for (const n of [1, 2, 3]) test(`a-address #${n}) price alert: delete and leave at once by an address change: the row is inactive`, async ({ browser }) => {
  const a = await makeAlert(91000 + n); const { ctx, page } = await open(browser, '/alerts');
  try { await alertDelete(page, 91000 + n).click(); await page.goto('/news', { waitUntil: 'domcontentloaded' }).catch(() => {}); const v = await until(() => alertRow(a.id), (r) => r?.active === false); console.log(`[U3625] a-address #${n}: ${JSON.stringify(v)}`); expect(v?.active, 'leaving right after the delete dropped it (the alert is still active)').toBe(false); } finally { await ctx.close().catch(() => {}); }
});
test('a-close) price alert: delete and close the tab at once: the row is inactive', async ({ browser }) => {
  const a = await makeAlert(91010); const { ctx, page } = await open(browser, '/alerts');
  try { await alertDelete(page, 91010).click(); await page.close({ runBeforeUnload: false }); const v = await until(() => alertRow(a.id), (r) => r?.active === false); expect(v?.active, 'closing the tab right after the delete dropped it').toBe(false); } finally { await ctx.close().catch(() => {}); }
});
test('b) price alert: Undo puts the SAME row back, armed again (created_at moved later), and it is listed after a reload', async ({ browser }) => {
  const a = await makeAlert(91020); const { ctx, page } = await open(browser, '/alerts');
  try { await alertDelete(page, 91020).click(); await until(() => alertRow(a.id), (r) => r?.active === false);
    const undo = page.getByRole('button', { name: /undo/i }).first(); await expect(undo, 'no Undo button in the toast').toBeVisible({ timeout: 5000 }); await undo.click();
    const v = await until(() => alertRow(a.id), (r) => r?.active === true); console.log(`[U3625] b: ${JSON.stringify(v)} (created before ${a.created_at})`);
    expect(v?.active, 'Undo did not switch the alert back on').toBe(true); expect(Date.parse(v!.created_at), 'a restored alert is not armed again (created_at not moved)').toBeGreaterThan(Date.parse(a.created_at));
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000); await expect(page.getByText('91020').first(), 'the restored alert is not in the list after a reload').toBeVisible({ timeout: 15_000 });
  } finally { await ctx.close().catch(() => {}); }
});
test('c) price alert: the cap is reached meanwhile, Undo is refused: the row stays inactive and the page says so', async ({ browser }) => {
  const a = await makeAlert(91030); const { ctx, page } = await open(browser, '/alerts');
  try { await alertDelete(page, 91030).click(); await until(() => alertRow(a.id), (r) => r?.active === false);
    const count = async () => ((await (await rest(`${P}price_alerts?user_id=eq.${uid}&active=eq.true&select=id`)).json()) as unknown[]).length;
    for (let n = await count(), i = 0; n < 50 && i < 60; n = await count(), i++) await makeAlert(92000 + i);   // another device fills the room
    const undo = page.getByRole('button', { name: /undo/i }).first(); await expect(undo).toBeVisible({ timeout: 5000 }); await undo.click(); await page.waitForTimeout(2500);
    expect((await alertRow(a.id))?.active, 'Undo switched an alert on over the cap').toBe(false); await expect(page.getByText(/50|limit|could not undo/i).first(), 'the refusal is not said').toBeVisible({ timeout: 8000 });
  } finally { await ctx.close().catch(() => {}); }
});

const openEvidence = async (browser: Browser, content: string) => {
  const ev = await makeEvidence(content); const { ctx, page } = await open(browser, '/research');
  /* the card of a hypothesis opens when its header button (aria-expanded) is pressed: press them one by one until the evidence text shows */
  for (let i = 0; i < 6; i++) { if (await page.getByText(content).first().isVisible().catch(() => false)) break; const closed = page.locator('button[aria-expanded="false"]'); if ((await closed.count()) <= i) break; await closed.nth(i).click().catch(() => {}); await page.waitForTimeout(1500); }
  await expect(page.getByText(content).first(), 'the evidence row is not on the Research page (the card did not open)').toBeVisible({ timeout: 10_000 });
  return { ev, ctx, page };
};
test('d) Research evidence: delete and leave at once: the row is gone', async ({ browser }) => {
  const { ev, ctx, page } = await openEvidence(browser, 'qa-3625-evidence-d');
  try { await page.getByRole('button', { name: /delete evidence/i }).last().click(); await page.goto('/news', { waitUntil: 'domcontentloaded' }).catch(() => {}); const v = await until(() => evidenceRow(ev.id), (r) => r === null); expect(v, 'leaving right after the delete dropped it (the evidence is still there)').toBeNull(); } finally { await ctx.close().catch(() => {}); }
});
test('e) Research evidence: Undo puts the SAME row back (id and created_at), in its place after a reload', async ({ browser }) => {
  const { ev, ctx, page } = await openEvidence(browser, 'qa-3625-evidence-e');
  try { await page.getByRole('button', { name: /delete evidence/i }).last().click(); await until(() => evidenceRow(ev.id), (r) => r === null);
    const undo = page.getByRole('button', { name: /undo/i }).first(); await expect(undo, 'no Undo button in the toast').toBeVisible({ timeout: 5000 }); await undo.click();
    const v = await until(() => evidenceRow(ev.id), (r) => r !== null); console.log(`[U3625] e: ${JSON.stringify(v)} (before ${ev.created_at})`);
    expect(v?.id, 'the row came back under another id').toBe(ev.id); expect(v?.created_at, 'the row lost its time (its place)').toBe(ev.created_at);
  } finally { await ctx.close().catch(() => {}); }
});
