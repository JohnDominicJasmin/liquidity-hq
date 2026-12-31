/* QA: PROOF B-LITE, the failed-renewal banner, on the runner's LOCAL stack only (PM 2026-12-24: no write and no restore on the dev database).
 *
 * A failed renewal is two rows on the account (lib/whopGrant.ts, lib/paymentFailed.ts, app/api/subscription/route.ts):
 *   1. the subscription row: role pro, billing_provider whop, a paid period that ends within three days of the failure;
 *   2. the membership row of the account (webhook events, event `lhq.membership`) carrying `payment_failed_at`.
 * With both, GET /api/subscription says paymentFailed true (the role stays pro: a failed renewal changes no access) and every page shows the banner "Payment failed." with the link "Update card".
 * This spec writes exactly those two rows for fixture account A on the local database (service key of the local stack, which only the runner holds), reads the real route and the real page, and puts both rows back.
 *   R1  the route, with the real server: no failure marker = false (control); the marker with the period ending 1 day on = TRUE and role still pro; a marker older than the window (period end 5 days after it) = false; cancel at period end = false
 *   R2  the banner at 390, 768 and 1280 px, dark and light: visible, says the words, the link is inside the window, no sideways scroll, text and link contrast at least 4.5 : 1; pictures are attached
 * WHAT THIS CANNOT PROVE: a REAL failed renewal from Whop (the webhook that writes these rows), the email that goes with it, the one-email-per-period rule. It proves what the account shows once the two rows exist.
 * Skips unless the app points at the runner's local stack and holds its service key: it can never write to the dev or production project. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, FIXTURES, SUPABASE_URL } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE_URL.replace(/\/$/, ''));
const P = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_';
const DAY = 86_400_000;

test.describe('Proof B-lite: the failed-renewal banner (local stack)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!LOCAL || !KEY, 'local stack only: the app must point at 127.0.0.1 / localhost and hold the local service key (it never writes to the dev or production project)');
  test.describe.configure({ timeout: 300_000, retries: 0 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });

  const admin = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
  const rest = (path: string, init?: RequestInit) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...admin, ...(init?.headers as Record<string, string> | undefined) } });

  async function token(): Promise<string> {
    const g = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.aEmail, password: FIXTURES.aPassword }) });
    const j = await g.json() as { access_token?: string };
    if (!j.access_token) throw new Error(`account A could not sign in: HTTP ${g.status}`);
    return j.access_token;
  }
  const sub = async (base: string) => {
    const r = await fetch(`${base}/api/subscription`, { headers: { Authorization: `Bearer ${await token()}` } });
    return { status: r.status, body: await r.json() as { role?: string; paymentFailed?: boolean; provider?: string; currentPeriodEnd?: string | null; cancelAtPeriodEnd?: boolean } };
  };

  test('R1 + R2: two rows make the route say paymentFailed with the role still pro, and the banner reads right in six views', async ({ browser }, ti) => {
    const base = String(ti.project.use.baseURL ?? '').replace(/\/$/, '');
    expect(base, 'no base URL').not.toBe('');
    const id = FIXTURES.aId;
    expect(id, 'the id of account A').not.toBe('');
    const before = await (await rest(`${P}user_subscriptions?user_id=eq.${id}&select=*`)).json() as Array<Record<string, unknown>>;
    expect(before.length, 'account A has no subscription row on the local stack').toBe(1);
    const saved = before[0];
    const hash = `qa-blite-${Date.now()}`;
    const membership = (extra: Record<string, unknown>) => ({ payload_hash: hash, webhook_id: 'qa-blite', event: 'lhq.membership', resource_id: 'qa-blite-membership', body: { account_id: id, cancel_at_period_end: false, canceled_at: null, plan: 'monthly', ...extra } });
    const setRow = async (patch: Record<string, unknown>) => { const r = await rest(`${P}user_subscriptions?user_id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) }); expect(r.ok, `row update HTTP ${r.status}`).toBe(true); };
    const putMembership = async (extra: Record<string, unknown>) => { await rest(`${P}whop_webhook_events?payload_hash=eq.${hash}`, { method: 'DELETE' }); const r = await rest(`${P}whop_webhook_events`, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(membership(extra)) }); expect(r.ok, `membership row HTTP ${r.status} ${(await r.text()).slice(0, 120)}`).toBe(true); };
    const out: string[] = [];
    try {
      const failedAt = new Date().toISOString();
      await setRow({ role: 'pro', billing_provider: 'whop', current_period_end: new Date(Date.now() + DAY).toISOString() });
      /* R1 control: a paying account with NO failure marker */
      await putMembership({});
      const c0 = await sub(base); out.push(`no marker: ${JSON.stringify({ role: c0.body.role, provider: c0.body.provider, paymentFailed: c0.body.paymentFailed })}`);
      expect(c0.status).toBe(200); expect(c0.body.role, 'the account is not Pro before the failure: the control is not a paying account').toBe('pro'); expect(c0.body.provider).toBe('whop');
      expect(c0.body.paymentFailed, 'CONTROL: no failure marker must read false').toBe(false);
      /* the two rows of a failed renewal */
      await putMembership({ payment_failed_at: failedAt });
      const f = await sub(base); out.push(`failed: ${JSON.stringify({ role: f.body.role, paymentFailed: f.body.paymentFailed, end: f.body.currentPeriodEnd })}`);
      expect(f.body.paymentFailed, 'the two rows of a failed renewal must read paymentFailed true').toBe(true);
      expect(f.body.role, 'a failed renewal changes no access: the role stays pro').toBe('pro');
      /* the failure is closed by a later payment (period end moved at least two weeks on) and by a cancel */
      await setRow({ current_period_end: new Date(Date.now() + 5 * DAY).toISOString() });
      const renewed = await sub(base); out.push(`renewed (period end 5 days on): ${renewed.body.paymentFailed}`);
      expect(renewed.body.paymentFailed, 'a period end more than three days after the failure means someone paid since: no banner').toBe(false);
      await setRow({ current_period_end: new Date(Date.now() + DAY).toISOString() });
      await putMembership({ payment_failed_at: failedAt, cancel_at_period_end: true });
      const cancelled = await sub(base); out.push(`cancel at period end: ${cancelled.body.paymentFailed}`);
      expect(cancelled.body.paymentFailed, 'a customer who cancelled is not told their renewal failed').toBe(false);
      await putMembership({ payment_failed_at: failedAt });
      expect((await sub(base)).body.paymentFailed).toBe(true);

      /* R2: the banner, six views */
      const views: Array<[number, number, 'dark' | 'light']> = [[390, 844, 'dark'], [390, 844, 'light'], [768, 1024, 'dark'], [768, 1024, 'light'], [1280, 900, 'dark'], [1280, 900, 'light']];
      const bad: string[] = [];
      for (const [w, h, theme] of views) {
        const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme });
        const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
        try {
          await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
          const banner = page.locator('[data-testid="payment-failed-banner"]');
          await expect(banner, `${w} ${theme}: no banner`).toBeVisible({ timeout: 45_000 });
          const m = await page.evaluate(() => {
            const b = document.querySelector('[data-testid="payment-failed-banner"]') as HTMLElement;
            const t = b.querySelector('.notice-row-text') as HTMLElement; const a = b.querySelector('a') as HTMLElement;
            const lum = (c: string) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
            const bgOf = (el: HTMLElement) => { for (let e: HTMLElement | null = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const a = c.match(/[\d.]+/g)?.map(Number) ?? []; if (a.length >= 3 && (a.length < 4 || a[3] > 0.5)) return c; } return 'rgb(255,255,255)'; };
            const ratio = (el: HTMLElement) => { const l1 = lum(getComputedStyle(el).color), l2 = lum(bgOf(el)); const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1]; return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100; };
            const br = b.getBoundingClientRect(), ar = a.getBoundingClientRect(), tr = t.getBoundingClientRect();
            return { text: t.textContent?.trim(), link: a.textContent?.trim(), bannerRight: Math.round(br.right), linkRight: Math.round(ar.right), linkLeft: Math.round(ar.left), textCut: t.scrollWidth > t.clientWidth + 1, bannerH: Math.round(br.height), textRatio: ratio(t), linkRatio: ratio(a), pageW: document.documentElement.scrollWidth, W: innerWidth, textTop: Math.round(tr.top) };
          });
          out.push(`${w}px ${theme}: ${JSON.stringify(m)}`);
          /* 1 Jan (#3765 X3): in the grace the banner names the day and time Pro ends if the renewal stays unpaid; after it, "Payment failed and Pro has ended...". Both rows here are inside the grace. */
          if (!/^Payment failed\. If it stays unpaid, Pro ends on .+\d/.test(m.text ?? '')) bad.push(`${w} ${theme}: text "${m.text}"`);
          if (m.link !== 'Update card') bad.push(`${w} ${theme}: link "${m.link}"`);
          if (m.linkRight > w + 0.5 || m.linkLeft < -0.5 || m.bannerRight > w + 0.5) bad.push(`${w} ${theme}: banner or link outside the window (banner right ${m.bannerRight}, link ${m.linkLeft}-${m.linkRight})`);
          if (m.textCut) bad.push(`${w} ${theme}: text cut`);
          if (m.pageW > w + 0.5) bad.push(`${w} ${theme}: page ${m.pageW} wide in a ${w} window`);
          if (m.textRatio < 4.5) bad.push(`${w} ${theme}: text contrast ${m.textRatio}`);
          if (m.linkRatio < 4.5) bad.push(`${w} ${theme}: link contrast ${m.linkRatio}`);
          await ti.attach(`banner-${w}-${theme}.png`, { body: await page.screenshot({ type: 'png' }), contentType: 'image/png' });
        } finally { await ctx.close().catch(() => {}); }
      }
      console.log(`[BLITE]\n  ${out.join('\n  ')}`);
      expect(bad, 'the banner in six views').toEqual([]);
    } finally {
      /* PUT BACK: the row as it was, and the membership row removed */
      const keep: Record<string, unknown> = {}; for (const k of ['role', 'billing_provider', 'current_period_end', 'ls_status', 'plan']) if (k in saved) keep[k] = saved[k];
      await rest(`${P}user_subscriptions?user_id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(keep) }).catch(() => {});
      await rest(`${P}whop_webhook_events?payload_hash=eq.${hash}`, { method: 'DELETE' }).catch(() => {});
      console.log(`[BLITE] put back: ${JSON.stringify(keep)}`);
    }
  });
});
