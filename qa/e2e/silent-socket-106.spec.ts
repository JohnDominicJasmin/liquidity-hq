import { test, expect } from '@playwright/test';
import { synthCombinedFrame } from '../syntheticMarket.mjs';
import { gotoGuarded } from './_shared';
import { installPaidAiFence } from './_no-paid-ai';

/* ROW 106 (P6): A PRICE SOCKET THAT IS OPEN BUT SILENT IS REPLACED. WRITTEN RULE (commit f3a66b335, lib/socketResume.ts): an OPEN price socket that has said nothing for 30 seconds is replaced (checked every 15 s while the page is visible); one that keeps speaking is left alone.
 *   S1 the first price socket speaks for 4 s, then stays OPEN and says nothing: within 75 s the page opens a second price socket
 *   S2 CONTROL: a socket that speaks every second: still ONE price socket after the same 75 s (so the count in S1 can only come from the silence)
 * Runner build, signed out, dispatch-only; the sockets are stand-ins, nothing reaches a venue. */
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

for (const silent of [true, false]) test(`${silent ? 'S1' : 'S2 CONTROL'} 1280: the price socket ${silent ? 'goes silent while open' : 'keeps speaking'}: ${silent ? 'a second one is opened within 75 s' : 'still one socket after 75 s'}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page);
  const sockets: Array<{ at: number; quietAfter: number | null }> = []; const t0 = Date.now();
  try {
    await page.routeWebSocket(/stream\.binance\.com/, (ws) => {
      let symbols: string[] = []; try { symbols = (new URL(ws.url()).searchParams.get('streams') ?? '').split('/').filter((s) => s.includes('@ticker')).map((s) => s.split('@')[0].toUpperCase()).filter(Boolean); } catch { /* none */ }
      if (symbols.length === 0) return;   /* not the price socket (no ticker stream): left alone */
      const first = sockets.length === 0; sockets.push({ at: Date.now() - t0, quietAfter: first && silent ? 4000 : null }); const born = Date.now();
      const emit = () => { if (first && silent && Date.now() - born > 4000) return; const now = Date.now(); for (const s of symbols) { try { ws.send(synthCombinedFrame(s, now)); } catch { /* gone */ } } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer)); page.once('close', () => clearInterval(timer));
    });
    await gotoGuarded(page, '/dashboard'); await page.waitForTimeout(75_000);
    console.log(`[P6] ${silent ? 'S1 silent first socket' : 'S2 control'}: price sockets opened ${sockets.length}, at seconds ${sockets.map((s) => Math.round(s.at / 1000)).join(', ')}`);
    expect(sockets.length, 'CONTROL: the page never opened a price socket').toBeGreaterThanOrEqual(1);
    if (silent) expect(sockets.length, 'an open but silent price socket was not replaced within 75 s').toBeGreaterThanOrEqual(2); else expect(sockets.length, 'a socket that keeps speaking was replaced').toBe(1);
  } finally { await ctx.close().catch(() => {}); }
});
