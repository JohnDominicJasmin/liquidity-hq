import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

/* NAVIGATION CASES V1 to V12 (the owner's navigation test; plan: PM's navigation-plan-2026-12-25.md). The rule for every page: what a person picked, typed or opened stays until they change it; Back undoes one step, and only that step;
 * closing a window changes nothing behind it. Each case prints `[NAV] <case> <width>: PASS|FAIL <what happened>` and probes (`[NAV-PROBE]`) list what a page offers so a selector can be fixed from the log. Runner build, signed in as Pro (A) or Free (B),
 * paid-AI fence installed, nothing is written to the server except what a case names. Expectations are the plan's "Should" lines, NOT the page's output. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.describe.configure({ retries: 0, timeout: 240_000 });

const WIDTHS: Array<[number, number]> = [[390, 844], [1280, 900]];
const say = (c: string, w: number, ok: boolean, what: string) => console.log(`[NAV] ${c} ${w}: ${ok ? 'PASS' : 'FAIL'} ${what}`);
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

async function open(browser: Browser, who: 'out' | 'a' | 'b', w: number, h: number): Promise<{ ctx: Awaited<ReturnType<Browser['newContext']>>; page: Page }> {
  const touch = w < 700;
  const ctx = who === 'out'
    ? await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch })
    : await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark', context: touch ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
async function go(page: Page, who: 'out' | 'a' | 'b', path: string) {
  if (who === 'out') await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await gotoSignedIn(page, path);
  await page.waitForTimeout(2500);
}
/** the first internal link on the page body that is not `not` (a real click: client-side navigation) */
async function internalLink(page: Page, not: RegExp) {
  const links = page.locator('main a[href^="/"], a[href^="/"]');
  const n = await links.count();
  for (let i = 0; i < n; i++) {
    const a = links.nth(i); const href = (await a.getAttribute('href').catch(() => null)) ?? '';
    if (!href || href === '#' || not.test(href) || /^\/(api|logout|login)/.test(href)) continue;
    if (await a.isVisible().catch(() => false)) return { a, href };
  }
  return null;
}
/** what the page holds that a person picked or typed: every visible input/textarea/select value, every pressed/selected/expanded/checked state, a 'on|active|selected' class, keyed by tag, label and its order among the same label. Scroll is read separately. */
/** position in the Back stack: the Navigation API's current entry index (Chromium); history.length is the fallback and is only exact when nothing is taken back */
const stackPos = (page: Page) => page.evaluate(() => { const n = (window as unknown as { navigation?: { currentEntry?: { index: number } } }).navigation; return n?.currentEntry ? n.currentEntry.index : history.length; });
async function snap(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const lab = (e: Element) => ((e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('data-testid') || (e as HTMLElement).innerText || e.getAttribute('name') || '').trim().replace(/\s+/g, ' ')).slice(0, 30);
    const out: Record<string, string> = {}; const seen: Record<string, number> = {};
    for (const e of document.querySelectorAll('main input, main textarea, main select, main button, main [role=tab], main [role=switch], main details')) {
      if (!vis(e) && e.tagName !== 'DETAILS') continue;
      const tag = e.tagName.toLowerCase(); const type = (e as HTMLInputElement).type;
      if (/password/.test(type)) continue;                       // a password is never read
      const k0 = tag + ':' + lab(e); const n = (seen[k0] = (seen[k0] ?? 0) + 1); const k = k0 + '#' + n;
      const cls = (e as HTMLElement).className && typeof (e as HTMLElement).className === 'string' ? ((e as HTMLElement).className.match(/\b(on|active|selected|open|is-active|pressed)\b/g) ?? []).join('+') : '';
      const v = [(e as HTMLInputElement).value ?? '', e.getAttribute('aria-pressed') ?? '', e.getAttribute('aria-selected') ?? '', e.getAttribute('aria-expanded') ?? '', e.getAttribute('aria-checked') ?? '', (e as HTMLInputElement).checked ? 'checked' : '', (e as HTMLDetailsElement).open ? 'open' : '', cls].join('|');
      if (tag === 'button' && !/[a-z0-9]/i.test(v.replace(/\|/g, '')) ) continue;
      if (tag === 'button' && v.replace(/\|/g, '') === '') continue;
      out[k] = v;
    }
    return out;
  });
}
const diffSnap = (a: Record<string, string>, b: Record<string, string>) => { const d: string[] = []; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if ((a[k] ?? '(gone)') !== (b[k] ?? '(gone)')) d.push(`${k}: "${a[k] ?? '(gone)'}" -> "${b[k] ?? '(gone)'}"`); return d; };
/** open the page's nav (drawer at phone width, 'Scanners'/'Tools' menus on desktop) until a link to `href` is visible, then click it */
async function clickNav(page: Page, href: string) {
  /* phone: the menu drawer (a dialog) is opened first and its tile is clicked; desktop: the top bar item, or the Scanners / Tools menu that holds it. A link that merely exists in the page (a drawer kept off screen) is never used. */
  const phone = (page.viewportSize()?.width ?? 1280) < 700; let link;
  if (phone) {
    await page.getByRole('button', { name: /open navigation menu/i }).first().click(); await page.waitForTimeout(700);
    link = page.locator(`[role="dialog"] a[href="${href}"]`).first();
  } else {
    link = page.locator(`nav.tnav-items a[href="${href}"]`).first();
    if (!(await link.isVisible().catch(() => false))) for (const m of [/^Scanners/i, /^Tools/i, /^More/i]) { const b = page.getByRole('button', { name: m }).first(); if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(400); if (await link.isVisible().catch(() => false)) break; } }
  }
  await expect(link, `no visible nav link to ${href}`).toBeVisible({ timeout: 10_000 });
  await link.click(); await page.waitForTimeout(2500);
}
/** the generic V case: make a pick, leave by a nav link, press Back, compare what the page holds */
async function pickLeaveBack(page: Page, w: number, id: string, pick: () => Promise<void>, leaveTo = '/dashboard') {
  await pick(); await page.waitForTimeout(600);
  const before = await snap(page); const y0 = await page.evaluate(() => Math.round(scrollY));
  const url0 = new URL(page.url()).pathname + new URL(page.url()).search;
  await clickNav(page, leaveTo); const left = new URL(page.url()).pathname;
  await page.goBack(); await page.waitForTimeout(3000);
  const after = await snap(page); const d = diffSnap(before, after); const y1 = await page.evaluate(() => Math.round(scrollY));
  const back = new URL(page.url()).pathname + new URL(page.url()).search;
  const ok = d.length === 0 && back.split('?')[0] === url0.split('?')[0];
  say(id, w, ok, `left to ${left}, Back at ${back} (was ${url0}); scrollY ${y0} -> ${y1}; changed: ${d.slice(0, 8).join(' ; ') || 'nothing'}`);
  expect(d, `${id}: after leaving and Back the page holds different picks: ${d.slice(0, 8).join(' ; ')}`).toEqual([]);
  expect(back.split('?')[0], `${id}: Back did not return to the page (${back})`).toBe(url0.split('?')[0]);
}
async function revealPlans(page: Page) {
  const cta = page.locator('[data-testid="checkout-cta-monthly"]').first();
  if (await cta.isVisible().catch(() => false)) return;
  const reveal = page.getByRole('button', { name: /^upgrade to pro$/i }).first();
  if (await reveal.isVisible().catch(() => false)) { await reveal.click(); await page.waitForTimeout(800); }
}
async function probe(page: Page, name: string) {
  const items = await page.evaluate(() => {
    const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const lab = (e: Element) => ((e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('placeholder') || e.getAttribute('data-testid') || '').trim().replace(/\s+/g, ' ')).slice(0, 36);
    return [...document.querySelectorAll('button, [role=tab], input, textarea, select, a[href]')].filter(vis).slice(0, 60).map((e) => `${e.tagName.toLowerCase()}${(e as HTMLAnchorElement).getAttribute('href') ? '[' + (e as HTMLAnchorElement).getAttribute('href') + ']' : ''}:${lab(e)}`);
  });
  console.log(`[NAV-PROBE] ${name}: ${items.join(' | ')}`);
}

