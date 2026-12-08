/* Pictures for the owner's morning page (QA): drafts #2959 #2963 #2967 #2971 #2970 #2973 #2974 #2976, 390 and 1280, light and dark, en and ru. Runner build, DEV-project fixtures.
 * SIDE before = the dev branch, after = the draft's own branch. Every write is answered by the test, the plan and subscription reads are answered by the test where a state needs it,
 * and Whop's own files are not loaded. Nothing is confirmed that could delete or pay. Pictures in qa/.shots: <pr>-<state>-<side>-<width>-<theme>-<lang>.png. Prints [PIC] lines. */
import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const ONLY: string = '2974';
const SIDE: string = 'before';
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');

const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const DAY = 86_400_000;
const sub = (o: Record<string, unknown> = {}) => ({ role: 'pro', plan: 'monthly', lsStatus: null, currentPeriodEnd: new Date(Date.now() + 21 * DAY).toISOString(), hasSubscription: true, canCancel: true, canResume: false,
  cancelAtPeriodEnd: false, canceledAt: null, provider: 'whop', testMode: false, paymentFailed: false, ...o });

type World = { who: 'a' | 'b'; sub?: Record<string, unknown>; planRow?: Record<string, unknown>; fail?: RegExp; failBody?: string };
type Shot = (name: string, focus?: string) => Promise<void>;

