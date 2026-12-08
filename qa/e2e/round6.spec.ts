/* Round 6, live half (QA): hand-offs behind the first screen, on the base_url site (staging), DEV fixtures B (free) and A (pro), 390 and 1280. Every write is answered by the test (AI answers
 * are stand-in failures: nothing is billed), the sign-out and any delete never reach the server, and the fixture's rows must be identical afterwards. Prints [R6] lines. */
import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, FIXTURES, SUPABASE_ANON, SUPABASE_URL, signIn, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

const MODE = 'free' as 'free' | 'pro';
test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: -f base_url=<staging site>');
test.skip(!AUTH_READY, 'no fixtures');
test.describe.configure({ timeout: 900_000, retries: 0 });
const WHO = MODE === 'free' ? 'b' : 'a';
const ASK = '(e-?mail|contact|write to|reach|ask) (us|support|the team)|support@|\\b(refresh|reload)\\b|try again|in a (few )?(minutes|moments)|check (your|the)|\\bcopy\\b|\\bpaste\\b|re-?enter|manually|unknown error|network error|couldn.t|could not|failed|not configured|sign in again|expired|\\berror\\b|upstream|exploded|[A-Z]{3,}_[A-Z_]{3,}';
const TABLES = ['user_settings', 'price_alerts', 'hypotheses', 'hypothesis_evidence', 'trades', 'user_onboarding', 'user_subscriptions', 'muted_alerts'];

async function snapshot(): Promise<string> {
  const token = await signIn(WHO === 'a' ? FIXTURES.aEmail : FIXTURES.bEmail, WHO === 'a' ? FIXTURES.aPassword : FIXTURES.bPassword);
  const out: string[] = [];
  for (const t of TABLES) { const r = await fetch(`${SUPABASE_URL}/rest/v1/lhq_dev_${t}?select=*&order=created_at.asc`, { headers: { apikey: SUPABASE_ANON, authorization: `Bearer ${token}` } }); out.push(`${t}:${r.status}:${r.ok ? (await r.text()).replace(/"(updated_at|last_seen[a-z_]*)":"[^"]*",?/g, '') : ''}`); }
  return out.join('\n');
}

