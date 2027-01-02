/* A5 (PM, 2 Jan 2027): the figures the Arena shows equal the exchange's at the same minute. Hosted on a deployed test site, Pro, Arena BTC 1h. FIRST HALF: the page's price, open interest (1h change), funding rate and VWAP are read from the page; in the same minute the SAME figures are read from the exchange the page names (Bybit, public endpoints, read INSIDE a browser page so the runner's server-side stand-ins cannot answer) and printed side by side with the difference. LIMITS (PM): price 0.1 %, VWAP 0.2 % (the page's own formula: the newest 100 15-minute candles, typical price x base volume), open interest 1 percentage point on the 1 h change, funding equal to the shown decimals (0.0001 %). The liquidation levels are our own estimate: there only "shown, called an estimate, with an age" is judged (the /liq page). SECOND HALF: the same page with the open-interest sources answered 503 in the browser: the open-interest cell must say that it is not available (never a number as if it were live). If the exchange cannot be reached from the runner the table says so and the pair is not judged (NOT PROVEN, printed). Read only. Proves no unit test. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY } from './_auth';
test.skip(!process.env.E2E_BASE_URL || !AUTH_READY, 'a deployed test site with fixtures');
test.describe.configure({ retries: 0, timeout: 600_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[A5LIVE] ${s}`);
const table: string[] = []; const problems: string[] = []; const notes: string[] = [];
const num = (s: string | undefined | null) => (s == null ? null : Number(String(s).replace(/[^0-9eE+\-.]/g, '')));
test('A5 first half: the figures against the exchange, and the liquidation estimate', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); const page = await ctx.newPage();
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(30_000);
    const shown = await page.evaluate(() => { const strip = (document.querySelector('.arena-mkt-strip') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? ''; const head = (document.querySelector('.arena-head-price') as HTMLElement | null)?.innerText ?? ''; const body = document.body.innerText.replace(/\s+/g, ' '); const age = /(Delayed as of [^A-Za-z]{0,12}[AP]M|updated [^.]{0,30}ago|as of [0-9: ]+[AP]M)/i.exec(body)?.[0] ?? null; return { strip, head, age, at: Date.now() }; });
    const vwapShown = num(/VWAP ⓘ \$([0-9,]+\.?[0-9]*)/.exec(shown.strip)?.[1]); const oiShown = num(/Open Interest \(1h\) ⓘ ([+\-−]?[0-9.]+)%/.exec(shown.strip.replace('−', '-'))?.[1]); const fundShown = num(/Funding Rate ⓘ ([+\-−]?[0-9.]+)%/.exec(shown.strip.replace('−', '-'))?.[1]); const priceShown = num(shown.head);
    say(`page: price ${priceShown}, VWAP ${vwapShown}, OI 1h ${oiShown} %, funding ${fundShown} %, age text ${JSON.stringify(shown.age)}; strip: ${JSON.stringify(shown.strip.slice(0, 160))}`);
    /* the exchange, read from a blank page (the server-side stand-ins of the run never see it) */
    const blank = await ctx.newPage(); await blank.goto('about:blank');
    const ex = await blank.evaluate(async () => {
      const get = async (u: string) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(12_000) }); return { status: r.status, body: await r.json().catch(() => null) as unknown }; } catch (e) { return { status: 0, body: String(e).slice(0, 80) as unknown }; } };
      const okx = await get('https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT-SWAP'); const t = await get('https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT'); const k = await get('https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=15&limit=121'); const o = await get('https://api.bybit.com/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=1h&limit=3');
      return { okx, t, k, o, at: Date.now() };
    });
    const tk = (ex.t.body as { result?: { list?: Array<{ lastPrice: string; fundingRate: string }> } } | null)?.result?.list?.[0]; const kl = (ex.k.body as { result?: { list?: string[][] } } | null)?.result?.list; const oi = (ex.o.body as { result?: { list?: Array<{ openInterest: string }> } } | null)?.result?.list;
    say(`exchange (Bybit) HTTP: tickers ${ex.t.status}, kline ${ex.k.status}, open interest ${ex.o.status}; read ${Math.round((ex.at - shown.at) / 1000)} s after the page`);
    const okxLast = Number((ex.okx.body as { data?: Array<{ last: string }> } | null)?.data?.[0]?.last); const nearOkx = Number.isFinite(okxLast) && tk && Math.abs(Number(tk.lastPrice) / okxLast - 1) <= 0.02; say(`other venue (OKX) last ${okxLast}; Bybit last ${tk?.lastPrice}; within 2 %: ${nearOkx}`);
    if (!tk || !kl || kl.length < 100 || Number(tk.lastPrice) === 69000 || !nearOkx) { table.push('NO SOURCE: the exchange read is empty, is the stand-in 69000 or is more than 2 % from the other venue (Bybit answered ' + `${ex.t.status}/${ex.k.status}/${ex.o.status}` + '): the figures are NOT PROVEN here; the page values printed above are the product\'s own'); notes.push('exchange not reached'); }
    else {
      const all = [...kl].reverse(); const last100 = all.slice(-100); let tpv = 0, vol = 0; for (const x of last100) { const h = Number(x[2]), l = Number(x[3]), c = Number(x[4]), v = Number(x[5]); tpv += ((h + l + c) / 3) * v; vol += v; } const vwapEx = vol > 0 ? tpv / vol : null;
      const priceEx = Number(tk.lastPrice); const fundEx = Number(tk.fundingRate) * 100; const oiEx = oi && oi.length >= 2 ? (Number(oi[0].openInterest) / Number(oi[1].openInterest) - 1) * 100 : null;
      const pct = (a: number | null, b: number | null) => (a != null && b != null && b !== 0 ? Math.abs(a / b - 1) * 100 : null);
      const rows: Array<[string, number | null, number | null, string, boolean | null]> = [
        ['price', priceShown, priceEx, 'limit 0.1 %', pct(priceShown, priceEx) == null ? null : (pct(priceShown, priceEx) as number) <= 0.1],
        ['VWAP', vwapShown, vwapEx, 'limit 0.2 %', pct(vwapShown, vwapEx) == null ? null : (pct(vwapShown, vwapEx) as number) <= 0.2],
        ['open interest 1h change %', oiShown, oiEx, 'limit 1 point', oiShown != null && oiEx != null ? Math.abs(oiShown - oiEx) <= 1 : null],
        ['funding %', fundShown, fundEx, 'equal to the shown decimals (0.0001)', fundShown != null && fundEx != null ? Math.abs(fundShown - fundEx) <= 0.00015 : null],
      ];
      for (const [name, a, b, lim, ok] of rows) { table.push(`${name.padEnd(26)} page ${a} | exchange ${b == null ? 'n/a' : b.toFixed(name.startsWith('funding') ? 5 : 2)} | difference ${a != null && b != null ? (name.includes('%') ? (a - b).toFixed(4) + ' points' : (pct(a, b) as number).toFixed(3) + ' %') : 'n/a'} | ${lim} | ${ok == null ? 'NOT JUDGED (a value missing)' : ok ? 'OK' : 'OUT OF LIMIT'}`); if (ok === false) problems.push(`${name}: page ${a} against the exchange ${b} is out of the limit (${lim})`); if (ok == null) problems.push(`${name}: a value is missing (page ${a}, exchange ${b})`); }
    }
    if (!shown.age) problems.push('no age text ("Delayed as of ...", "updated ... ago") found on the Arena page'); else table.push(`age shown on the page: ${JSON.stringify(shown.age)}`);
    /* the liquidation levels: our own estimate; shown, called an estimate, with an age */
    await page.goto('/liq?coin=btc', { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(25_000);
    const liq = await page.evaluate(() => { const rows = Array.from(document.querySelectorAll('.liq-row')).slice(0, 3).map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ')); const body = document.body.innerText.replace(/\s+/g, ' '); return { rows, estimate: /(estimate|modelled|modeled|modeled from|model)/i.test(body), age: /(ago|as of|updated|delayed)/i.exec(body)?.[0] ?? null, head: body.slice(0, 260) }; });
    table.push(`liquidation levels (/liq BTC): ${liq.rows.length} rows shown, first ${JSON.stringify(liq.rows[0] ?? null)}; called an estimate: ${liq.estimate}; age text: ${JSON.stringify(liq.age)}`);
    if (liq.rows.length === 0) problems.push('no liquidation level shown on /liq for BTC'); if (!liq.estimate) problems.push('the liquidation levels are not called an estimate / modelled on /liq'); if (!liq.age) problems.push('no age text on /liq');
  } finally { await ctx.close().catch(() => undefined); }
});
test('A5 second half: the open-interest sources answered 503: the cell says not available', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); const page = await ctx.newPage(); const refused: string[] = [];
  await page.route(/\/api\/(proxy\?type=oi-hist|market\/open-interest)/, async (route) => { refused.push(new URL(route.request().url()).pathname); await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(30_000);
    const strip = await page.evaluate(() => (document.querySelector('.arena-mkt-strip') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? '');
    const oiCell = /Open Interest \(1h\) ⓘ ([^]*?)(?: Funding Rate|$)/.exec(strip.replace('−', '-'))?.[1]?.trim() ?? '(not found)'; const asNumber = /^[+\-]?[0-9.]+%/.test(oiCell);
    table.push(`OI sources refused (503, ${refused.length} request(s)): the open-interest cell says ${JSON.stringify(oiCell)} (a number as if live: ${asNumber})`);
    if (refused.length === 0) problems.push('the open-interest routes were never asked (the refusal proves nothing)'); if (asNumber) problems.push(`with the open-interest sources refused the cell still shows a number: ${JSON.stringify(oiCell)}`);
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT A5', async () => { say('TABLE:\n' + table.join('\n')); if (notes.length) say(`NOT PROVEN: ${notes.join('; ')}`); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
