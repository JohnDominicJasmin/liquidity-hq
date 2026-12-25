import { test, expect, type Route } from '@playwright/test';
import { open, say } from './_nav';

/* P5a, THE RACE MADE CERTAIN (#3619; PM, 26 Dec): "hold the answer until maintenance is on, then release it". On a fresh load the market reads start BEFORE the config answer. Each cell holds one first read
 * (every request to it waits at the page's network layer), lets the config answer "maintenance", waits until the maintenance screen is up plus a margin, THEN releases the read with a valid body, and counts what the
 * app asks next. WRITTEN RULE: after the config says maintenance, no data request leaves.
 *   R1 the klines read of the Bybit-only coins is held -> after the release no /api/proxy?type=recent-trade (the red of run 51820243798)
 *   R2 the Bybit tickers read is held and then ANSWERED WITH AN ERROR (the failed branch) -> after the release no /api/funding (guard of the failed branch)
 *   R3 the Bybit tickers read is held and then answered with a good list (the success branch) -> after the release no /api/proxy?type=binance-futures-24hr (guard before the Binance-only read)
 *   each cell has its CONTROL run: the same hold and release with the config saying NOT maintenance: the next request must leave (so the hold really sits in front of that chain and the count can be non-zero).
 *   A cell that held nothing fails (it would be a pass about nothing). Runs on a runner build; the config answer and the held reads are stubbed. */
const MAINT = { maintenanceMode: true, announcementBanner: null, featureFlags: { grok: true, telegram: true } };
const OPEN = { maintenanceMode: false, announcementBanner: null, featureFlags: { grok: true, telegram: true } };
const klines = () => ({ retCode: 0, result: { list: Array.from({ length: 121 }, (_, i) => { const t = Date.now() - i * 900_000, p = 100 + (i % 7); return [String(t), String(p), String(p + 1), String(p - 1), String(p), '10', '1000']; }) } });

type Cell = { id: string; hold: RegExp; status?: number; body: () => unknown; follows: RegExp[]; what: string };
const CELLS: Cell[] = [
  { id: 'R1', hold: /\/api\/market\/klines\?/, body: klines, follows: [/type=recent-trade/], what: 'the klines read, then the recent-trade read' },
  { id: 'R2', hold: /\/api\/proxy\?type=bybit-tickers/, status: 502, body: () => ({ error: 'down' }), follows: [/\/api\/funding/], what: 'the Bybit tickers read (answered with an error), then the funding read' },
  { id: 'R3', hold: /\/api\/proxy\?type=bybit-tickers/, body: () => ({ result: { list: [] } }), follows: [/type=binance-futures-24hr/], what: 'the Bybit tickers read (answered with a list), then the Binance-only read' },
];

for (const c of CELLS) for (const w of [390, 1280]) for (const maintenance of [false, true]) {
  test(`${c.id} ${w}${maintenance ? '' : ' CONTROL (not maintenance)'}: ${c.what}: held until ${maintenance ? 'maintenance is on' : '4 s after load'}, then released`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'out', w, w === 390 ? 844 : 900);
    try {
      let release!: () => void; const gate = new Promise<void>((r) => { release = r; }); let held = 0; let released = false; const after: string[] = [];
      await page.route('**/api/config', async (r) => { await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(maintenance ? MAINT : OPEN) }); });
      await page.route((u) => c.hold.test(u.pathname + u.search), async (r: Route) => { held++; await gate; await r.fulfill({ status: c.status ?? 200, contentType: 'application/json', body: JSON.stringify(c.body()) }); });
      page.on('request', (rq) => { const u = rq.url().replace(/^https?:\/\/[^/]+/, ''); if (released && /\/api\//.test(u) && !/\/api\/config(\?|$)/.test(u) && c.follows.some((f) => f.test(u))) after.push(u.slice(0, 90)); });
      await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      if (maintenance) await expect(page.getByText(/down for maintenance/i).first(), 'the maintenance screen did not show').toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(maintenance ? 2500 : 4000);
      const heldNow = held; released = true; release(); await page.waitForTimeout(6000);
      say(`${c.id} race`, w, maintenance ? after.length === 0 && heldNow > 0 : after.length > 0 && heldNow > 0, `${maintenance ? 'maintenance' : 'control'}: ${heldNow} request(s) held, ${after.length} follow-up request(s) after the release: ${after.slice(0, 4).join(' ; ')}`);
      expect(heldNow, 'CONTROL: nothing was held, so the cell proves nothing').toBeGreaterThan(0);
      if (maintenance) expect(after, 'the app kept asking for data after the config said maintenance and the held read was released').toEqual([]);
      else expect(after.length, 'CONTROL: with no maintenance the next request of the chain must leave after the release (the hold sits in front of the chain)').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
