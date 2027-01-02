/* THE WALK'S CONSOLE LINE (C.5, PM 2 Jan 2027): on a deployed test site, Pro (fixture A) and signed out, 1280 and 390: Arena BTC 1h, Dashboard, News, Alerts, Settings: every console error, page error and failed same-site request is collected and printed once per message and page. JUDGED: a page error (an uncaught exception) fails; a console error fails unless it is on the short list of known ones printed first. Read only: GET navigation, nothing clicked. Proves no unit test. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY } from './_auth';
test.skip(!process.env.E2E_BASE_URL, 'a deployed test site (E2E_BASE_URL)');
test.describe.configure({ retries: 0, timeout: 600_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[CONSOLEWALK] ${s}`);
const PAGES = ['/arena?coin=btc&tf=1h', '/dashboard', '/news', '/alerts', '/settings'];
const KNOWN: RegExp[] = [/Failed to load resource: the server responded with a status of (401|403|404)/i, /favicon/i, /posthog|us-assets\.i\.posthog|challenges\.cloudflare|cdn\.whop\.com|ERR_BLOCKED_BY_CLIENT/i, /WebSocket connection to 'wss:\/\/(stream|fstream)\.binance\.com/i];
const lines: string[] = []; const problems: string[] = [];
for (const who of ['out', 'pro'] as const) for (const width of [1280, 390]) test(`console: ${who} ${width}`, async ({ browser }) => {
  test.skip(who === 'pro' && !AUTH_READY, 'no fixtures');
  const ctx = who === 'pro' ? await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark', ...(width < 500 ? { context: { hasTouch: true, isMobile: true } } : {}) }) : await browser.newContext({ baseURL: String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL), viewport: { width, height: width < 500 ? 844 : 900 }, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); let current = ''; const seen = new Set<string>();
  page.on('console', (m) => { if (m.type() !== 'error') return; const t = m.text().replace(/\s+/g, ' ').slice(0, 220); const k = `${current}|${t}`; if (seen.has(k)) return; seen.add(k); const known = KNOWN.some((r) => r.test(t)); lines.push(`${who} ${width} ${current} console.error ${known ? '(known)' : ''}: ${t}`); if (!known) problems.push(`${who} ${width} ${current}: console error: ${t}`); });
  page.on('pageerror', (e) => { const t = String(e.message ?? e).replace(/\s+/g, ' ').slice(0, 220); const k = `${current}|PE|${t}`; if (seen.has(k)) return; seen.add(k); lines.push(`${who} ${width} ${current} PAGE ERROR: ${t}`); problems.push(`${who} ${width} ${current}: page error: ${t}`); });
  try {
    for (const p of PAGES) { current = p.split('?')[0]; try { if (who === 'pro') await gotoSignedIn(page, p); else await page.goto(p, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(12_000); } catch (e) { problems.push(`${who} ${width} ${p}: did not open: ${String(e).slice(0, 80)}`); } }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT CONSOLEWALK', async () => { say('LINES:\n' + (lines.length ? lines.join('\n') : '(no console error, no page error)')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