for (const [w, h] of WIDTHS) {
  /* V1 Help: a typed problem report survives a link and Back (signed out too); after a SENT report the fields are empty (not sent here: nothing is written). */
  test(`V1 ${w}: /help report text and email are still there after a link and Back (signed out)`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, h);
    try {
      await go(page, 'out', '/help'); await probe(page, `help ${w}`);
      const box = page.locator('[data-testid="report-problem"] textarea').first(); const mail = page.locator('[data-testid="report-problem"] input[type="email"]').first();
      await expect(box, 'the report box is not on /help').toBeVisible({ timeout: 30_000 });
      await box.fill('The chart is blank on ETH'); await mail.fill('qa@example.test');
      const link = await internalLink(page, /^\/help/); expect(link, 'no internal link on /help to click').not.toBeNull();
      await link!.a.click(); await page.waitForTimeout(2500);
      const left = new URL(page.url()).pathname;
      await page.goBack(); await page.waitForTimeout(2500);
      const back = new URL(page.url()).pathname;
      const t = await box.inputValue().catch(() => '(no box)'); const m = await mail.inputValue().catch(() => '(no box)');
      const ok = back === '/help' && t === 'The chart is blank on ETH' && m === 'qa@example.test';
      say('V1', w, ok, `went to ${left}, Back landed on ${back}; report="${t}" email="${m}"`);
      expect(ok, `V1 failed: Back landed on ${back}, report "${t}", email "${m}"`).toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });

  /* V4 Arena: tapping Arena in the menu while on Arena changes nothing and adds no Back step; ETH 1h opens after Markets and Back. */
  test(`V4 ${w}: Arena on ETH 1h, tap Arena in the menu, open Markets, Back: ETH 1h opens, no extra Back step`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'a', w, h);
    try {
      await go(page, 'a', '/arena?coin=eth&tf=1h'); await page.waitForTimeout(4000);
      await expect(page.locator('[data-arena-part="chart-controls"]').first()).toBeVisible({ timeout: 60_000 });
      const before = await stackPos(page);
      await clickNav(page, '/arena');
      await page.waitForTimeout(1500);
      const afterTap = await stackPos(page);
      const urlAfterTap = new URL(page.url());
      const stepAdded = afterTap - before;
      await clickNav(page, '/markets');
      await page.goBack(); await page.waitForTimeout(4000);
      const u = new URL(page.url()); const coin = u.searchParams.get('coin'), tf = u.searchParams.get('tf');
      const ok = u.pathname.startsWith('/arena') && coin === 'eth' && tf === '1h' && stepAdded === 0;
      say('V4', w, ok, `tap added ${stepAdded} history step(s); after Markets and Back: ${u.pathname}${u.search}`);
      expect(stepAdded, 'tapping Arena while on Arena added a Back step').toBe(0);
      expect(`${coin}/${tf}`, `after Markets and Back the Arena opened on ${coin}/${tf}, not eth/1h (${urlAfterTap.search})`).toBe('eth/1h');
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [w, h] of WIDTHS) {
  test(`V8 ${w}: /news picked tab survives a link and Back`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, h);
    try { await go(page, 'out', '/news'); await pickLeaveBack(page, w, 'V8', async () => { await page.getByRole('button', { name: /^Crypto$/ }).first().click(); }); } finally { await ctx.close().catch(() => {}); }
  });
  test(`V9 ${w}: /liq picked coin and range survive a link and Back`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, h);
    try {
      await go(page, 'out', '/liq');
      await pickLeaveBack(page, w, 'V9', async () => {
        const sel = page.locator('select').first(); const opts = await sel.locator('option').allTextContents(); const pick = opts.find((o) => /sol/i.test(o)); if (pick) await sel.selectOption({ label: pick });
        const rng = page.getByRole('button', { name: /±25%|7 ?d|7 days/i }).first(); if (await rng.isVisible().catch(() => false)) await rng.click();
      });
    } finally { await ctx.close().catch(() => {}); }
  });
  test(`V10 ${w}: /learn search, /playbook search+category, /correlation range survive a link and Back`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, h);
    try {
      await go(page, 'out', '/learn'); await pickLeaveBack(page, w, 'V10-learn', async () => { await page.locator('input[aria-label*="glossary" i], input[placeholder*="glossary" i]').first().fill('funding'); });
      await go(page, 'out', '/playbook'); await pickLeaveBack(page, w, 'V10-playbook', async () => { await page.locator('input[placeholder*="plays" i], input[aria-label*="plays" i]').first().fill('trap'); await page.getByRole('button', { name: /^Hunt$/ }).first().click(); });
      await go(page, 'out', '/correlation'); await pickLeaveBack(page, w, 'V10-correlation', async () => { await page.getByRole('button', { name: /^7d$/ }).first().click(); });
    } finally { await ctx.close().catch(() => {}); }
  });
  test(`V11 ${w}: /login password form with an email typed, then 'Forgot password', Back: the email and the form are there (never the password)`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, h);
    try {
      await go(page, 'out', '/login');
      await page.getByRole('button', { name: /use password instead/i }).first().click(); await page.waitForTimeout(600);
      await page.getByPlaceholder(/your@email\.com/i).first().fill('qa@example.test');
      await probe(page, `login password form ${w}`);
      const before = await snap(page);
      const fg = page.getByRole('button', { name: /forgot/i }).first(); const fgLink = page.getByRole('link', { name: /forgot/i }).first();
      if (await fg.isVisible().catch(() => false)) await fg.click(); else if (await fgLink.isVisible().catch(() => false)) await fgLink.click(); else throw new Error('no Forgot password control on the password form');
      await page.waitForTimeout(1500); const left = new URL(page.url()).pathname + new URL(page.url()).search;
      await page.goBack(); await page.waitForTimeout(2500);
      const email = await page.getByPlaceholder(/your@email\.com/i).first().inputValue().catch(() => '(no email box)');
      const pwForm = await page.locator('input[type="password"]').count();
      const ok = email === 'qa@example.test' && pwForm > 0;
      say('V11', w, ok, `forgot led to ${left}; after Back the email box holds "${email}" and the password form shows ${pwForm} password box(es); before: ${Object.keys(before).length} controls`);
      expect(email, `V11: the email was lost (Back at ${page.url()})`).toBe('qa@example.test'); expect(pwForm, 'V11: the password form is not shown after Back').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });
  test(`V12 ${w}: /faq and /help an opened answer stays open after a link and Back`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, h);
    try {
      for (const path of ['/faq', '/help']) {
        await go(page, 'out', path);
        await pickLeaveBack(page, w, `V12${path}`, async () => { const q = page.locator('main button[aria-expanded]').first(); await q.click(); });
      }
    } finally { await ctx.close().catch(() => {}); }
  });
  test(`V3 ${w}: /alerts Edit on a saved alert with a changed price, open Markets, Back: the edit form is open with the typed price`, async ({ browser }) => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON);
    const { ctx, page } = await open(browser, 'a', w, h);
    try {
      await go(page, 'a', '/alerts');
      const edit = page.getByRole('button', { name: /^edit$/i }).first(); await expect(edit, 'no Edit button on /alerts for the Pro fixture').toBeVisible({ timeout: 30_000 });
      await edit.click(); await page.waitForTimeout(800); await probe(page, `alerts after Edit ${w}`);
      const price = page.locator('main input[inputmode="decimal"], main input[type="number"], main input[type="text"]').filter({ has: page.locator(':scope') }).last();
      let typed = '';
      await pickLeaveBack(page, w, 'V3', async () => { const inputs = page.locator('main input:visible'); const n = await inputs.count(); const tgt = inputs.nth(Math.max(0, n - 1)); await tgt.fill('12345.67'); typed = await tgt.inputValue(); }, '/markets');
      const vals = await page.locator('main input:visible').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
      expect(vals.includes('12345.67'), `V3: the typed price is gone after Back (inputs hold ${JSON.stringify(vals)})`).toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
}


