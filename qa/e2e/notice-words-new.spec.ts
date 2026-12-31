import { test, expect } from '@playwright/test';
import { SUPABASE_URL, signedInContext } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { createOwnAccount, dropOwnAccount, type OwnAccount } from './_ownAccount';

/* THE NO-TRIAL NOTICE IN FOUR LANGUAGES AT 390 AND 360 (QA, 1 Jan, PM's ask): is the two-line row cut? LOCAL STACK ONLY (runner database, labels table lhq_dev_labels). WORDS = 'now' keeps what the runner holds (the shipped defaults and 20261230o); WORDS = 'new' stores the owner's new words first. */
const WORDS = 'new' as 'now' | 'new';
const NEW: Record<string, string> = {
  en: "You're on Free. The free trial is given once per person and not to temporary emails.",
  ko: '지금은 Free입니다. 무료 체험은 1인 1회이며 임시 이메일은 제외됩니다.',
  zh: '您现在使用 Free。免费试用每人仅限一次，不提供给临时邮箱。',
  ru: 'У вас Free. Пробный период: один раз на человека, не для временных адресов.',
};
test.skip(!LOCAL || !KEY, 'local stack only');
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ mode: 'serial', retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[NOTICE] ${WORDS}: ${s}`);
const made: OwnAccount[] = [];
test.afterAll(async () => { for (const a of made) await dropOwnAccount(a).catch(() => undefined); });
test.beforeAll(() => {
  const cur = psql(`select locale || ': ' || value from ${P}labels where key = 'NO_TRIAL_NOTICE' order by locale`); say(`stored before: ${cur.out.replace(/\n/g, ' | ')}`);
  /* the new words are stored by the runner's own setup script BEFORE the server starts (the server keeps its labels for 10 minutes, so a later write would not show): here they are only checked */
  if (WORDS === 'new') for (const [loc, v] of Object.entries(NEW)) expect(psql(`select value from ${P}labels where key = 'NO_TRIAL_NOTICE' and locale = '${loc}'`).out, `the runner database does not hold the new ${loc} words`).toBe(v);
  say(`stored now: ${psql(`select locale || ': ' || value from ${P}labels where key = 'NO_TRIAL_NOTICE' order by locale`).out.replace(/\n/g, ' | ')}`);
});

for (const lang of ['en', 'ko', 'zh', 'ru'] as const) for (const w of [390, 360]) test(`notice ${lang} ${w}`, async ({ browser }, ti) => {
  const a = await createOwnAccount(`nt${lang}`); made.push(a); expect(psql(`update ${P}user_settings set language = '${lang}' where user_id = '${a.id}'`).ok, 'could not set the account language').toBe(true);
  const ctx = await signedInContext(browser, { email: a.email, password: a.password }, { viewport: { width: w, height: 844 }, theme: 'dark', context: { hasTouch: true, isMobile: true, locale: lang === 'zh' ? 'zh-CN' : lang === 'ko' ? 'ko-KR' : lang === 'ru' ? 'ru-RU' : 'en-US', timezoneId: 'UTC' } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, lang);
  try {
    const page = await ctx.newPage(); await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(10_000);
    const row = page.getByTestId('no-trial-notice'); expect(await row.count(), 'the notice is not on the page').toBe(1);
    const m = await row.evaluate((el) => {
      const txt = el.querySelector('.notice-row-text') as HTMLElement | null; const link = el.querySelector('a') as HTMLElement | null; const btn = el.querySelector('button') as HTMLElement | null; const vis = (e: HTMLElement | null) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth + 0.5; };
      const cs = txt ? getComputedStyle(txt) : null; const lh = cs ? parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2 : 0;
      let natural = 0, lines = 0; if (txt) { const c = txt.cloneNode(true) as HTMLElement; c.style.cssText += ';-webkit-line-clamp:unset;line-clamp:unset;max-height:none;overflow:visible;display:block;height:auto;position:absolute;visibility:hidden;width:' + txt.getBoundingClientRect().width + 'px'; txt.parentElement!.appendChild(c); natural = c.getBoundingClientRect().height; c.remove(); lines = lh ? Math.round(natural / lh) : 0; }
      return { text: txt?.innerText ?? '', scrollH: txt?.scrollHeight ?? 0, clientH: txt?.clientHeight ?? 0, naturalH: Math.round(natural), lineH: Math.round(lh), naturalLines: lines, clamp: cs ? `${cs.getPropertyValue('-webkit-line-clamp')}/${cs.overflow}/${cs.display}` : '', rowH: Math.round(el.getBoundingClientRect().height), linkVisible: vis(link), closeVisible: vis(btn), docW: document.documentElement.scrollWidth, rowScrollW: (el as HTMLElement).scrollWidth, rowClientW: (el as HTMLElement).clientWidth };
    });
    const cut = m.naturalH > m.clientH + 1 || m.scrollH > m.clientH + 1; say(`${lang} ${w}: ${cut ? 'CUT' : 'FITS'}; text "${m.text}"; scrollHeight ${m.scrollH} clientHeight ${m.clientH} natural ${m.naturalH} (${m.naturalLines} lines of ${m.lineH}px); clamp ${m.clamp}; row ${m.rowH}px; link ${m.linkVisible} close ${m.closeVisible}; page width ${m.docW}`);
    await ti.attach(`notice-${WORDS}-${lang}-${w}`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: w, height: 260 } }), contentType: 'image/png' });
    expect(m.linkVisible && m.closeVisible, 'the Upgrade link or the close button is not visible').toBe(true);
    if (WORDS === 'new') expect(m.text.replace(/\s+/g, ' ').trim(), 'the stored words are not what the page shows').toBe(NEW[lang]);
  } finally { await ctx.close().catch(() => undefined); }
});
