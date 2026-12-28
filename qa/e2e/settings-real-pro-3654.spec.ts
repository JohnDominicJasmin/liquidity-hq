/* #3654: the REAL Pro account case in Settings, and the plain buttons. Runner build, the throwaway local database, NO replaced answers: a SIGNED practice Whop payment (Standard Webhooks, the runner's practice secret) for the founding monthly plan goes to the real /api/whop/webhook for the free fixture B; then B is signed in and Settings is read as it is.
 *   REAL   header badge PRO (read from the stored row), Settings > Subscription "Pro plan", "Active", "Plan price: $19 a month" (the plan's own price), the renewal line; the same account on an OLD plan (a payment for the old monthly plan id) reads "$49 a month"
 *   BUTTONS the five buttons (Download my data, Sign out, Sign out of all devices, Switch to yearly, Cancel subscription) carry st-plain-btn: transparent ground, a 1 px neutral border, normal text colour, none yellow or red, one size and corner radius; the sign-out-all confirm row has two buttons of 44 px at the same top; every confirm step opens and closes (nothing is confirmed: no sign-out of other devices, no cancel); Switch to yearly names "$190 now" for a founding member; Sign out signs out
 *   Pictures: Settings at 390 dark and light, 1280 dark and light; the Switch to yearly dialog at 390 and 1280. The row of B is put back at the end. Prints "[SET3654] ...". Local stack only. */
import { test, expect, type Page } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, FIXTURES } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql } from './_pay3583';
import { holdPlacesLock } from './_placesLock';
import { createOwnAccount, dropOwnAccount, type OwnAccount } from './_ownAccount';
holdPlacesLock();   /* it writes the founding-places rows: one writer of those at a time (see _placesLock.ts) */

