/* QA (30 Dec, PM's look): a NEW customer on a 390 px phone in Korean: sign-up screen, set-up, tour, dashboard, the Arena's first chart, a mocked Quick read, the Telegram screen and the first alert. One picture per step; per step the page's own facts are printed:
 * text still in English (visible text of 4+ letters with no Korean in it, brand and coin names aside), text cut (a box whose text is wider than it), sideways scroll, overlaps (text against text, text under a box), and the first things a person is asked to press.
 * The customer is a fresh account made on the runner's LOCAL database (auth admin API, no trial changes, no copied rows: the sign-up trigger's own trial, a set-up that is not finished). Nothing is sent anywhere: the price reads and the Quick read are stubbed in the browser,
 * the paid AI fence is on, the Telegram connection is not started. The look never asserts: a step that cannot be done says so and the next step runs. Reads/writes only the runner's local database. */
import { test, type Page, type TestInfo } from '@playwright/test';
import { signedInContext } from './_auth';
import { KEY, LOCAL } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
import { installPaidAiFence } from './_no-paid-ai';
import { textOverlaps, textUnderBoxes } from './_overlap1229';
import { SUPABASE_URL } from './_auth';
import { randomBytes } from 'node:crypto';
const say = (s: string) => console.log(`[NEWKO] ${s}`);
test.describe.configure({ retries: 0, timeout: 540_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const W = 390, H = 844;
let n = 0;

async function freshCustomer(): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('a fresh customer is made on the runner\'s local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-new-ko-${stamp}@example.test`; const password = `New-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string; msg?: string };
  if (!r.ok || !j.id) throw new Error(`the customer could not be made: ${r.status} ${j.msg ?? ''}`);
  await new Promise((res) => setTimeout(res, 1500));
  return { id: j.id, email, password };
}

const facts = (page: Page) => page.evaluate(() => {
  const vw = window.innerWidth; const root = document.querySelector('main') ?? document.body;
  const english: string[] = []; const cut: string[] = []; const seen = new Set<string>();
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode() as Text | null; t; t = w.nextNode() as Text | null) {
    const el = t.parentElement; const s = (t.data ?? '').replace(/\s+/g, ' ').trim(); if (!el || !s || el.closest('script, style, noscript, svg, canvas, select, option')) continue;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    if (!/[가-힣]/.test(s) && /[A-Za-z]{4,}/.test(s) && !/^(LiquidityHQ|LiquidityAI|Telegram|BTC|ETH|SOL|Pro|AI|Free|USD|USDT|RSI|EMA|VWAP|OI|CVD|Binance|Bybit)\b/i.test(s) && !seen.has(s)) { seen.add(s); english.push(s.slice(0, 60)); }
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis' && !seen.has('c' + s)) { seen.add('c' + s); cut.push(s.slice(0, 50)); }
  }
  const press = Array.from(document.querySelectorAll<HTMLElement>('main button, main a[href]')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(e).visibility !== 'hidden'; }).slice(0, 8).map((e) => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 28)).filter(Boolean);
  return { scrollW: document.documentElement.scrollWidth, vw, english: english.slice(0, 14), cut: cut.slice(0, 8), press, title: document.title.slice(0, 50) };
});

async function look(page: Page, ti: TestInfo, name: string) {
  n++; const id = `${String(n).padStart(2, '0')}-${name}`;
  await page.waitForTimeout(700); await ti.attach(`newko-${id}`, { body: await page.screenshot(), contentType: 'image/png' });
  try {
    const f = await facts(page); const ov = await textOverlaps(page).catch(() => []); const ub = (await textUnderBoxes(page).catch(() => [])).filter((h) => !/tip-icon/.test(h.by));
    say(`${id}: sideways ${f.scrollW > f.vw + 1 ? `YES ${f.scrollW}/${f.vw}` : 'no'}; English text ${JSON.stringify(f.english)}; cut ${JSON.stringify(f.cut)}; text over text ${ov.length}${ov.length ? ' ' + JSON.stringify(ov.slice(0, 3).map((o) => `${o.a} x ${o.b}`)) : ''}; text under a box ${ub.length}${ub.length ? ' ' + JSON.stringify(ub.slice(0, 3).map((h) => `${h.t} [${h.edge} under ${h.by}]`)) : ''}; first things to press ${JSON.stringify(f.press)}; title "${f.title}"`);
  } catch (e) { say(`${id}: the page facts could not be read: ${String(e).slice(0, 100)}`); }
}
async function tryStep(page: Page, label: string, fn: () => Promise<void>) { try { await fn(); } catch (e) { say(`step "${label}" could not be done: ${String(e).slice(0, 140)}`); } }

