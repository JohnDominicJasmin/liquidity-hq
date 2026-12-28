/* ARENA STRATEGY CHECK, LIVE-PAGE PICTURES (PM, 28 Dec): one picture of the Arena for the EMA ribbon (nothing picked) and each of the 16 strategies, BTC on 5m, 15m, 1h and 4h and SOL on 15m, 1280 wide, dark, on the LIVE site, signed out. Reading only: it opens /arena and presses the strategy buttons of the page (a button press changes the page in the browser, nothing is sent or saved while signed out); no account, no AI call, nothing typed. The pictures are what any visitor sees. The TABLE (the strategy call box's verdict and reason per picture, which strategy buttons were offered) is signal data: it is written into one attachment, encrypted with a public key (hybrid RSA-OAEP + AES-256-GCM, the private key stays in QA's private folder); nothing about a strategy's call is printed in the log. Dispatch with base_url=https://liquidity-hq.com. */
import { test, expect } from '@playwright/test';
import { createCipheriv, publicEncrypt, randomBytes, constants } from 'node:crypto';
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 1_500_000 });
const PUB = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAqQY3ZTNwBppn/bLB6mgf
M0NnKeuff7jMsdmaGk8k578X/V5pSOSUhwXi4JKcgVLNgDbEsHCKU7XTwkZG/UGE
oeSRxiWG8Ymx1nADOyQOg9npxWRbTVEAGB79dywL6pubdBboT4ONVrbQy5O1RNiG
7f0ueY91GnabK8PzP3MxXTQOvSDU/pa8eoX6o/kR1aN42QJXbXNUbNZedsMVHMK1
qtvwoZVxnpC+joXe8FZ+a3EjJZFmNHYHjqVdW7KV9TM89uIYfHX1OPWDDAPRiKTB
6lYentbmPQPa1CwZbmaQW4H6dZRLtkvOQ7HNWjRLhCVHxJuXjk8mIkergCoLY/gN
yjhwnU7f7KIscZQbgaD3AiEYcM+IyNeLNe+2LanNhvJBDRYUjUvDBv2o+cIAfMja
hLGFhw2VgdFNCu+0ERu+ZiEync+DoCe1sZhDv2LEC699ttJcJGc8S/8X73iA0gm8
llM67aGJWLh3FugD5A1lF5Gg0zJZo7n9T3Mj4SLg70JZAgMBAAE=
-----END PUBLIC KEY-----`;
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];
const SETS: Array<[string, string]> = [['btc', '5m'], ['btc', '15m'], ['btc', '1h'], ['btc', '4h'], ['sol', '15m']];
const seal = (obj: unknown): string => { const key = randomBytes(32), iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv); const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]); return JSON.stringify({ k: publicEncrypt({ key: PUB, padding: constants.RSA_PKCS1_OAEP_PADDING }, key).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') }); };
for (const [coin, tf] of SETS) test(`live pictures ${coin} ${tf}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); localStorage.setItem('theme', 'dark'); } catch { /* private */ } });
  const page = await ctx.newPage(); const rows: unknown[] = [];
  try {
    await page.goto(`/arena?coin=${coin}&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await expect(page.locator('[data-arena-part="verdict-row"]').first()).toBeVisible({ timeout: 45_000 }); await page.waitForTimeout(12_000);
    const info = async (id: string, offered: boolean, picked: boolean) => ({ coin, tf, strategy: id, offered, picked, verdict: await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null), reason: await page.locator('[data-testid="strategy-call-reason"]').first().innerText().catch(() => null), box: await page.locator('[data-testid="strategy-call-box"]').first().innerText().catch(() => null), at: new Date().toISOString() });
    await test.info().attach(`pic-${coin}-${tf}-ribbon`, { body: await page.screenshot(), contentType: 'image/png' }); rows.push(await info('ribbon', true, true));
    const enabled = new Set(await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').evaluateAll((els) => els.filter((e) => !(e as HTMLButtonElement).disabled).map((e) => e.getAttribute('data-arena-strategy') ?? '')));
    for (let i = 0; i < IDS.length; i++) {
      const id = IDS[i]; const tag = `s${String(i + 1).padStart(2, '0')}`;
      if (!enabled.has(id)) { rows.push(await info(id, false, false)); continue; }
      let picked = true; try { const btn = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first(); await btn.scrollIntoViewIfNeeded({ timeout: 5_000 }); await page.waitForTimeout(400); await btn.click({ timeout: 10_000 }); } catch { picked = false; }
      await page.waitForTimeout(7_000);
      await test.info().attach(`pic-${coin}-${tf}-${tag}`, { body: await page.screenshot(), contentType: 'image/png' });
      rows.push(await info(id, true, picked));
    }
    /* the report keeps image attachments as files; the sealed table travels as a file with an image type (it is not an image; the private key opens it) */
    await test.info().attach(`tbl-${coin}-${tf}`, { body: Buffer.from(seal(rows)), contentType: 'image/png' });
    console.log(`[LIVEPICS] ${coin} ${tf}: pictures taken, table sealed`);
  } finally { await ctx.close().catch(() => undefined); }
});
