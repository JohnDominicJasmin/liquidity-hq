/* K7 CONTROL (PM, 26 Dec): the same form sign-in as K7 of arena-device-clock-3530, once with NORMAL storage and once with storage that refuses sb-* writes, on the same build and stack.
 * Prints, for each: where the page is after the submit, the error text under the form, and every /auth/v1/token answer (status). Dispatch-only (QA_SWEEP), project desktop.
 *   C1 normal storage: the sign-in leaves /login (if it does not, the form step on this stack is the problem, not the storage)
 *   C2 storage refusing sb-* writes: the sign-in leaves /login */
import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { newContext, stubCaptcha, signInThroughTheForm } from './_clock3530';

test.describe('K7 control: form sign-in with normal and with refused storage', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
  test.describe.configure({ timeout: 180_000, retries: 0 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one viewport is enough'); });

  const run = async (browser: import('@playwright/test').Browser, label: string, refuse: boolean) => {
    const ctx = await newContext(browser, refuse ? () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k: string, v: string) { if (String(k).startsWith('sb-')) throw new DOMException('QuotaExceededError', 'QuotaExceededError'); return set.call(this, k, v); }; } : undefined);
    try {
      await stubCaptcha(ctx);
      const p: Page = await ctx.newPage(); const tokens: string[] = [];
      p.on('response', (r) => { if (/\/auth\/v1\/token/.test(r.url())) tokens.push(`${r.status()} ${new URL(r.url()).searchParams.get('grant_type')}`); });
      let left = true; await signInThroughTheForm(p).catch(() => { left = false; });
      const after = await p.evaluate(() => ({ url: location.pathname, formError: (document.querySelector('[role=alert], .form-error, .auth-error, [data-testid*=error]') as HTMLElement | null)?.innerText?.slice(0, 120) ?? null, pro: !!document.querySelector('.plan-badge-pro') }));
      console.log(`[K7CTL] ${label}: left /login ${left}; page ${JSON.stringify(after)}; /auth/v1/token answers ${JSON.stringify(tokens)}`);
      return left;
    } finally { await ctx.close().catch(() => {}); }
  };
  test('C1. normal storage: the form sign-in leaves /login', async ({ browser }) => { expect(await run(browser, 'normal storage', false), 'normal storage never left /login').toBe(true); });
  test('C2. storage refusing sb-* writes: the form sign-in leaves /login', async ({ browser }) => { expect(await run(browser, 'refused storage', true), 'refused storage never left /login').toBe(true); });
});
