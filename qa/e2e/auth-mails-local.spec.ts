/* THE FIVE SIGN-IN MAILS, IN FOUR LANGUAGES, ON THE LOCAL STACK'S OWN MAIL CATCHER (PM, 2 Jan 2027). The runner's local Supabase runs its real sign-in service (GoTrue) with the five texts of docs/email-templates filled in from qa/localdb/supabase/config.toml and every mail it sends is caught by the stack's mail catcher (mailpit, port 54324): nobody's inbox, no limit, nothing leaves the runner.
 * One account per saved language: ko, zh, ru, en and one with NO language saved (it must get English). For each account: the confirm-sign-up mail (real sign-up), the magic link, the reset-password mail, the change-email mail (to the new address) and, when this stack version supports it, the "password changed" notification.
 * Per mail: it ARRIVES (within 40 s), it is NOT EMPTY, the SUBJECT is exactly the language's subject of docs/email-templates/SUBJECTS.md, the TEXT is in the language (Hangul for ko, Han for zh, Cyrillic for ru, none of the three for en and for "no language"), nothing like {{ or <no value> shows, and the LINK works (a real GET on the sign-in service's verify address answers a redirect that carries a session or a code; the link is used once). Dispatch-only, local stack only. */
import { test, expect, type Browser } from '@playwright/test';
import { LOCAL, KEY, ANON, psql } from './_pay3583';
import { SUPABASE_URL, signedInContext } from './_auth';
import { createOwnAccount, dropOwnAccount } from './_ownAccount';

test.skip(!(LOCAL && KEY), 'local stack only');
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'no window needed'); });

