/* One guard for every server-side call to a crypto exchange's REST API (#1649).
 *
 * WHY. One banned server IP stops a data type for every user at once. Binance has answered this server 418 (#368), and production's
 * GlitchTip shows Bybit answering 403 since 2026-10-16 (15 klines, 9 recent-trade, 1 open-interest). Render's outbound IPs are shared by
 * every service in the region, so the per-IP limits are not only ours to spend. Before this file each route handled a ban on its own
 * (lib/pool.ts stops one fan-out, the klines route fails over to Bybit), and nothing stopped the NEXT route or cron from calling the same
 * exchange a second later - which is exactly what extends a ban.
 *
 * WHAT IT DOES, per exchange, shared by every route and cron in the process (state on globalThis, like lib/apiCache.ts and lib/rateLimit.ts):
 *   1. Breaker. An answer that means "this IP is rate-limited or banned" (any 429, Binance's 418, a 503 with Retry-After, or a 403/451
 *      whose body says rate limit; never a firewall page a caller could provoke, see opensBreaker) stops ALL calls to that exchange for 10
 *      minutes, doubling on a repeat within an hour (at most 6 hours), or longer when Retry-After says so. While it is open, exchangeFetch throws
 *      HttpStatusError(429) without touching the network: the answer every caller already treats as "rate-limited, use the fallback or the
 *      cache" (lib/pool.ts isRateLimitStatus, the klines failover).
 *   2. Concurrency: at most 8 requests in flight per exchange (4 for OKX and Hyperliquid); the rest wait in a bounded queue.
 *   3. Budget. Binance reports the IP's used weight (X-MBX-USED-WEIGHT-1M) on every answer, and counts spot and futures requests apart, each
 *      against its own limit (futures 2,400, spot 6,000 a minute). Each is kept here on its own: above half of a limit, new calls to that
 *      side wait for the next minute or are refused. The breaker and the in-flight cap stay one for all of Binance. Bybit has no such
 *      header, so it is held to 150 requests per 5 s, a quarter of its 600 per IP, and OKX to 20 requests per 2 s, half of its 40 per IP for
 *      candles (row 231).
 *   4. Evidence. A ban answer's status and the first 300 characters of its body go to GlitchTip once per trip, so a rate limit ("access too
 *      frequent") can be told from a block (a CloudFront HTML page) - PM's ask on #1649 - and the breaker state is reported to the health
 *      table (lib/apiHealth.ts) as `<exchange>:breaker`.
 *   5. Memory across a restart. A trip is saved to app_config (lib/exchangeBreakerStore.ts) and read back at server start, so a deploy
 *      does not forget a ban and call the exchange that just banned this IP (which is what makes Binance extend a 418).
 * Any other host passes straight through to fetch, untouched. */
import { HttpStatusError } from './pool.ts';
import {
  BREAKER_EXCHANGES, COOLDOWN_MAX_MS, ignoreSavedBreaker, mergeBreakerState, supabaseBreakerStore,
  type BreakerSnapshot, type BreakerStore,
} from './exchangeBreakerStore.ts';

/* The reporters are imported lazily, on a trip only: they pull in Supabase and Sentry, which a caller of this module (and its tests) should
   not load just to make a request. A reporting failure never fails the call. */
async function report(ex: Exchange, ok: boolean, detail: string, glitchtip?: string): Promise<void> {
  try { (await import('./apiHealth.ts')).reportHealth(`${ex}:breaker`, 'market', ok, detail); } catch { /* health table unavailable */ }
  if (glitchtip) { try { (await import('./apiError.ts')).apiError('exchange-guard', new Error(glitchtip)); } catch { /* GlitchTip unavailable */ } }
}

export type Exchange = 'binance' | 'bybit' | 'okx' | 'hyperliquid';

export const COOLDOWN_MIN_MS = 10 * 60_000;
export { COOLDOWN_MAX_MS };
const STRIKE_MEMORY_MS = 60 * 60_000;
export const RETRY_AFTER_FLOOR_MS = 5_000;
const MAX_IN_FLIGHT: Record<Exchange, number> = { binance: 8, bybit: 8, okx: 4, hyperliquid: 4 };
const MAX_WAITING = 400;
const WAIT_TIMEOUT_MS = 15_000;
const DEFAULT_TIMEOUT_MS = 15_000;
/** Non-exchange upstreams (Deribit, DefiLlama, alternative.me ...) went straight to fetch with NO timeout, so a slow one held a page's skeleton for as long as the platform allowed (OWNER-RULES 21). A caller that passes its own signal keeps it. */
const NON_EXCHANGE_TIMEOUT_MS = 5_000;
export const BINANCE_WEIGHT_SOFT_LIMIT = 1200;        // half of Binance futures' 2,400 per minute: where a VISITOR's read stops
/* TWO LIMITS ON BINANCE FUTURES (row 366): a read a visitor causes (the chart, its marks, the strategy card, an AI read) stops at
   BINANCE_WEIGHT_SOFT_LIMIT and goes to the next venue AT ONCE, with no wait; the jobs (the alert pass, the strategy track, the signal log) go on
   to BINANCE_JOB_WEIGHT_LIMIT, so any number of open charts can never push the alerts off Binance futures. */
export const BINANCE_JOB_WEIGHT_LIMIT = 1800;
/** Who a call is for: a job (the default: every call that does not say otherwise keeps waiting for the next minute, as before) or a visitor. The
 *  candle reads a visitor causes say `caller: 'visitor'` (the klines route, the shared candle set read for a visitor); only Binance futures reads it. */
export type ExchangeCaller = 'visitor' | 'job';
/** Half of Binance spot's REQUEST_WEIGHT limit of 6,000 per minute (Binance Spot API docs, LIMITS; the limit since the changelog of 2023-08-25). */
export const BINANCE_SPOT_WEIGHT_SOFT_LIMIT = 3000;
/* HYPERLIQUID'S OWN LIMIT IS WEIGHT, NOT A COUNT (row 204): 1,200 weight a minute per address; an account read is 2, the asset list, vault details and a
   candle snapshot 20 and up. The liquidation sweep and the daily census send their own requests (lib/hlSweep.ts, lib/hlCensus.ts) and take about 800 of
   it at their worst; every Hyperliquid call that goes through this guard (candle reads on /api/market/klines?source=hyperliquid, the price backup, the
   market snapshot) shares this budget, so together they stay under the venue's limit. No page of the app asks for Hyperliquid candles today (charts
   read Bybit, then Binance, then OKX), so candle reads here come from direct calls to the route; the budget holds whoever makes them. */
