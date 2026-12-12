/* Picture page 2 (QA): 13 drafts, 390 wide, dark and light, English. SIDE before = the draft's base build, after = the draft's head build. Pro DEV-project fixture A; every write is answered by the test,
 * paid AI is fenced, the service worker is blocked. Files in qa/.shots: <pr>-<state>-<side>-390-<theme>.png. Prints [Q] lines: the page text and measurements, and 'absent' where a control is missing. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { installPictureData, qaStringsOnPage, scrubIdentity } from './_picture-data';

const SIDE: string = 'after';
const ONLY: string = '3007';
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 600) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };

type World = { labelPatch?: Record<string, string>; telegram?: boolean; notif?: 'denied' | 'none'; locale?: string; onboarding?: boolean; manyAlerts?: number; chatFail?: number; drawings?: boolean; mmr?: number };

async function build(browser: import('@playwright/test').Browser, theme: 'dark' | 'light', w: World) {
  const ctx: BrowserContext = await signedInContext(browser, w.onboarding ? 'b' : 'a', { viewport: { width: 390, height: 844 }, theme });
  await ctx.addInitScript((cfg: World) => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    try { if (navigator.serviceWorker && !cfg.notif) navigator.serviceWorker.register = () => Promise.reject(new Error('qa')); } catch { /* none */ }
    if (cfg.notif === 'denied') { (window as unknown as { Notification: unknown }).Notification = Object.assign(function () {}, { permission: 'denied', requestPermission: async () => 'denied' }); }
    if (cfg.notif === 'none') { try { delete (window as unknown as { Notification?: unknown }).Notification; } catch { /* kept */ } }
    if (cfg.locale) { Object.defineProperty(navigator, 'language', { get: () => cfg.locale }); Object.defineProperty(navigator, 'languages', { get: () => [cfg.locale] }); }
  }, w);
  await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
  let chatCalls = 0; let alertRows: unknown[] | null = null;
  await ctx.route(/\/(rest\/v1|auth\/v1|api)(\/|\?|$)/, async (route: Route) => {
    const rq = route.request(); const u = new URL(rq.url()); const m = rq.method(); const p = u.pathname;
    const obj = (rq.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (p.endsWith('/auth/v1/token')) return route.fallback();
    if (w.labelPatch && m === 'GET' && p === '/api/labels') { const lp: Record<string, string> = w.labelPatch; const res = await route.fetch(); const text = await res.text(); try { const patch = (o: unknown): unknown => { if (Array.isArray(o)) return o.map(patch); if (o && typeof o === 'object') { const r: Record<string, unknown> = {}; for (const [k, v] of Object.entries(o as Record<string, unknown>)) r[k] = typeof v === 'string' && Object.prototype.hasOwnProperty.call(lp, k) ? lp[k] : patch(v); return r; } return o; }; Q('labels patched: ' + Object.keys(lp).join(',')); return route.fulfill({ response: res, body: JSON.stringify(patch(JSON.parse(text))) }); } catch { return route.fulfill({ response: res, body: text }); } }
    if (p === '/api/grok-chat' && m === 'POST' && w.chatFail) { chatCalls++; return route.fulfill({ status: chatCalls <= w.chatFail ? 500 : 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(chatCalls <= w.chatFail ? { error: 'Service unavailable' } : { text: 'BTC is holding above 67,000 with funding flat. The next level to watch is 68,400.', followUps: [], citations: [], _usage: null }) }); }
    if (p === '/api/settings' && m === 'PATCH') { let body: Record<string, unknown> = {}; try { body = (rq.postDataJSON() ?? {}) as Record<string, unknown>; } catch { body = {}; } const { knownAsOf: _k, ...fields } = body; void _k; return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ ok: true, accepted: Object.keys(fields), rejected: [], settings: fields }) }); }
    if (isPaidAiPath(p + u.search) && !(m === 'GET' && (p === '/api/grok' || p === '/api/grok-chat'))) return route.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' });
    if (w.onboarding && m === 'GET' && p.endsWith('user_onboarding')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, 'content-range': '0-0/1' }, body: JSON.stringify(obj ? { tour_seen: false, profile_complete: false } : [{ tour_seen: false, profile_complete: false }]) });
    if (p === '/api/market/maintenance-margin' && w.mmr) return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ pct: w.mmr, source: 'bybit', tier: 'first' }) });
    if (p === '/api/price-alerts' && w.manyAlerts) {
      if (!alertRows) alertRows = Array.from({ length: w.manyAlerts }, (_, i) => ({ id: i + 1, coin: 'BTC', direction: 'above', target_price: 90000 + i, note: '', active: true, created_at: new Date(Date.now() - (w.manyAlerts! - i) * 60_000).toISOString() }));
      if (m === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ alerts: alertRows }) });
      if (m === 'POST') return route.fulfill({ status: 400, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: 'ALERT_LIMIT', message: 'You can have up to 50 active price alerts. Delete one to add another.' }) });
      if (m === 'DELETE') { alertRows = alertRows.filter((r) => String((r as { id: number }).id) !== u.searchParams.get('id')); return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ ok: true }) }); }
    }
    if (m === 'GET' && w.telegram && (p.endsWith('_user_settings') || p === '/api/settings')) {
      const res = await route.fetch(); const text = await res.text();
      try { const j = JSON.parse(text); const patch = (o: Record<string, unknown>) => ({ ...o, telegram_chat_id: '123456789' });
        const body = Array.isArray(j) ? j.map(patch) : j && typeof j === 'object' && 'settings' in j ? { ...j, settings: patch(j.settings ?? {}) } : patch(j);
        return route.fulfill({ response: res, body: JSON.stringify(obj && Array.isArray(body) ? body[0] : body) }); } catch { return route.fulfill({ response: res, body: text }); }
    }
    if (p.endsWith('/auth/v1/user') && (m === 'PUT' || m === 'PATCH')) { try { const real = await route.fetch({ method: 'GET', postData: undefined }); const body = await real.text(); return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body }); } catch { /* fall through */ } }
    if (['GET', 'HEAD', 'OPTIONS'].includes(m) || /\/rpc\//.test(p)) return route.fallback();
    return route.fulfill({ status: m === 'OPTIONS' ? 204 : 200, contentType: 'application/json', headers: CORS, body: m === 'OPTIONS' ? '' : '{}' });
  });
  await installPictureData(ctx);
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  page.on('dialog', async (d) => { Q(`BROWSER DIALOG ${d.type()}: ${flat(d.message(), 160)}`); await d.dismiss().catch(() => {}); });
  return { ctx, page };
}
const metrics = (page: Page) => page.evaluate(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const vis = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && b.bottom > 0 && b.top < vh; };
  const controls = Array.from(document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch]')).filter(vis);
  const inl = (e: Element) => e.tagName === 'A' && !!e.closest('p, li, span') && ((e.parentElement?.textContent ?? '').trim().length > (e.textContent ?? '').trim().length + 6);
  const small = controls.filter((c) => { const b = c.getBoundingClientRect(); return !inl(c) && !c.closest('[aria-hidden=true]') && b.height < 44; }).map((c) => ((c.getAttribute('aria-label') ?? c.textContent ?? c.tagName) as string).replace(/\s+/g, ' ').trim().slice(0, 16) + ':' + Math.round(c.getBoundingClientRect().width) + 'x' + Math.round(c.getBoundingClientRect().height));
  return { sideways: document.documentElement.scrollWidth - vw, nSmall: small.length, small: small.slice(0, 4) };
});
type Shot = (name: string, focus?: string) => Promise<void>;
function scene(pr: string, theme: 'dark' | 'light', w: World, drive: (page: Page, shot: Shot) => Promise<void>) {
  test(`${pr} ${theme}`, async ({ browser }) => {
    if (ONLY && !ONLY.split('|').some((p) => pr.startsWith(p))) return;
    const { ctx, page } = await build(browser, theme, w);
    const qaBad: string[] = [];
    const shot: Shot = async (name, focus) => {
      if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(700);
      await scrubIdentity(page);
      await page.evaluate(() => { const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = t.nextNode(); n; n = t.nextNode()) if (/@/.test(n.textContent ?? '')) n.textContent = (n.textContent ?? '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'user@example.test'); }).catch(() => {});
      const txt = await page.locator('main, body').first().innerText().catch(() => '');
      Q(`${pr} ${name} ${SIDE} ${theme} | ${JSON.stringify(await metrics(page))} | ${flat(txt)}`);
      { const bad = await qaStringsOnPage(page); if (bad.length) { Q(`QA STRINGS ON SCREEN ${pr} ${name} ${SIDE} ${theme}: ${bad.join(' | ')}`); qaBad.push(name); } }
      await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-390-${theme}.png`, timeout: 20_000 }).catch((e) => Q(`${pr} ${name} shot failed ${String(e).slice(0, 80)}`));
    };
    try { await drive(page, shot); } catch (e) { Q(`${pr} STOPPED ${SIDE} ${theme}: ${flat(String(e), 240)}`); await shot('stopped').catch(() => {}); }
    if (qaBad.length) { await ctx.close(); throw new Error('QA strings on screen: ' + qaBad.join(', ')); }
    await ctx.close();
  });
}
const go = async (page: Page, path: string, wait = 9_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, label: string) => { let b = page.getByRole('button', { name }).first(); if (!(await b.count())) b = page.locator('button').filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } Q(`${label}: absent`); return false; };

for (const theme of ['dark', 'light'] as const) {
  scene('2977', theme, {}, async (page, shot) => {
    await go(page, '/settings'); await shot('account', '[data-testid="change-email"], .st-field');
    const box = page.getByTestId('change-email').first();
    if (!(await box.count())) { Q('2977 change email control: absent'); return; }
    await box.getByRole('button').first().click({ timeout: 4_000 }).catch(() => {}); await shot('open', '[data-testid="change-email"]');
    await box.locator('input').first().fill('new.address@example.test').catch(() => {}); await box.getByRole('button').last().click({ timeout: 4_000 }).catch(() => {}); await shot('sent', '[data-testid="change-email"]');
  });
  scene('2981', theme, { telegram: true }, async (page, shot) => { await go(page, '/alerts'); await shot('connected'); Q('2981 check-now button: ' + (await page.locator('button').filter({ hasText: /check alerts now/i }).count() ? 'present' : 'absent')); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await shot('bottom'); });
  scene('2984-blocked', theme, { notif: 'denied' }, async (page, shot) => {
    await go(page, '/settings'); const t = page.locator('[role=switch][aria-label*="ush" i], button[aria-label*="ush" i], [role=switch]').first(); await t.scrollIntoViewIfNeeded().catch(() => {}); await shot('settings-before-click', '[role=switch]');
    await t.click({ timeout: 4_000 }).catch(() => Q('2984 push toggle: absent')); await page.waitForTimeout(800); Q('2984 note: ' + flat((await page.locator('[role=alert]').allInnerTexts()).join(' | '), 300)); await shot('blocked-steps', '[role=alert]');
  });
  scene('2984-unsupported', theme, { notif: 'none' }, async (page, shot) => {
    await go(page, '/settings'); const t = page.locator('[role=switch][aria-label*="ush" i], button[aria-label*="ush" i], [role=switch]').first(); await t.scrollIntoViewIfNeeded().catch(() => {}); await t.click({ timeout: 4_000 }).catch(() => Q('2984 push toggle (unsupported): absent')); await page.waitForTimeout(800); Q('2984 unsupported note: ' + flat((await page.locator('[role=alert]').allInnerTexts()).join(' | '), 300)); await shot('unsupported-line', '[role=alert]');
  });
  scene('2989', theme, {}, async (page, shot) => {
    await go(page, '/alerts'); Q(`2989 alerts inputs: ${await page.locator('input').evaluateAll((a) => a.map((i) => `${(i as HTMLInputElement).type}=${(i as HTMLInputElement).value}`).join(' ; '))}`); Q('2989 price placeholder: ' + (await page.locator('#pa-price').getAttribute('placeholder').catch(() => 'none')) + ' | helper: ' + flat((await page.locator('#pa-price-now').innerText().catch(() => 'none')), 80)); await shot('alerts-price', '#pa-price');
    await go(page, '/journal'); await page.getByTestId('journal-log-trade').first().click({ timeout: 4_000 }).catch(() => {}); await page.getByRole('button', { name: /^log trade$/i }).first().click({ timeout: 3_000 }).catch(() => {});
    Q(`2989 journal inputs: ${await page.locator('input').evaluateAll((a) => a.map((i) => `${(i as HTMLInputElement).value}`).filter(Boolean).join(' ; '))}`); await shot('journal-entry');
  });
  scene('2990', theme, {}, async (page, shot) => {
    await go(page, '/contact'); await shot('form', 'textarea');
    const ta = page.locator('textarea').first(); if (!(await ta.count())) { Q('2990 report form textarea: absent'); return; }
    await ta.fill('The Arena chart shows the wrong coin after I switch timeframe.').catch(() => {}); await shot('filled', 'textarea');
    await press(page, /send|submit/i, '2990 send'); await shot('sent', 'textarea');
  });
  scene('2991', theme, { manyAlerts: 50 }, async (page, shot) => {
    await go(page, '/alerts'); await shot('fifty-alerts');
    const price = page.getByPlaceholder(/price/i).first(); await price.fill('95000').catch(() => {});
    await press(page, /add alert/i, '2991 add alert'); await shot('limit');
    Q('2991 error text: ' + flat((await page.locator('[role=alert], .al-error, [class*=error]').allInnerTexts()).join(' | '), 240)); await press(page, /replace oldest/i, '2991 replace oldest'); await shot('after-remove');
  });
  scene('2992-gb', theme, { onboarding: true, locale: 'en-GB' }, async (page, shot) => { await go(page, '/dashboard', 12_000); await shot('country-en-GB'); });
  scene('2992-de', theme, { onboarding: true, locale: 'de-DE' }, async (page, shot) => { await go(page, '/dashboard', 12_000); await shot('country-de-DE'); });
  scene('2995', theme, { mmr: 0.4 }, async (page, shot) => { await go(page, '/calc'); await shot('calc'); const tab = page.locator('button, [role=tab]').filter({ hasText: /liquidation/i }).first(); if (await tab.count()) { await tab.click().catch(() => {}); await page.waitForTimeout(4_000); Q('2995 bybit text: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /bybit|maintenance/i.test(l)).join(' | '), 240)); await shot('liquidation'); await page.getByText('Any coin (manual)').first().click({ timeout: 4_000 }).catch(() => Q('2995 coin menu: absent')); await page.waitForTimeout(600); await page.getByText(/^ETH/).first().click({ timeout: 4_000 }).catch(() => Q('2995 ETH option: absent')); await page.waitForTimeout(5_000); Q('2995 eth maintenance: ' + await page.locator('input').evaluateAll((a) => a.map((i) => (i as HTMLInputElement).value).join(' ; ')) + ' | ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /bybit|first tier|tier/i.test(l)).join(' | '), 240)); await shot('liquidation-coin', 'text=Maintenance'); } Q(`2995 inputs: ${await page.locator('input').evaluateAll((a) => a.map((i) => `${(i as HTMLInputElement).value}`).filter(Boolean).join(' ; '))}`); });
  scene('3003', theme, { chatFail: 1 }, async (page, shot) => {
    await go(page, '/dashboard', 10_000); await page.getByTestId('grok-launcher').click({ timeout: 5_000 }).catch(() => Q('3003 chat launcher: absent'));
    const box = page.getByTestId('grok-panel').locator('textarea').first(); await box.fill('what is funding doing on BTC?').catch(() => {}); await page.locator('.gchat-send:visible').first().click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(3_500); await shot('failed'); await shot('chat-bottom', '[data-testid=grok-panel] textarea');
    const again = page.getByRole('button', { name: /try again/i }).first(); Q(`3003 try again: ${await again.count() ? 'present' : 'absent'} | box now: ${JSON.stringify(await box.inputValue().catch(() => ''))}`);
    if (await again.count()) { await again.click().catch(() => {}); await page.waitForTimeout(3_000); await shot('retried'); }
  });
  scene('3007', theme, { telegram: true, labelPatch: { ALERTS_SEND_TEST_BUTTON: 'Check connection', ALERTS_SEND_TEST_ALERT_BUTTON: 'Send test alert' } }, async (page, shot) => {
    await go(page, '/alerts'); await shot('connected'); const d = page.getByRole('button', { name: /disconnect/i }).first(); if (!(await d.count())) { Q('3007 disconnect: absent'); return; }
    await d.scrollIntoViewIfNeeded().catch(() => {}); await d.click().catch(() => {}); await shot('confirm', '[role=alertdialog], [role=dialog], .st-field');
    await press(page, /keep connected|cancel|keep/i, '3007 keep'); await shot('kept');
  });
  scene('3008', theme, {}, async (page, shot) => {
    await go(page, '/scanner', 11_000); await shot('scanner'); const s = page.locator('label, button, [role=switch]').filter({ hasText: /strong setups only/i }).first();
    if (!(await s.count())) { Q('3008 strong-only control: absent'); return; }
    await s.click().catch(() => {}); await page.waitForTimeout(1_200); await shot('strong-only');
    const search = page.locator('input[type=search], input[placeholder*="earch" i]').first(); await search.fill('zzzzzz').catch(() => {}); await shot('no-match');
  });
  scene('3013', theme, { drawings: true }, async (page, shot) => {
    await page.route('**/api/market/klines**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Array.from({ length: 300 }, (_, i) => [Date.now() - (300 - i) * 60_000, 100, 101, 99, 100.5, 10])) }));
    await go(page, '/arena?coin=btc&tf=1h', 13_000);
    const made = await page.evaluate(() => { const c = (window as unknown as { __qaChart?: { createOverlay: (o: unknown) => unknown; getDataList: () => Array<{ timestamp: number; close: number }> } }).__qaChart; if (!c) return 'no handle'; const d = c.getDataList(); const a = d[d.length - 40], b = d[d.length - 10]; if (!a || !b) return 'no bars'; return [1, 2].map((k) => String(c.createOverlay({ name: 'segment', groupId: 'user_drawing', points: [{ timestamp: a.timestamp, value: a.close * (1 + 0.002 * k) }, { timestamp: b.timestamp, value: b.close * (1 - 0.002 * k) }] }))).join(','); });
    await page.evaluate(() => { const c = (window as unknown as { __qaChart?: { getDataList: () => Array<{ timestamp: number; close: number }> } }).__qaChart; if (!c) return; const d = c.getDataList(); const a = d[d.length - 40], b = d[d.length - 10]; if (!a || !b) return; localStorage.setItem('lhq_chart_drawings_btc', JSON.stringify([1, 2].map((k) => ({ name: 'segment', points: [{ timestamp: a.timestamp, value: a.close * (1 + 0.002 * k) }, { timestamp: b.timestamp, value: b.close * (1 - 0.002 * k) }] })))); });
    Q(`3013 drawings created: ${made}`); await shot('two-drawings');
    Q('3013 draw buttons: ' + await page.locator('button[title="Drawing tools"]').count());
    await page.evaluate(() => (document.querySelector('button[title="Drawing tools"]') as HTMLElement | null)?.click()); await page.waitForTimeout(600);
    Q('3013 clear items: ' + await page.locator('.klc-draw-clear').count()); await shot('menu-open');
    await page.evaluate(() => (document.querySelector('.klc-draw-clear') as HTMLElement | null)?.click()); await page.waitForTimeout(800);
    await shot('cleared');
    const undo = page.locator('button').filter({ hasText: /^undo$/i }).first(); Q(`3013 undo: ${await undo.count() ? 'present' : 'absent'}`); if (await undo.count()) { await undo.click().catch(() => {}); await shot('undone'); }
  });
  scene('3205', theme, {}, async (page, shot) => {
    await page.route('**/api/grok', async (route) => { if (route.request().method() !== 'POST') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: null }) }); const a = route.request().postDataJSON() as { tf?: string }; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: { signal: 'LEAN BEARISH', confidence: 71, levels: [], patterns: [], catalysts: [], chartAnalysis: 'qa', reasoning: 'qa', waitFor: null, bias: null, raidSetup: null, raidTarget: null, raidTrigger: null, analyzedAt: Date.now(), tf: a.tf ?? '1h', session: 'London' }, usage: null }) }); });
    await page.route('**/api/market/klines**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Array.from({ length: 300 }, (_, i) => [Date.now() - (300 - i) * 60_000, 100, 101, 99, 100.5, 10])) }));
    await go(page, '/arena?coin=btc&tf=1h', 13_000);
    await page.locator('.plan-badge-pro').first().waitFor({ timeout: 45_000 }).catch(() => Q('3205 plan badge: absent'));
    await page.locator('select.strat-sel').selectOption('custom').catch(() => Q('3205 strategy select: absent'));
    const macd = page.getByTestId('strategy-indicator-MACD'); if ((await macd.getAttribute('aria-pressed').catch(() => null)) !== 'true') await macd.click({ timeout: 5_000 }).catch(() => Q('3205 macd chip: absent'));
    await page.getByRole('button', { name: /^quick$/i }).click({ timeout: 8_000 }).catch(() => Q('3205 quick: absent'));
    await page.locator('.arena-signal-card').waitFor({ timeout: 20_000 }).catch(() => Q('3205 signal card: absent'));
    await shot('after-read', '.arena-signal-card');
    await page.getByTestId('strategy-indicator-SMA').click({ timeout: 5_000 }).catch(() => Q('3205 sma chip: absent')); await page.waitForTimeout(1_500);
    Q(`3205 run-again present: ${await page.locator('[data-testid=arena-stale-run-again]').count()} | notices: ${flat((await page.locator('.arena-override-notice').allInnerTexts()).join(' | '), 240)}`);
    await shot('selection-changed', '.arena-signal-card');
    const again = page.locator('[data-testid=arena-stale-run-again]').first(); if (await again.count()) { await again.click().catch(() => {}); await page.waitForTimeout(4_000); await shot('after-run-again', '.arena-signal-card'); }
  });
}
