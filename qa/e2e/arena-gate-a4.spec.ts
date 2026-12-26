/* ARENA GATE ROW A4 (issue 1413, PM 26 Dec): THE AI READ WHEN IT FAILS, on the REAL /api/grok route with the AI answered by the stand-in (qa/aiStandin.mjs; dispatch with ai_standin=true, local build, no base_url).
 * Nothing leaves for x.ai: the intercept answers every x.ai request from memory and fails closed (unit aiStandin S1-S4). The account's use counter is read from the LOCAL database row (grok_usage, quick_count / deep_count) before the press,
 * 1.5 s after it (reserved) and after the read has ended.
 *   O1 CONTROL: mode ok, Quick and Deep: a read is made (no error line), the counter is +1 (the end-to-end proof that the stand-in's shape is the one the route reads)
 *   F  for each failing mode, Quick and Deep: cut off, empty, contradicting, provider down (503), network failure, slow (past the server's deadline): a plain message (no raw code), NO half read, the counter is BACK to where it was (given back once: never below it), the chart's legend unchanged
 *   D  the same failure twice in a row: the counter is back each time (no second refund, no drift)
 *   C  the page closed during a slow read: the counter comes back to where it was, once (never below)
 * The stand-in's request log (qa/.standin-requests.jsonl) stays on the runner; only counts are printed. Prints "[A4] ..." lines. Local stack only. */
import { test, expect, type Page } from '@playwright/test';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { signedInContext, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(process.env.QA_AI_STANDIN !== '1', 'needs the AI stand-in: dispatch local-db-e2e.yml with ai_standin=true (local build)');
test.describe.configure({ retries: 0, timeout: 300_000 });
const MODE_FILE = process.env.QA_AI_STANDIN_FILE || 'qa/.standin-mode.json', LOG_FILE = process.env.QA_AI_STANDIN_LOG || 'qa/.standin-requests.jsonl';
const setMode = (m: Record<string, unknown>) => writeFileSync(MODE_FILE, JSON.stringify(m));
const logLines = (): Array<Record<string, unknown>> => (existsSync(LOG_FILE) ? readFileSync(LOG_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>) : []);
let uid = '';
const today = () => new Date().toISOString().slice(0, 10);
const usage = async (): Promise<{ q: number; d: number; c: number; s: number }> => { const r = await rest(`${P}grok_usage?user_id=eq.${uid}&date=eq.${today()}&select=quick_count,deep_count,chat_count,chat_search_count`); const j = await r.json() as Array<{ quick_count: number; deep_count: number; chat_count: number; chat_search_count: number }>; return { q: j[0]?.quick_count ?? 0, d: j[0]?.deep_count ?? 0, c: j[0]?.chat_count ?? 0, s: j[0]?.chat_search_count ?? 0 }; };
/* EVERY CELL STARTS AT 3 (PM 26 Dec): a counter at the floor hides a refund too many (it cannot go below 0), so one refund too many always shows as 2 here */
const START = 3;
/* refund_count is set too (PM 26 Dec): the database gives back at most 20 uses per account per UTC day, so a cell must not depend on the cells before it; refunds = 20 is the cap reached, the refund itself then fails */
const setUsage = async (refunds = 0) => { const r = await rest(`${P}grok_usage?on_conflict=user_id,date`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, date: today(), quick_count: START, deep_count: START, chat_count: START, chat_search_count: START, refund_count: refunds }) }); if (!r.ok) throw new Error(`could not set the counter: ${r.status}`); const u = await usage(); if (u.q !== START || u.d !== START || u.c !== START || u.s !== START) throw new Error(`counter not at ${START}: ${JSON.stringify(u)}`); };
const RAW = /cannot read properties|undefined|TypeError|\[object|BAD_ANSWER|READ_FAILED|CUT_SHORT|READ_MISMATCH|PRO_REQUIRED|xAI \d|stand-in|qa stand/i;
/* the log is NOT cleared here: a failed test restarts the worker and this hook runs again, which wiped the log and made X red for a reason that is not the app (seen in a planted run) */
test.beforeAll(async () => { uid = (await tokenOf('a')).user.id; });
test.afterAll(async () => { setMode({ mode: 'ok' }); });

async function open(browser: import('@playwright/test').Browser, refunds = 0) {
  await setUsage(refunds);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await expect(page.locator('button.arena-quick-btn').first(), 'Quick never became clickable').toBeEnabled({ timeout: 60_000 }); await page.waitForTimeout(3000);
  return { ctx, page };
}
const press = (page: Page, kind: 'quick' | 'deep') => (kind === 'quick' ? page.locator('button.arena-quick-btn').first() : page.locator('button.arena-fire-btn:not(.arena-quick-btn)').first());
/* the chart as drawn, without its live numbers (the legend text moves with every tick): the number of candles and the overlays by name */
const legend = (page: Page) => page.evaluate(() => { const s = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles?: Array<{ timestamp: number; open?: number; high?: number; low?: number; close?: number }>; overlays?: Array<{ name?: string }> } | null } }).__LHQ_QA_CHART__?.get(); if (!s) return 'no chart seam'; return JSON.stringify({ c: (s.candles ?? []).map((k) => `${k.timestamp}:${k.open}:${k.high}:${k.low}:${k.close}`), names: [...new Set((s.overlays ?? []).map((o) => o.name ?? '?'))].sort() }); });
/* same chart: no fewer candles, at most one more (a new period may begin during a long wait), and no overlay KIND that was not there before (a half read would add one); live marks of a kind already there may come and go */
const sameChart = (a: string, b: string) => { try { const x = JSON.parse(a) as { c: string[]; names: string[] }, y = JSON.parse(b) as { c: string[]; names: string[] }; const keep = x.c.length - 1;   /* every candle but the last (the one still forming) must be exactly as it was: the same times and the same prices; one more candle at the end is allowed */
    return x.c.length > 0 && y.c.length >= x.c.length && y.c.length <= x.c.length + 1 && x.c.slice(0, keep).every((v, i) => y.c[i] === v) && y.names.every((nm) => x.names.includes(nm)); } catch { return a === b; } };
