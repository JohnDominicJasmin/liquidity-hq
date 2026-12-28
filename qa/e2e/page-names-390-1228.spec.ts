/* EVERY PAGE NAME IS WHOLE AT 390 (PM, 28 Dec; the Correlation page showed "Correlati…" in the phone top bar). Each main page, in en, ko, zh, ru, signed in as Pro (account a) and as Free (account b), 390 x 844: the page name in the top bar is not cut (its text leaf is not wider than its box, and it does not end in an ellipsis). The first leaf of text in the bar is the page name; the plan badge, the clock and the icons are not text leaves of the name. A page that redirects the account elsewhere is reported, not judged. */
import { test, expect, type Browser } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 600_000 });
const PAGES = ['/dashboard', '/arena', '/briefing', '/correlation', '/news', '/liq', '/scanner', '/markets', '/alerts', '/journal', '/calc', '/funding', '/econ-calendar', '/learn', '/faq', '/help', '/settings', '/backtest', '/hours'];
type Loc = 'en' | 'ko' | 'zh' | 'ru';
for (const who of ['a', 'b'] as const) for (const loc of ['en', 'ko', 'zh', 'ru'] as Loc[]) test(`page names whole at 390: ${who === 'a' ? 'Pro' : 'Free'} ${loc}`, async ({ browser }: { browser: Browser }) => {
  const ctx = await signedInContext(browser, who, { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [loc]);
  const page = await ctx.newPage(); await installPaidAiFence(page); const cut: string[] = []; const seen: string[] = []; const rects: Record<string, Set<string>> = { badge: new Set(), gear: new Set(), menu: new Set() }; const sessions: string[] = [];
  try {
    for (const path of PAGES) {
      await gotoSignedIn(page, path).catch(() => undefined); await page.waitForTimeout(3500);
      const r = await page.evaluate(() => { const bar = document.querySelector<HTMLElement>('.tnav-mhead'); if (!bar) return null; const leaves = Array.from(bar.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && !e.closest('.tnav-mmore') && !e.closest('.plan-badge') && e.getBoundingClientRect().width > 0); const name = leaves[0]; if (!name) return { text: '', cut: false, where: location.pathname }; const cs = getComputedStyle(name); const t = (name.textContent ?? '').trim(); return { text: t, where: location.pathname, cut: name.scrollWidth > name.clientWidth + 1 || /…$|\.\.\.$/.test(t) || (cs.textOverflow === 'ellipsis' && name.scrollWidth > name.clientWidth) }; });
      /* the badge, the gear and the menu keep their size and place on every page; the session text (the longest) may end in an ellipsis */
      const ctl = await page.evaluate(() => { const bar = document.querySelector<HTMLElement>('.tnav-mhead'); if (!bar) return null; const rc = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}`; }; const gear = bar.querySelector('a[href*="settings"], button[aria-label*="etting" i], [data-testid*="settings"]'); const sess = Array.from(bar.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && !e.closest('.plan-badge')).map((e) => (e.textContent ?? '').trim()).sort((p, q) => q.length - p.length)[0] ?? ''; return { badge: rc(bar.querySelector('.plan-badge')), gear: rc(gear), menu: rc(bar.querySelector('.tnav-mmore')), sess }; });
      if (ctl) { for (const k of ['badge', 'gear', 'menu'] as const) if (ctl[k]) rects[k].add(ctl[k]!); sessions.push(ctl.sess); }
      seen.push(`${path}${r && r.where !== path ? '->' + r.where : ''}: ${r?.text ?? '(no bar)'}`);
      if (r?.cut) cut.push(`${path} (${loc}, ${who === 'a' ? 'Pro' : 'Free'}): "${r.text}"`);
    }
    console.log(`[PAGENAMES] ${who} ${loc}: ${seen.join(' | ')}`);
    const moved = (Object.entries(rects) as Array<[string, Set<string>]>).filter(([, s]) => s.size > 1).map(([k, s]) => `${k}: ${[...s].join(' | ')}`); console.log(`[PAGENAMES] ${who} ${loc}: moved ${JSON.stringify(moved)}; longest session text "${sessions.sort((p, q) => q.length - p.length)[0] ?? ''}"`);
    expect(cut, 'a page name is cut at 390').toEqual([]); expect(moved, 'the badge, the gear or the menu changed size or place between pages').toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});

test('pictures: Correlation and Arena at 390 dark, Pro, English', async ({ browser }: { browser: Browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try { for (const [name, path] of [['correlation', '/correlation'], ['arena', '/arena?coin=btc&tf=1h']] as const) { await gotoSignedIn(page, path); await page.waitForTimeout(10_000); await page.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('div, aside, section'))) { if (/^Setup \d\/\d/.test((el.innerText ?? '').trim()) && el.innerText.length < 80) el.style.display = 'none'; } window.scrollTo(0, 0); }); await page.waitForTimeout(600); await test.info().attach(`pn-${name}-390-dark`, { body: await page.screenshot(), contentType: 'image/png' }); } } finally { await ctx.close().catch(() => undefined); }
});