const CATCHER = 'http://127.0.0.1:54324';
type Lang = 'ko' | 'zh' | 'ru' | 'en' | 'none';
const LANGS: Lang[] = ['ko', 'zh', 'ru', 'en', 'none'];
const SUBJECT: Record<string, Record<'ko' | 'zh' | 'ru' | 'en', string>> = {
  confirm: { ko: 'LiquidityHQ 가입 확인', zh: '确认您的 LiquidityHQ 注册', ru: 'Подтвердите регистрацию в LiquidityHQ', en: 'Confirm your LiquidityHQ account' },
  magic: { ko: 'LiquidityHQ 로그인 링크', zh: 'LiquidityHQ 登录链接', ru: 'Ссылка для входа в LiquidityHQ', en: 'Your LiquidityHQ sign-in link' },
  reset: { ko: 'LiquidityHQ 비밀번호 재설정', zh: '重置 LiquidityHQ 密码', ru: 'Сброс пароля LiquidityHQ', en: 'Reset your LiquidityHQ password' },
  change: { ko: 'LiquidityHQ 새 이메일 확인', zh: '确认 LiquidityHQ 新邮箱', ru: 'Подтвердите новую почту для LiquidityHQ', en: 'Confirm your new LiquidityHQ email' },
  changed: { ko: 'LiquidityHQ 비밀번호가 변경되었습니다', zh: '您的 LiquidityHQ 密码已更改', ru: 'Пароль LiquidityHQ изменён', en: 'Your LiquidityHQ password was changed' },
};
const SCRIPT = { ko: /[가-힯]/, zh: /[一-鿿]/, ru: /[Ѐ-ӿ]/ };
const want = (l: Lang) => (l === 'none' ? 'en' : l);
type Msg = { Subject: string; HTML: string; Text: string; To: Array<{ Address: string }> };
async function caught(to: string, subjectPart: string | null = null, timeoutMs = 40_000): Promise<Msg | null> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await fetch(`${CATCHER}/api/v1/search?query=${encodeURIComponent('to:' + to)}`).catch(() => null);
    if (r?.ok) { const j = (await r.json()) as { messages?: Array<{ ID: string; Subject: string }> }; for (const m of j.messages ?? []) { if (subjectPart && !m.Subject.includes(subjectPart)) continue; const d = await fetch(`${CATCHER}/api/v1/message/${m.ID}`); if (d.ok) return (await d.json()) as Msg; } }
    await new Promise((res) => setTimeout(res, 1500));
  }
  return null;
}
const auth = (path: string, body: unknown, token?: string, method = 'POST') => fetch(`${SUPABASE_URL}/auth/v1/${path}`, { method, headers: { apikey: ANON, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const stamp = Date.now().toString(36); const PW = 'Mail-test-' + stamp + '-Aa1!'; const PW2 = 'Mail-new-' + stamp + '-Bb2!'; const pause = (ms: number) => new Promise((res) => setTimeout(res, ms));
const emailOf = (l: Lang, tag: string) => `mail-${l}-${tag}-${stamp}@example.com`;
const problems: string[] = [];
function judge(tag: string, kind: string, l: Lang, m: Msg | null, clearMailbox = true) {
  void clearMailbox; const w = want(l) as 'ko' | 'zh' | 'ru' | 'en';
  if (!m) { problems.push(`${tag}: the ${kind} mail did not arrive`); console.log(`[MAIL] ${tag} ${kind}: NOT ARRIVED`); return null; }
  const body = (m.HTML || '') + ' ' + (m.Text || ''); const text = (m.Text || m.HTML || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const subjectOk = m.Subject === SUBJECT[kind][w]; const empty = (m.HTML || '').length < 300 && (m.Text || '').length < 40; const raw = /\{\{|<no value>|&lt;no value&gt;/.test(body);
  const scripts = (['ko', 'zh', 'ru'] as const).filter((s) => SCRIPT[s].test(text)); const langOk = w === 'en' ? scripts.length === 0 : scripts.length === 1 && scripts[0] === w;
  console.log(`[MAIL] ${tag} ${kind}: subject ${JSON.stringify(m.Subject)} ${subjectOk ? 'OK' : 'WRONG, wanted ' + JSON.stringify(SUBJECT[kind][w])}; html ${(m.HTML || '').length} chars, text ${(m.Text || '').length} chars ${empty ? 'EMPTY' : 'ok'}; scripts in the text ${JSON.stringify(scripts)} (wanted ${w}) ${langOk ? 'OK' : 'WRONG'}; raw template marks ${raw ? 'YES' : 'no'}; starts: ${JSON.stringify(text.slice(0, 90))}`);
  if (!subjectOk) problems.push(`${tag} ${kind}: subject ${JSON.stringify(m.Subject)}, wanted ${JSON.stringify(SUBJECT[kind][w])}`); if (empty) problems.push(`${tag} ${kind}: the mail is empty`); if (!langOk) problems.push(`${tag} ${kind}: the text is not ${w} (scripts found ${JSON.stringify(scripts)})`); if (raw) problems.push(`${tag} ${kind}: raw template marks show in the mail`);
  return m;
}
async function followLink(tag: string, kind: string, m: Msg | null) {
  if (!m) return null; const hrefs = [...(m.HTML || '').matchAll(/href="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, '&')).filter((h) => /\/auth\/v1\/verify/.test(h));
  if (!hrefs.length) { problems.push(`${tag} ${kind}: no sign-in link in the mail`); console.log(`[MAIL] ${tag} ${kind}: NO LINK`); return null; }
  const r = await fetch(hrefs[0], { redirect: 'manual' }); const loc = r.headers.get('location') ?? ''; const ok = (r.status === 302 || r.status === 303) && /access_token=|code=|message=Confirmation\+link\+accepted/.test(loc);
  console.log(`[MAIL] ${tag} ${kind}: link answers HTTP ${r.status}, redirect ${ok ? 'carries a session or a code' : 'DOES NOT (' + loc.replace(/(access_token|refresh_token|code)=[^&#]+/g, '$1=...').slice(0, 120) + ')'}`); if (!ok) problems.push(`${tag} ${kind}: the link does not work (HTTP ${r.status})`);
  return loc;
}
/** WHERE THE LINK LANDS (PM): the verify link is opened in a real browser window of the app. confirm (after a password sign-up) lands on /reset-password?pw=1, where the person CHOOSES the password: two password fields, an empty error line; the password is set there and the page goes on into the app. reset lands on /reset-password with the same two fields and an empty error line; a new password is set and the next sign-in with it works. The magic link goes straight into the app. The error line is always in the page (role alert): its VISIBLE TEXT is read, not its presence. */
async function land(browser: Browser, tag: string, kind: string, m: Msg | null, base: string, setPw?: string) {
  if (!m) return; const hrefs = [...(m.HTML || '').matchAll(/href="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, '&')).filter((h) => /\/auth\/v1\/verify/.test(h)); if (!hrefs.length) { problems.push(tag + ' ' + kind + ': no link to open'); return; }
  const ctx = await browser.newContext({ baseURL: base }); const page = await ctx.newPage(); const soft = async <T,>(p: Promise<T>, ms: number, dflt: T): Promise<T> => Promise.race([p.catch(() => dflt), new Promise<T>((res) => setTimeout(() => res(dflt), ms))]);
  try {
    await page.goto(hrefs[0], { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => undefined); await page.waitForTimeout(9000);
    const u = new URL(page.url()); const errText = ((await soft(page.locator('[data-testid="login-error"]').first().innerText(), 6000, '')) || '').trim(); const pwField = await soft(page.locator('input[type="password"]').count(), 6000, -1);
    console.log('[MAIL] ' + tag + ' ' + kind + ' LANDS on ' + u.origin + u.pathname + (u.search ? ' (query ' + u.search.replace(/(token|code|access_token)=[^&]+/g, '$1=...').slice(0, 80) + ')' : '') + '; password fields ' + pwField + '; error text ' + JSON.stringify(errText));
    if (kind === 'confirm' || kind === 'reset') {
      if (!/^\/reset-password/.test(u.pathname) || pwField !== 2 || errText !== '') problems.push(tag + ' ' + kind + ': lands on ' + u.pathname + ' with ' + pwField + ' password fields and error text ' + JSON.stringify(errText) + ', wanted /reset-password, 2 fields, empty error');
      if (kind === 'confirm' && !/[?&]pw=1/.test(u.search)) problems.push(tag + ' confirm: the address has no pw=1 (' + u.search.slice(0, 60) + ')');
      if (setPw && pwField === 2) {
        const btn = page.locator('.login-email-btn'); console.log('[MAIL] ' + tag + ' ' + kind + ' STEP 1 filling the two fields; button disabled before: ' + (await btn.isDisabled({ timeout: 5000 }).catch(() => '?'))); const fields = page.locator('input[type="password"]'); await fields.nth(0).fill(setPw, { timeout: 15_000 }); await fields.nth(1).fill(setPw, { timeout: 15_000 }); console.log('[MAIL] ' + tag + ' ' + kind + ' STEP 2 fields filled; button disabled now: ' + (await btn.isDisabled({ timeout: 5000 }).catch(() => '?')) + '; rules text: ' + JSON.stringify(((await page.locator('[class*=rule], [data-testid*=rule]').first().innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 120))); await btn.click({ timeout: 15_000 }); console.log('[MAIL] ' + tag + ' ' + kind + ' STEP 3 pressed'); await page.waitForTimeout(3500);
        const soft = async <T,>(p: Promise<T>, ms: number, dflt: T): Promise<T> => Promise.race([p.catch(() => dflt), new Promise<T>((res) => setTimeout(() => res(dflt), ms))]); const done = await soft(page.locator('.login-success').count(), 6000, -1); const err2 = ((await soft(page.locator('[data-testid="login-error"]').first().innerText(), 6000, '(page did not answer in 6 s)')) || '').trim(); await page.waitForTimeout(4000); const after = new URL(page.url()); console.log('[MAIL] ' + tag + ' ' + kind + ' STEP 4 after the press the page is on ' + after.pathname); if (/^\/reset-password/.test(after.pathname)) { const png = await page.screenshot({ timeout: 8000 }).catch(() => null); if (png) await test.info().attach('password-set-' + tag + '-' + kind, { body: png, contentType: 'image/png' }); } if (done === -1) console.log('[MAIL] ' + tag + ' ' + kind + ' note: the page was busy loading ' + after.pathname + ' and did not answer a read for 6 s (it had already left the password page)');
        console.log('[MAIL] ' + tag + ' ' + kind + ' password set: success block ' + done + ', error text ' + JSON.stringify(err2) + ', then on ' + after.pathname); if (/^\/reset-password/.test(after.pathname) || (err2 && !/did not answer/.test(err2))) problems.push(tag + ' ' + kind + ': setting the password did not finish (on ' + after.pathname + ', error ' + JSON.stringify(err2) + ')'); if (/^\/reset-password/.test(after.pathname)) problems.push(tag + ' ' + kind + ': still on /reset-password after the password was set');
      }
    } else if (kind === 'magic') { if (/^\/login/.test(u.pathname) || errText !== '') problems.push(tag + ' magic: lands on ' + u.pathname + ' (error text ' + JSON.stringify(errText) + '), wanted inside the app'); }
  } finally { await ctx.close().catch(() => undefined); }
}
test('CONTROL: the mail catcher runs and the local sign-in service is the one that sends', async () => {
  const r = await fetch(`${CATCHER}/api/v1/info`).catch(() => null); expect(r?.ok, 'the mail catcher (mailpit, 54324) is not running on this stack').toBe(true);
  const h = await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: ANON } }); console.log(`[MAIL] sign-in service health HTTP ${h.status}`); expect(h.ok).toBe(true);
  psql('delete from public.lhq_signup_ip_log');   /* the sign-up velocity hook allows 5 accounts per address per day: five are made here */
});
for (const l of LANGS) test(`mails for an account with saved language: ${l}`, async ({ browser }) => {
  test.setTimeout(300_000);
  const base = ((test.info().project.use as { baseURL?: string }).baseURL ?? 'http://localhost:3100').replace(/\/$/, ''); let cur = PW; let lnow: Lang = l; const rt = (p: string) => '?redirect_to=' + encodeURIComponent(base + p);
  const tag = l; const email = emailOf(l, 'a'); const wlang = l === 'none' ? undefined : l;
  const su = await auth('signup' + rt('/auth/callback?next=%2Fdashboard&pw=1'), { email, password: PW, ...(wlang ? { data: { lang: wlang } } : {}) }); console.log(`[MAIL] ${tag} sign-up HTTP ${su.status}`); expect(su.status, 'sign-up answered').toBeLessThan(300);
  const confirm = judge(tag, 'confirm', l, await caught(email, null)); await land(browser, tag, 'confirm', confirm, base, PW);
  const si = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PW }) }); const sj = (await si.json()) as { access_token?: string }; console.log(`[MAIL] ${tag} password sign-in after the confirm link: HTTP ${si.status}`); if (!sj.access_token) problems.push(`${tag}: no sign-in after the confirm link`);
  await fetch(`${CATCHER}/api/v1/messages`, { method: 'DELETE' });
  await pause(6000); const mg = await auth('otp' + rt('/auth/callback?next=%2Fdashboard'), { email, create_user: false }); console.log(`[MAIL] ${tag} magic link request HTTP ${mg.status}`); const magic = judge(tag, 'magic', l, await caught(email, null)); await land(browser, tag, 'magic', magic, base);
  await fetch(`${CATCHER}/api/v1/messages`, { method: 'DELETE' });
  await pause(6000); const rc = await auth('recover' + rt('/reset-password'), { email }); console.log(`[MAIL] ${tag} reset request HTTP ${rc.status}`); const reset = judge(tag, 'reset', l, await caught(email, null)); await land(browser, tag, 'reset', reset, base, PW2); cur = PW2;
  await fetch(`${CATCHER}/api/v1/messages`, { method: 'DELETE' });
  /* signed up in English, then Korean chosen in Settings (the app saves it with updateUser({ data: { lang } }), lib/useSaveLanguage.ts): the NEXT mail must be Korean */
  if (l === 'en') { await pause(6000); const s2 = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: cur }) }); const j2 = (await s2.json()) as { access_token?: string }; if (j2.access_token) { const pu = await auth('user', { data: { lang: 'ko' } }, j2.access_token, 'PUT'); console.log(`[MAIL] en then ko: language saved HTTP ${pu.status}`); await fetch(`${CATCHER}/api/v1/messages`, { method: 'DELETE' }); await auth('recover' + rt('/reset-password'), { email }); lnow = 'ko'; judge('en-then-ko', 'reset', 'ko', await caught(email, null)); await fetch(`${CATCHER}/api/v1/messages`, { method: 'DELETE' }); } else problems.push('en-then-ko: no session'); }
  const fresh = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: cur }) }); const fj = (await fresh.json()) as { access_token?: string };
  if (fj.access_token) {
    const newMail = emailOf(l, 'b'); const ch = await auth('user', { email: newMail }, fj.access_token, 'PUT'); console.log(`[MAIL] ${tag} change email request HTTP ${ch.status}`); const change = judge(tag, 'change', lnow, await caught(newMail, null)); await followLink(tag, 'change', change);
    await fetch(`${CATCHER}/api/v1/messages`, { method: 'DELETE' });
    const again = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: newMail, password: cur }) }); const aj = (await again.json()) as { access_token?: string };
    const tok = aj.access_token ?? fj.access_token; const addr = aj.access_token ? newMail : email;
    const pw = await auth('user', { password: cur + 'x' }, tok, 'PUT'); console.log(`[MAIL] ${tag} password change HTTP ${pw.status}`);
    const note = await caught(addr, null, 15_000);
    if (!note) console.log(`[MAIL] ${tag} changed: NO MAIL (this version of the stack ${process.env.MAIL_NOTIFICATION_EXPECTED === '1' ? 'was configured to send it and did not' : 'does not send the password-changed notification, or it is not configured'})`); else judge(tag, 'changed', lnow, note);
    if (!note && process.env.MAIL_NOTIFICATION_EXPECTED === '1') problems.push(`${tag} changed: no mail`);
  } else problems.push(`${tag}: no session for the change-email step`);
  await fetch(`${CATCHER}/api/v1/messages`, { method: 'DELETE' });
});
/* THE CHANGE-EMAIL MAIL THROUGH THE PAGE (PM): Settings > Account (components/ChangeEmail.tsx): type a new address, press the button; the page says where the link went; the service's mail(s) are caught; the link(s) are opened (with Auth's secure email change ON the address changes only after BOTH, the one to the new address and the one to the current); each lands back on /settings (redirect /auth/callback?next=/settings?email=1); afterwards the account's address is the new one and Settings shows it. */
test('change email through the Settings page: request, mail, link, back on Settings, new address shown', async ({ browser }) => {
  const own = await createOwnAccount('chg'); const newAddr = `qa-new-${stamp}@example.test`;
  const ctx = await signedInContext(browser, { email: own.email, password: own.password }, { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); const mine: string[] = [];
  try {
    await page.goto('/settings', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000);
    const box = page.locator('[data-testid="change-email"]'); const has = (await box.count()) > 0; console.log('[MAIL] page: the change-email block is on Settings: ' + has); if (!has) { problems.push('page change: no change-email block on Settings'); return; }
    await box.scrollIntoViewIfNeeded(); await box.locator('input[type="email"]').fill(newAddr); await box.locator('button.st-save-btn').click();
    const said = await box.locator('[role="status"]').first().innerText({ timeout: 25_000 }).catch(() => ''); const err = await box.locator('[data-testid="login-error"]').count(); console.log('[MAIL] page: after the press the page says ' + JSON.stringify(said.slice(0, 140)) + '; error block ' + err); if (!said || err) problems.push('page change: the page did not confirm the request (said ' + JSON.stringify(said.slice(0, 60)) + ', error ' + err + ')');
    const toNew = await caught(newAddr, null); const toOld = await caught(own.email, null, 15_000);
    console.log('[MAIL] page: mail to the new address ' + (toNew ? 'arrived' : 'DID NOT ARRIVE') + '; mail to the current address ' + (toOld ? 'arrived (secure email change ON)' : 'did not arrive (one-link change)'));
    judge('page', 'change', 'none', toNew); if (toOld) judge('page-current', 'change', 'none', toOld);
    for (const [name, m] of [['new address', toNew], ['current address', toOld]] as const) { if (!m) continue; const hrefs = [...(m.HTML || '').matchAll(/href="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, '&')).filter((h) => /\/auth\/v1\/verify/.test(h)); if (!hrefs.length) { problems.push('page change: no link in the mail to the ' + name); continue; }
      await page.goto(hrefs[0], { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => undefined); await page.waitForTimeout(8000); const u = new URL(page.url()); mine.push(u.pathname + u.search.replace(/(token|code)=[^&]+/g, '$1=...').slice(0, 60)); console.log('[MAIL] page: the link of the ' + name + ' lands on ' + u.pathname + u.search.slice(0, 60)); }
    const last = mine[mine.length - 1] ?? ''; if (!/^\/settings/.test(last)) problems.push('page change: the last link landed on ' + JSON.stringify(last) + ', wanted /settings');
    const admin = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${own.id}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } }); const aj = (await admin.json()) as { email?: string; new_email?: string | null }; console.log('[MAIL] page: the account address is now ' + (aj.email === newAddr ? 'the NEW one' : 'still the old one') + ' (pending: ' + JSON.stringify(aj.new_email ?? null) + ')'); if (aj.email !== newAddr) problems.push('page change: the address did not change (pending ' + JSON.stringify(aj.new_email ?? null) + ')');
    await page.goto('/settings', { waitUntil: 'domcontentloaded' }).catch(() => undefined); await page.waitForTimeout(8000); const shows = (await page.evaluate(() => document.body.innerText)).includes(newAddr); console.log('[MAIL] page: Settings shows the new address: ' + shows); if (!shows) problems.push('page change: Settings does not show the new address');
  } finally { await ctx.close().catch(() => undefined); await dropOwnAccount(own); }
});
test('RESULT: every mail of every language arrived, in its language, with a working link', async () => { console.log(`[MAIL] problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