/* PM's asserts on #3592 (P1, P3, P5): run on the batch 12 head. */
test('P1 390: Arena on ETH 1h, open the menu, tap Arena inside it: the address and the Back stack do not change', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', 390, 844);
  try {
    await go(page, 'a', '/arena?coin=eth&tf=1h'); await page.waitForTimeout(4000);
    const h0 = await stackPos(page); const u0 = page.url();
    await page.getByRole('button', { name: /open navigation menu/i }).first().click(); await page.waitForTimeout(600);
    const link = page.locator('[role="dialog"] a[href="/arena"]').first(); await expect(link, 'no visible Arena link in the menu').toBeVisible({ timeout: 10_000 });
    await link.click(); await page.waitForTimeout(2000);
    await page.waitForTimeout(1500); const q = new URL(page.url()); const h1 = await stackPos(page);
    const ok = q.searchParams.get('coin') === 'eth' && q.searchParams.get('tf') === '1h' && h1 === h0;
    say('P1', 390, ok, `before ${u0} (${h0}), after ${page.url()} (${h1})`);
    expect(`${q.searchParams.get('coin')}/${q.searchParams.get('tf')}`, 'tapping Arena in the menu lost the coin and timeframe').toBe('eth/1h'); expect(h1, 'tapping Arena in the menu added a Back step').toBe(h0);
  } finally { await ctx.close().catch(() => {}); }
});