for (const width of [390, 1280]) {
  for (const area of ['journal-tabs', 'form-errors', 'unsaved', 'telegram', 'ai-errors', 'dialogs'] as const) {
    test(`R6 ${MODE} ${width} ${area}`, async ({ browser }) => {
      const before = await snapshot();
      const ctx = await signedInContext(browser, WHO, { viewport: { width, height: width < 500 ? 844 : 900 } });
      await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
      const writes: string[] = [];
      await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
        const u = new URL(route.request().url()); const m = route.request().method(); const path = u.pathname;
        if (path.endsWith('/auth/v1/token')) return route.fallback();
        if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(path + u.search) ? route.fulfill({ status: 503, body: '{}' }) : route.fallback();
        writes.push(`${m} ${path}`);
        if (path === '/api/telegram/link-code' && m === 'POST') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'QA12CD', expires_in_seconds: 600, deep_link: 'https://t.me/qa_standin_bot?start=QA12CD' }) });
        if (/\/api\/(grok|grok-chat|briefing|strategy-research|thesis-check|shadow-account|pine-script|draw-structure|bias|research)/.test(path)) return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'upstream exploded', code: 'UPSTREAM_FAILED' }) });
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      });
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      const boxes: string[] = []; page.on('dialog', (d) => { boxes.push(`${d.type()}: ${d.message().slice(0, 90)}`); void d.dismiss().catch(() => {}); });
      const go = async (path: string, wait = 6_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 120_000 }); await page.waitForTimeout(wait); };
      let n = 0;
      const report = async (what: string, p: Page = page) => {
        const found = await p.evaluate((ask) => {
          const re = new RegExp(ask, 'i'); const out: string[] = [];
          for (const e of Array.from(document.querySelectorAll('body *'))) {
            const r = e.getBoundingClientRect(); const s = getComputedStyle(e); if (!r.width || !r.height || s.visibility === 'hidden' || s.display === 'none') continue;
            const own = Array.from(e.childNodes).filter((x) => x.nodeType === 3).map((x) => x.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
            if (own && (e.getAttribute('role') === 'alert' || re.test(own)) && !/support@liquidity-hq\.com/.test(own) && !out.includes(own)) out.push(own.slice(0, 130));
          }
          return out.slice(0, 6);
        }, ASK).catch(() => ['(page closed)']);
        console.log(`[R6] ${MODE} ${width} ${area} | ${what}: ${found.length ? JSON.stringify(found) : 'nothing said'}${boxes.length ? ` | BROWSER BOX ${JSON.stringify(boxes.splice(0))}` : ''}`);
        await p.screenshot({ path: `qa/.shots/r6-${MODE}-${width}-${area}-${++n}.png` }).catch(() => {});
      };
      const step = async (what: string, fn: () => Promise<void>) => { try { writes.length = 0; await fn(); await report(`${what}${writes.length ? ` [sent ${writes.filter((w) => !/ingest|monitoring/.test(w)).slice(0, 3).join(', ')}]` : ''}`); } catch (e) { console.log(`[R6] ${MODE} ${width} ${area} | ${what}: could not drive (${(e as Error).message.replace(/\s+/g, ' ').slice(0, 130)})`); } };
      const tab = (i: number) => page.locator('button.tj-tab').nth(i);
      const textButton = (re: RegExp) => page.getByRole('button', { name: re }).first();

      if (area === 'journal-tabs') {
        await go('/journal', 8_000);
        for (const [i, name] of [[1, 'History'], [2, 'Stats'], [3, 'Rules'], [4, 'Shadow'], [5, 'Bias'], [6, 'Theses']] as const) await step(`tab ${name}`, async () => { await tab(i).click(); await page.waitForTimeout(1_500); });
        await step('History: press a trade delete', async () => { await tab(1).click(); await page.locator('button.tj-del-btn').first().click(); await page.waitForTimeout(900); });
        await step('History: open a trade row', async () => { await go('/journal', 6_000); await tab(1).click(); await page.locator('.tj-trade, .tj-row, tbody tr').first().click(); await page.waitForTimeout(900); });
      }
      if (area === 'form-errors') {
        await step('log a trade with nothing filled', async () => { await go('/journal', 8_000); await textButton(/^Log Trade$/).click(); await page.waitForTimeout(1_200); });
        await step('log a trade with a negative price', async () => { await page.locator('input[type="number"]').first().fill('-5'); await textButton(/^Log Trade$/).click(); await page.waitForTimeout(1_200); });
        await step('price alert with a negative price', async () => { await go('/alerts', 8_000); const p = page.locator('input[type="number"]').first(); await p.scrollIntoViewIfNeeded(); await p.fill('-5'); await textButton(/Add Alert/).click(); await page.waitForTimeout(1_500); });
        await step('settings: two different new passwords', async () => { await go('/settings'); const pw = page.locator('input[type="password"]'); await pw.nth(0).fill('Abcdef12345'); await pw.nth(1).fill('Different12345'); await textButton(/save password/i).click({ trial: false }).catch(() => {}); await page.waitForTimeout(1_200); });
        await step('backtest: unlock lookup with a ticker that does not exist', async () => { await go('/backtest'); const box = page.locator('input[list], input[placeholder*="ticker" i]').first(); await box.scrollIntoViewIfNeeded(); await box.fill('ZZZZZZ'); await box.press('Enter'); await page.waitForTimeout(3_000); });
        await step('new hypothesis saved empty', async () => { await go('/research'); await textButton(/New Hypothesis/i).click(); await page.waitForTimeout(500); await textButton(/^(save|create|add)/i).click({ timeout: 4_000 }); await page.waitForTimeout(1_200); });
      }
      if (area === 'unsaved') {
        const survives = async (label: string, path: string, open: () => Promise<void>, box: () => ReturnType<Page['locator']>, value: string) => {
          try {
            await go(path); await open(); await box().fill(value); await page.waitForTimeout(800);
            await go('/learn', 2_500); await go(path); await open().catch(() => {}); const afterLeave = await box().inputValue().catch(() => '(field not shown)');
            await open().catch(() => {}); await box().fill(value).catch(() => {}); await page.waitForTimeout(800); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6_000); await open().catch(() => {});
            const afterReload = await box().inputValue().catch(() => '(field not shown)');
            console.log(`[R6] ${MODE} ${width} unsaved | ${label}: after leaving ${afterLeave === value ? 'KEPT' : `LOST (${afterLeave.slice(0, 20)})`}, after reload ${afterReload === value ? 'KEPT' : `LOST (${afterReload.slice(0, 20)})`}`);
          } catch (e) { console.log(`[R6] ${MODE} ${width} unsaved | ${label}: could not drive (${(e as Error).message.replace(/\s+/g, ' ').slice(0, 120)})`); }
        };
        const none = async () => {};
        await survives('trade log notes', '/journal', none, () => page.locator('textarea').first(), 'QA unsaved note');
        await survives('trade log stop price', '/journal', none, () => page.locator('input[type="number"]').nth(1), '12345');
        await survives('price alert price', '/alerts', none, () => page.locator('input[type="number"]').first(), '12345');
        await survives('custom rule name', '/journal', async () => { await tab(3).click(); await textButton(/Custom Rule/i).click(); }, () => page.locator('input[placeholder*="rule" i], input[placeholder*="name" i]').first(), 'QA unsaved rule');
        await survives('thesis text', '/journal', async () => { await tab(6).click(); await textButton(/New Thesis|\+ /i).click(); }, () => page.locator('textarea').first(), 'QA unsaved thesis');
        await survives('chat question', '/learn', async () => { await page.locator('[data-testid="grok-launcher"]').first().click(); }, () => page.locator('textarea.gchat-input'), 'QA unsaved question');
        await survives('settings account size', '/settings', none, () => page.locator('input[type="number"]').first(), '4321');
      }
      if (area === 'telegram') {
        await go('/alerts', 8_000);
        await step('Telegram card as it first shows', async () => { await page.getByText(/Telegram/i).first().scrollIntoViewIfNeeded(); });
        await step('press Connect Telegram', async () => { await textButton(/Connect Telegram|Set up Telegram/i).click(); await page.waitForTimeout(2_000); });
        await step('thirty seconds later, nothing done in Telegram', async () => { await page.waitForTimeout(30_000); });
        await step('leave and come back during the code step', async () => { await go('/learn', 2_000); await go('/alerts', 8_000); await page.getByText(/Telegram/i).first().scrollIntoViewIfNeeded(); });
      }
      if (area === 'ai-errors') {
        await step('chat answer fails', async () => { await go('/learn'); await page.locator('[data-testid="grok-launcher"]').first().click(); await page.locator('textarea.gchat-input').fill('What is funding?'); await page.locator('textarea.gchat-input').press('Enter'); await page.waitForTimeout(3_000); });
        await step('Arena Quick read fails', async () => { await go('/arena', 12_000); const q = textButton(/^QUICK$/i); await q.scrollIntoViewIfNeeded(); await q.click(); await page.waitForTimeout(8_000); });
        await step('Briefing Generate fails', async () => { await go('/briefing', 8_000); await textButton(/Generate/i).click(); await page.waitForTimeout(5_000); });
        await step('Research analyze fails', async () => { await go('/research'); const box = page.locator('textarea').first(); await box.fill('buy BTC dips when RSI is under thirty').catch(() => {}); await textButton(/Analy[sz]e/i).click(); await page.waitForTimeout(5_000); });
        await step('Journal Shadow Account fails', async () => { await go('/journal', 8_000); await tab(4).click(); await textButton(/Analy[sz]e|Run|Generate/i).click(); await page.waitForTimeout(5_000); });
      }
      if (area === 'dialogs') {
        await step('Arena: price alert for this coin', async () => { await go('/arena', 12_000); await page.locator('[aria-label="Price alert for this coin"], [title="Price alert for this coin"]').first().click(); await page.waitForTimeout(1_500); });
        await step('Settings: watchlist picker', async () => { await go('/settings'); await textButton(/BTC/).click(); await page.waitForTimeout(900); });
        await step('Account menu', async () => { await textButton(/Account menu/i).click(); await page.waitForTimeout(900); });
        await step('Locked feature press (Deep read)', async () => { await go('/arena', 12_000); const d = textButton(/^DEEP$/i); await d.scrollIntoViewIfNeeded(); await d.click(); await page.waitForTimeout(5_000); });
      }
      await ctx.close();
      expect(await snapshot(), 'a fixture row changed during a read-only audit').toBe(before);
    });
  }
}