function scene(pr: string, state: string, world: World, drive: (page: Page, L: (k: string) => string, shot: Shot) => Promise<void>) {
  if (ONLY !== 'all' && ONLY !== pr) return;
  test(`${pr} ${state}`, async ({ browser }) => {
  for (const width of [390, 1280]) for (const theme of ['dark', 'light'] as const) for (const lang of ['en'] as const) { // the test accounts' saved language is English and overrides the browser's: no Russian pictures
    const ctx = await signedInContext(browser, world.who, { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    await ctx.route(/whop\.com/, (route) => route.abort());
    await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
      const req = route.request(); const m = req.method(); const path = new URL(req.url()).pathname;
      if (world.sub && m === 'GET' && path === '/api/subscription') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(world.sub) });
      if (world.planRow && m === 'GET' && /user_subscriptions$/.test(path)) { const one = (req.headers().accept ?? '').includes('vnd.pgrst.object'); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(one ? world.planRow : [world.planRow]) }); }
      if (['GET', 'HEAD', 'OPTIONS'].includes(m) || path.endsWith('/auth/v1/token')) return route.fallback();
      if (world.fail?.test(path)) return route.fulfill({ status: 500, contentType: 'application/json', body: world.failBody ?? '{}' });
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    });
    const page = await ctx.newPage(); await installSyntheticSocket(page); await installPaidAiFence(page);
    const answer = (await (await page.request.get(`/api/labels?locale=${lang}`)).json().catch(() => ({}))) as { labels?: Record<string, string> } & Record<string, string>;
    const words: Record<string, string> = answer.labels ?? answer;
    const L = (k: string) => words[k] ?? EN[k] ?? k;
    const shot: Shot = async (name, focus) => {
      if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded({ timeout: 4_000 }).catch(() => {});
      await page.waitForTimeout(500);
      await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (/@/.test(n.textContent ?? '')) n.textContent = (n.textContent ?? '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'user@example.test'); });
      await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-${width}-${theme}-${lang}.png` });
    };
    try { await drive(page, L, shot); }
    catch (e) { console.log(`[PIC] ${pr} ${state} ${SIDE} ${width} ${theme} ${lang}: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 600)}`); await shot(`${state}-stopped`).catch(() => {}); }
    await ctx.close();
  }
  console.log(`[PIC] ${pr} ${state} ${SIDE}: done`);
  });
}

const go = async (page: Page, path: string) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(7_000); };
const press = async (page: Page, name: string) => { await page.getByRole('button', { name, exact: true }).first().click({ timeout: 8_000 }); await page.waitForTimeout(900); };
const dialog = '[data-testid="settings-modal"], [role="dialog"][aria-modal="true"]';

  scene('2959', 'renewing', { who: 'a', sub: sub() }, async (page, L, shot) => {
    await go(page, '/settings'); await page.getByText(L('SETTINGS_SUB_ACTIVE'), { exact: false }).first().scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {}); await shot('panel');
    if (SIDE === 'after') { await press(page, L('SETTINGS_SUB_CANCEL_BUTTON')); await expect(page.locator(dialog).first()).toBeVisible(); await shot('dialog'); }
  });
  scene('2959', 'cancelled', { who: 'a', sub: sub({ cancelAtPeriodEnd: true, canCancel: false, canResume: true }) }, async (page, L, shot) => {
    await go(page, '/settings'); await page.getByRole('button', { name: L('SETTINGS_SUB_RESUME') }).first().scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {}); await shot('cancelled');
  });
  if (SIDE === 'after') scene('2959', 'error', { who: 'a', sub: sub(), fail: /\/api\/subscription\/cancel/ }, async (page, L, shot) => {
    await go(page, '/settings'); await press(page, L('SETTINGS_SUB_CANCEL_BUTTON'));
    await page.locator('[data-testid="settings-modal"]').last().getByRole('button', { name: L('SETTINGS_SUB_CANCEL_BUTTON') }).click({ timeout: 8_000 }); await page.waitForTimeout(1_500); await shot('error', '[role="alert"]');
  });
  for (const path of ['/dashboard', '/settings']) scene('2963', path.slice(1), { who: 'a', sub: sub({ paymentFailed: true }) }, async (page, _L, shot) => {
    await go(page, path); await shot(path.slice(1));
  });
  for (const [state, who] of [['free', 'b'], ['paying', 'a']] as const) scene('2967', state, { who, ...(who === 'a' ? { sub: sub() } : {}), fail: /\/api\/account\/delete/, failBody: '{"error":"cancel_failed"}' }, async (page, L, shot) => {
    await go(page, '/settings');
    if (SIDE === 'before') { await page.mouse.wheel(0, 400); await shot(`${state}-settings`); return; }
    await page.getByRole('button', { name: L('ACCOUNT_DELETE_BUTTON') }).first().scrollIntoViewIfNeeded({ timeout: 8_000 }); await shot(`${state}-settings`);
    await press(page, L('ACCOUNT_DELETE_BUTTON')); await shot(`${state}-dialog`);
    if (state === 'paying') { await page.locator('[data-testid="settings-modal"]').last().getByRole('button', { name: L('ACCOUNT_DELETE_BUTTON') }).click({ timeout: 8_000 }); await page.waitForTimeout(1_500); await shot(`${state}-error`); }
  });
  scene('2971', 'home', { who: 'a' }, async (page, _L, shot) => {
    await go(page, '/'); console.log(`[PIC] home sideways ${await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)}: done`); await shot('home');
  });
  scene('2971', 'yearly', { who: 'a', sub: sub() }, async (page, L, shot) => {
    await go(page, '/settings');
    if (SIDE === 'before') { await page.getByText(L('SETTINGS_SUB_ACTIVE'), { exact: false }).first().scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {}); await shot('button'); return; }
    await page.getByRole('button', { name: L('SWITCH_YEARLY_BUTTON') }).first().scrollIntoViewIfNeeded({ timeout: 8_000 }); await shot('button');
    await press(page, L('SWITCH_YEARLY_BUTTON')); await shot('step1');
    await press(page, L('SWITCH_YEARLY_CONTINUE')); await page.waitForTimeout(2_500); await shot('step2');
  });
  for (const path of ['/dashboard', '/arena']) scene('2970', path.slice(1), { who: 'b', planRow: { role: 'free', trial_ends_at: new Date(Date.now() - 3_600_000).toISOString(), current_period_end: null } }, async (page, _L, shot) => {
    await go(page, path); await shot(path.slice(1));
  });
  scene('2973', 'trade', { who: 'a' }, async (page, L, shot) => {
    page.on('dialog', (d) => { console.log(`[PIC] 2973 ${SIDE}: browser box "${d.message().slice(0, 60)}"`); void d.dismiss(); });
    await go(page, '/journal'); await page.locator('button.tj-tab').nth(1).click({ timeout: 8_000 }); await page.waitForTimeout(1_500);
    await page.locator('button.tj-del-btn').first().click({ timeout: 8_000 }); await page.waitForTimeout(900); await shot('trade-delete');
  });
  scene('2973', 'hypothesis', { who: 'a' }, async (page, L, shot) => {
    page.on('dialog', (d) => { void d.dismiss(); });
    await go(page, '/research');
    const del = page.getByRole('button', { name: L('HYPOTHESIS_TRACKER_DELETE_BUTTON'), exact: true });
    const heads = page.locator('button[aria-controls^="hyp-detail-"]'); await heads.first().waitFor({ timeout: 25_000 }).catch(() => {});
    console.log(`[PIC] hypothesis rows found ${await heads.count()} on ${new URL(page.url()).pathname}`);
    await heads.first().scrollIntoViewIfNeeded({ timeout: 8_000 }); await heads.first().click({ timeout: 10_000 }); await page.waitForTimeout(1_200);
    await del.first().scrollIntoViewIfNeeded({ timeout: 8_000 }); await del.first().click(); await page.waitForTimeout(900); await shot('hypothesis-delete');
  });
  scene('2974', 'toast', { who: 'a' }, async (page, _L, shot) => {
    await go(page, '/alerts'); const x = page.locator('button.pa-del').first(); await x.scrollIntoViewIfNeeded({ timeout: 8_000 }); await x.click(); await page.waitForTimeout(700); await shot('undo');
  });
  scene('2976', 'download', { who: 'a' }, async (page, L, shot) => {
    await go(page, '/settings');
    if (SIDE === 'before') { await page.mouse.wheel(0, 300); await shot('control'); return; }
    await page.getByText(L('ACCOUNT_EXPORT_LABEL'), { exact: false }).first().scrollIntoViewIfNeeded({ timeout: 8_000 }); await shot('control');
  });
