/* QA (30 Dec, PM's two questions after the Korean walk), 390 px and 360 px, Korean.
 *   ADD  the Alerts page's "+ 알림 추가" button for a fresh customer (no Telegram): (1) as the form opens: is the button disabled, how it looks, what a real tap does and what the page says; (2) with a price typed: is it enabled, what a tap does, what the page says,
 *        whether a row appears, and what it says about Telegram; (3) the price field's grey text: placeholder or value. Pictures at each state.
 *   PILL at the very end of the Arena page: can the last link/button be scrolled clear of the "Delayed" pill and of the bottom bar? Numbers: the lowest control's bottom against the pill's top and the bar's top, after scrolling to the end; picture.
 * A fresh account on the runner's local database (auth admin API); the price reads are stubbed; nothing is sent. Reads and writes only the runner's local database (the alert row, if one is made, is removed with the account). */
import { test, type Page, type TestInfo } from '@playwright/test';
import { signedInContext, SUPABASE_URL } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
import { randomBytes } from 'node:crypto';
const say = (s: string) => console.log(`[ALERTPILL] ${s}`);
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const init = ([l]: [string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } };
async function fresh(): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('a fresh customer is made on the runner\'s local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-add-ko-${stamp}@example.test`; const password = `New-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string; msg?: string }; if (!r.ok || !j.id) throw new Error(`the customer could not be made: ${r.status} ${j.msg ?? ''}`);
  await new Promise((res) => setTimeout(res, 1500));
  /* the set-up is finished and the tour seen (this look is about the alert form, not the wizard in front of it) */
  psql(`update ${P}user_onboarding set profile_complete = true, tour_seen = true where user_id = '${j.id}'`);
  return { id: j.id, email, password };
}
const klines = (page: Page) => page.route('**/api/market/klines**', (r) => { const q = new URL(r.request().url()).searchParams; const ms = ({ '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 } as Record<string, number>)[q.get('interval') ?? '1h'] ?? 36e5; const now = Date.now(); const rows = Array.from({ length: 300 }, (_, i) => { const t = now - (300 - i) * ms; const o = 64000 + Math.sin(i / 9) * 400 + i; return [t, `${o}`, `${o + 60}`, `${o - 60}`, `${o + 15}`, '120', t + ms - 1, '7000000', 500, '60', '3500000', '0']; }); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
const shot = async (page: Page, ti: TestInfo, name: string) => { await page.waitForTimeout(500); await ti.attach(`alertpill-${name}`, { body: await page.screenshot(), contentType: 'image/png' }); };
const said = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('[role="status"], [role="alert"], [class*="toast"], [class*="Toast"], [aria-live]')).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 6));

for (const W of [390, 360]) test(`ADD ${W}`, async ({ browser }, ti) => {
  const me = await fresh();
  try {
    const ctx = await signedInContext(browser, { email: me.email, password: me.password }, { viewport: { width: W, height: 800 }, theme: 'dark', context: { hasTouch: true, isMobile: true, locale: 'ko-KR' } }); await ctx.addInitScript(init, ['ko'] as [string]);
    const page = await ctx.newPage(); await klines(page);
    const posts: string[] = []; page.on('request', (r) => { if (r.method() !== 'GET' && /alert/i.test(r.url())) posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
    await page.goto('/alerts', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000);
    const add = page.locator('button').filter({ hasText: /알림 추가/ }).last(); const n = await add.count(); say(`${W}: add buttons found ${n}`); if (!n) return;
    await add.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
    const state = async (tag: string) => { const s = await add.evaluate((b) => { const cs = getComputedStyle(b); const r = b.getBoundingClientRect(); return { disabled: (b as HTMLButtonElement).disabled, ariaDisabled: b.getAttribute('aria-disabled'), color: cs.color, border: cs.borderColor, opacity: cs.opacity, cursor: cs.cursor, w: Math.round(r.width), h: Math.round(r.height), text: (b.textContent ?? '').trim() }; }); say(`${W} ${tag}: button ${JSON.stringify(s)}`); return s; };
    const priceInput = await add.evaluate((b) => { let e: Element | null = b; for (let up = 0; up < 6 && e; up++, e = e.parentElement) { const inp = e.querySelector('input[inputmode="decimal"], input[type="number"], input[placeholder]'); if (inp) { (inp as HTMLElement).setAttribute('data-qa-price', '1'); const i = inp as HTMLInputElement; return { placeholder: i.placeholder, value: i.value, type: i.type }; } } return null; });
    say(`${W}: the price field ${JSON.stringify(priceInput)} (placeholder = grey hint, value = typed)`);
    const field = page.locator('input[data-qa-price="1"]').first();
    await state('as the form opens'); await shot(page, ti, `${W}-1-form-as-opened`);
    const box = await add.boundingBox(); if (box) { await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(1500); }
    say(`${W} after a tap on the form as it opens: said ${JSON.stringify(await said(page))}; alert requests ${JSON.stringify(posts)}; field value "${await field.inputValue().catch(() => '?')}"`); await shot(page, ti, `${W}-2-after-tap-as-opened`);
    const ph = Number((priceInput?.placeholder ?? '').replace(/[^0-9.]/g, '')) || 65000;
    await field.scrollIntoViewIfNeeded().catch(() => undefined); await field.fill(String(Math.round(ph * 1.05))); await page.waitForTimeout(500);
    await state('with a price typed'); await shot(page, ti, `${W}-3-price-typed`);
    const b2 = await add.boundingBox(); posts.length = 0; if (b2) { await page.touchscreen.tap(b2.x + b2.width / 2, b2.y + b2.height / 2); await page.waitForTimeout(2500); }
    say(`${W} after a tap with a price typed (Telegram not connected): said ${JSON.stringify(await said(page))}; alert requests ${JSON.stringify(posts)}; field value now "${await field.inputValue().catch(() => '?')}"`);
    const rows = await page.evaluate(() => document.body.innerText.split('\n').filter((l) => /BTC/.test(l) && /(\d{2},\d{3})/.test(l)).slice(0, 6)); say(`${W}: lines naming BTC and a price after the tap ${JSON.stringify(rows)}`);
    await shot(page, ti, `${W}-4-after-tap-with-price`);
    await ctx.close().catch(() => undefined);
  } finally { await dropOwnAccount(me).catch(() => undefined); }
});

for (const W of [390, 360]) test(`PILL ${W}`, async ({ browser }, ti) => {
  const ctx = await browser.newContext({ viewport: { width: W, height: 800 }, hasTouch: true, isMobile: true, locale: 'ko-KR', colorScheme: 'dark' }); await ctx.addInitScript(init, ['ko'] as [string]);
  const page = await ctx.newPage(); await klines(page);
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const fixed = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().width > 20 && e.getBoundingClientRect().height > 10);
      const leaf = Array.from(document.querySelectorAll<HTMLElement>('body *')).find((e) => e.children.length === 0 && /^(지연|Delayed|Задерж|延迟)/.test((e.textContent ?? '').trim()));
      let pill: HTMLElement | null = null; for (let e: HTMLElement | null = leaf ?? null; e; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') { pill = e; break; }
      const bar = fixed.filter((e) => e.getBoundingClientRect().bottom >= innerHeight - 2 && e.getBoundingClientRect().height > 40 && e.getBoundingClientRect().height < 120 && e.getBoundingClientRect().width > innerWidth * 0.8).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] ?? null;
      const ctl = Array.from(document.querySelectorAll<HTMLElement>('main a[href], main button, main [role="button"]')).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 8 && b.height > 8 && getComputedStyle(e).visibility !== 'hidden' && !fixed.some((f) => f.contains(e)); }).sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0] ?? null;
      const rect = (e: Element | null) => e ? (({ top, bottom, left, right }) => ({ top: Math.round(top), bottom: Math.round(bottom), left: Math.round(left), right: Math.round(right) }))(e.getBoundingClientRect()) : null;
      return { vh: innerHeight, atEnd: Math.round(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2, pill: rect(pill), bar: rect(bar), lowest: rect(ctl), lowestText: (ctl?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) };
    });
    const clearOfPill = r.lowest && r.pill ? r.lowest.bottom <= r.pill.top || r.lowest.top >= r.pill.bottom || r.lowest.right <= r.pill.left || r.lowest.left >= r.pill.right : null; const clearOfBar = r.lowest && r.bar ? r.lowest.bottom <= r.bar.top : null;
    say(`${W}: at the end of the page ${r.atEnd}; the lowest control "${r.lowestText}" ${JSON.stringify(r.lowest)}; the pill ${JSON.stringify(r.pill)}; the bottom bar ${JSON.stringify(r.bar)}; CLEAR OF THE PILL: ${clearOfPill}; CLEAR OF THE BAR: ${clearOfBar}`);
    await shot(page, ti, `${W}-pill-end-of-page`);
  } finally { await ctx.close().catch(() => undefined); }
});
