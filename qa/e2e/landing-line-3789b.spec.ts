import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/* ROW 357 / the landing page's Pro feature line in ko, zh and ru (#3789, 95e4fe272): the line about the confluence score, order flow and the absorption detector uses the upgrade page's names. At 360, 390 and 1280, dark, signed out, runner build: the line is WHOLE (its own words, not cut, not wrapped out of its card, inside the window), the page has no sideways scroll. A picture of the Pro card and one of the page per cell in qa/pictures and attached to the report. Reads only. Dispatch-only. */
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the window is set here'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const LINE: Record<string, string> = { ko: '컨플루언스 점수, 주문 흐름, 흡수 감지기', zh: '共振评分、订单流与吸筹检测', ru: 'Оценка совпадения сигналов, поток ордеров и детектор поглощения' };
const BLOCK = /(posthog|google-analytics|googletagmanager|doubleclick|facebook|sentry|hotjar|clarity\.ms)/i;
for (const lang of ['ko', 'zh', 'ru']) for (const w of [360, 390, 1280]) test(`landing Pro line ${lang} ${w}: the confluence line is whole`, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 800 : 900 }, baseURL: baseURL!, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); return BLOCK.test(u.hostname) ? route.abort() : route.continue(); });
  const page = await ctx.newPage(); const problems: string[] = [];
  try {
    await page.goto('/' + lang, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000);
    await page.getByText(LINE[lang]).first().waitFor({ state: 'attached', timeout: 20_000 }).catch(() => undefined);
    const line = page.getByText(LINE[lang]).last();
    await line.scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(500);
    const vis = await line.isVisible().catch(() => false);
    const m = await line.evaluate((el) => { const r = el.getBoundingClientRect(); const card = el.closest('li, div'); const cr = card?.getBoundingClientRect(); return { text: (el.textContent ?? '').trim(), x: r.x, right: r.right, w: r.width, h: r.height, sw: (el as HTMLElement).scrollWidth, cw: (el as HTMLElement).clientWidth, lines: Math.round(r.height / parseFloat(getComputedStyle(el).lineHeight || '16')), docW: document.documentElement.scrollWidth, vw: window.innerWidth, cardRight: cr ? cr.right : null }; }).catch(() => null);
    console.log(`[LANDLINE] ${lang} ${w}: visible ${vis}; ${JSON.stringify(m)}`);
    if (!vis || !m) problems.push('the line is not visible'); else {
      if (!m.text.endsWith(LINE[lang])) problems.push(`the words differ: ${m.text}`);
      if (m.right > m.vw + 0.5 || m.x < -0.5) problems.push(`the line stands outside the window (x ${Math.round(m.x)}, right ${Math.round(m.right)} of ${m.vw})`);
      if (m.sw > m.cw + 1) problems.push(`the line is cut: scrollWidth ${m.sw} over clientWidth ${m.cw}`);
      if (m.docW > m.vw + 1) problems.push(`the page scrolls sideways: ${m.docW} over ${m.vw}`);
    }
    const shot = await page.screenshot({ path: `${DIR}/landline-${lang}-${w}.png` }); await test.info().attach(`landline-${lang}-${w}`, { body: shot, contentType: 'image/png' });
    const card = await line.evaluateHandle((el) => el.closest('section, article, [class*=card], [class*=plan]') ?? el.parentElement?.parentElement ?? el).then((h) => h.asElement()).catch(() => null);
    if (card) { const cs = await card.screenshot().catch(() => null); if (cs) await test.info().attach(`landline-card-${lang}-${w}`, { body: cs, contentType: 'image/png' }); }
  } finally { await ctx.close(); }
  console.log(`[LANDLINE] ${lang} ${w}: problems: ${problems.length ? problems.join(' || ') : 'none'}`); expect(problems, problems.join('\n')).toEqual([]);
});
