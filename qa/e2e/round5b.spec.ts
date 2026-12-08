/* Round 5 (QA): OWNER-RULES 30 hand-offs, live click-through of every page at 390 and 1280 for ONE kind of visitor (free).
 *   out   = signed out, on PRODUCTION (nothing typed, nothing signed in)
 *   free / trial / pro = the DEV-project fixtures B / T / A on the base_url site (staging); never on production.
 * Every write is answered by the test (204) and recorded; paid AI is fenced; nothing is bought. Fixture rows are read before and after and must be identical.
 * Reports per page: sentences that hand the customer a job, off-site and mail links, browser dialogs, and what each delete-like button does when pressed. Prints [R5] lines. */
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';
import { AUTH_READY, FIXTURES, SUPABASE_ANON, SUPABASE_URL, signIn, signedInContext } from './_auth';

const MODE = 'free' as 'out' | 'free' | 'trial' | 'pro';
const PROD = 'https://liquidity-hq.com';
const BASE = MODE === 'out' ? PROD : (process.env.E2E_BASE_URL ?? '');
test.skip(MODE !== 'out' && !BASE, 'dispatch-only: -f base_url=<staging site>');
test.skip(MODE !== 'out' && !AUTH_READY, 'no fixtures');
test.describe.configure({ timeout: 3_000_000, retries: 0 });

const PAGES = ['/settings','/login','/forgot-password','/reset-password','/about','/faq','/help','/contact','/status','/changelog','/security','/accessibility','/privacy','/terms','/disclaimer','/refund','/offline','/no-such-page-qa','/journal','/alerts','/arena'] as string[];
const WIDTHS = [390] as number[];
const WHO = { free: 'b', trial: 'b', pro: 'a' } as const; // no trial account exists in CI: the trial is Free account B with its subscription read answered as a 9-day trial (the page sees a trial; the server still treats B as Free)
const ASK = /(e-?mail|contact|write to|reach|ask) (us|support|the team)|support@|\b(refresh|reload)\b|try again|try (reloading|switching)|in a (few )?(minutes|moments)|check (your|the) (connection|exchange|email|spam|settings)|on whop|whop\.com|copy (the|your|this)|\bpaste\b|re-?enter|retype|enter (a|an|your|the) |unknown error|network error|couldn.t|could not|not configured|sign in again|expired|delete one|manually|chat id|NEXT_PUBLIC|supabase|\bgo to |\bvisit |let us know|developer/i;
const DELETE_LIKE = /delete|remove|clear|reset|disconnect|revoke|unlink|cancel (plan|subscription)|sign out|log out|discard|\bx\b|^[×✕✖]$/i;
const SKIP_PRESS = /quick|deep|ask ai|generate|run |upgrade|checkout|pay |buy|subscribe|send|submit|save|create account|continue with|magic/i;
const TABLES = ['user_settings', 'price_alerts', 'hypotheses', 'hypothesis_evidence', 'trades', 'user_onboarding', 'user_subscriptions', 'grok_usage', 'muted_alerts'];

async function snapshot(who: 'a' | 'b' | 't'): Promise<string> {
  const [email, password] = who === 'a' ? [FIXTURES.aEmail, FIXTURES.aPassword] : who === 'b' ? [FIXTURES.bEmail, FIXTURES.bPassword] : [FIXTURES.tEmail, FIXTURES.tPassword];
  const token = await signIn(email, password); const out: string[] = [];
  for (const t of TABLES) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/lhq_dev_${t}?select=*&order=created_at.asc`, { headers: { apikey: SUPABASE_ANON, authorization: `Bearer ${token}` } });
    out.push(`${t}:${r.status}:${r.ok ? (await r.text()).replace(/"(updated_at|last_seen[a-z_]*)":"[^"]*",?/g, '') : ''}`);
  }
  return out.join('\n');
}