test('P3 1280: Ask AI open, a click on Markets in the top bar: the chat stays open and the page goes to Markets by a normal step', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', 1280, 900);
  try {
    await go(page, 'a', '/dashboard'); await page.waitForTimeout(3000);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('grok-chat', { detail: {} }))); await page.waitForTimeout(1200);
    const panel = page.locator('[data-testid="grok-panel"]'); await expect(panel.first(), 'the chat did not open').toBeVisible({ timeout: 10_000 });
    const h0 = await stackPos(page);
    const link = page.locator('a[href="/markets"]:visible').first();
    if (!(await link.isVisible().catch(() => false))) { for (const m of [/^Scanners/i, /^Tools/i]) { const b = page.getByRole('button', { name: m }).first(); if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(400); } } }
    await expect(page.locator('a[href="/markets"]:visible').first(), 'no Markets link in the top bar').toBeVisible({ timeout: 10_000 });
    await page.locator('a[href="/markets"]:visible').first().click(); await page.waitForTimeout(3000);
    const stillOpen = await panel.first().isVisible().catch(() => false); const path = new URL(page.url()).pathname; const h1 = await stackPos(page);
    await page.goBack(); await page.waitForTimeout(2500); const back = new URL(page.url()).pathname;
    const ok = stillOpen && path === '/markets' && h1 === h0 + 1 && back === '/dashboard';
    say('P3', 1280, ok, `after the click: ${path}, chat open ${stillOpen}, history ${h0} -> ${h1}; Back: ${back}`);
    expect(stillOpen, 'a link outside the chat closed the chat').toBe(true); expect(path).toBe('/markets'); expect(h1, 'the click replaced the page\'s entry instead of adding one').toBe(h0 + 1); expect(back, 'Back did not return to the page the chat was opened on').toBe('/dashboard');
  } finally { await ctx.close().catch(() => {}); }
});