export const HL_WEIGHT_BUDGET_PER_MIN = 300;
/** Candle snapshots (any candle read on the klines route's Hyperliquid source, range or not) may use at most this much of it, so the price backup and the
 *  market snapshot always keep the rest. */
export const HL_CANDLE_WEIGHT_MAX_PER_MIN = 200;
/** At most this many Hyperliquid requests wait for weight at once; more are refused (429) at once. */
const HL_MAX_WAITING = 8;
const HL_WEIGHT_BY_TYPE: Record<string, number> = {
  allMids: 2, l2Book: 2, clearinghouseState: 2, orderStatus: 2, spotClearinghouseState: 2, exchangeStatus: 2, userRole: 2,
  metaAndAssetCtxs: 20, meta: 20, spotMeta: 20, spotMetaAndAssetCtxs: 20, vaultDetails: 20,
};
const HL_TF_MS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000, M: 2_592_000_000 };
/** The heaviest a candle snapshot can be: 20, plus 1 for every 60 candles it returns, and the venue returns at most 5,000. */
const HL_CANDLE_MAX_WEIGHT = 20 + Math.ceil(5000 / 60);
/** The weight of one Hyperliquid info request, from its body. A candle snapshot weighs 20 plus 1 per 60 candles in its window (at most 5,000); a
 *  window that cannot be read counts as the heaviest. Any other unknown or unreadable body counts as 20, never as free. */
export function hlWeightOf(body: unknown): number {
  if (typeof body !== 'string') return 20;
  try {
    const b = JSON.parse(body) as { type?: unknown; req?: { interval?: unknown; startTime?: unknown; endTime?: unknown } };
    if (b.type === 'candleSnapshot') {
      const iv = typeof b.req?.interval === 'string' ? /^(\d+)([mhdwM])$/.exec(b.req.interval) : null;
      const ms = iv ? Number(iv[1]) * HL_TF_MS[iv[2]] : NaN;
      const st = Number(b.req?.startTime), en = Number(b.req?.endTime);
      if (!(ms > 0) || !Number.isFinite(st) || !Number.isFinite(en) || en <= st) return HL_CANDLE_MAX_WEIGHT;
      return 20 + Math.ceil(Math.min(5000, Math.ceil((en - st) / ms)) / 60);
    }
    return typeof b.type === 'string' && HL_WEIGHT_BY_TYPE[b.type] != null ? HL_WEIGHT_BY_TYPE[b.type] : 20;
  } catch { return 20; }
}
/** True for a candle snapshot body: it counts against the candle share of the budget. */
function hlIsCandle(body: unknown): boolean {
  if (typeof body !== 'string') return false;
  try { return (JSON.parse(body) as { type?: unknown }).type === 'candleSnapshot'; } catch { return false; }
}
export const BYBIT_WINDOW_MS = 5_000;
export const BYBIT_WINDOW_MAX = 150;                   // a quarter of Bybit's documented 600 per 5 s per IP (was 250; #3407: the limit was still hit, so the IP's other users and our own bursts count against it too)
/* AND NO MORE THAN THIS IN ANY ONE SECOND. The 5-second budget alone let 250 requests leave almost at once, and Bybit answered the
   top-of-the-hour burst with its rate limit (retCode 10006 at :00, 2026-12-07). Callers batch their requests, so a wait stays short. */
export const BYBIT_SECOND_MAX = 25;                    // was 40 (#3407): about 30% of alert passes were refused by Bybit's rate limit with 40, so a 190-call pass now takes about 8 s instead of 5
/* OKX (row 231). Its documented limit for GET /api/v5/market/candles, the only OKX endpoint we call, is 40 requests per 2 seconds per IP
   (OKX API v5 docs, Market Data > Get candlesticks: "Rate Limit: 40 requests per 2 seconds, Rate limit rule: IP"). Past it OKX answers
   HTTP 429 with code 50011. At the full hour, when Bybit pauses, the alert pass sent its candle reads to OKX for many coins at once, and the
   4-in-flight cap alone does not bound a RATE: it let through more than 40 in 2 s. Held to half, because Render's outbound IPs are shared. */
export const OKX_WINDOW_MS = 2_000;
export const OKX_WINDOW_MAX = 20;
/** OKX's own answer past that limit: HTTP 429 with code 50011 in the body (OKX API v5 docs, Error Codes > REST API > Public). */
const OKX_LIMIT_BODY = /"code"\s*:\s*"50011"/;
/** A second 50011 this soon after a short pause ended is a repeated refusal, and gets the escalating stop. */
export const OKX_LIMIT_REPEAT_MS = 60_000;
/* The per-second cap is for the running server (Next sets NEXT_RUNTIME there; the same rule as the start-up warm-ups in instrumentation.ts).
   Many unit tests stop the clock and make far more than 40 calls, and would wait on it for ever: they hung the whole suite. */
const serving = () => process.env.NEXT_RUNTIME === 'nodejs';
/* The answers that are looked at (body read for the evidence), and the ones that OPEN the breaker. Only an answer that means "this IP is
   being rate-limited or banned" opens it: a 429, Binance's 418, or a 503 with Retry-After. A 403 (or 451) can also be an exchange's web
   firewall refusing ONE odd request - something a caller can provoke - and tripping on it would let anyone switch an exchange off for every
   user (security review, #1649). So a 403/451 opens the breaker only when its body says rate limit ("access too frequent", Binance's
   -1003 "request weight", Bybit retCode 10006/10018); any other refusal page is reported as evidence, at most every 10 minutes, and the
   caller simply gets its 403 as before. */
const LOOKED_AT = new Set([403, 418, 429, 451, 503]);
const RATE_LIMIT_BODY = /access too frequent|too many (visits|requests)|rate limit|request weight|"code"\s*:\s*-1003|"retCode"\s*:\s*100(06|18)/i;
const EVIDENCE_EVERY_MS = 10 * 60_000;
function opensBreaker(ex: Exchange, status: number, body: string, retryAfter: boolean): boolean {
  if (status === 429) return true;
  if (ex === 'binance' && status === 418) return true;
  if (status === 503 && retryAfter) return true;
  return (status === 403 || status === 451) && RATE_LIMIT_BODY.test(body);
}

