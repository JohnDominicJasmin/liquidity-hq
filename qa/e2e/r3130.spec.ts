/* THE NEW-USER AUDIT RAW MATERIAL (QA, PM's feature-freeze ask). One run, one artifact, one manifest.
 * Part J: the new-user journey, screen by screen with the visible text. Part P: every page, signed out (PRODUCTION, viewed only), as Free and as Pro (staging, the DEV-project test accounts), 390 and 1280,
 * dark and light, top of the page and the whole page, plus one Korean pass at 390. Part S: the empty, loading, error and offline states that can be forced.
 * Nothing is typed into production. Sign-in, database and AI answers are made up by the test; nothing is created, sent or billed. Files: qa/.shots/<seq>-<part>-<page>-<account>-<w>-<theme>-<top|full|text>.(jpg|txt) and qa/.shots/manifest.csv */
import { test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const PROD = 'https://liquidity-hq.com';
const PART: string = '9';   /* 1 = signed-out pages + prices out; 2 = Free pages + journey + prices Free; 3 = Pro pages + forced states */
test.describe.configure({ timeout: 6_000_000, retries: 0, mode: 'parallel' });
const MAN = 'qa/.shots/manifest.csv';
try { mkdirSync('qa/.shots', { recursive: true }); if (!existsSync(MAN)) writeFileSync(MAN, 'seq,part,page,account,width,theme,lang,kind,file,note\n'); } catch { /* ignore */ }
let seq = 0;
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function record(page: Page, o: { part: string; pg: string; acct: string; w: number; theme: string; lang?: string; full?: boolean; text?: boolean; note?: string }) {
  const n = `w${process.env.TEST_WORKER_INDEX ?? '0'}-${String(++seq).padStart(4, '0')}`; const base = `qa/.shots/${n}-${o.part}-${o.pg.replace(/[^a-z0-9]+/gi, '_')}-${o.acct}-${o.w}-${o.theme}`;
  const row = (kind: string, file: string) => { try { appendFileSync(MAN, `${n},${o.part},${o.pg},${o.acct},${o.w},${o.theme},${o.lang ?? 'en'},${kind},${file.replace('qa/.shots/', '')},"${(o.note ?? '').replace(/"/g, "'")}"\n`); } catch { /* ignore */ } };
  try { await page.screenshot({ path: `${base}-top.jpg`, type: 'jpeg', quality: 70, timeout: 20_000 }); row('top', `${base}-top.jpg`); } catch { row('top-FAILED', ''); }
  if (o.full) { try { await page.screenshot({ path: `${base}-full.jpg`, type: 'jpeg', quality: 55, fullPage: true, timeout: 30_000 }); row('full', `${base}-full.jpg`); } catch { row('full-FAILED', ''); } }
  if (o.text) { try { const t = await page.locator('body').innerText({ timeout: 8_000 }); writeFileSync(`${base}-text.txt`, `URL ${page.url()}\n\n${t.split('\n').map(clean).filter(Boolean).join('\n')}\n`); row('text', `${base}-text.txt`); } catch { /* none */ } }
}

type Who = 'out' | 'free' | 'pro';
async function ctxFor(browser: Browser, who: Who, width: number, theme: 'dark' | 'light', lang: string, stub?: (route: Route, path: string, m: string) => Promise<boolean>, offline = false): Promise<BrowserContext> {
  const viewport = { width, height: width < 500 ? 844 : 900 };
  const ctx = who === 'out' ? await browser.newContext({ viewport, colorScheme: theme, serviceWorkers: 'block' }) : await signedInContext(browser, who === 'pro' ? 'a' : 'b', { viewport, theme });
  await ctx.addInitScript(([t, l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); } catch { /* private */ } }, [theme, lang]);
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (m === 'OPTIONS') return json(route, 200, {});
    if (stub && await stub(route, u.pathname, m)) return;
    if (who !== 'out' && u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return json(route, 200, { ok: true });
  });
  if (offline) await ctx.setOffline(true);
  return ctx;
}
const go = async (page: Page, url: string, wait = 7_000) => { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 }).catch(() => {}); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, root = 'body') => { const b = page.locator(`${root} button:visible, ${root} a:visible`).filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } return false; };


/* #3130 pictures (QA): /research with the AI tools section, Pro and signed-out, 390 and 1280, dark and light. */

for (const who of ['pro', 'out'] as Who[]) {
  for (const [w, theme] of [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']] as const) {
    test(`research ${who} ${w} ${theme}`, async ({ browser }) => {
      if (who !== 'out') test.skip(!AUTH_READY, 'no fixtures');
      const ctx = await ctxFor(browser, who, w, theme, 'en'); const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      await go(page, '/research', 12_000);
      const info = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, vw: window.innerWidth, h: document.documentElement.scrollHeight, tools: Array.from(document.querySelectorAll('h2, h3')).map((e) => (e.textContent ?? '').trim().slice(0, 40)).slice(0, 14) }));
      console.log(`[A] ${who} ${w} ${theme}: ${JSON.stringify(info)}`);
      await record(page, { part: 'R', pg: 'research', acct: who, w, theme, full: true, text: false });
      await ctx.close();
    });
  }
}