const MAINT = { maintenanceMode: true, announcementBanner: null, featureFlags: { grok: true, telegram: true } };
test('P5a 390: a fresh load during maintenance: the maintenance screen shows and the app sends no data requests after the config answer', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'out', 390, 844);
  try {
    let after = false; const late: string[] = [];
    await page.route('**/api/config', async (r) => { await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MAINT) }); });
    page.on('response', (rs) => { if (/\/api\/config(\?|$)/.test(rs.url())) setTimeout(() => { after = true; }, 600); });   // the answer has reached the page; a moment for it to be read
    page.on('request', (rq) => { const u = rq.url(); if (after && /\/api\/(?!config)/.test(u)) late.push(u.replace(/^https?:\/\/[^/]+/, '').slice(0, 70)); });
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8000);
    const shown = await page.getByText(/down for maintenance/i).first().isVisible().catch(() => false);
    const txt = ((await page.locator('body').innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 120);
    say('P5a', 390, shown && late.length === 0, `maintenance visible ${shown}; ${late.length} data request(s) after the config answer: ${late.slice(0, 6).join(' ')} ; text "${txt}"`);
    expect(shown, 'the maintenance screen is not shown').toBe(true); expect(late, 'the app kept sending data requests after the config said maintenance').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
test('P5b 1280: a window open when maintenance is switched on is covered and cannot be used', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', 1280, 900);
  try {
    let maint = false;
    await page.route('**/api/config', async (r) => { await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(maint ? MAINT : { ...MAINT, maintenanceMode: false }) }); });
    await go(page, 'a', '/dashboard'); await page.waitForTimeout(3000);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('grok-chat', { detail: {} }))); await page.waitForTimeout(1200);
    const panel = page.locator('[data-testid="grok-panel"]').first(); await expect(panel, 'the chat did not open').toBeVisible({ timeout: 10_000 });
    maint = true; await page.waitForTimeout(66_000);            // the config is read every 60 seconds
    const overlay = await page.locator('#lhq-maintenance-overlay').first().isVisible().catch(() => false);
    const inert = await page.evaluate(() => [...document.body.children].filter((e) => e.id !== 'lhq-maintenance-overlay' && !(e as HTMLElement).hasAttribute('inert')).map((e) => e.tagName + '#' + e.id + '.' + String((e as HTMLElement).className).slice(0, 30)));
    const top = await page.evaluate(() => { const el = document.elementFromPoint(640, 450); return el ? (el.closest('#lhq-maintenance-overlay') ? 'overlay' : el.tagName + '.' + String((el as HTMLElement).className).slice(0, 30)) : 'none'; });
    say('P5b', 1280, overlay && inert.length === 0 && top === 'overlay', `overlay ${overlay}; body children not inert: ${inert.join(' ; ') || 'none'}; element at the centre: ${top}`);
    expect(overlay, 'the maintenance screen is not shown').toBe(true); expect(inert, 'body children that are still usable under the maintenance screen').toEqual([]); expect(top, 'the chat window is on top of the maintenance screen').toBe('overlay');
  } finally { await ctx.close().catch(() => {}); }
});