test('a new customer, Korean, 390 px, from sign-up to the first alert', async ({ browser }, ti) => {
  const init = ([l]: [string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } };
  const phone = { viewport: { width: W, height: H }, hasTouch: true, isMobile: true, locale: 'ko-KR', colorScheme: 'dark' as const };
  /* 1-2: signed out: the home page and the sign-up screen */
  const out = await browser.newContext(phone); await out.addInitScript(init, ['ko'] as [string]); const p0 = await out.newPage();
  await tryStep(p0, 'home', async () => { await p0.goto('/', { waitUntil: 'load', timeout: 60_000 }); await p0.waitForTimeout(3000); await look(p0, ti, 'home'); });
  await tryStep(p0, 'sign-up', async () => { await p0.goto('/login?signup=1', { waitUntil: 'load', timeout: 60_000 }); await p0.waitForTimeout(2500); await look(p0, ti, 'signup-screen'); });
  await out.close().catch(() => undefined);
  /* the customer (the sign-up itself needs a mailbox: the account is made by the runner's admin API and signed in) */
  const me = await freshCustomer();
  try {
    const ctx = await signedInContext(browser, { email: me.email, password: me.password }, { viewport: phone.viewport, theme: 'dark', context: { hasTouch: true, isMobile: true, locale: 'ko-KR' } }); await ctx.addInitScript(init, ['ko'] as [string]);
    const page = await ctx.newPage();
    await page.route('**/api/market/klines**', (r) => { const q = new URL(r.request().url()).searchParams; const ms = ({ '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 } as Record<string, number>)[q.get('interval') ?? '1h'] ?? 36e5; const now = Date.now(); const rows = Array.from({ length: 300 }, (_, i) => { const t = now - (300 - i) * ms; const o = 64000 + Math.sin(i / 9) * 400 + i; return [t, `${o}`, `${o + 60}`, `${o - 60}`, `${o + 15}`, '120', t + ms - 1, '7000000', 500, '60', '3500000', '0']; }); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
    await installPaidAiFence(page);
    await page.route('**/api/grok**', (r) => r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 0, quick_limit: 50, deep_used: 0, deep_limit: 20 } }) })
      : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 }, result: { signal: 'FLAT', confidence: 52, entryLow: null, entryHigh: null, tp: null, sl: null, levels: [], chartAnalysis: '(모의 분석)', patterns: [], reasoning: '(모의 분석) 지금은 방향이 뚜렷하지 않습니다.', catalysts: [], waitFor: '(모의 분석)', bias: 'NEUTRAL', raidSetup: null, raidTarget: null, raidTrigger: null, analyzedAt: Date.now(), tf: '1h', session: 'mock' } }) }));
    /* 3-6: set-up */
    await tryStep(page, 'set-up opens', async () => { await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(7000); await look(page, ti, 'setup-1'); });
    await tryStep(page, 'set-up step 1', async () => { const range = page.locator('button').filter({ hasText: /^\$1k/ }).first(); if (await range.count()) await range.click(); await page.waitForTimeout(400); await look(page, ti, 'setup-1-filled'); await page.locator('.obw-btn-next').first().click(); await page.waitForTimeout(1200); await look(page, ti, 'setup-2'); });
    await tryStep(page, 'set-up step 2', async () => { const row = page.locator('.obw-row, button[class*="obw-row"]').first(); if (await row.count()) await row.click(); await page.waitForTimeout(400); await look(page, ti, 'setup-2-filled'); await page.locator('.obw-btn-next').first().click(); await page.waitForTimeout(3000); });
    /* 7-9: the tour */
    for (let i = 1; i <= 4; i++) await tryStep(page, `tour ${i}`, async () => { const tour = page.locator('div[style*="backdrop-filter"]').first(); if (!(await tour.count())) { say(`no tour on screen at look ${i}`); return; } await look(page, ti, `tour-${i}`); await tour.locator('button').last().click({ timeout: 5000 }); await page.waitForTimeout(1200); });
    await tryStep(page, 'dashboard', async () => { await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000); await look(page, ti, 'dashboard-after-setup'); });
    /* 10-12: the first chart and a mocked Quick read */
    await tryStep(page, 'arena', async () => { await page.goto('/arena', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); await look(page, ti, 'arena-first-chart'); });
    await tryStep(page, 'quick read', async () => { const q = page.locator('button.arena-quick-btn').first(); await q.scrollIntoViewIfNeeded(); await look(page, ti, 'arena-before-quick'); await q.click({ timeout: 8000 }); await page.waitForTimeout(4500); await look(page, ti, 'arena-quick-read'); const card = page.locator('.arena-signal-card').first(); if (await card.count()) { await card.scrollIntoViewIfNeeded(); await look(page, ti, 'arena-read-card'); } });
    /* 13-16: Telegram and the first alert */
    await tryStep(page, 'alerts', async () => { await page.goto('/alerts', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(5000); await look(page, ti, 'alerts-top'); await page.evaluate(() => window.scrollBy(0, 700)); await look(page, ti, 'alerts-down-1'); await page.evaluate(() => window.scrollBy(0, 700)); await look(page, ti, 'alerts-down-2'); });
    await tryStep(page, 'telegram', async () => { const b = page.getByRole('button', { name: /Telegram|텔레그램/ }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await look(page, ti, 'telegram-step'); } else say('no Telegram button found by name'); });
    await tryStep(page, 'first alert', async () => { const add = page.getByRole('button', { name: /추가|만들기|새 알림|Add|Create/ }).first(); if (await add.count()) { await add.scrollIntoViewIfNeeded(); await look(page, ti, 'alert-before-add'); await add.click({ timeout: 6000 }); await page.waitForTimeout(1500); await look(page, ti, 'alert-after-add'); } else say('no add-alert button found by name'); });
    await ctx.close().catch(() => undefined);
  } finally { await dropOwnAccount(me).catch(() => undefined); }
});