interface ExchangeState {
  /* WHEN WE LAST TRIED THIS EXCHANGE AT ALL, success or failure. 0 means never.
     `recent` cannot answer this - it is a sliding window that empties, so it says "not lately"
     where the health endpoint needs "not ever". See exchangeDegraded below for why that
     distinction is the whole point. */
  lastCallAt: number;
  /* N1 (release review): the last answer and the last failure, so the status page can tell a working exchange from one that times out or answers
     5xx while the breaker stays shut. A failure is a timeout, a network error or a 5xx; a 4xx is an answer to OUR request (the exchange is up). */
  lastOkAt: number; lastFailAt: number;
  /* PM's review of #3616: failures in a row; an answer sets it back to 0. One timeout is not shown to the public as Degraded, two in a row are. */
  failStreak: number;
  openUntil: number; strikes: number; lastTripAt: number;
  inFlight: number; waiters: Array<(() => void) & { visitor?: boolean; at?: number }>;
  /** Row 380: slots handed to a visitor in a row while a job waited (release). Optional, so an older state object reads as 0. */
  visitorRun?: number;
  /** Binance: the futures side's used weight and its minute (any Binance host that is not a spot one, see binanceCounterOf). */
  recent: number[]; weight: number; weightMinute: number;
  /** Binance only: the spot side's used weight and its minute. Optional, so a state object made before this field existed still reads as 0. */
  spotWeight?: number; spotWeightMinute?: number;
  /** Hyperliquid only (row 204): the weight of each request of the last minute, for the weight budget. */
  hlSpent?: Array<{ t: number; w: number; candle: boolean }>;
  /** Hyperliquid only: how many candle reads, and how many other requests, are waiting for weight right now. */
  hlWaitingCandle?: number; hlWaitingOther?: number;
  trips: number; refused: number; lastEvidenceAt: number;
  lastTrip: { status: number; at: string; kind: string; body: string } | null;
  /** What opened the running stop: a 429 that named its own wait ('retry-after') or a ban. Memory only; a stop restored from the store counts as a ban. */
  openKind?: 'retry-after' | 'ban';
  /** Whether the stop now running added a strike: a named 503's does not (row 228), nor OKX's first 50011 (row 231). */
  openCounted?: boolean;
  /** OKX only (row 231): when the last short 50011 pause ends. A 50011 to a request sent after it, within OKX_LIMIT_REPEAT_MS, is a repeat. */
  okxLimitUntil?: number;
}
const blank = (): ExchangeState => ({
  lastCallAt: 0, lastOkAt: 0, lastFailAt: 0, failStreak: 0, openUntil: 0, strikes: 0, lastTripAt: 0, inFlight: 0, waiters: [], recent: [], weight: 0, weightMinute: 0, trips: 0, refused: 0,
  lastEvidenceAt: 0, lastTrip: null,
});
const g = globalThis as { __lhqExchangeGuard?: Record<Exchange, ExchangeState> };
const state = (g.__lhqExchangeGuard ??= { binance: blank(), bybit: blank(), okx: blank(), hyperliquid: blank() });

/* ── The breaker across a restart (lib/exchangeBreakerStore.ts) ───────────────────────────────────────────────────────────────────────
   Only in a running server (NEXT_RUNTIME is set by Next, not by unit tests or scripts), or when a test installs a store: the existing tests
   stub fetch and count calls, and an app_config read or write they never asked for would land in their count. */
interface BreakerSync {
  hydrated: boolean; hydrating: Promise<void> | null; hydrateToken: object | null; attempts: number; lastAttemptAt: number; firstCallAt: number;
  saving: object | null; savingSince: number; saveAgain: boolean;
}
const blankSync = (): BreakerSync => ({
  hydrated: false, hydrating: null, hydrateToken: null, attempts: 0, lastAttemptAt: 0, firstCallAt: 0, saving: null, savingSince: 0, saveAgain: false,
});
const gs = globalThis as { __lhqExchangeBreakerSync?: BreakerSync; __lhqExchangeBreakerStore?: BreakerStore | null };
let sync = (gs.__lhqExchangeBreakerSync ??= blankSync());
/** How long the FIRST exchange call in a process waits for the saved state before going ahead without it. */
const HYDRATE_WAIT_MS = 2_000;
/** A failed read is retried at most this often, in the background; only the first attempt is ever waited on. A read or a write still
 *  pending after this long is abandoned, so one that never settles cannot block every later read or save (QA review of #2571, F1/F2). */
const HYDRATE_RETRY_MS = 60_000;
/** Every store call is also cut after this long (a real timer; the line above is measured on the clock). */
const STORE_CALL_TIMEOUT_MS = 20_000;