test('V2 390: Free on /upgrade from the Dashboard, pick a plan and open the checkout, Back: only the checkout closes and the plan stays picked; a second Back goes to the Dashboard', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'b', 390, 844);
  try {
    await go(page, 'b', '/dashboard'); await page.waitForTimeout(2000);
    await page.goto('/upgrade', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(3000);
    /* reached from the Dashboard by a client-side step: go there first, then to /upgrade through the menu */
    await page.goBack(); await page.waitForTimeout(1500); await clickNav(page, '/upgrade').catch(async () => { await page.goto('/upgrade', { waitUntil: 'domcontentloaded' }); }); await page.waitForTimeout(3000);
    await revealPlans(page); const cta = page.locator('[data-testid="checkout-cta-monthly"]').first(); await expect(cta, 'no monthly plan button on /upgrade for the Free fixture').toBeVisible({ timeout: 30_000 });
    await cta.click(); await page.waitForTimeout(1200);
    const panel = page.locator('[data-testid="checkout-method-panel"]'); await expect(panel.first(), 'the checkout did not open').toBeVisible({ timeout: 10_000 });
    const pos0 = await stackPos(page);
    await page.goBack(); await page.waitForTimeout(1500);
    const closed = !(await panel.first().isVisible().catch(() => false)); const onUpgrade = new URL(page.url()).pathname === '/upgrade';
    const picked = await page.evaluate(() => sessionStorage.getItem('lhq_upgrade_picked_plan'));
    await page.goBack(); await page.waitForTimeout(2500); const second = new URL(page.url()).pathname;
    const ok = closed && onUpgrade && picked === 'monthly' && second === '/dashboard';
    say('V2', 390, ok, `after the first Back: checkout closed ${closed}, on /upgrade ${onUpgrade}, kept pick "${picked}" (stack ${pos0}); after the second Back: ${second}`);
    expect(closed, 'Back did not close the checkout').toBe(true); expect(onUpgrade, 'Back left /upgrade with the checkout open').toBe(true); expect(picked, 'the picked plan was lost').toBe('monthly'); expect(second, 'a second Back did not go to the page before /upgrade').toBe('/dashboard');
  } finally { await ctx.close().catch(() => {}); }
});
test('N1 390: the Whop button really sends the browser to the hosted checkout (the navigation is not cancelled by the window closing behind it)', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'b', 390, 844);
  try {
    let arrived = false; await page.route('https://whop.example.com/**', async (r) => { arrived = true; await r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>hosted checkout (stub)</title><p>arrived</p>' }); });
    await go(page, 'b', '/upgrade'); await page.waitForTimeout(2500);
    await revealPlans(page); const cta = page.locator('[data-testid="checkout-cta-monthly"]').first(); await expect(cta, 'no monthly plan button').toBeVisible({ timeout: 30_000 }); await cta.click(); await page.waitForTimeout(1200);
    const pay = page.locator('[data-testid="checkout-method-whop"]').first(); await expect(pay, 'no Whop button in the checkout (is the monthly link set on this build?)').toBeVisible({ timeout: 10_000 });
    await pay.click(); await page.waitForTimeout(6000);
    const url = page.url(); const body = ((await page.locator('body').innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 60);
    say('N1', 390, arrived && /whop\.example\.com/.test(url), `request seen ${arrived}; page at ${url}; text "${body}"`);
    expect(arrived, 'the click on the hosted Whop link never reached the network').toBe(true); expect(url, 'the page did not arrive at the hosted checkout').toMatch(/whop\.example\.com/);
  } finally { await ctx.close().catch(() => {}); }
});


/* PM's control for P5a: the site must not depend on the config answer. With /api/config failing (500) or never answering, market data still loads on the Dashboard and on the Arena. */
for (const mode of ['500', 'abort'] as const) test(`P5c ${mode} 1280: /api/config ${mode === '500' ? 'answers 500' : 'never answers'}: prices still load on the Dashboard and the Arena`, async ({ browser }) => {
  const { ctx, page } = await open(browser, 'out', 1280, 900);
  try {
    let market = 0; page.on('response', (rs) => { if (/\/api\/(market|proxy)\//.test(rs.url()) && rs.status() === 200) market++; });
    await page.route('**/api/config', (r) => (mode === '500' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"down"}' }) : r.abort()));
    const seen: string[] = [];
    for (const path of ['/dashboard', '/arena?coin=btc&tf=1h']) {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(12_000);
      const txt = ((await page.locator('body').innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
      const price = /\b\d{2,3},\d{3}(\.\d+)?\b/.test(txt); const maint = /down for maintenance/i.test(txt);
      seen.push(`${path}: price shown ${price}, maintenance screen ${maint}`);
      expect(maint, `${path}: the maintenance screen came up although the config did not say maintenance`).toBe(false);
      expect(price, `${path}: no price on screen with the config ${mode}`).toBe(true);
    }
    say('P5c', 1280, market >= 3, `config ${mode}: ${seen.join(' ; ')}; ${market} market answers`);
    expect(market, 'the market data did not load while the config was failing').toBeGreaterThanOrEqual(3);
  } finally { await ctx.close().catch(() => {}); }
});


/* V5, V6, V7 (navigation plan; PM 25 Dec: browser cells owed): the Arena's desktop tab and coin picker, and every window closed by Back. */
const tabState = (loc: ReturnType<Page['locator']>) => loc.evaluate((e) => e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true' || /(^|\s)(on|active|selected)(\s|$)/.test(String((e as HTMLElement).className)));
test('V5 1280: Arena desktop tab History picked, open News, Back: History is still the tab', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', 1280, 900);
  try {
    await go(page, 'a', '/arena?coin=btc&tf=1h'); await page.waitForTimeout(6000);
    const hist = page.getByRole('tab', { name: /^history$/i }).first().or(page.locator('button').filter({ hasText: /^History$/ }).first());
    await expect(hist.first(), 'no History tab under the chart').toBeVisible({ timeout: 20_000 });
    await hist.first().click(); await page.waitForTimeout(800); const before = await tabState(hist.first());
    await clickNav(page, '/news'); await page.waitForTimeout(1500);
    await page.goBack(); await page.waitForTimeout(5000);
    const after = await tabState(hist.first().or(page.locator('button').filter({ hasText: /^History$/ }).first()));
    say('V5', 1280, before && after, `History selected before leaving: ${before}; after Back: ${after}; url ${page.url()}`);
    expect(before, 'CONTROL: the History tab did not take the pick').toBe(true); expect(after, 'Back showed another tab than the one picked (V5)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
for (const [w, h] of WIDTHS) test(`V6 ${w}: Arena coin picker open, Back: only the picker closes, the Arena stays`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', w, h);
  try {
    await go(page, 'a', '/arena?coin=btc&tf=1h'); await page.waitForTimeout(6000);
    const trigger = page.locator('button').filter({ hasText: /^BTC\b.*▾|BTC ▾/ }).first(); await expect(trigger, 'no coin trigger in the Arena header').toBeVisible({ timeout: 20_000 });
    const u0 = page.url(); const pos0 = await stackPos(page);
    await trigger.click(); await page.waitForTimeout(900);
    const opened = await page.locator('input[placeholder*="earch" i], [role="listbox"]').first().isVisible().catch(() => false);
    await page.goBack(); await page.waitForTimeout(1500);
    const closed = !(await page.locator('input[placeholder*="earch" i], [role="listbox"]').first().isVisible().catch(() => false));
    const same = new URL(page.url()).pathname === '/arena' && (await stackPos(page)) === pos0;
    say('V6', w, opened && closed && same, `picker opened ${opened}; after Back closed ${closed}; on /arena with the same stack ${same} (${u0} -> ${page.url()})`);
    expect(opened, 'CONTROL: the coin picker did not open').toBe(true); expect(closed, 'Back did not close the picker').toBe(true); expect(same, 'Back left the Arena or moved the stack (V6)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
for (const [w, h] of WIDTHS) test(`V7 ${w}: Ask AI open, Back: only the chat closes, the page behind does not change`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', w, h);
  try {
    await go(page, 'a', '/arena?coin=eth&tf=1h'); await page.waitForTimeout(5000);
    const url0 = page.url(); const pos0 = await stackPos(page);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('grok-chat', { detail: {} }))); await page.waitForTimeout(1200);
    const panel = page.locator('[data-testid="grok-panel"]').first(); const opened = await panel.isVisible().catch(() => false);
    await page.goBack(); await page.waitForTimeout(1800);
    const closed = !(await panel.isVisible().catch(() => false)); const same = page.url() === url0 && (await stackPos(page)) === pos0;
    say('V7-chat', w, opened && closed && same, `opened ${opened}; closed by Back ${closed}; page and stack unchanged ${same}`);
    expect(opened, 'CONTROL: the chat did not open').toBe(true); expect(closed, 'Back did not close the chat').toBe(true); expect(same, 'Back changed the page behind the chat (V7)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
test('V7 390: the menu drawer open, Back: only the drawer closes', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'out', 390, 844);
  try {
    await go(page, 'out', '/faq'); const url0 = page.url(); const pos0 = await stackPos(page);
    await page.getByRole('button', { name: /open navigation menu/i }).first().click(); await page.waitForTimeout(900);
    const dlg = page.locator('[role="dialog"]').first(); const opened = await dlg.isVisible().catch(() => false);
    await page.goBack(); await page.waitForTimeout(1500);
    const closed = !(await dlg.isVisible().catch(() => false)); const same = page.url() === url0 && (await stackPos(page)) === pos0;
    say('V7-menu', 390, opened && closed && same, `opened ${opened}; closed by Back ${closed}; page and stack unchanged ${same}`);
    expect(opened, 'CONTROL: the menu did not open').toBe(true); expect(closed, 'Back did not close the menu').toBe(true); expect(same, 'Back changed the page behind the menu (V7)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
test('V7 1280: the upgrade window (a Free account taps a locked coin), Back: only the window closes', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'b', 1280, 900);
  try {
    await go(page, 'b', '/arena?coin=xrp&tf=1h'); await page.waitForTimeout(6000);
    const url0 = page.url(); const pos0 = await stackPos(page);
    const locked = page.locator('[data-testid="upgrade-gate"], [aria-label*="locked" i], .locked, [data-locked="true"]').first();
    await probe(page, 'arena Free xrp');
    const trigger = page.getByRole('button', { name: /upgrade|unlock|go pro/i }).first(); const shown = await trigger.isVisible().catch(() => false);
    if (!shown) { console.log('[NAV] V7-upgrade 1280: SKIPPED no upgrade trigger found on this page (see the probe line)'); test.skip(true, 'no upgrade trigger on the page'); return; }
    await trigger.click(); await page.waitForTimeout(1000);
    const dlg = page.locator('[role="dialog"]').first(); const opened = await dlg.isVisible().catch(() => false); void locked;
    await page.goBack(); await page.waitForTimeout(1500);
    const closed = !(await dlg.isVisible().catch(() => false)); const same = new URL(page.url()).pathname === new URL(url0).pathname && (await stackPos(page)) === pos0;
    say('V7-upgrade', 1280, opened && closed && same, `opened ${opened}; closed by Back ${closed}; page and stack unchanged ${same}`);
    expect(opened, 'CONTROL: the upgrade window did not open').toBe(true); expect(closed).toBe(true); expect(same).toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

/* probes for the pages the other V cases need (selectors learned from the log, then the cases are added) */
for (const [path, who] of [['/upgrade', 'b'], ['/alerts', 'a'], ['/news', 'out'], ['/liq', 'out'], ['/learn', 'out'], ['/playbook', 'out'], ['/correlation', 'out'], ['/login', 'out'], ['/faq', 'out'], ['/settings', 'a']] as const) {
  test(`PROBE ${path} 390: what the page offers`, async ({ browser }) => {
    test.skip(who !== 'out' && !AUTH_READY, AUTH_SKIP_REASON);
    const { ctx, page } = await open(browser, who, 390, 844);
    try { await go(page, who, path); await probe(page, `${path} 390`); } finally { await ctx.close().catch(() => {}); }
  });
}
