/* #2947 on the qa site (QA): the seven changed job routes refuse a call with no header and one with the secret only in the address. Nothing runs: no call carries the real secret. */
import { test, expect } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL ?? '';
test.skip(!BASE, 'dispatch-only: -f base_url=<qa site>');

test('job routes refuse without the header', async ({ playwright }) => {
  const api = await playwright.request.newContext({ baseURL: BASE, httpCredentials: { username: 'team', password: process.env.SITE_GATE_PASSWORD ?? '', origin: BASE, send: 'always' } });
  const control = await api.get('/api/version');
  console.log(`[C] version ${await control.text()}`);
  for (const p of ['alert-outcomes/resolve', 'macro-alert', 'ops/spike-alert', 'signals/track', 'strategies/track', 'telegram/alert', 'telegram/setup-webhook']) {
    const a = await api.get(`/api/${p}`); const b = await api.get(`/api/${p}?secret=not-the-secret`); const c = await api.get(`/api/${p}`, { headers: { 'x-cron-secret': 'not-the-secret' } });
    const body = (await a.text()).slice(0, 60);
    console.log(`[C] ${p}: no header ${a.status()} ${body} | address only ${b.status()} | wrong header ${c.status()}`);
    expect.soft([a.status(), b.status(), c.status()], p).toEqual([401, 401, 401]);
    expect.soft(body, `${p}: this is the site gate, not the route`).not.toContain('Authentication required');
  }
  await api.dispose();
});