function activeStore(): BreakerStore | null {
  if (gs.__lhqExchangeBreakerStore !== undefined) return gs.__lhqExchangeBreakerStore;
  return process.env.NEXT_RUNTIME === 'nodejs' ? supabaseBreakerStore : null;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    t = setTimeout(() => reject(new Error('exchange breaker store: timed out')), ms);
    (t as { unref?: () => void }).unref?.(); // never what keeps a process alive
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

function memorySnapshot(now: number): BreakerSnapshot {
  const out: BreakerSnapshot = {};
  for (const ex of BREAKER_EXCHANGES) {
    const s = state[ex];
    if (s.openUntil > now) out[ex] = { openUntil: s.openUntil, strikes: s.strikes, lastTripAt: s.lastTripAt };
  }
  return out;
}

/** Saved cooldowns into memory. Only ones still running apply, and an openUntil only ever moves LATER (never shortened). Cannot throw on a
 *  bad time: a lastTripAt Date cannot represent falls back to now. */
function applySnapshot(stored: BreakerSnapshot, now: number): void {
  const merged = mergeBreakerState(memorySnapshot(now), stored, now);
  for (const ex of BREAKER_EXCHANGES) {
    const m = merged[ex];
    if (!m) continue;
    const s = state[ex];
    s.openUntil = Math.max(s.openUntil, m.openUntil);
    s.strikes = Math.max(s.strikes, m.strikes);
    s.lastTripAt = Math.max(s.lastTripAt, m.lastTripAt);
    const at = new Date(s.lastTripAt || now);
    // Without a lastTrip the strikes would never reset after an hour of normal answers (see exchangeFetch).
    s.lastTrip ??= {
      status: 0, at: (Number.isNaN(at.getTime()) ? new Date(now) : at).toISOString(), kind: 'restored', body: 'cooldown carried over from before a restart',
    };
  }
}

/** Read the saved breaker state once (server start, instrumentation.ts) and apply it. Never throws; a failed read is retried later.
 *  EXCHANGE_BREAKER_IGNORE_SAVED=1 skips the read entirely (docs/INFRASTRUCTURE.md 2d). */
export function hydrateExchangeBreaker(): Promise<void> {
  const st = activeStore();
  if (!st || sync.hydrated) return Promise.resolve();
  if (ignoreSavedBreaker()) { sync.hydrated = true; return Promise.resolve(); }
  const now = Date.now();
  if (sync.hydrating && now - sync.lastAttemptAt < HYDRATE_RETRY_MS) return sync.hydrating;
  // Either nothing is in flight, or the read in flight has been pending for a minute and is abandoned (its late answer is still applied).
  const own = sync;
  const token = {};
  own.attempts++;
  own.lastAttemptAt = now;
  own.hydrateToken = token;
  const p = (async () => {
    try {
      const stored = await withTimeout(st.load(), STORE_CALL_TIMEOUT_MS);
      if (sync === own) { applySnapshot(stored, Date.now()); own.hydrated = true; }
    } catch { /* unknown, not "nothing banned": retried on a later call */ }
    finally { if (own.hydrateToken === token) { own.hydrating = null; own.hydrateToken = null; } }
  })();
  if (own.hydrateToken === token) own.hydrating = p;
  return p;
}

const waitAtMost = (p: Promise<void>, ms: number) => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<void>((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t));
};

/** Called before every exchange call. The calls in the first HYDRATE_WAIT_MS after a process's first exchange call wait (until then at most)
 *  for the saved state, so a fresh process does not fire at a banned exchange before it knows; after that a missing state is fetched in the
 *  background and never waited on. */
async function ensureHydrated(): Promise<void> {
  if (sync.hydrated || !activeStore()) return;
  const now = Date.now();
  sync.firstCallAt ||= now;
  const left = sync.firstCallAt + HYDRATE_WAIT_MS - now;
  if (sync.attempts === 0) { const p = hydrateExchangeBreaker(); if (left > 0) await waitAtMost(p, left); return; }
  if (now - sync.lastAttemptAt >= HYDRATE_RETRY_MS) { void hydrateExchangeBreaker(); return; }
  if (sync.hydrating && sync.attempts === 1 && left > 0) await waitAtMost(sync.hydrating, left);
}

/** Save the running cooldowns (best effort, never awaited by a request, never throws). Writes are coalesced: a trip while a save is in flight
 *  queues ONE more save, so a burst of banned answers costs at most two writes. Read-merge-write, so a saved longer ban is kept. A save
 *  pending for a minute is abandoned so it cannot stop every later one. */
function persistBreaker(): void {
  const st = activeStore();
  if (!st) return;
  const now = Date.now();
  if (sync.saving && now - sync.savingSince < HYDRATE_RETRY_MS) { sync.saveAgain = true; return; }
  const own = sync;
  const token = {};
  own.saving = token;
  own.savingSince = now;
  const mine = () => sync === own && own.saving === token;
  void (async () => {
    try {
      do {
        own.saveAgain = false;
        if (!ignoreSavedBreaker()) {
          try { const stored = await withTimeout(st.load(), STORE_CALL_TIMEOUT_MS); if (mine()) applySnapshot(stored, Date.now()); }
          catch { /* unread: save what this process knows */ }
        }
        if (!mine()) return; // reset (tests) or abandoned while in flight: nothing of it to save
        await withTimeout(st.save(memorySnapshot(Date.now())), STORE_CALL_TIMEOUT_MS);
      } while (own.saveAgain && mine());
    } catch { /* best effort: the next trip saves again */ }
    finally { if (own.saving === token) own.saving = null; }
  })();
}

/** Which of Binance's two request counters a Binance URL is counted against: spot (api.binance.com and its numbered mirrors, and the
 *  binance.vision hosts) or futures (fapi and every other Binance host, an unknown one included). */
export type BinanceCounter = 'futures' | 'spot';
export function binanceCounterOf(input: string | URL): BinanceCounter {
  let host: string;
  try { host = (typeof input === 'string' ? new URL(input) : input).hostname.toLowerCase(); } catch { return 'futures'; }
  if (/^api\d*\.binance\.com$/.test(host) || host === 'binance.vision' || host.endsWith('.binance.vision')) return 'spot';
  return 'futures';
}

/** Which exchange a URL belongs to, or null for any other host. */
export function exchangeOf(input: string | URL): Exchange | null {
  let host: string;
  try { host = (typeof input === 'string' ? new URL(input) : input).hostname.toLowerCase(); } catch { return null; }
  if (host === 'binance.com' || host.endsWith('.binance.com') || host.endsWith('.binance.vision')) return 'binance';
  if (host === 'bybit.com' || host.endsWith('.bybit.com')) return 'bybit';
  if (host === 'okx.com' || host.endsWith('.okx.com')) return 'okx';
  if (host === 'hyperliquid.xyz' || host.endsWith('.hyperliquid.xyz')) return 'hyperliquid';
  return null;
}

/** Whether calls to this exchange are stopped right now, and until when. */
export function exchangeCoolingDown(ex: Exchange, now: number = Date.now()): { until: number } | null {
  const s = state[ex];
  return now < s.openUntil ? { until: s.openUntil } : null;
}