type Out = { before: { q: number; d: number }; during: { q: number; d: number }; after: { q: number; d: number }; err: string | null; legendSame: boolean };
async function readOnce(page: Page, kind: 'quick' | 'deep', waitMs: number): Promise<Out> {
  const before = await usage(); const lg0 = await legend(page); await expect(press(page, kind)).toBeEnabled({ timeout: 30_000 }); await press(page, kind).click();
  await page.waitForTimeout(1500); const during = await usage();
  const err = page.locator('.arena-err'); const done = await Promise.race([err.waitFor({ state: 'visible', timeout: waitMs }).then(() => 'err'), page.waitForTimeout(waitMs).then(() => 'timeout')]).catch(() => 'timeout');
  await page.waitForTimeout(2500); const after = await usage(); const e = await err.first().isVisible().catch(() => false) ? (await err.first().innerText()).trim() : null; const lg1 = await legend(page);
  void done; return { before, during, after, err: e, legendSame: sameChart(lg0, lg1) };
}
const delta = (o: Out, k: 'q' | 'd') => o.after[k] - o.before[k];

for (const kind of ['quick', 'deep'] as const) {
  test(`O1 ${kind}: mode ok: a read is made and the use is counted once`, async ({ browser }) => {
    setMode({ mode: 'ok' }); const { ctx, page } = await open(browser);
    try { const o = await readOnce(page, kind, 45_000); const k = kind === 'quick' ? 'q' : 'd';
      console.log(`[A4] O1 ${kind} ok: counter before ${o.before[k]}, during ${o.during[k]}, after ${o.after[k]}; error line ${JSON.stringify(o.err)}; stand-in requests so far ${logLines().length}`);
      expect(o.err, `the read ended in an error line: ${o.err} (the stand-in's answer is not the shape the route reads, or the read is refused)`).toBeNull(); expect(delta(o, k), 'a made read is not counted exactly once').toBe(1); expect(logLines().some((l) => l.kind === 'request'), 'the stand-in saw no request: the route did not run').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
}

const FAILS: Array<[string, Record<string, unknown>, number]> = [['cut', { mode: 'cut' }, 45_000], ['empty', { mode: 'empty' }, 45_000], ['contradict', { mode: 'contradict' }, 45_000], ['down', { mode: 'down' }, 45_000], ['netfail', { mode: 'netfail' }, 45_000], ['slow', { mode: 'slow', delayMs: 300_000 }, 130_000]];
for (const kind of ['quick', 'deep'] as const) for (const [name, mode, waitMs] of FAILS) {
  test(`F ${kind} ${name}: a plain message, no half read, the use given back, the chart unchanged`, async ({ browser }) => {
    test.setTimeout(name === 'slow' ? 420_000 : 240_000); setMode(mode); const { ctx, page } = await open(browser); const replies: boolean[] = [];
    page.on('response', async (r) => { if (/\/api\/grok(\?|$)/.test(r.url()) && r.request().method() === 'POST') { try { const j = await r.json() as { refunded?: boolean }; replies.push(j.refunded === true); } catch { /* no json: no flag */ replies.push(false); } } });
    try { const o = await readOnce(page, kind, name === 'slow' ? (kind === 'deep' ? 230_000 : waitMs) : waitMs); const k = kind === 'quick' ? 'q' : 'd';
      console.log(`[A4] F ${kind} ${name}: counter before ${o.before[k]}, during ${o.during[k]}, after ${o.after[k]}; message ${JSON.stringify(o.err?.slice(0, 120) ?? null)}; chart legend unchanged ${o.legendSame}`);
      if (name === 'contradict') { const built = logLines().filter((l) => l.kind === 'request' && l.mode === 'contradict').map((l) => l.contradictionBuilt); console.log(`[A4] F ${kind} contradict: answer built from the request numbers: ${JSON.stringify(built.slice(-1))}`); expect(built.slice(-1)[0], 'CONTROL: the stand-in found Last Close and EMA 9 in the request and wrote the wrong side').toBe(true); }
      expect(o.err, 'no message at all: a blank state after a failed read').not.toBeNull(); expect(o.err!.length, 'the message is empty').toBeGreaterThan(8); expect(o.err!, `a raw code or crash text reached the user: ${o.err}`).not.toMatch(RAW);
      expect(delta(o, k), `the use was not given back exactly once: counter ${o.before[k]} -> ${o.after[k]}`).toBe(0); expect(o.legendSame, 'the chart changed after a failed read').toBe(true);
      /* THE PROMISE MATCHES THE SERVER (row 214): "not counted" is on the page when, and only when, the route said refunded:true. A read that never reached the route (a slow one cut by the page's own deadline) has no reply to compare. */
      if (name !== 'contradict' && replies.length) console.log(`[A4] F ${kind} ${name}: route said refunded=${replies[replies.length - 1]}; the page says "not counted": ${/not counted/i.test(o.err!)}`);
      if (name !== 'contradict' && replies.length) expect(/not counted/i.test(o.err!), `the page's promise ("not counted": ${/not counted/i.test(o.err!)}) differs from the server's refunded=${replies[replies.length - 1]}: ${o.err}`).toBe(replies[replies.length - 1]);
    } finally { setMode({ mode: 'ok' }); await ctx.close().catch(() => {}); }
  });
}

test('D quick: the same failure twice in a row: the use is back each time, no drift', async ({ browser }) => {
  setMode({ mode: 'down' }); const { ctx, page } = await open(browser);
  try { const a = await readOnce(page, 'quick', 45_000); await page.reload({ waitUntil: 'domcontentloaded' }); await expect(press(page, 'quick')).toBeEnabled({ timeout: 60_000 }); await page.waitForTimeout(2500); const b = await readOnce(page, 'quick', 45_000);
    console.log(`[A4] D quick down x2: ${a.before.q} -> ${a.after.q}, then ${b.before.q} -> ${b.after.q}`); expect(delta(a, 'q'), 'first failure: not given back once').toBe(0); expect(delta(b, 'q'), 'second failure: a second refund or a missing one').toBe(0); expect(b.after.q, 'the counter drifted across two failures').toBe(a.before.q);
  } finally { setMode({ mode: 'ok' }); await ctx.close().catch(() => {}); }
});

test('C quick: the page closed during a slow read: the use comes back once, never below', async ({ browser }) => {
  test.setTimeout(300_000); setMode({ mode: 'slow', delayMs: 300_000 }); const { ctx, page } = await open(browser);
  try { const before = await usage(); await press(page, 'quick').click(); await page.waitForTimeout(2500); const during = await usage(); await page.close({ runBeforeUnload: false });
    let after = await usage(); for (let i = 0; i < 40 && after.q !== before.q; i++) { await new Promise((r) => setTimeout(r, 2500)); after = await usage(); } await new Promise((r) => setTimeout(r, 5000)); const settled = await usage();
    console.log(`[A4] C quick closed during a slow read: counter before ${before.q}, during ${during.q}, after ${after.q}, 5 s later ${settled.q}`);
    expect(during.q, 'CONTROL: the read was reserved while it ran').toBe(before.q + 1); expect(after.q, 'the use did not come back after the page closed').toBe(before.q); expect(settled.q, 'a second refund after the first (the counter went below where it started)').toBe(before.q);
  } finally { setMode({ mode: 'ok' }); await ctx.close().catch(() => {}); }
});

/* R: THE REFUND ITSELF FAILS (PM 26 Dec): refund_count is 20, the database refuses to give a use back. The use then stays counted, the route says refunded:false, and the page must NOT say "This read was not counted". */
for (const kind of ['quick', 'deep'] as const) for (const name of ['cut', 'empty', 'down']) {
  test(`R ${kind} ${name}: the refund is refused: the use stays counted and the page does not say it was not counted`, async ({ browser }) => {
    test.setTimeout(240_000); setMode({ mode: name }); const { ctx, page } = await open(browser, 20); const replies: string[] = [];
    page.on('response', async (r) => { if (/\/api\/grok(\?|$)/.test(r.url()) && r.request().method() === 'POST') { try { const j = await r.json() as { refunded?: boolean; code?: string }; replies.push(`${r.status()} refunded=${j.refunded} code=${j.code}`); } catch { replies.push(`${r.status()} (no json)`); } } });
    try { const o = await readOnce(page, kind, 45_000); const k = kind === 'quick' ? 'q' : 'd';
      console.log(`[A4] R ${kind} ${name} (refund cap reached): counter before ${o.before[k]}, during ${o.during[k]}, after ${o.after[k]}; route reply ${JSON.stringify(replies)}; message ${JSON.stringify(o.err)}`);
      expect(o.err, 'no message at all').not.toBeNull(); expect(delta(o, k), `the use must stay counted when the refund is refused: counter ${o.before[k]} -> ${o.after[k]}`).toBe(1);
      expect(replies.some((x) => /refunded=false/.test(x)), `the route did not say refunded:false: ${JSON.stringify(replies)}`).toBe(true); expect(o.err!, `the page says the read was not counted although the use stayed counted: ${o.err}`).not.toMatch(/not counted/i);
      /* ROW 215 (#3642): a REFUSED refund (the daily cap) promises nothing: not "we are giving this read back", not "the count can take a moment to catch up" */
      expect(o.err!, `the page promises a give-back that will never come (the database refused it): ${o.err}`).not.toMatch(/giving this read back|take a moment to catch up|was refunded|given back/i);
    } finally { setMode({ mode: 'ok' }); await ctx.close().catch(() => {}); }
  });
}

/* CHAT: its own reservation (chat_count). The same failures, through the Arena's own Ask AI button. Prints the last words of the panel (what the visitor reads). */
async function chatOnce(page: Page, text: string, waitMs: number) {
  const traffic: string[] = [];
  page.on('request', (rq) => { if (/\/api\/grok-chat/.test(rq.url()) && rq.method() === 'POST') { try { const b = JSON.parse(rq.postData() ?? '{}') as Record<string, unknown>; traffic.push(`request mode=${JSON.stringify(b.mode)} keys=${Object.keys(b).filter((x) => x !== 'messages').join(',')}`); } catch { traffic.push('request (body not json)'); } } });
  page.on('response', async (rs) => { if (/\/api\/grok-chat/.test(rs.url()) && rs.request().method() === 'POST') { try { const j = await rs.json() as { usage?: unknown; code?: string; error?: string; refunded?: boolean }; traffic.push(`reply ${rs.status()} code=${j.code} refunded=${j.refunded} usage=${JSON.stringify(j.usage)} error=${JSON.stringify(String(j.error ?? '').slice(0, 80))}`); } catch { traffic.push(`reply ${rs.status()} (no json)`); } } });
  const before = await usage(); const n0 = logLines().filter((l) => l.kind === 'request').length;
  await page.locator('[data-testid^="arena-ask-"]:visible').first().click({ timeout: 15_000 }); const ta = page.locator('[data-testid="grok-panel"] textarea').first(); await ta.waitFor({ state: 'visible', timeout: 15_000 }); await ta.fill(text);
  await page.locator('[data-testid="grok-panel"] .gchat-send').first().click(); await page.waitForTimeout(1500); const during = await usage();
  const t0 = Date.now(); while (Date.now() - t0 < waitMs && logLines().filter((l) => l.kind === 'request').length <= n0) await page.waitForTimeout(1000); await page.waitForTimeout(6000); const after = await usage();
  const panel = (await page.locator('[data-testid="grok-panel"]').innerText()).replace(/\s+/g, ' ').trim(); return { before, during, after, tail: panel.slice(-260), head: panel.slice(0, 520), traffic };
}
for (const name of ['down', 'netfail', 'empty']) {
  test(`CH ${name}: the chat's use is given back once`, async ({ browser }) => {
    test.setTimeout(240_000); setMode({ mode: name }); const { ctx, page } = await open(browser);
    try { const o = await chatOnce(page, 'What does the chart say right now?', 45_000); console.log(`[A4] CH ${name}: chat_count before ${o.before.c} during ${o.during.c} after ${o.after.c}, chat_search_count before ${o.before.s} during ${o.during.s} after ${o.after.s}; route: ${JSON.stringify(o.traffic)}; panel starts: ${JSON.stringify(o.head)}`);
      /* the chat's request carries mode "search" by default (Live on): the counter that moves is chat_search_count; a failed chat must leave BOTH where they were */
      expect(o.after.s, `the chat's use was not given back exactly once: chat_search_count ${o.before.s} -> ${o.after.s}`).toBe(o.before.s); expect(o.after.c, `chat_count moved: ${o.before.c} -> ${o.after.c}`).toBe(o.before.c);
    } finally { setMode({ mode: 'ok' }); await ctx.close().catch(() => {}); }
  });
}
/* CHAT WITH THE REFUND REFUSED (PM 26 Dec): refund_count is 20, the chat fails. The use stays counted; the visitor must NOT read "Nothing was charged" or "Your use was given back". */
for (const name of ['down', 'netfail', 'empty']) {
  test(`CH refused ${name}: the refund is refused: what does the visitor read, and is the use still counted`, async ({ browser }) => {
    test.setTimeout(240_000); setMode({ mode: name }); const { ctx, page } = await open(browser, 20);
    try { const o = await chatOnce(page, 'What does the chart say right now?', 45_000);
      console.log(`[A4] CH refused ${name}: chat_search_count before ${o.before.s} after ${o.after.s}, chat_count before ${o.before.c} after ${o.after.c}; route: ${JSON.stringify(o.traffic)}; panel starts: ${JSON.stringify(o.head)}`);
      expect(o.after.s + o.after.c - o.before.s - o.before.c, `the use must stay counted when the refund is refused: ${o.before.s}/${o.before.c} -> ${o.after.s}/${o.after.c}`).toBe(1);
      expect(o.head, `the chat promises something the database refused: ${o.head}`).not.toMatch(/nothing was charged|use was given back|given back|not counted/i);
    } finally { setMode({ mode: 'ok' }); await ctx.close().catch(() => {}); }
  });
}
test('CH ok: a chat answer is counted once', async ({ browser }) => {
  test.setTimeout(240_000); setMode({ mode: 'ok' }); const { ctx, page } = await open(browser);
  try { const o = await chatOnce(page, 'What does the chart say right now?', 45_000); console.log(`[A4] CH ok: chat_count before ${o.before.c} after ${o.after.c}, chat_search_count before ${o.before.s} after ${o.after.s}; route: ${JSON.stringify(o.traffic)}; panel starts: ${JSON.stringify(o.head)}`); expect(o.after.s + o.after.c - o.before.s - o.before.c, 'an answered chat is counted exactly once, on one of the two counters').toBe(1); } finally { await ctx.close().catch(() => {}); }
});

test('S0 CONTROL: the chart compare fails when an older candle changed, passes for one more candle at the end', () => {
  const mk = (c: string[], names = ['a']) => JSON.stringify({ c, names });
  const base = mk(['1:1:2:0:1', '2:1:2:0:1', '3:1:2:0:1']);
  expect(sameChart(base, base), 'identical').toBe(true); expect(sameChart(base, mk(['1:1:2:0:1', '2:1:2:0:1', '3:9:9:0:9'])), 'the last (forming) candle may move').toBe(true);
  expect(sameChart(base, mk(['1:1:2:0:1', '2:1:2:0:1', '3:1:2:0:1', '4:1:2:0:1'])), 'one more candle at the end').toBe(true);
  expect(sameChart(base, mk(['1:1:2:0:1', '2:1:2:0:7', '3:1:2:0:1'])), 'an OLDER candle changed: must fail').toBe(false); expect(sameChart(base, mk(['2:1:2:0:1', '3:1:2:0:1', '4:1:2:0:1'])), 'the series shifted: must fail').toBe(false);
  expect(sameChart(base, mk(['1:1:2:0:1', '2:1:2:0:1', '3:1:2:0:1', '4:1:2:0:1', '5:1:2:0:1'])), 'two more candles: must fail').toBe(false); expect(sameChart(base, mk(['1:1:2:0:1', '2:1:2:0:1', '3:1:2:0:1'], ['a', 'halfRead'])), 'a new overlay kind: must fail').toBe(false);
  expect(sameChart(base, mk(['1:1:2:0:1'])), 'fewer candles: must fail').toBe(false);
});

test('X nothing left for x.ai: every logged stand-in request was answered by the stand-in, none refused unexpectedly', () => {
  const l = logLines(); const refused = l.filter((x) => x.kind === 'refused');
  console.log(`[A4] X stand-in log: ${l.length} requests, ${refused.length} refused; paths ${JSON.stringify([...new Set(l.map((x) => x.path))])}`);
  expect(l.length, 'CONTROL: the stand-in answered requests').toBeGreaterThan(0); expect(refused, 'a refused request: an x.ai path or mode the stand-in does not know').toEqual([]);
});
