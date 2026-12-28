/* PAID-READ SLOT RECORDER (QA, 28 Dec; PM's format in the paid-reads README, "Recording the request bodies"). ONE probe (not a slot of the private list): the Arena is set to plain defaults, the page's market data is allowed to load, a block is installed on POST /api/grok BEFORE anything is pressed, Quick is pressed, the page's request body is caught and the request is ABORTED: it never leaves the browser, no AI call, no use counted, nothing saved to the account.
 * THE PROOF COMES FIRST: after the press the spec checks that no request to /api/grok finished or reached the server and that the daily usage row of the account is unchanged; if not, it stops and saves nothing.
 * The body (no headers, no account id) goes with the browser clock time of the press and a table of every key of body.context: "filled", "-" or "stand-in"; the notes say which source answered what to the runner (type and status only). Everything is written into ONE attachment, hybrid-encrypted (RSA-OAEP + AES-256-GCM) to PM's public key; the log shows only a count.
 * LOCAL BUILD ON THE RUNNER, Pro fixture account on the throwaway database. The saved strategy of the account is put back at the end. */
import { test, expect } from '@playwright/test';
import { createCipheriv, publicEncrypt, randomBytes, constants } from 'node:crypto';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 600_000 });
const PUB = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA0rUc22HodQnAy3v7exME
LWYso7rKUO21oZQkEEC1wEmE8v5pkrEEGARfCdE8hamwPJhOLJMZlEece0KNN6oU
pPKwh6jClbB0TzTB3WbKLqNAnv3TeX7fWfu9V4RmzZ72xegkJgug4JS4YVqFRzr2
NvKxgMwggTqu9EPoQmYuCHrhjAQwtBihPX3IjtQNlL5B41Q1pt/ZWHuwAhMMiebc
C+OP7vUvoFlmhWKUtov345L/TfnnY0xkJ2YgoSehj3WrXrT1TwLJUhjFNBRoiaBC
soiqNzn81y6YlLtdBLNndA95rgAUwf6JkRhVuryfGXJy2DzKmhsSrNcjgrdobe7s
CF/W9qZimm5wOPou6leAtDQrU+KJTJBOrTFY/6thhagmXb4VarK1JqQzMflSgrjp
Cafh0B1A4WeeblLiLZTJHVk4sIiY7ee3TGx6gdskC78r5+iITwB532VxUjutIf4b
XYWtLbtqukRx+XyJk6jfeKeBUPxAm2rnjmfdZ1IIvCgJAgMBAAE=
-----END PUBLIC KEY-----`;
/* A NEUTRAL PROBE, NOT A SLOT: the slot list is private and must not appear in a public repository, so this run uses the plain defaults (BTC, 1h, no strategy picked). What it answers is which of the page's fields a runner can fill; the real slots are recorded with the same spec once PM names a way to hand a slot to the runner without putting it in the repository. */
const SLOT = { n: 0, mode: 'quick', strategy: null as string | null, coin: 'btc', tf: '1h', stricter: false, selection: [] as string[] };
const seal = (obj: unknown): string => { const key = randomBytes(32), iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv); const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]); return JSON.stringify({ k: publicEncrypt({ key: PUB, padding: constants.RSA_PKCS1_OAEP_PADDING }, key).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') }); };

test('record the request body of slot 1 (Quick), the request blocked before it leaves', async ({ browser }) => {
  const uid = (await tokenOf('a')).user.id; const day = new Date().toISOString().slice(0, 10);
  const usage = async () => JSON.stringify(await rest(`${P}grok_usage?user_id=eq.${uid}&date=eq.${day}&select=quick_count,deep_count,chat_count`).then((r) => r.json()).catch(() => null));
  const before = await usage();
  await clearSavedStrategyOfA();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage();
  const sources: string[] = []; page.on('response', (r) => { try { const u = new URL(r.url()); if (u.pathname === '/api/proxy') sources.push(`proxy ${u.searchParams.get('type')}: ${r.status()}`); else if (u.pathname.startsWith('/api/market/') || u.pathname === '/api/funding') sources.push(`${u.pathname}${u.searchParams.get('source') ? ' source=' + u.searchParams.get('source') : ''}: ${r.status()}`); } catch { /* ignore */ } });
  let caught: { body: unknown; atMs: number } | null = null; let finished = 0, failed = 0, started = 0;
  page.on('request', (rq) => { if (new URL(rq.url()).pathname === '/api/grok' && rq.method() === 'POST') started++; });
  page.on('requestfinished', (rq) => { if (new URL(rq.url()).pathname === '/api/grok') finished++; });
  page.on('requestfailed', (rq) => { if (new URL(rq.url()).pathname === '/api/grok') failed++; });
  try {
    await gotoSignedIn(page, `/arena?coin=${SLOT.coin}&tf=${SLOT.tf}`); await page.waitForTimeout(8000);
    if (SLOT.strategy) { if ((await enabledStrategyIds(page)).includes(SLOT.strategy)) await pickStrategy(page, SLOT.strategy); else throw new Error('the strategy is not offered on this coin and timeframe'); }
    await page.waitForTimeout(45_000);   // the page's market data loads
    /* THE BLOCK, BEFORE ANY PRESS */
    await page.route((u) => u.pathname === '/api/grok', async (route) => { const rq = route.request(); if (rq.method() === 'POST' && !caught) caught = { body: rq.postDataJSON(), atMs: Date.now() }; await route.abort('blockedbyclient'); });
    await expect(page.locator('button.arena-quick-btn')).toBeEnabled({ timeout: 60_000 }); await page.locator('button.arena-quick-btn').click(); await page.waitForTimeout(8000);
    const after = await usage();
    if (!caught) { const bad = Array.from(new Set(sources)).filter((s) => !/: 200$/.test(s)); const txt = (await page.locator('body').innerText().catch(() => '')).split('\n').filter((l) => /unavailable|error|limit|failed|try again|refus|not available|sign in|upgrade/i.test(l)).slice(0, 12).map((l) => l.trim().slice(0, 160)); console.log(`[PROBE] no request was made on the press. sources that did not answer 200: ${JSON.stringify(bad)}; page lines: ${JSON.stringify(txt)}; started ${started} failed ${failed} finished ${finished}`); await test.info().attach('probe-page', { body: await page.screenshot(), contentType: 'image/png' }); }
    /* THE PROOF: nothing left the browser, nothing was counted */
    expect(caught, 'the block caught no request body: the press did not send one').not.toBeNull();
    expect(finished, 'a request to /api/grok FINISHED although it was blocked: stop, nothing is saved').toBe(0);
    expect(after, 'the daily usage of the account changed although the request was blocked: stop, nothing is saved').toBe(before);
    const b = (caught as unknown as { body: { context?: Record<string, unknown> }; atMs: number }).body; const atMs = (caught as unknown as { atMs: number }).atMs;
    const ctxKeys = Object.keys(b.context ?? {}); const fields: Record<string, string> = {};
    for (const k of ctxKeys) { const v = (b.context as Record<string, unknown>)[k]; fields[k] = v == null || v === '' || v === '-' || (Array.isArray(v) && v.length === 0) ? '-' : 'filled'; }
    const notes = [`requests started ${started}, failed (blocked) ${failed}, finished ${finished}; usage row unchanged`, ...Array.from(new Set(sources)).filter((s) => !/: 200$/.test(s))];
    const file = { slot: SLOT.n, recordedAtMs: atMs, page: { coin: SLOT.coin, tf: SLOT.tf, strategy: SLOT.strategy, mode: SLOT.mode, stricter: SLOT.stricter, selection: SLOT.selection, locale: 'en' }, body: b, fields, notes };
    await test.info().attach('probe-000', { body: Buffer.from(seal(file)), contentType: 'image/png' });
    console.log('[PROBE] 1 body recorded, request blocked, proof clean');
  } finally { await ctx.close().catch(() => undefined); await clearSavedStrategyOfA().catch(() => undefined); }
});