const minuteOf = (ms: number) => Math.floor(ms / 60_000);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function respectBudget(ex: Exchange, s: ExchangeState, weight = 1, candle = false, counter: BinanceCounter = 'futures', caller: ExchangeCaller = 'job'): Promise<void> {
  const now = Date.now();
  /* Only on the running server, like Bybit's per-second cap below: unit tests stop the clock, and a wait on a stopped clock never ends. */
  if (ex === 'hyperliquid' && serving()) {
    const spent = (s.hlSpent ??= []);
    /* A BOUNDED WAIT (row 204), and only for a request that really has to wait: room is checked first, so a request that fits never meets the cap.
       Candle reads and the others wait in separate counts of at most HL_MAX_WAITING each, so waiting candle reads can never take the places of the price
       backup or the market snapshot. Each waits at most WAIT_TIMEOUT_MS in total from here. */
    const deadline = Date.now() + WAIT_TIMEOUT_MS;
    const waitKey: 'hlWaitingCandle' | 'hlWaitingOther' = candle ? 'hlWaitingCandle' : 'hlWaitingOther';
    let waiting = false;
    try {
      for (;;) {
        const t = Date.now();
        while (spent.length && t - spent[0].t >= 60_000) spent.shift();
        const used = spent.reduce((a, x) => a + x.w, 0);
        const usedCandles = spent.reduce((a, x) => a + (x.candle ? x.w : 0), 0);
        /* A candle snapshot also fits inside the candle share, so the price backup and the market snapshot always keep the rest of the minute. */
        if (used + weight <= HL_WEIGHT_BUDGET_PER_MIN && (!candle || usedCandles + weight <= HL_CANDLE_WEIGHT_MAX_PER_MIN)) { spent.push({ t, w: weight, candle }); return; }
        if (!waiting) {
          if ((s[waitKey] ?? 0) >= HL_MAX_WAITING) { s.refused++; throw new HttpStatusError(429, 'hyperliquid: too many requests waiting for weight'); }
          s[waitKey] = (s[waitKey] ?? 0) + 1; waiting = true;
        }
        /* The oldest weight leaves the window first; a wait longer than a caller would sit through is a refusal, said as one (429), never a hang. */
        const wait = 60_000 - (t - spent[0].t) + 5;
        if (t + wait > deadline) { s.refused++; throw new HttpStatusError(429, `hyperliquid: weight budget spent this minute (${used} of ${HL_WEIGHT_BUDGET_PER_MIN})`); }
        await sleep(wait);
      }
    } finally { if (waiting) s[waitKey] = Math.max(0, (s[waitKey] ?? 1) - 1); }
  }
  if (ex === 'binance') {
    /* Each side against its own limit: a spot answer's weight never holds a futures call back, nor the other way round. */
    const spot = counter === 'spot';
    const used = spot ? (s.spotWeight ?? 0) : s.weight;
    const minute = spot ? (s.spotWeightMinute ?? 0) : s.weightMinute;
    const limit = spot ? BINANCE_SPOT_WEIGHT_SOFT_LIMIT : caller === 'job' ? BINANCE_JOB_WEIGHT_LIMIT : BINANCE_WEIGHT_SOFT_LIMIT;
    if (minute === minuteOf(now) && used >= limit) {
      /* A visitor's futures read does not wait: the caller's next venue answers now, and Binance is asked again at the next candle (row 366). */
      if (!spot && caller === 'visitor') { s.refused++; throw new HttpStatusError(429, `binance: visitor share of the minute spent (futures, used weight ${used})`); }
      const wait = (minuteOf(now) + 1) * 60_000 - now + 250;
      if (wait > WAIT_TIMEOUT_MS) { s.refused++; throw new HttpStatusError(429, `binance: request budget spent this minute (${counter}, used weight ${used})`); }
      await sleep(wait);
    }
  }
  if (ex === 'bybit') {
    for (;;) {
      const t = Date.now();
      while (s.recent.length && t - s.recent[0] >= BYBIT_WINDOW_MS) s.recent.shift();
      /* `recent` is in time order, so the SECOND_MAX-th newest says when the last second has room again. */
      const nth = s.recent.length - BYBIT_SECOND_MAX;
      const secondFull = serving() && nth >= 0 && t - s.recent[nth] < 1_000;
      if (s.recent.length < BYBIT_WINDOW_MAX && !secondFull) { s.recent.push(t); return; }
      await sleep(secondFull ? 1_000 - (t - s.recent[nth]) + 5 : BYBIT_WINDOW_MS - (t - s.recent[0]) + 5);
    }
  }
  /* Row 231: at most OKX_WINDOW_MAX requests in any OKX_WINDOW_MS, counted BEFORE the call is sent. Only on the running server, like the
     Hyperliquid budget: a unit test with a stopped clock would wait for ever. A request that would wait longer than WAIT_TIMEOUT_MS in all is
     refused as a 429 at once (the answer every caller already treats as "use the fallback or the cache"), never held. */
  if (ex === 'okx' && serving()) {
    const deadline = now + WAIT_TIMEOUT_MS;
    for (;;) {
      const t = Date.now();
      while (s.recent.length && t - s.recent[0] >= OKX_WINDOW_MS) s.recent.shift();
      if (s.recent.length < OKX_WINDOW_MAX) { s.recent.push(t); return; }
      const wait = OKX_WINDOW_MS - (t - s.recent[0]) + 5;
      if (t + wait > deadline) { s.refused++; throw new HttpStatusError(429, `okx: request budget spent (${s.recent.length} in ${OKX_WINDOW_MS / 1000} s)`); }
      await sleep(wait);
    }
  }
}

/* ROW 380: A VISITOR'S READ WAITS AHEAD OF THE JOBS' QUEUED READS. The slots are shared and first come, first served, so during an alert pass (about
   50 to 100 exchange calls queued at once) a page's first read waited behind every one of them, and the chart stayed empty until the pass was done.
   A visitor's read now takes the first free slot before any job's read still waiting; visitors keep their own order among themselves. The number
   of slots and every budget stay as they are, and the jobs lose nothing: they wait only for the few reads of the visitors, then go on in their order.
   A crowd of visitors cannot hold the jobs back either: after VISITOR_RUN_MAX slots in a row went to visitors while a job waited, the next goes to
   the job (release), so the jobs keep at least a quarter of the slots. Two more bounds: at most VISITORS_AHEAD_MAX slot counts of visitors wait ahead
   of the jobs (a visitor past that queues at the back, as before), and a job that has waited JOB_FIRST_AFTER_MS goes before any visitor, so no job
   waits out WAIT_TIMEOUT_MS because of visitors, however many arrive. */