async function open(browser: Browser, width: number): Promise<{ ctx: BrowserContext; page: Page; writes: string[] }> {
  const vp = { width, height: width < 500 ? 844 : 900 };
  const ctx = MODE === 'out' ? await browser.newContext({ baseURL: PROD, viewport: vp, serviceWorkers: 'block' }) : await signedInContext(browser, WHO[MODE as 'free' | 'trial' | 'pro'], { viewport: vp });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const writes: string[] = [];
  if (MODE === 'trial') await ctx.route(/\/rest\/v1\/lhq_(dev_)?user_subscriptions/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const row = { role: 'free', trial_ends_at: new Date(Date.now() + 9 * 86_400_000).toISOString(), current_period_end: null };
    const one = (route.request().headers().accept ?? '').includes('vnd.pgrst.object');
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(one ? row : [row]) });
  });
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const m = route.request().method();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return route.fallback();
    writes.push(`${m} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page, writes };
}

const scan = (page: Page) => page.evaluate(({ ask, origin }) => {
  const re = new RegExp(ask, 'i'); const seen = new Set<string>(); const hits: string[] = [];
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  for (const e of Array.from(document.querySelectorAll('body *'))) {
    if (!shown(e)) continue;
    const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
    const extra = [e.getAttribute('placeholder'), e.getAttribute('aria-label'), e.getAttribute('title')].filter(Boolean).join(' | ');
    for (const t of [own, extra]) if (t && re.test(t) && !seen.has(t)) { seen.add(t); hits.push(`${e.tagName.toLowerCase()}: ${t.slice(0, 150)}`); }
  }
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(shown).map((a) => ({ href: a.getAttribute('href') ?? '', text: (a.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) }));
  const ext = links.filter((l) => /^(mailto:|tel:)/.test(l.href) || (/^https?:/.test(l.href) && !l.href.startsWith(origin))).map((l) => `${l.text || '(icon)'} -> ${l.href.slice(0, 70)}`);
  return { hits: hits.slice(0, 14), ext: Array.from(new Set(ext)).slice(0, 8) };
}, { ask: ASK.source, origin: BASE });

test(`round 5, ${MODE}`, async ({ browser }) => {
  const who = MODE === 'out' ? null : WHO[MODE];
  const before = who ? await snapshot(who) : '';
  if (MODE === 'trial') console.log('[R5] trial = Free fixture B with the subscription read answered as a trial ending in 9 days');
  for (const width of WIDTHS) {
    const { ctx, page, writes } = await open(browser, width);
    const dialogs: string[] = []; const errors: string[] = [];
    page.on('dialog', (d) => { dialogs.push(`${d.type()}: ${d.message().slice(0, 80)}`); void d.dismiss().catch(() => {}); });
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 80)));
    for (const path of PAGES) {
      dialogs.length = 0; errors.length = 0; writes.length = 0;
      let status = 0; let landed = path;
      try {
        const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 120_000 }); status = res?.status() ?? 0;
        await page.waitForTimeout(7_000); landed = new URL(page.url()).pathname;
        const side = await page.evaluate((w) => document.documentElement.scrollWidth - w, width);
        const { hits, ext } = await scan(page);
        const chars = (await page.evaluate(() => document.body.innerText.length));
        const ALL = 'button:visible, [role="button"]:visible';
        const buttons = await page.locator(ALL).evaluateAll((els) => els.map((e, i) => ({ i, label: [e.getAttribute('aria-label'), e.getAttribute('title'), e.textContent ?? '', typeof e.className === 'string' ? e.className : ''].filter(Boolean).join(' | ').replace(/s+/g, ' ').trim().slice(0, 70) })));
        console.log(`[R5i] ${MODE} ${width} ${path}: ${buttons.length} buttons: ${JSON.stringify(Array.from(new Set(buttons.map((b) => b.label.split(' | ')[0]))).slice(0, 45))}`);
        const candidates = buttons.filter((b) => b.label && /delete|remove|clear|reset|disconnect|revoke|unlink|discard|trash|x|^[×✕✖]/i.test(b.label) && !/sign out|log out|quick|deep|ask ai|generate|upgrade|checkout|clear search|clear filter/i.test(b.label)).slice(0, 10);
        const pressed: string[] = [];
        for (const c of candidates) {
          const before = writes.length; const dBefore = dialogs.length;
          const btn = page.locator(ALL).nth(c.i);
          await btn.click({ timeout: 4_000, trial: false }).catch(() => {});
          await page.waitForTimeout(900);
          const modal = await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible, .modal:visible').count();
          const verdict = dialogs.length > dBefore ? `BROWSER BOX (${dialogs[dialogs.length - 1]})` : modal ? 'in-app dialog' : writes.length > before ? `WRITE WITH NO CONFIRM (${writes[writes.length - 1]})` : 'nothing happened';
          pressed.push(`"${c.label.slice(0, 40)}" -> ${verdict}`);
          await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 120_000 }); await page.waitForTimeout(5_000);
        }
        const flagged = hits.length || ext.length || pressed.some((p) => /BROWSER|NO CONFIRM/.test(p)) || dialogs.length;
        if (flagged) {
          await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) n.textContent = (n.textContent ?? '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'user@example.test'); document.querySelectorAll('input').forEach((i) => { if (/@/.test(i.value) && i.type !== 'password') i.value = 'user@example.test'; }); }).catch(() => {});
          await page.screenshot({ path: `qa/.shots/r5-${MODE}-${width}-${path === '/' ? 'home' : path.slice(1).replace(/[^a-z0-9]+/gi, '-')}.png` }).catch(() => {});
        }
        console.log(`[R5] ${MODE} ${width} ${path}${landed !== path ? ` (landed ${landed})` : ''}: ${status} sideways ${side} chars ${chars}${errors.length ? ` page errors ${JSON.stringify(errors.slice(0, 2))}` : ''} | hand-off words ${hits.length ? JSON.stringify(hits) : '0'} | off-site/mail ${ext.length ? JSON.stringify(ext) : '0'} | browser boxes ${dialogs.length ? JSON.stringify(dialogs) : '0'} | pressed ${pressed.length ? JSON.stringify(pressed) : '(no delete-like button)'}`);
        expect.soft(side, `${path} ${width} sideways`).toBeLessThanOrEqual(0);
      } catch (e) {
        console.log(`[R5] ${MODE} ${width} ${path}: COULD NOT MEASURE ${(e as Error).message.slice(0, 120)}`);
      }
    }
    await ctx.close();
  }
  if (who) {
    const after = await snapshot(who);
    console.log(`[R5] ${MODE} fixture rows before and after: ${after === before ? 'IDENTICAL' : 'DIFFERENT'}`);
    expect(after, 'a fixture row changed during a read-only audit').toBe(before);
  }
});