const say = (s: string) => console.log(`[SET3654] ${s}`);
const SECRET = 'ws_qa_practice_secret_not_real';
const PLAN_FOUNDING_MONTHLY = 'plan_QAFOUNDM01';
const PLAN_OLD_MONTHLY = 'plan_QA_MONTHLY';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ mode: 'serial', retries: 0, timeout: 1_200_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const stamp = Date.now().toString(36);
const event = (o: { id: string; payId: string; email: string; memId: string; plan: string; total: number }) => JSON.stringify({ id: o.id, type: 'payment.succeeded', api_version: 'v1', timestamp: new Date().toISOString(), account_id: 'biz_ours', data: { id: o.payId, status: 'paid', substatus: 'succeeded', total: o.total, usd_total: o.total, currency: 'usd', user: { id: `user_${stamp}`, email: o.email }, plan: { id: o.plan }, company: { id: 'biz_ours' }, membership: { id: o.memId }, paid_at: new Date().toISOString() } });
const headers = (body: string, id: string) => { const ts = String(Math.floor(Date.now() / 1000)); const sig = 'v1,' + createHmac('sha256', Buffer.from(SECRET, 'utf8')).update(`${id}.${ts}.${body}`).digest('base64'); return { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': sig, 'content-type': 'application/json' }; };
const INIT = (theme: string) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', theme); } catch { /* private */ } };
const hue = (rgb: string) => { const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); if (!m) return null; const [r, g, b] = [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255]; const max = Math.max(r, g, b), min = Math.min(r, g, b); const d = max - min; if (d === 0) return { h: 0, s: 0 }; const s = d / (1 - Math.abs(max + min - 1)); const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return { h: (h * 60 + 360) % 360, s }; };
const loud = (rgb: string) => { const x = hue(rgb); return !!x && x.s > 0.4 && (x.h < 25 || x.h > 335 || (x.h >= 35 && x.h <= 65)); };

test('REAL: a signed practice payment makes B a founding-monthly Pro; the badge, the plan and the price read together; then the plain buttons', async ({ browser, request }) => {
  /* THE ACCOUNT THAT PAYS IS THIS TEST'S OWN (27 Dec, #3670): not the shared free account B */
  const own: OwnAccount = await createOwnAccount('set'); const B = own.id; const ids = { pay: `pay_QA_set_${stamp}`, mem: `mem_QA_set_${stamp}`, pay2: `pay_QA_set2_${stamp}`, mem2: `mem_QA_set2_${stamp}` };
  psql(`delete from ${P}founding_places`); const bad: string[] = [];
  const send = async (body: string, id: string) => { const r = await request.post('/api/whop/webhook', { headers: headers(body, id), data: body }); return { status: r.status(), json: (await r.json().catch(() => ({}))) as Record<string, unknown> }; };
  const subOf = async () => { const tok = (await (await import('./_pay3583')).signIn(own.email, own.password)).access_token; const r = await request.get('/api/subscription', { headers: { Authorization: `Bearer ${tok}` } }); return (await r.json()) as { role?: string; plan?: string | null; provider?: string | null; canCancel?: boolean; currentPeriodEnd?: string | null }; };
  try {
    const pay = await send(event({ id: `msg_p_${stamp}`, payId: ids.pay, email: own.email, memId: ids.mem, plan: PLAN_FOUNDING_MONTHLY, total: 19 }), `msg_p_${stamp}`);
    const sub = await subOf(); say(`the signed payment for the founding monthly plan: the route answered ${pay.status} ${JSON.stringify(pay.json)}; B's own subscription read: role ${sub.role}, plan ${sub.plan}, provider ${sub.provider}, cancel offered ${sub.canCancel}`);
    expect(pay.status, 'the signed delivery is accepted').toBe(200); expect(sub.role, 'B is Pro').toBe('pro'); expect(sub.plan, 'the plan is the founding monthly').toBe('founding_monthly'); expect(sub.canCancel, 'cancel is offered (a membership is linked)').toBe(true);
    for (const [w, h, theme, shot] of [[390, 844, 'dark', true], [390, 844, 'light', true], [1280, 900, 'dark', true], [1280, 900, 'light', true]] as const) {
      const ctx = await signedInContext(browser, own, { viewport: { width: w, height: h }, theme }); await ctx.addInitScript(INIT, theme);
      const page = await ctx.newPage(); await installPaidAiFence(page);
      try {
        await gotoSignedIn(page, '/settings'); await page.waitForSelector('[data-testid="settings-sub-price"]', { timeout: 40_000 }); await page.waitForTimeout(2_000);
        const proBadges = page.locator('.plan-badge-pro:visible'); const badge = (await proBadges.count()) > 0; const badgeText = (await page.locator('.plan-badge:visible').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
        const card = await page.evaluate(() => { const sec = (document.querySelector('[data-testid="settings-sub-price"]') as HTMLElement).closest('.st-section, section, .st-card, div') as HTMLElement | null; const price = (document.querySelector('[data-testid="settings-sub-price"]') as HTMLElement).innerText; const scope = (document.querySelector('[data-testid="settings-sub-price"]') as HTMLElement).parentElement?.parentElement as HTMLElement | null; return { price, text: (scope?.innerText ?? sec?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 400) }; });
        say(`REAL ${w} ${theme}: header badge PRO visible ${badge} ("${badgeText}"); price line "${card.price}"; the card reads: ${card.text}`);
        expect(badge, 'the header badge says PRO').toBe(true); expect(card.price, 'the plan price').toMatch(/\$19 a month/); expect(card.text, 'Pro plan').toMatch(/Pro plan/i); expect(card.text, 'Active').toMatch(/Active/i);
        const btns = await page.evaluate(() => Array.from(document.querySelectorAll('.st-plain-btn')).map((e) => { const el = e as HTMLElement; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { text: (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40), bg: cs.backgroundColor, border: cs.borderTopColor, borderW: cs.borderTopWidth, color: cs.color, h: Math.round(r.height), radius: cs.borderTopLeftRadius, fs: cs.fontSize, tag: el.tagName, back: (() => { /* the first ground that is not transparent behind the button */ for (let n: HTMLElement | null = el.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return getComputedStyle(document.body).backgroundColor; })() }; }));
        say(`BUTTONS ${w} ${theme}: ${btns.length} plain buttons: ${JSON.stringify(btns.map((b) => `${b.text} | ${b.tag} h${b.h} r${b.radius} fs${b.fs} bg ${b.bg} border ${b.borderW} ${b.border} text ${b.color}`))}`);
        const names = btns.map((b) => b.text.toLowerCase()); for (const want of ['download my data', 'sign out', 'sign out of all devices', 'switch to yearly', 'cancel subscription']) if (!names.some((n) => n.startsWith(want))) bad.push(`${w} ${theme}: no plain button "${want}"`);
        for (const b of btns) { if (!/rgba\(0, 0, 0, 0\)|transparent/.test(b.bg)) bad.push(`${w} ${theme}: "${b.text}" has a ground ${b.bg}`); if (loud(b.color) || loud(b.border)) bad.push(`${w} ${theme}: "${b.text}" is yellow or red (text ${b.color}, border ${b.border})`); if (b.borderW !== '1px') bad.push(`${w} ${theme}: "${b.text}" border ${b.borderW}`); }
        /* CONTRAST: the outline of each plain button must be SEEN against the card behind it: at least 3:1 (WCAG 1.4.11), not only the right hue */
        const lum = (c: string) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); const [r, g, b] = p.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratios: string[] = []; for (const b of btns) { const l1 = lum(b.border), l2 = lum(b.back); if (l1 === null || l2 === null) { bad.push(`${w} ${theme}: could not read the colours of "${b.text}" (border ${b.border}, behind ${b.back})`); continue; } const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); ratios.push(`${b.text}: ${ratio.toFixed(2)}`); if (ratio < 3) bad.push(`${w} ${theme}: the outline of "${b.text}" cannot be seen: border ${b.border} on ${b.back} is ${ratio.toFixed(2)}:1, needs 3:1`); }
        say(`CONTRAST ${w} ${theme}: outline against the card behind: ${ratios.join('; ')}`);
        const sizes = new Set(btns.filter((b) => b.tag === 'BUTTON').map((b) => `${b.h}|${b.radius}|${b.fs}`)); if (sizes.size > 1) say(`BUTTONS ${w} ${theme}: sizes differ: ${JSON.stringify([...sizes])}`);
        const classes = await page.evaluate(() => { const cls = (t: string) => { const e = Array.from(document.querySelectorAll('button, a')).find((x) => (x as HTMLElement).innerText?.trim().toLowerCase().startsWith(t)) as HTMLElement | undefined; return e ? e.className : '(not found)'; }; return { download: cls('download my data'), signOut: (document.querySelector('[data-testid="sign-out"]') as HTMLElement | null)?.className ?? '(none)', signOutAll: (document.querySelector('[data-testid="sign-out-all"]') as HTMLElement | null)?.className ?? '(none)', yearly: cls('switch to yearly'), cancel: cls('cancel subscription') }; });
        say(`BUTTONS ${w} ${theme}: classes ${JSON.stringify(classes)}`); for (const [k, c] of Object.entries(classes)) if (!/st-plain-btn/.test(c) || /st-save-btn|st-signout-btn/.test(c)) bad.push(`${w} ${theme}: ${k} has class "${c}"`);
        if (shot) { await page.evaluate(() => { for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const p = getComputedStyle(e).position; if (p === 'fixed' && e.getBoundingClientRect().top > window.innerHeight / 2) e.style.visibility = 'hidden'; } }); await page.locator('[data-testid="settings-sub-price"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(400); const first = await page.locator('[data-testid="sign-out"]').first(); await first.scrollIntoViewIfNeeded().catch(() => undefined); await page.evaluate(() => { window.scrollTo(0, 0); for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const p = getComputedStyle(e).position; if ((p === 'fixed' || p === 'sticky') && e.getBoundingClientRect().top > 80) e.style.visibility = 'hidden'; } }); await page.waitForTimeout(300); const s = await page.screenshot({ fullPage: true }); await test.info().attach(`settings-${w}-${theme}`, { body: s, contentType: 'image/png' }); }
        if (w === 390 && theme === 'dark') {
          /* the confirm steps: opened and closed, nothing confirmed */
          await page.locator('[data-testid="sign-out-all"]').click(); await page.waitForTimeout(500); const row = await page.evaluate(() => { const g = document.querySelector('[data-testid="sign-out-all-confirm"]') as HTMLElement | null; if (!g) return null; return Array.from(g.querySelectorAll('button')).map((b) => { const r = b.getBoundingClientRect(); return { text: b.innerText.trim().slice(0, 30), h: Math.round(r.height), top: Math.round(r.top) }; }); });
          say(`BUTTONS sign-out-all confirm row: ${JSON.stringify(row)}`); if (!row || row.length !== 2) bad.push('sign-out-all confirm row is not two buttons'); else { if (row.some((b) => b.h !== 44)) bad.push(`confirm row heights ${row.map((b) => b.h)}`); if (row[0].top !== row[1].top) bad.push(`confirm row tops ${row.map((b) => b.top)}`); }
          const cs = await page.screenshot({ fullPage: false }); await test.info().attach('settings-confirm-signout-all-390', { body: cs, contentType: 'image/png' });
          await page.locator('[data-testid="sign-out-all-confirm"] button').first().click(); await page.waitForTimeout(400); if (await page.locator('[data-testid="sign-out-all-confirm"]').count()) bad.push('the sign-out-all confirm step did not close');
          await page.getByRole('button', { name: /^cancel subscription/i }).first().click(); await page.waitForTimeout(600); const askText = ((await page.locator('body').innerText()) || '').replace(/\s+/g, ' '); const keep = page.getByRole('button', { name: /keep|no, |go back|^cancel$|not now/i }).first();
          say(`BUTTONS cancel step opened: the page now reads "${(askText.match(/Cancel your subscription[^.]*\./i)?.[0] ?? askText.match(/Are you sure[^.]*\./i)?.[0] ?? '(see picture)')}"; a way back is there: ${await keep.count() > 0}`);
          const cps = await page.screenshot({ fullPage: false }); await test.info().attach('settings-confirm-cancel-390', { body: cps, contentType: 'image/png' }); if (await keep.count()) { await keep.click(); await page.waitForTimeout(400); } else bad.push('the cancel step has no way back');
        }
        if (w === 390 || w === 1280) {
          await page.getByRole('button', { name: /^switch to yearly/i }).first().click(); await page.waitForTimeout(2_500); const dlg = (await page.getByText(/You pay \$\d+ now\./).first().innerText({ timeout: 10_000 }).catch(() => '')).replace(/\s+/g, ' ');
          const pays = dlg.match(/You pay \$\d+ now\./)?.[0] ?? '(no "You pay" sentence)'; say(`BUTTONS ${w} ${theme}: Switch to yearly opens: "${pays}"`); if (!/You pay \$190 now/.test(dlg)) bad.push(`${w} ${theme}: the yearly dialog does not say $190 now: "${pays}"`);
          const ds = await page.screenshot({ fullPage: false }); await test.info().attach(`settings-yearly-dialog-${w}-${theme}`, { body: ds, contentType: 'image/png' }); await page.keyboard.press('Escape'); await page.waitForTimeout(500); const still = await page.locator('[role="dialog"]').count(); if (still) { const close = page.getByRole('button', { name: /close|cancel|back|×/i }).first(); if (await close.count()) await close.click().catch(() => undefined); }
        }
      } finally { await ctx.close().catch(() => {}); }
    }
    /* an account on an OLD plan reads the old plan's own price */
    const pay2 = await send(event({ id: `msg_p2_${stamp}`, payId: ids.pay2, email: own.email, memId: ids.mem2, plan: PLAN_OLD_MONTHLY, total: 49 }), `msg_p2_${stamp}`); const sub2 = await subOf();
    say(`an old-plan payment: answered ${pay2.status}; B now: plan ${sub2.plan}`);
    { const ctx = await signedInContext(browser, own, { viewport: { width: 390, height: 844 }, theme: 'dark' }); await ctx.addInitScript(INIT, 'dark'); const page = await ctx.newPage(); await installPaidAiFence(page);
      try { await gotoSignedIn(page, '/settings'); await page.waitForSelector('[data-testid="settings-sub-price"]', { timeout: 40_000 }); const price = await page.locator('[data-testid="settings-sub-price"]').innerText(); say(`REAL old plan: the price line reads "${price}"`); if (!/\$49 a month/.test(price)) bad.push(`old plan price line "${price}"`);
        /* Sign out really signs out */
        await page.locator('[data-testid="sign-out"]').click(); await page.waitForURL(/\/login/, { timeout: 30_000 }).catch(() => undefined); say(`Sign out: the page is now at ${new URL(page.url()).pathname}`); if (!/\/login/.test(page.url())) bad.push(`Sign out did not reach /login (${new URL(page.url()).pathname})`);
      } finally { await ctx.close().catch(() => {}); } }
  } finally {
    psql(`delete from ${P}whop_webhook_events where resource_id in ('${ids.pay}','${ids.pay2}','${ids.mem}','${ids.mem2}')`); say('the own account is dropped'); await dropOwnAccount(own);
  }
  say(`REAL: ${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'settings findings').toEqual([]);
});
void ({} as Page);