const VISITOR_RUN_MAX = 3;
const VISITORS_AHEAD_MAX = 2;   // times MAX_IN_FLIGHT of that exchange
const JOB_FIRST_AFTER_MS = 5_000;
async function acquire(ex: Exchange, s: ExchangeState, caller: ExchangeCaller = 'job'): Promise<void> {
  if (s.inFlight < MAX_IN_FLIGHT[ex]) { s.inFlight++; return; }
  if (s.waiters.length >= MAX_WAITING) { s.refused++; throw new HttpStatusError(429, `${ex}: too many requests queued`); }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      const i = s.waiters.indexOf(go);
      if (i >= 0) s.waiters.splice(i, 1);
      s.refused++;
      reject(new HttpStatusError(429, `${ex}: waited ${WAIT_TIMEOUT_MS / 1000} s for a free slot`));
    }, WAIT_TIMEOUT_MS);
    // The slot is handed over by release(): inFlight is NOT decremented and incremented again, so no newcomer can jump the queue.
    const go: (() => void) & { visitor?: boolean; at?: number } = () => { clearTimeout(timer); resolve(); };
    go.at = Date.now();
    const firstJob = caller === 'visitor' ? s.waiters.findIndex(w => !w.visitor) : -1;
    if (caller === 'visitor') go.visitor = true;
    if (firstJob >= 0 && firstJob < VISITORS_AHEAD_MAX * MAX_IN_FLIGHT[ex]) s.waiters.splice(firstJob, 0, go);
    else s.waiters.push(go);
  });
}

function release(s: ExchangeState): void {
  const firstJob = s.waiters.findIndex(w => !w.visitor);
  const job = firstJob > 0 && ((s.visitorRun ?? 0) >= VISITOR_RUN_MAX || Date.now() - (s.waiters[firstJob].at ?? 0) >= JOB_FIRST_AFTER_MS) ? firstJob : -1;
  const next = job > 0 ? s.waiters.splice(job, 1)[0] : s.waiters.shift();
  if (next) {
    s.visitorRun = next.visitor && s.waiters.some(w => !w.visitor) ? (s.visitorRun ?? 0) + 1 : 0;
    next();
  } else { s.visitorRun = 0; s.inFlight = Math.max(0, s.inFlight - 1); }
}

/** A refusal-shaped answer: read its body (first 300 characters), then either open the breaker (a rate limit or ban, see opensBreaker) or
 *  only report it as evidence. The caller gets the same Response either way. */
async function onRefusal(ex: Exchange, s: ExchangeState, r: Response, sentAt: number): Promise<void> {
  const now = Date.now();
  let body = '';
  try { body = (await r.clone().text()).replace(/\s+/g, ' ').trim().slice(0, 300); } catch { /* body unreadable: status alone */ }
  const retryAfterS = Number(r.headers.get('retry-after'));
  const retryAfterMs = Number.isFinite(retryAfterS) && retryAfterS > 0 ? retryAfterS * 1000 : 0;
  const kind = RATE_LIMIT_BODY.test(body) ? 'rate-limit' : /<html|cloudfront|forbidden/i.test(body) ? 'blocked-page' : 'other';

  if (!opensBreaker(ex, r.status, body, retryAfterMs > 0)) {
    // Evidence only (a firewall page, a 451 without a rate-limit body, a 503 without Retry-After): throttled, because a caller can provoke it.
    if (now - s.lastEvidenceAt < EVIDENCE_EVERY_MS) return;
    s.lastEvidenceAt = now;
    void report(ex, true, `HTTP ${r.status} (${kind}) not treated as a ban`, `[${ex}] HTTP ${r.status} (${kind}), breaker NOT opened. Body: ${body || '(empty)'}`);
    return;
  }

  /* Row 228: a 503 WITH Retry-After is an overloaded exchange naming its own wait, not a ban: taken at its word like a named 429 (5 s floor)
     and it adds no strike, so one busy moment no longer stops every call for 10 minutes and doubles the next stop. 418 and a 429 without
     Retry-After keep the escalating cooldown. */
  const named503 = r.status === 503 && retryAfterMs > 0;
  /* Row 231: OKX's 50011 ("Too Many Requests", HTTP 429, no Retry-After) is its per-endpoint limit over a 2-second window (OKX_WINDOW_MS),
     not a ban. The first one pauses OKX like a 503 that names its wait (row 228): the window, at least the 5 s floor, and no strike. A
     REPEAT, a 50011 to a request sent after that pause ended and within OKX_LIMIT_REPEAT_MS of its end, means the pause and the budget
     did not help (the shared IP's other users count too), so it is treated as the plain 429 it is: a strike and the escalating stop.
     Answers to requests sent BEFORE the pause ended (the other three in flight) are the same refusal and only meet the open stop below. */
  const okxLimit = ex === 'okx' && r.status === 429 && retryAfterMs === 0 && OKX_LIMIT_BODY.test(body);
  const okxRepeat = okxLimit && s.okxLimitUntil != null && sentAt >= s.okxLimitUntil && now - s.okxLimitUntil < OKX_LIMIT_REPEAT_MS;
  const okxShort = okxLimit && !okxRepeat;
  /** A short stop that adds no strike: a named 503 (row 228) or OKX's first 50011 (row 231). */
  const strikeless = named503 || okxShort;
  const named429 = (r.status === 429 && retryAfterMs > 0) || strikeless;
  const namedMs = Math.min(COOLDOWN_MAX_MS, Math.max(RETRY_AFTER_FLOOR_MS, okxShort ? OKX_WINDOW_MS : retryAfterMs));
  const alreadyOpen = now < s.openUntil;
  /* O1: ONE STOP, ONE STRIKE. Several requests in flight come back with the same ban, and each used to add a strike and double the cooldown before the open breaker was noticed (one ban
     answered to 8 requests made 10 minutes into 6 hours, saved over a restart). While the breaker is open an answer adds no strike and no doubling; it may only lengthen the stop by its own
     longer Retry-After. The one exception: a real ban arriving while the stop is a short Retry-After one is a new trip and gets its full cooldown. Its strike: a named 429
     already counted one, so it stays; a named 503 counted none (row 228), nor did OKX's first 50011 (row 231), so the ban counts its own, and the next ban within the hour is
     doubled as it should be. */
  if (alreadyOpen && !(s.openKind === 'retry-after' && !named429)) {
    const until = retryAfterMs > 0 ? now + namedMs : 0;
    if (until > s.openUntil) { s.openUntil = until; persistBreaker(); }
    return;
  }
  const overStrikeless = alreadyOpen && s.openKind === 'retry-after' && !s.openCounted;
  if ((!alreadyOpen || overStrikeless) && !strikeless) {
    s.strikes = now - s.lastTripAt < STRIKE_MEMORY_MS ? s.strikes + 1 : 1;
    s.lastTripAt = now;
  }
  /* A 429 that SAYS how long to wait is taken at its word (owner sweep 2026-11-18): Binance and Bybit send Retry-After in seconds,
     usually well under a minute, and stopping every call for the 10-minute minimum instead turned one busy second into ten minutes
     of empty cells. Floor of 5 s so a Retry-After of 0/1 cannot hammer. A ban (Binance 418) and a 429 without Retry-After keep the
     escalating cooldown. */
  const ms = named429 ? namedMs : Math.min(COOLDOWN_MAX_MS, Math.max(COOLDOWN_MIN_MS * 2 ** (Math.max(1, s.strikes) - 1), retryAfterMs));
  // Math.max: a later, shorter answer never shortens a longer stop already running, restored ones included.
  s.openUntil = Math.max(s.openUntil, now + ms);
  s.openKind = named429 ? 'retry-after' : 'ban';
  s.openCounted = !strikeless;   // whether this stop added a strike (a named 503's and OKX's first 50011's do not)
  if (okxShort) s.okxLimitUntil = s.openUntil;
  persistBreaker();
  s.trips++;
  s.lastTrip = { status: r.status, at: new Date(now).toISOString(), kind, body };
  const detail = `HTTP ${r.status} (${kind}); every ${ex} call stopped for ${ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`}, strike ${s.strikes}`;
  void report(ex, false, detail, `[${ex}] ${detail}. Body: ${body || '(empty)'}`);
}

/* BYBIT ALSO SAYS "SLOW DOWN" INSIDE A 200: `{"retCode":10006|10018, ...}`. The status check above never saw it, so nothing backed off and
   every caller kept asking. Only the start of a copy of the answer is read; the caller's own body is untouched. */
const BYBIT_LIMIT_IN_200 = /^\s*\{\s*"retCode"\s*:\s*100(06|18)\b/;
async function bybitSaysSlowDown(r: Response): Promise<boolean> {
  try {
    const reader = r.clone().body?.getReader();
    if (!reader) return false;
    const { value } = await reader.read();
    void reader.cancel().catch(() => {});
    return !!value && BYBIT_LIMIT_IN_200.test(new TextDecoder().decode(value.slice(0, 64)));
  } catch { return false; }
}

/* A short stop, like a 429 that names its wait: Bybit counts over a few seconds. No strike, no escalation and nothing saved, because this
   is a busy moment rather than a ban. Reported as healthy-with-a-note: nothing would later clear a failing row. */
function pauseBriefly(ex: Exchange, s: ExchangeState): void {
  const now = Date.now();
  const alreadyOpen = now < s.openUntil;
  s.openUntil = Math.max(s.openUntil, now + RETRY_AFTER_FLOOR_MS);
  if (alreadyOpen) return;
  s.trips++;
  void report(ex, true, `rate limit inside a 200; ${ex} calls paused for ${RETRY_AFTER_FLOOR_MS / 1000} s`);
}

/* THE COOLDOWN MESSAGE HAS NO TIMESTAMP (P1, GlitchTip over its free limit): a message that carried the cool-down end time was a different issue every time, so one cool-down
   became hundreds of events. The end time is in _exchangeGuardStats and the api_health row; the error says only what happened, so repeats group into one issue. */
/** fetch() for an exchange URL, behind the shared breaker, concurrency cap and budget above. Same arguments and Response as fetch; throws
 *  HttpStatusError(429) without a network call while that exchange is cooling down. Non-exchange URLs go straight to fetch. */
export async function exchangeFetch(input: string | URL, initIn: RequestInit & { caller?: ExchangeCaller } = {}): Promise<Response> {
  const { caller = 'job', ...init } = initIn;
  const ex = exchangeOf(input);
  if (!ex) return fetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(NON_EXCHANGE_TIMEOUT_MS) });
  if (!sync.hydrated && activeStore()) await ensureHydrated();
  const s = state[ex];
  const counter: BinanceCounter = ex === 'binance' ? binanceCounterOf(input) : 'futures';
  const cool = exchangeCoolingDown(ex);
  if (cool) { s.refused++; throw new HttpStatusError(429, `${ex}: cooling down`); }

  /* Row 204: Hyperliquid's weight budget first, then a slot: a request waiting for weight must not hold one of the four slots meanwhile. */
  if (ex === 'hyperliquid') await respectBudget(ex, s, hlWeightOf(init.body), hlIsCandle(init.body));
  await acquire(ex, s, caller);
  try {
    if (ex !== 'hyperliquid') await respectBudget(ex, s, 1, false, counter, caller);   // Hyperliquid's weight budget is waited for BEFORE a slot is taken (above), so a wait never holds a slot
    // Re-checked after any wait: the breaker may have opened while this request was queued.
    const cool2 = exchangeCoolingDown(ex);
    if (cool2) { s.refused++; throw new HttpStatusError(429, `${ex}: cooling down`); }
    /* Recorded BEFORE the call, not after: a request that times out or is refused at the network
       was still an attempt, and the question this answers is "have we ever tried", not "has it
       ever worked". Setting it after would leave an exchange we cannot reach at all looking
       exactly like one nobody has called - the confusion this field exists to remove. */
    const sentAt = s.lastCallAt = Date.now();
    let r: Response;
    try {
      r = await fetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(DEFAULT_TIMEOUT_MS) });
    } catch (e) {
      s.lastFailAt = Date.now(); s.failStreak++;   // N1: a timeout or a network error
      throw e;
    }
    if (r.status >= 500) { s.lastFailAt = Date.now(); s.failStreak++; } else { s.lastOkAt = Date.now(); s.failStreak = 0; }   // N1: a 4xx is still an answer
    if (ex === 'binance') {
      const w = Number(r.headers.get('x-mbx-used-weight-1m'));
      if (Number.isFinite(w) && w > 0) {
        if (counter === 'spot') { s.spotWeight = w; s.spotWeightMinute = minuteOf(Date.now()); }
        else { s.weight = w; s.weightMinute = minuteOf(Date.now()); }
      }
    }
    if (LOOKED_AT.has(r.status)) await onRefusal(ex, s, r, sentAt);
    else if (ex === 'bybit' && r.ok && await bybitSaysSlowDown(r)) pauseBriefly(ex, s);
    else if (r.ok && s.lastTrip && Date.now() >= s.openUntil && s.strikes > 0 && Date.now() - s.lastTripAt >= STRIKE_MEMORY_MS) {
      s.strikes = 0;
      void report(ex, true, 'calls answered normally for an hour after the last stop');
    }
    return r;
  } finally {
    release(s);
  }
}

/** Per-exchange state for /api/health and tests: open or not, until when, strikes, queue, budget, counters and the last ban answer. */
export function _exchangeGuardStats(now: number = Date.now()) {
  const out: Record<string, unknown> = {};
  for (const ex of Object.keys(state) as Exchange[]) {
    const s = state[ex];
    out[ex] = {
      open: now < s.openUntil, openUntil: s.openUntil ? new Date(s.openUntil).toISOString() : null, strikes: s.strikes,
      /* #1649: the window the strikes are counted in travels WITH the count. "4 strikes" means nothing without "in 60 minutes", and
         the distinction between four in an hour and four across a day is what told us today's cooldown was not a one-off. */
      strikes_window_ms: STRIKE_MEMORY_MS,
      inFlight: s.inFlight, waiting: s.waiters.length, trips: s.trips, refused: s.refused,
      /* NULL, never `undefined`, for the exchange a counter does not apply to. `JSON.stringify` DROPS an undefined value, so the key
         vanished from the payload entirely - and an absent key cannot be told apart from a healthy one by a test. Same lesson as
         `NaN != null` in a different costume: absence must not be readable as a value. Not the string "undefined" either. */
      binanceWeight: ex === 'binance' ? s.weight : null,
      binanceSpotWeight: ex === 'binance' ? (s.spotWeight ?? 0) : null,
      bybitLast5s: ex === 'bybit' ? s.recent.filter((t) => now - t < BYBIT_WINDOW_MS).length : null,
      okxLast2s: ex === 'okx' ? s.recent.filter((t) => now - t < OKX_WINDOW_MS).length : null,   // row 231: counted only on the running server
      hlWeightLastMin: ex === 'hyperliquid' ? (s.hlSpent ?? []).filter((x) => now - x.t < 60_000).reduce((a, x) => a + x.w, 0) : null,
      lastTrip: s.lastTrip,
    };
  }
  return out;
}

/** The public, coarse view: which upstreams are degraded right now, and nothing about timing, counts or statuses.
 *
 *  Split from the detailed stats on purpose - /api/health is UNAUTHENTICATED, and `strikes` + `cooling_until` + `last_strike_status`
 *  together publish how close this server is to being rate-limited and how long it stays down when it is. Nobody has an incentive to
 *  care at our size, which is a reason to decide it rather than a reason not to notice it. PM's call, #1649.
 *
 *  Every configured exchange is named every time, healthy or not: the degenerate case is the one that ships broken, because nobody
 *  looks at a response that says nothing is wrong. */
/**
 * Per-exchange health for `/api/health`.
 *
 * THREE STATES, NOT TWO, AND THE THIRD IS WHY THIS COMMENT EXISTS. `degraded` answers one question:
 * is the breaker open right now. For an exchange nobody has ever called it is `false` - the breaker
 * has never opened because nothing has ever happened - and the endpoint was therefore asserting that
 * `okx` and `hyperliquid` were **fine**, when the truth was that they had never been tried.
 * `lib/exchangeGuard.ts` has reserved a slot for both since #1649 and nothing fetches either one.
 *
 * "Never tried" rendering as "fine" is the same shape as a liquidation panel rendering an empty
 * section under a header that says liquidations already happened, and as a zero that measures the
 * instrument - an absence of evidence drawn as evidence of absence. It matters more here than in
 * most places, because a health endpoint is what someone consults when deciding whether a fallback
 * works.
 *
 * `attempted` IS ADDED, NEVER A RESHAPE. `degraded` keeps its exact meaning and its exact type, so
 * every existing consumer is unaffected; a caller that wants the distinction reads one more field.
 * Same convention as the `ts` field on the account-ratio parser (#1404).
 *
 * SCOPE, STATED BECAUSE IT IS EASY TO OVERREAD: this state lives on `globalThis`, so `attempted` is
 * per process. After a restart - and the non-prod services are on a free plan that spins down - every
 * exchange reads `attempted: false` until something calls it. **That is the honest answer rather than
 * a bug**: a fresh process genuinely has no evidence about any exchange. It is not a durable record
 * of whether the integration has ever worked, and nothing should read it as one.
 */
export const EXCHANGE_OK_RECENT_MS = 10 * 60_000;
export const FAILING_AFTER = 2;   // failures in a row before the status page says Degraded
/* N1: `failing` (the last FAILING_AFTER calls in a row failed) and `recentOk` (an answer in the last 10 minutes) are ADDED, like `attempted` was: `degraded`
   keeps its meaning. Booleans only, no times or statuses, because /api/health is public (#1649). */
export function exchangeDegraded(now: number = Date.now()): Record<Exchange, { degraded: boolean; attempted: boolean; failing: boolean; recentOk: boolean }> {
  const out = {} as Record<Exchange, { degraded: boolean; attempted: boolean; failing: boolean; recentOk: boolean }>;
  for (const ex of Object.keys(state) as Exchange[]) {
    const s = state[ex];
    out[ex] = {
      degraded: now < s.openUntil, attempted: s.lastCallAt > 0,
      failing: s.failStreak >= FAILING_AFTER,
      recentOk: s.lastOkAt > 0 && now - s.lastOkAt < EXCHANGE_OK_RECENT_MS,
    };
  }
  return out;
}

/** Tests only: forget every exchange's state - what a restart does to memory. The saved row (the store) is untouched, and the next exchange
 *  call reads it again, exactly as a fresh process would. */
export function _resetExchangeGuard(): void {
  for (const ex of Object.keys(state) as Exchange[]) {
    for (const w of state[ex].waiters) w();
    state[ex] = blank();
  }
  sync = gs.__lhqExchangeBreakerSync = blankSync();
}

/** Tests only: where the breaker is saved. A store object turns saving and reading on (outside a running server too); null turns it off;
 *  undefined goes back to the default (app_config, in a running server only). */
export function _setExchangeBreakerStore(store: BreakerStore | null | undefined): void {
  if (store === undefined) delete gs.__lhqExchangeBreakerStore;
  else gs.__lhqExchangeBreakerStore = store;
}
