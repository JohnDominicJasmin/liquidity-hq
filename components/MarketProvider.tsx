'use client';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { useState, useEffect, useRef, useCallback } from 'react';
import { track } from '@/lib/analytics';
import {
  MarketContext, MarketStore, defaultStore, CoinId, CoinData, GexLevel,
  BINANCE_SYMS, BYBIT_SYMS, UNIVERSE_SYM_TO_COIN,
} from '@/lib/marketStore';
import { staleAtFromHeaders } from '@/lib/staleAnswer';
import { bybitPriceFactor, binancePriceFactor, BINANCE_SPOT_SYMS, UNIVERSE_BINANCE_ONLY, HL_PRICE_BACKUP } from '@/lib/coins';
import { computeRSI14 } from '@/lib/rsi';
import { notEnoughMovement } from '@/lib/deadSeries';
import type { RealYield } from '@/lib/realYield';
import { detectPatterns } from '@/lib/patterns';
import { getAuthToken, getSupabase } from '@/lib/supabase';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { liveOiTrend, bootstrapReadings, bootstrapHistory, trendBetween, oiLabelExpired, noHourOldReading, OI_LABEL_MAX_AGE_MS, type OiReading } from '@/lib/oiTrendWindow';
import { nextSource, stableEnoughToSwitchBack, connectTimedOut } from '@/lib/exchangeFailover';
import { dropSocket, onPageResume, socketNeedsReconnect } from '@/lib/socketResume';
import { reconnectDelayMs, linkState, onBackOnline } from '@/lib/reconnectDelay';

import { WHALE_USD_THRESHOLD, type AggSummary } from '@/lib/aggTradesSummary';

import { fundingScaleTo8h } from '@/lib/fundingInterval';

/* How often the REST fallback polls while the WebSocket is down, and how often
   it retries the socket. See ws.onclose for why 5s was dangerous: restPoll
   costs Binance request weight 80, so 5s was 960 weight/min per tab against a
   6000/min per-IP budget, indefinitely. 30s holds it at 160. */
const REST_FALLBACK_MS = 30_000;
/* THE CAP ON THE RECONNECT BACKOFF, not a fixed interval any more.
 *
 * This was `WS_RETRY_MS = 60_000`, used as a `setInterval` that only started AFTER the five quick
 * retries had been spent. The arithmetic left a dead window: the quick sequence (2+4+6+8+10s)
 * exhausts at 30s, the interval's first tick is 60s later, so NOTHING tried to open a socket
 * between 30s and 90s. A visitor whose network returned at 35s stayed on the 30-second REST backup
 * until 90s - up to a minute of stale prices after the connection was already fine, which is what
 * reconnect-cdp saw as "2 of 3 sockets never return within 90s".
 *
 * Now the delay is continuous and capped: 2, 4, 6, 8, 10, 12 ... 30, 30, 30, for as long as it
 * takes. 30s matches REST_FALLBACK_MS - a socket attempt costs no request weight, unlike the REST
 * poll whose budget the comment below is about, so the cap is about not hammering a dead endpoint
 * rather than about a ban. */
const WS_BACKOFF_CAP_MS = 30_000;
/* How long a socket may stay CONNECTING before it is treated as failed (starts the REST backup), and how long the REST backup poll may wait. */
const WS_CONNECT_TIMEOUT_MS = 5_000;
const REST_POLL_TIMEOUT_MS = 8_000;
/* EVERY READ IN THIS FILE HAS A DEADLINE (#1651, OWNER-RULES 21). Many carried none, so one hung answer held a first load's panel for as
   long as the browser allowed. A call that brings its own signal keeps it. Longer than the server's own 20 s limits, so the server
   answers first. */
const PROVIDER_FETCH_TIMEOUT_MS = 25_000;
function fetch(input: string, init?: RequestInit): Promise<Response> {
  return globalThis.fetch(input, { ...init, signal: init?.signal ?? deadlineSignal(PROVIDER_FETCH_TIMEOUT_MS) });
}

/* ── Liquidation Cascade (the on-screen banner; no message is sent anywhere) ── */
const LIQ_CASCADE_THRESHOLDS: Record<string, number> = {
  BTC: 5_000_000, ETH: 2_000_000, SOL: 1_000_000, DEFAULT: 800_000,
};
const MARKET_CASCADE_THRESHOLD = 20_000_000;
const LIQ_DELTA_WINDOW_MS = 15 * 60_000; // rolling window for the net long/short liquidation delta
const LIQ_DELTA_MIN_TOTAL = 20_000; // ignore near-zero noise below this combined $ volume

const _WS_STREAMS = Object.values(BINANCE_SYMS)
  .map(s => `${s.toLowerCase()}@ticker`)
  .join('/');

const WS_URLS = [
  `wss://stream.binance.com:9443/stream?streams=${_WS_STREAMS}`,
  `wss://stream.binance.com/stream?streams=${_WS_STREAMS}`,
];

const SYM_MAP: Record<string, CoinId> = Object.fromEntries(
  Object.entries(BINANCE_SYMS).map(([id, sym]) => [sym, id as CoinId])
);

/* computeRSI14 moved to lib/rsi so app/api/market/rsi computes the identical
   number - see that file for why two copies would drift silently. */

/* `enabled` exists so a route can mount the provider WITHOUT the polling (#200).
 *
 * Not "do not mount the provider" - that was the obvious version and it crashes.
 * `useMarket()` throws when there is no context, and two components inside the
 * app shell consume it on EVERY route: GrokChat and NavDrawer's status dot. So
 * removing the provider on a route kills the shell, not just the page.
 *
 * Measured by QA against deployed staging: /backtest and /live-tracking each make
 * 210 exchange requests per visit and render BYTE-IDENTICALLY with all of them
 * blocked - same element count, same text length, same graphics, no errors. The
 * data is fetched and thrown away. /scanner was the control and loses 21% of its
 * text when blocked, which is what makes the other two numbers mean something.
 *
 * Blocking the network and disabling the polling leave the store in the same
 * shape, so that experiment is direct evidence for this switch rather than
 * merely adjacent to it.
 *
 * Default is `true`: a route has to opt OUT deliberately, so adding a page never
 * silently loses its market data. */
export default function MarketProvider(
  { children, enabled = true }: { children: React.ReactNode; enabled?: boolean },
) {
  const [store, setStore] = useState<MarketStore>(defaultStore);
  /* P5a (QA, #3592): whether the provider may still ask the network. A fresh load mounts it before the site config says maintenance; a read already out, or a
     timer already set, checks this before its next request, so nothing new is asked once it is switched off. */
  const enabledRef = useRef(enabled);
  /* P5a (PM, 25 Dec): also OFF when the provider goes away. On a fresh load during maintenance AppShell shows the maintenance screen alone and the
     provider is UNMOUNTED, never given enabled=false, so a read or timer already out asked on. A change of the prop sets it again right after the
     cleanup, so normal use is unchanged. */
  useEffect(() => { enabledRef.current = enabled; return () => { enabledRef.current = false; }; }, [enabled]);
  /* The two 6-second price-backup timers are left as they are (QA's pins read those lines): when one fires after the provider is gone,
     fetchPriceBackup's first line reads enabledRef, now false, and asks nothing. */
  /* Mirror of `store` for callbacks that must read the CURRENT value without
     depending on it. fetchSnapshot needs to know whether a coin already has a
     price before deciding to seed one; depending on `store` would rebuild the
     callback on every price tick and re-arm its interval. Written in the effect
     below rather than during render - a ref write during render is its own
     violation (react-hooks/refs). */
  const storeRef = useRef<MarketStore>(defaultStore);
  const wsRef = useRef<WebSocket | null>(null);
  /* When the price socket last delivered anything (or opened). A socket can stay OPEN after a sleep or a network change and deliver nothing, so
     OPEN alone does not say it is alive (lib/socketResume.ts). */
  const wsLastMsgRef = useRef<number | null>(null);
  const retriesRef = useRef(0);
  const urlIdxRef = useRef(0);
  const restTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /* Retries the socket while the REST fallback is running, so falling back is
     temporary rather than permanent. See ws.onclose. */
  const wsRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* CVD divergence: 5-snapshot sliding window per coin */
  const cvdSnapsRef = useRef<Partial<Record<CoinId, Array<{ price: number; cvd: number }>>>>({});
  /* O5: which venue each coin's trade sums came from last time (the agg-trades answer names the symbols Bybit answered for in viaFallback). */
  const cvdSourceRef = useRef<Partial<Record<CoinId, 'binance' | 'bybit'>>>({});
  /* Whale dedup: track last seen aggTrade id per symbol */
  const lastAggIdRef = useRef<Partial<Record<CoinId, number>>>({});
  /* OI Trend: sliding window of last 4 OI + price readings per coin */
  const oiHistRef = useRef<Partial<Record<CoinId, OiReading[]>>>({});
  /* Row 208: the one later try per Bybit-only coin after a poll whose three tries all failed (fetchBybitKlines). Cleared with the polling. */
  const klineLateTryRef = useRef<Map<CoinId, ReturnType<typeof setTimeout>>>(new Map());
  /* Row 209: when each coin's open-interest label was last ANSWERED (live poll or bootstrap). A label older than OI_LABEL_MAX_AGE_MS is cleared. */
  const oiAnsweredAtRef = useRef<Partial<Record<CoinId, number>>>({});
  /* When the bootstrap last ran, so a page resume re-runs it at most once per OI_LABEL_MAX_AGE_MS, never on every focus. */
  const oiBootstrapAtRef = useRef(0);
  // #1192: the 12s mount-time retries for CMC/macro below only make sense
  // when the first attempt actually missed (Render cold start) - these track
  // that so the retry can check instead of firing unconditionally.
  const cmcOkRef = useRef(false);
  const macroOkRef = useRef(false);
  /* CVD Divergence alerts: last known divergence + 30-min cooldown */
  const cvdDivStateRef    = useRef<Partial<Record<string, 'bullish' | 'bearish' | null>>>({});
  /* Liquidation cascade: rolling event buffer + per-coin cooldown */
  const liqBufferRef    = useRef<Array<{ coin: string; side: 'LONG' | 'SHORT'; usd: number; ts: number }>>([]);

  useEffect(() => { storeRef.current = store; }, [store]);

  const updateCoin = useCallback((id: CoinId, patch: Partial<MarketStore['coins'][CoinId]>) => {
    /* A FIGURE THAT COULD NOT BE READ IS LEFT OUT, so the last good one stays: a NaN from any feed drew "NaN%" in the price bar. A 0 is a real reading and is kept. */
    const read = Object.fromEntries(Object.entries(patch ?? {}).filter(([, v]) => typeof v !== 'number' || Number.isFinite(v))) as typeof patch;
    setStore(s => ({
      ...s,
      coins: { ...s.coins, [id]: { ...s.coins[id], ...read } as MarketStore['coins'][CoinId] },
      /* CLEARED AT THE FUNNEL, not in each caller: every price passes through here whichever
         source produced it, so the WebSocket, the REST fallback and the universe pass all heal the
         display without any of them knowing the flag exists. */
      pricesFailed: Number.isFinite(patch?.price) ? false : s.pricesFailed,
    }));
  }, []);

  /* MANY COINS, ONE setState. `updateCoin` per id is fine for 50 and is 413 renders for the
     universe pass below, which is the kind of cost that only shows up as a janky page. */
  const updateCoins = useCallback((patches: Record<string, Partial<MarketStore['coins'][CoinId]>>) => {
    const ids = Object.keys(patches);
    if (!ids.length) return;
    setStore(s => {
      const coins = { ...s.coins };
      for (const id of ids) {
        coins[id as CoinId] = { ...coins[id as CoinId], ...patches[id] } as MarketStore['coins'][CoinId];
      }
      const anyPrice = ids.some(id => Number.isFinite(patches[id]?.price));
      return { ...s, coins, pricesFailed: anyPrice ? false : s.pricesFailed };
    });
  }, []);

  /* THE TICKER IS WRITTEN TO THE STORE FOUR TIMES A SECOND, NOT ONCE PER MESSAGE (owner 2026-12-21: "the Arena lags, FPS dropping"; measured on production, headless Chromium, /arena BTC 15m, 1280 px).
     The price socket delivers about 50 ticker messages a second (one per coin) and each one called `updateCoin`, which is one setStore, which is one React commit of the whole tree under the provider: 30 to 40
     commits a second, the main thread about 40% busy before anything was drawn, and every consumer (the Arena page, the chart's wrapper, the chat button on every page) re-rendered each time.
     Now the ticks are merged per coin into a buffer and written ONCE every 250 ms through `updateCoins` (the same one-setState path the universe pass uses). A price can be at most 250 ms old on screen;
     the chart's candles come from their own socket (components/KLineProChart.tsx) and are not delayed. The newest value of each field wins, exactly as it did when each message was written alone. */
  const tickBufRef = useRef<Record<string, Partial<MarketStore['coins'][CoinId]>>>({});
  const tickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const TICK_FLUSH_MS = 250;
  const queueTick = useCallback((id: CoinId, patch: Partial<MarketStore['coins'][CoinId]>) => {
    /* The same rule as updateCoin: a figure that could not be read is left out, so the last good one stays. */
    const read = Object.fromEntries(Object.entries(patch ?? {}).filter(([, v]) => typeof v !== 'number' || Number.isFinite(v))) as typeof patch;
    tickBufRef.current[id] = { ...tickBufRef.current[id], ...read };
    if (tickTimerRef.current === null) {
      tickTimerRef.current = setTimeout(() => {
        tickTimerRef.current = null;
        const batch = tickBufRef.current;
        tickBufRef.current = {};
        updateCoins(batch);
      }, TICK_FLUSH_MS);
    }
  }, [updateCoins]);
  useEffect(() => () => { if (tickTimerRef.current !== null) { clearTimeout(tickTimerRef.current); tickTimerRef.current = null; } }, []);

  /* A SEED, NOT A STOMP (#1263). Writes only to coins that have NO price yet, so a live socket price is never overwritten by an older REST read. This is what
     lets a REST source fill a coin whose own socket never connected (Binance blocked this address) without ever ticking a live price backwards. */
  const seedPrices = useCallback((patches: Record<string, Partial<MarketStore['coins'][CoinId]>>) => {
    const ids = Object.keys(patches);
    if (!ids.length) return;
    setStore(s => {
      const coins = { ...s.coins };
      let any = false;
      for (const id of ids) {
        if (coins[id as CoinId]?.price == null && Number.isFinite(patches[id]?.price)) {
          coins[id as CoinId] = { ...coins[id as CoinId], ...patches[id] } as MarketStore['coins'][CoinId];
          any = true;
        }
      }
      return any ? { ...s, coins, pricesFailed: false } : s;
    });
  }, []);
  const setScannerFeed = useCallback((patch: Partial<MarketStore['scannerFeed']>) => {
    setStore(s => ({ ...s, scannerFeed: { ...s.scannerFeed, ...patch } }));
  }, []);
  /* A FAILED FIRST READ IS RETRIED, BUT CAPPED: at most two retries, 30 s then 60 s apart, so a refused address (Binance 429) is never hammered. After that the
     normal 8-minute poll is the only retry. Reset by the first pass that answers. */
  const scannerRetryRef = useRef(0);
  const scannerRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* Hyperliquid, price and 24h change only, for the few rows with a proven same-asset quote (HL_PRICE_BACKUP). Asked for only the coins that still have no price
     six seconds after the main read, so a healthy load (socket and REST both answering) never makes this call for a coin that has a price. */
  const fetchPriceBackup = useCallback(async () => {
    if (!enabledRef.current) return;   // P5a: switched off since the timer was set (maintenance, a data-free page)
    const need = Object.keys(HL_PRICE_BACKUP).filter(id => storeRef.current.coins[id as CoinId]?.price == null);
    if (!need.length) return;
    try {
      const r = await fetch('/api/market/price-backup?coins=' + need.join(','));
      /* An old quote (the route's last good one) is not seeded: this cell has nowhere to say how old it is, and shows only live figures. */
      if (!r.ok || r.headers.get('x-data-stale') === '1') return;
      const body: unknown = await r.json();
      if (!body || typeof body !== 'object') return;
      const seed: Record<string, Partial<MarketStore['coins'][CoinId]>> = {};
      for (const [id, v] of Object.entries(body as Record<string, { price?: number; change?: number | null; vol24?: number | null }>)) {
        if (!need.includes(id) || !v || !Number.isFinite(v.price) || (v.price as number) <= 0) continue;
        seed[id] = { price: v.price, perpPrice: v.price, ...(Number.isFinite(v.change) ? { change: v.change as number } : {}), ...(Number.isFinite(v.vol24) ? { vol24: v.vol24 as number } : {}) };
      }
      seedPrices(seed);
    } catch { /* the cell keeps saying what it said; the next poll retries */ }
  }, [seedPrices]);

  const selectCoin = useCallback((c: CoinId) => {
    // Counted only when the coin really changes (#1413). Every caller is a reader's click.
    if (c !== storeRef.current.selectedCoin) track.coinSwitched(c);
    setStore(s => ({ ...s, selectedCoin: c }));
  }, []);

  /* ── Binance REST fallback ── */
  const restPoll = useCallback(async () => {
    try {
      /* SPOT LIST, NOT THE FUTURES ONE. `/api/proxy?type=binance-24hr` is Binance SPOT
         (`api/v3/ticker/24hr`), and `BINANCE_SYMS` is generated from `fapi/v1/exchangeInfo` - so it
         included `SPXUSDT`, which spot does not list. Binance rejects the WHOLE batch on one
         unlisted symbol (`400 -1121`), so this poll failed on every single run and the proxy's
         Bybit fallback answered every time. Measured: 46 symbols -> 400, 45 -> 200.
         No symptom, because the fallback works - the ticker had numbers, they just never came from
         the source this call names. Same defect as the market snapshot's batched ticker; see
         `BINANCE_SPOT_SYMS` in lib/coins.ts. */
      const syms = Object.values(BINANCE_SPOT_SYMS);
      const batch = encodeURIComponent(JSON.stringify(syms));
      const res = await fetch(`/api/proxy?type=binance-24hr&symbols=${batch}`, { signal: deadlineSignal(REST_POLL_TIMEOUT_MS) });
      const data = await res.json();
      /* THE SOCKET CAME BACK WHILE THIS READ WAS IN FLIGHT: its prices are newer than this answer, and the status is "Live". Writing the REST
         prices and "backup feed" now would move prices back and mislabel a live feed. */
      if (wsRef.current?.readyState === WebSocket.OPEN) return;
      /* BOTH EXITS OF THIS POLL WERE SILENT - a thrown error and a body we cannot parse - and the
         panels downstream read the resulting absence as "still loading". An unparseable shape is a
         failed read, not a slow one. */
      if (!Array.isArray(data)) { setStore(s => ({ ...s, pricesFailed: true })); return; }
      data.forEach((d: Record<string, string>) => {
        const id = SYM_MAP[d.symbol];
        if (!id) return;
        updateCoin(id, {
          price: parseFloat(d.lastPrice),
          change: parseFloat(d.priceChangePercent),
          high: parseFloat(d.highPrice),
          low: parseFloat(d.lowPrice),
        });
      });
      setStore(s => ({ ...s, wsStatus: 'Live · backup feed' }));
    } catch { setStore(s => ({ ...s, pricesFailed: true })); }
  }, [updateCoin]);

  /* ── Binance WebSocket ── */
  // The reconnect below re-enters this function, so it cannot reference the
  // `startWS` binding directly - that is a const being read before its own
  // initialiser completes, which is what react-hooks/immutability flags.
  //
  // It was also a real staleness bug, not only a lint complaint. `startWS` is a
  // useCallback over [restPoll, updateCoin]; when either changes, a NEW startWS
  // exists, but a socket opened by the previous one still has the previous
  // closure wired into its onclose. A drop after that point would reconnect
  // using the stale restPoll/updateCoin - so the backup REST poll and the store
  // writes could be the ones from an earlier render. Going through a ref means
  // a retry always runs whatever the current startWS is.
  const startWSRef = useRef<() => void>(() => {});

  const startWS = useCallback(() => {
    if (wsRef.current) { try { wsRef.current.close(); } catch { /* */ } }
    const url = WS_URLS[urlIdxRef.current % WS_URLS.length];
    const ws = new WebSocket(url);
    wsRef.current = ws;

    /* A socket stuck CONNECTING never fires `close`, so the REST backup below never started and the page sat on skeletons forever (OWNER-RULES 21).
       After WS_CONNECT_TIMEOUT_MS it is closed by hand, which runs the same `onclose` path as any failed connect. */
    const connectTimer = setTimeout(() => { if (ws.readyState === WebSocket.CONNECTING) { try { ws.close(); } catch { /* */ } } }, WS_CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      clearTimeout(connectTimer);
      wsLastMsgRef.current = Date.now();
      retriesRef.current = 0; urlIdxRef.current = 0;
      if (restTimerRef.current) { clearInterval(restTimerRef.current); restTimerRef.current = null; }
      if (wsRetryRef.current)  { clearTimeout(wsRetryRef.current);   wsRetryRef.current = null; }
      setStore(s => ({ ...s, wsStatus: 'Live' }));
    };

    ws.onmessage = (e) => {
      wsLastMsgRef.current = Date.now();
      try {
        const msg = JSON.parse(e.data);
        const d = msg.data;
        const id = SYM_MAP[d.s];
        if (!id) return;
        queueTick(id, {
          price: parseFloat(d.c),
          change: parseFloat(d.P),
          high: parseFloat(d.h),
          low: parseFloat(d.l),
        });
      } catch { /* */ }
    };

    ws.onclose = () => {
      clearTimeout(connectTimer);
      retriesRef.current++;
      urlIdxRef.current++;
      /* The live feed is gone until a socket opens again or the backup answers, and the status says so (#1651): it read "Live" through
         every retry. The chip waits ten seconds before showing it. */
      setStore(s => (s.wsStatus === 'Live' ? { ...s, wsStatus: 'Connecting...' } : s));

      /* ALWAYS SCHEDULE THE NEXT ATTEMPT. One chain, capped, no end condition - `ws.onopen` resets
         the counter and clears this, which is the only thing that stops it. The five-attempt
         branch that used to live here is gone: it was the start of the 60-second dead window
         described at WS_BACKOFF_CAP_MS, and "gave up on the socket" was never the intent. */
      /* Offline or hidden: lib/reconnectDelay.ts backs off to 30 s (QA, 2026-11-18: ~1,554 sockets in 90 min offline). The `online`
         and resume handlers in the mount effect reconnect at once. Online and visible, the delay is unchanged. */
      const delay = reconnectDelayMs(retriesRef.current, { ...linkState(), normalMs: Math.min(2000 * retriesRef.current, WS_BACKOFF_CAP_MS) });
      if (wsRetryRef.current) clearTimeout(wsRetryRef.current);
      wsRetryRef.current = setTimeout(() => {
        wsRetryRef.current = null;
        startWSRef.current();
      }, delay);

      /* The REST backup waits for the quick socket attempts to be spent, deliberately: a two-second
         blip mid-session should not spin up a 45-symbol poll when prices are already on screen.

         THE EXCEPTION IS A COLD LOAD (#1651). On first load prices come only from the socket, so
         until it delivers, no coin has a price and the whole page sits on a skeleton. If the first
         connect is slow or fails (Render cold start), waiting out five capped-backoff retries left
         that skeleton up for ~36 s. So when NO coin has a price yet, don't wait - run the REST
         backup on the first close, which fills prices in one request. `storeRef` lags render by a
         tick, which is harmless here: it can only be stale in the direction of "a price just
         arrived", and starting the backup a close early when prices already exist costs one poll,
         not a blank page. */
      const noPriceYet = !Object.values(storeRef.current.coins).some(c => Number.isFinite(c?.price));
      if (retriesRef.current <= 5 && !noPriceYet) return;

      /* ── REST fallback ──
         This used to poll every 5 seconds, forever, and never retry the
         socket. restPoll asks Binance for ticker/24hr across 45 symbols, which
         costs request weight 80 (weight scales with symbol count: 21-100
         symbols is the 80 band). At one call per 5s that is 960 weight per
         minute against a 6000/minute per-IP budget - from a single tab, with
         nothing else running, indefinitely. Two tabs, or one tab plus a normal
         page load's other requests, and the visitor's own IP earns a Binance
         ban within minutes. A ban returns 418 to every request from that IP,
         including the chart's, so the whole app looks broken and the cause is
         invisible.
         30s holds the same fallback at 160 weight/minute. Prices come from the
         socket whenever it is up; this path exists only while it is down, and
         a slightly staler backup beats a banned IP. */
      /* ONCE, not on every close past the fifth - and this guard is new rather than cosmetic.
         The old code re-ran `restPoll()` and re-armed the interval on EVERY close beyond the
         threshold. That was tolerable while the socket only retried once a minute; with the capped
         30s backoff above it would fire an extra weight-80 poll every 30s on top of the 30s
         interval, doubling the fallback's request weight during a long outage for no benefit.
         `restTimerRef` already being set means the backup is running, so there is nothing to do. */
      if (restTimerRef.current) return;
      setStore(s => ({ ...s, wsStatus: 'Live · backup feed' }));
      restPoll();
      restTimerRef.current = setInterval(restPoll, REST_FALLBACK_MS);
    };
  }, [restPoll, updateCoin, queueTick]);

  // Kept current in an effect rather than assigned during render - a ref write
  // during render is its own violation (react-hooks/refs) and would just trade
  // one warning for another. Declared here, above the effect that first calls
  // startWS(), so React runs this assignment first and the ref is never the
  // initial no-op by the time a reconnect can fire.
  useEffect(() => { startWSRef.current = startWS; }, [startWS]);

  /* ── Bybit: all coins - single bulk fetch instead of per-symbol calls ── */
  /* ── FUNDING FROM BINANCE, WHEN THE BYBIT READ FAILS (#1651, the funding chip's single venue) ──
   *
   * The chip's `fundingRate` came from ONE source: Bybit's bulk ticker, above. A Bybit blip left it null
   * and the chip said "unavailable" beside a healthy `/api/funding`, which has a Binance fallback of its own.
   * Binance's funding rate for the same perps (through /api/funding, scaled to 8 hours) backs a failed Bybit read.
   *
   * RULES, each one deliberate:
   *   - ONLY WHEN THE BYBIT READ FAILED (non-OK, a throw, or no list at all). A Bybit read that answered
   *     but carries no figure for some coin is NOT a failure and does not call this - same rule as the
   *     1h open-interest fallback (#2149).
   *   - NEVER OVERWRITE A FIGURE WE ALREADY HOLD. Funding differs a little between venues, and swapping
   *     the chip between two venues cycle to cycle would read as the rate moving. It only fills a coin
   *     that has none.
   *   - NOT WHEN THE PROXY ANSWERED FROM BYBIT. `/api/proxy` falls back to Bybit if Binance is down
   *     (X-Data-Source: bybit-fallback); that is the venue that just failed, so it is skipped.
   *   - A missing or unparseable figure stays UNKNOWN (the key is left out), never 0. */
  /* THE BINANCE FIGURE COMES FROM /api/funding, which scales each contract to 8 hours by its own interval (lib/fundingInterval.ts, Binance's fundingInfo): the raw premium-index rate is per the contract's own interval, and the
     chip is calibrated for 8 hours. Nothing is read from Bybit here: that venue is the one that just failed. */
  const fundingFromBinance = useCallback(async () => {
    try {
      const res = await fetch('/api/funding', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json() as { data?: Array<{ coin: string; binance: number | null }> };
      if (!Array.isArray(json.data)) return;
      for (const row of json.data) {
        const id = row.coin as CoinId;
        if (!storeRef.current.coins[id] || storeRef.current.coins[id]?.fundingRate != null) continue;
        if (typeof row.binance === 'number' && Number.isFinite(row.binance)) updateCoin(id, { fundingRate: row.binance });
      }
    } catch { /* both venues down: the chip stays unknown, which is true */ }
  }, [updateCoin]);

  const fetchBybit = useCallback(async () => {
    try {
      /* A non-OK answer or a throw is a FAILED read, handled by the Binance fallback below - not an empty
         one. (A non-OK body used to be parsed and silently yield no rows, which looked like "no data".) */
      const d = await (async () => {
        try {
          const res = await fetch('/api/proxy?type=bybit-tickers');
          return res.ok ? await res.json() : null;
        } catch { return null; }
      })();
      if (!d || !Array.isArray(d.result?.list)) {
        /* THE WORD ONLY AFTER THE RETRIES ARE USED (failing-text sweep 2, owner's rule via PM 2026-11-20): until then the cells keep their loading ellipsis (or the last good price); 'failed' is set once the two capped retries (30 s and 60 s) have run. */
        if (scannerRetryRef.current >= 2) setScannerFeed({ universe: 'failed', binanceOnly: 'failed' });
        if (scannerRetryRef.current < 2 && !scannerRetryTimer.current) {
          scannerRetryRef.current += 1;
          scannerRetryTimer.current = setTimeout(() => { scannerRetryTimer.current = null; fetchBybit(); }, 30_000 * scannerRetryRef.current);
        }
        setTimeout(() => { fetchPriceBackup(); }, 6000);
        if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
        await fundingFromBinance();
        return;
      }
      // Build symbol → ticker map for O(1) lookup
      const bySymbol: Record<string, Record<string, string>> = {};
      for (const t of (d.result?.list ?? [])) bySymbol[t.symbol] = t;

      const seedCurated: Record<string, Partial<MarketStore['coins'][CoinId]>> = {};
      for (const coin of Object.keys(BYBIT_SYMS)) {
        const item = bySymbol[BYBIT_SYMS[coin]];
        if (!item) continue;

        // Shared helper rather than an inline startsWith - this same conversion
        // was open-coded here and in the alert cron, and forgotten in the
        // outcome resolver. See bybitPriceFactor in lib/coins.
        const curPrice = parseFloat(item.lastPrice || '0') * bybitPriceFactor(coin);
        // openInterestValue = USD-denominated OI; fall back to base-qty × price if missing
        const rawOIValue = parseFloat(item.openInterestValue || '0');
        /* The fallback is quantity x the contract's OWN quote: the quantity of a 1000-prefixed contract counts 1000-token lots, so it is multiplied by the quote undone from the per-token `curPrice` (price / factor), not by `curPrice` itself (1000x smaller). */
        const curOI = rawOIValue || (parseFloat(item.openInterest || '0') * (curPrice / bybitPriceFactor(coin)));

        /* ── OI Trend vs Price: ONE fixed 60-minute window (#1617, lib/oiTrendWindow.ts) ──
           The OI and the price are compared over the SAME two moments, an hour apart, with the same thresholds as the Arena's "OI % 1h" card. With no
           reading about an hour old yet there is no new answer, and the store keeps what the bootstrap set (also a 60-minute window) instead of flipping to a
           shorter one. */
        const nowT = Date.now();
        /* CONTRACTS, NOT DOLLARS (row 209): the trend reads `openInterest` (contracts; a 1000-prefixed contract counts 1000-token lots in every reading, so
           the factor cancels in the percentage), never `curOI` above, which is dollars = contracts x price and moves with the price alone. A ticker with
           no contracts figure gives no answer (NaN is unreadable), not a dollar one. `curOI` stays the size shown on the page. */
        const curContracts = parseFloat(item.openInterest ?? '');
        const oiRead = liveOiTrend(oiHistRef.current[coin as CoinId] ?? [], { t: nowT, oi: curContracts, price: curPrice }, nowT);
        oiHistRef.current[coin as CoinId] = oiRead.history;
        // When the label was last answered: the 20-minute rule (oiLabelSweep in the polling effect) clears a label whose answer is older than that.
        if (oiRead.answered) oiAnsweredAtRef.current[coin as CoinId] = nowT;
        else if (oiRead.unreadable) delete oiAnsweredAtRef.current[coin as CoinId];

        /* ── Next FR estimate from mark–index spread ── */
        const markBybit  = parseFloat(item.markPrice   || '0');
        const indexBybit = parseFloat(item.indexPrice  || '0');
        const nextFtMs   = parseInt(item.nextFundingTime || '0');
        let nextFrBybit: number | null = null;
        if (markBybit > 0 && indexBybit > 0) {
          const P  = (markBybit - indexBybit) / indexBybit;
          const ir = 0.0001 / 3; // Bybit ~0.01%/day → ~0.000033 per 8h
          /* PER 8 HOURS like the rate beside it: the estimate is per the contract's own interval, so a 4-hour contract's figure is scaled by the same factor as its current rate (lib/fundingInterval.ts). */
          nextFrBybit = (P + Math.max(-0.0005, Math.min(0.0005, ir - P))) * fundingScaleTo8h(item.fundingIntervalHour);
        }

        const patch: Partial<MarketStore['coins'][CoinId]> = {
          // #1613: absent or unparseable is UNKNOWN: the key is left out, so a previous good value stays and a coin with none stays null.
          // `|| '0'` turned a missing rate into "+0.0000% / Neutral" on every surface.
          /* PER 8 HOURS (S10). Bybit's fundingRate is per the contract's OWN funding interval (`fundingIntervalHour`: 1, 4 or 8 hours; measured on the live tickers: 480 contracts at 8 h, 415 at 4 h, 2 at 1 h, e.g. 1000BONKUSDT is 4 h while
             BTC, ETH, HYPE and 1000PEPE are 8 h), but every threshold in the squeeze score, classifyFunding and the sidebar is calibrated for an 8-hour rate. A 4-hour contract's rate is scaled to its 8-hour equivalent; a missing or invalid
             interval is left as it is. */
          ...(Number.isFinite(parseFloat(item.fundingRate ?? ''))
            ? { fundingRate: parseFloat(item.fundingRate as string) * fundingScaleTo8h(item.fundingIntervalHour) }
            : {}),
          oi: curOI,
          perpPrice: curPrice,
          ...(oiRead.answered ? { oiTrend: oiRead.trend, oiTrendAnswered: true } : oiRead.unreadable ? { oiTrend: null, oiTrendAnswered: false } : {}),
          ...(nextFrBybit !== null ? { nextFrEstimate: nextFrBybit } : {}),
          ...(nextFtMs > 0        ? { nextFundingTime: nextFtMs }    : {}),
        };
        // Always set price/change/high/low/vol for Bybit-only coins.
        // For dual-listed coins, Binance WebSocket will overwrite with fresher data.
        if (!(coin in BINANCE_SYMS)) {
          patch.price  = curPrice;
          /* UNKNOWN STAYS UNKNOWN (data-integrity hunt): `|| '0'` wrote a missing change as a flat 0.00%, a missing high or low as 0 and a missing volume as $0, and a figure of 0 is a claim. A key the exchange sent no figure for is left out, as the funding rate already is (#1613). */
          const chgB = parseFloat(item.price24hPcnt ?? '');
          if (Number.isFinite(chgB)) patch.change = chgB * 100;
          /* The 24h high and low are PRICES and take the same 1000x factor as the price above (S1): PEPE and BONK come back from Bybit as 1000PEPEUSDT / 1000BONKUSDT, and these two lines were the one place that missed it - a price
             of 0.0000123 shipped with a high of 0.0125 and a low of 0.0118, and the Arena's Fibonacci levels and the AI context read them. The seed and universe branches below already apply it. */
          const hiB = parseFloat(item.highPrice24h ?? '') * bybitPriceFactor(coin);
          const loB = parseFloat(item.lowPrice24h ?? '') * bybitPriceFactor(coin);
          const volB = parseFloat(item.turnover24h ?? '');
          if (Number.isFinite(hiB) && hiB > 0) patch.high = hiB;
          if (Number.isFinite(loB) && loB > 0) patch.low = loB;
          if (Number.isFinite(volB)) patch.vol24 = volB;
        } else if (Number.isFinite(curPrice) && curPrice > 0) {
          /* A dual-listed coin leaves price to the Binance socket, and that is exactly the coin that went blank (HYPE) when the socket never connected on a
             refused address. Bybit has the quote in this very response, so it is offered as a SEED: used only while the coin has no price. */
          const pct = parseFloat(item.price24hPcnt ?? '');
          const hiS = parseFloat(item.highPrice24h ?? '') * bybitPriceFactor(coin);
          const loS = parseFloat(item.lowPrice24h ?? '') * bybitPriceFactor(coin);
          const volS = parseFloat(item.turnover24h ?? '');
          seedCurated[coin] = {
            price: curPrice,
            ...(Number.isFinite(pct) ? { change: pct * 100 } : {}),
            ...(Number.isFinite(hiS) && hiS > 0 ? { high: hiS } : {}),
            ...(Number.isFinite(loS) && loS > 0 ? { low: loS } : {}),
            ...(Number.isFinite(volS) ? { vol24: volS } : {}),
          };
        }
        updateCoin(coin as CoinId, patch);
      }
      seedPrices(seedCurated);

      /* ── THE REST OF THE UNIVERSE: PRICE AND 24H CHANGE ONLY ──────────────────────────────
       *
       * The response above already contains every instrument Bybit lists, so the other ~413
       * coins cost NO extra request - only the work of reading rows we were throwing away.
       * That is the entire reason this is cheap enough to do and why it walks the RESPONSE
       * rather than a list of ours.
       *
       * WHAT THESE COINS DELIBERATELY DO NOT GET: funding, open interest, OI trend, RSI, the
       * next-funding estimate - everything the squeeze score is built from. Those come from
       * per-coin fan-outs and widening THOSE is the ninefold cost that was just removed.
       *
       * So a surface showing these coins has to say so. A squeeze score of 0 computed from no
       * funding and no OI renders identically to a real neutral, and that is the failure this
       * comment exists to prevent - see the scanner's `hasSignals` branch, which prints an
       * explicit unknown rather than a zero. */
      const extra: Record<string, Partial<MarketStore['coins'][CoinId]>> = {};
      for (const t of (d.result?.list ?? [])) {
        const id = UNIVERSE_SYM_TO_COIN[t.symbol];
        if (!id || id in BYBIT_SYMS) continue;   // the 50 above already have the full patch
        /* THE 1000x DENOMINATION APPLIES OUT HERE TOO, and twelve universe coins need it - ten
           of them outside the rendered 50, where nothing else in the app would have caught it.
           Bybit quotes 1000PEPEUSDT, 10000SATSUSDT and 1000000MOGUSDT, so a raw read is up to
           a MILLION times the per-token price. This is the exact bug that put PEPE and BONK
           alert outcomes at +/-100,000% and dragged the Track Record average to -126%; the
           factor existed then too and one call site did not apply it.
           Price, high and low are prices and take the factor. `change` is a percentage and
           `vol24` is USD turnover - neither is denominated in the token, so neither does. */
        const f = bybitPriceFactor(id);
        const price = parseFloat(t.lastPrice || '0') * f;
        if (!Number.isFinite(price) || price <= 0) continue;
        const pct = parseFloat(t.price24hPcnt ?? '');
        const hiU = parseFloat(t.highPrice24h ?? '') * f;
        const loU = parseFloat(t.lowPrice24h ?? '') * f;
        const volU = parseFloat(t.turnover24h ?? '');
        extra[id] = {
          price,
          perpPrice: price,
          /* Absent or unparseable is UNKNOWN, not zero - the key is left out so the coin stays
             null rather than reading as "flat". Same rule as fundingRate above (#1613). */
          ...(Number.isFinite(pct) ? { change: pct * 100 } : {}),
          ...(Number.isFinite(hiU) && hiU > 0 ? { high: hiU } : {}),
          ...(Number.isFinite(loU) && loU > 0 ? { low: loU } : {}),
          ...(Number.isFinite(volU) ? { vol24: volU } : {}),
        };
      }
      updateCoins(extra);
      setScannerFeed({ universe: 'ok' });

      /* ── UNIVERSE ROWS BYBIT DOES NOT LIST (Binance-only TradFi) ────────────────────────────
       *
       * The Bybit bulk response above prices every other universe coin, so these 18 (pre-IPO
       * references, a few commodities, the Hong Kong shares) would sit at "-" with no source. One
       * small request names exactly them. Same rule as above: price and 24h change only, no funding
       * or open interest, and a failed or empty answer leaves the previous values rather than
       * blanking them. `priceChangePercent` is already a percent (Bybit's is a fraction). */
      const bnOnly = Object.keys(UNIVERSE_BINANCE_ONLY);
      let bnAnswered = bnOnly.length === 0;
      if (bnOnly.length > 0) {
        if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
        try {
          const r = await fetch('/api/proxy?type=binance-futures-24hr&symbols=' + encodeURIComponent(JSON.stringify(bnOnly)));
          const arr: unknown = r.ok ? await r.json() : null;
          if (Array.isArray(arr)) {
            const bn: Record<string, Partial<MarketStore['coins'][CoinId]>> = {};
            for (const t of arr as Array<Record<string, string>>) {
              const id = UNIVERSE_BINANCE_ONLY[t.symbol];
              if (!id) continue;
              const f = binancePriceFactor(id);
              const price = parseFloat(t.lastPrice ?? '') * f;
              if (!Number.isFinite(price) || price <= 0) continue;
              const pct = parseFloat(t.priceChangePercent ?? '');
              const hiN = parseFloat(t.highPrice ?? '') * f;
              const loN = parseFloat(t.lowPrice ?? '') * f;
              const volN = parseFloat(t.quoteVolume ?? '');
              bn[id] = {
                price,
                perpPrice: price,
                ...(Number.isFinite(pct) ? { change: pct } : {}),
                ...(Number.isFinite(hiN) && hiN > 0 ? { high: hiN } : {}),
                ...(Number.isFinite(loN) && loN > 0 ? { low: loN } : {}),
                ...(Number.isFinite(volN) ? { vol24: volN } : {}),
              };
            }
            updateCoins(bn);
            bnAnswered = true;
            /* A STALE ANSWER IS SAID TO BE STALE (#2783): the route serves its last good body, up to 60 minutes old, when Binance refuses. The flag and the age are on the headers; a stale answer with no readable age is taken as the bound (60 minutes), never as live. */
            const staleAt = staleAtFromHeaders(r.headers.get('x-data-stale'), r.headers.get('x-data-age-ms'), Date.now());
            setStore(s => (s.binanceOnlyStaleAt === staleAt ? s : { ...s, binanceOnlyStaleAt: staleAt }));
          }
        } catch { /* a missed cycle keeps the last values; the next poll retries */ }
      }
      if (bnAnswered) setScannerFeed({ binanceOnly: 'ok' });
      else if (scannerRetryRef.current >= 2) setScannerFeed({ binanceOnly: 'failed' });   // the word only after the retries are used (see above)
      if (bnAnswered) scannerRetryRef.current = 0;
      else if (scannerRetryRef.current < 2 && !scannerRetryTimer.current) {
        scannerRetryRef.current += 1;
        scannerRetryTimer.current = setTimeout(() => { scannerRetryTimer.current = null; fetchBybit(); }, 30_000 * scannerRetryRef.current);
      }
      setTimeout(() => { fetchPriceBackup(); }, 6000);
    } catch { /* */ }
  }, [updateCoin, updateCoins, fundingFromBinance, seedPrices, setScannerFeed, fetchPriceBackup]);

  /* ── Bybit + Binance LSR ── */
  const fetchLSR = useCallback(async () => {
    await Promise.allSettled([
      /* Bybit account ratio (1h) - ONE request for all coins (#200).
         This was a loop of ~50 per-symbol fetches, 393 requests per visitor and
         the largest single line left after batch 1. Bybit has no batch
         parameter, so the fan-out moved server-side where one cache entry serves
         every visitor - see lib/bybitFanout.ts. */
      (async () => {
        try {
          const res = await fetch('/api/market/account-ratio?period=1h');
          if (!res.ok) return;
          const { data } = await res.json() as {
            data: Record<string, { longRatio: number; shortRatio: number }>;
          };
          for (const [coin, sym] of Object.entries(BYBIT_SYMS)) {
            const item = data?.[sym];
            if (!item) continue;          // absent means not fetched, not zero
            updateCoin(coin as CoinId, { longRatio: item.longRatio, shortRatio: item.shortRatio });
          }
        } catch { /* */ }
      })(),
      // The Binance half of this - two ratio requests per coin, 91 requests
      // in total - moved to app/api/market/snapshot. Bybit stays here: it is
      // one request per coin against a different provider with its own limit,
      // and it is the only source for the Bybit-only coins.
    ]);
  }, [updateCoin]);

  /* ── 24h ticker, 15m kline metrics and long/short ratios, in one call ──
     Replaces fetchKlines (one kline request per coin), fetchVolume (a
     45-symbol ticker/24hr batch plus a fetchKlines per coin) and the Binance
     half of fetchLSR (two ratio requests per coin).

     Measured on a real /dashboard load, those were 138 of the 193 Binance
     requests the browser made, and 341 of the 554 request-weight. Every one
     returned data identical for every visitor. Now one request.

     app/api/market/snapshot fans out once per cache window on the server and
     serves everyone from the result, so the upstream cost is fixed rather
     than per-visitor. See that route for why that mattered: Binance limits by
     IP, and a limited IP gets 418 on everything including the chart.

     Polled at fetchVolume's old 3-minute cadence. The ratios are cached
     server-side at their own 5-minute TTL, so this does not re-fetch them
     more often than before.

     Failure is silent and non-destructive: updateCoin runs only for coins the
     response actually carried, so a partial or missing response leaves the
     previous values on screen rather than blanking them. */
  const fetchSnapshot = useCallback(async () => {
    /* ok is sticky and failed never overwrites it - see MarketStore.snapshotStatus. Returns the same
       object when nothing changes, so a steady poll does not re-render every consumer. */
    const mark = (st: 'ok' | 'failed') =>
      setStore(s => (s.snapshotStatus === st || (st === 'failed' && s.snapshotStatus === 'ok')) ? s : { ...s, snapshotStatus: st });
    try {
      const res = await fetch('/api/market/snapshot');
      if (!res.ok) { mark('failed'); return; }
      const body = await res.json() as {
        ticker?: Record<string, { price: number; change: number; high?: number; low?: number; vol24: number }>;
        klines?: Record<string, Record<string, unknown>>;
        lsr?: Record<string, Record<string, number>>;
        stale?: boolean;
      };
      /* vol24 always; price only as a FIRST paint for a coin the live socket carries.

         The socket owns price, change, high and low - they arrive live and are
         correct to the second. Applying the cached ticker on every poll would
         overwrite a live price with one up to three minutes old, which on
         screen is a visible tick backwards.

         But before the socket connects there is no price at all, which is what
         restPoll() was doing on mount: one ticker/24hr call for 45 symbols,
         request weight 80, purely to fill the gap for a second or two. Seeding
         from data already in this response removes that call entirely. The
         null check is what keeps it a seed rather than a stomp - once a coin
         has any price, the socket owns it and this never touches it again.
         restPoll still exists for the socket-down fallback path.

         A COIN THE SOCKET DOES NOT CARRY is the exception (#1185 AUD-10): the socket streams Binance SPOT, so a coin with no spot
         symbol never ticks and its price moved only with the 8-minute fetchBybit (SPX not at all). Those take every fresh snapshot.
         A `stale` answer (the last good one, up to 10 minutes old) never replaces a price. */
      for (const [coin, v] of Object.entries(body.ticker ?? {})) {
        if (!v) continue;
        const id = coin as CoinId;
        const patch: Partial<CoinData> = {};
        if (v.vol24 != null) patch.vol24 = v.vol24;
        const noLiveFeed = !(id in BINANCE_SPOT_SYMS) && !body.stale;
        if ((noLiveFeed || storeRef.current.coins[id]?.price == null) && v.price) {
          patch.price = v.price; patch.change = v.change;
          if (v.high != null && v.low != null) { patch.high = v.high; patch.low = v.low; }
        }
        if (Object.keys(patch).length) updateCoin(id, patch);
      }
      for (const [coin, m] of Object.entries(body.klines ?? {})) {
        if (m && Object.keys(m).length) updateCoin(coin as CoinId, (m.takerBuyRatio != null ? { ...m, takerBasis: 'candles' } : m) as Partial<CoinData>);
      }
      for (const [coin, r] of Object.entries(body.lsr ?? {})) {
        if (r && Object.keys(r).length) updateCoin(coin as CoinId, r as Partial<CoinData>);
      }
      mark('ok');
    } catch { mark('failed'); }
  }, [updateCoin]);

  /* ── Bybit klines for Bybit-only coins (HYPE, PEPE, BONK, XAU, SPX, …) ── */
  // Bybit kline format (newest-first): [startTime, open, high, low, close, volume, turnover]
  const fetchBybitKlines = useCallback(async () => {
    const bybitOnly = (Object.keys(BYBIT_SYMS) as CoinId[]).filter(c => !BINANCE_SYMS[c]);
    /* ONE LATER TRY PER COIN WHEN ALL THREE FAILED (row 208). Bybit refuses this server for some seconds just after :00, :15, :30 and :45, right when a
       15-minute read's kept answer has lost its candle, so the route still answers 502 there; on a first load the coins only Bybit has then showed no
       candles, RSI or VWAP until the next poll, 3 minutes later. One more try 40 to 60 s later (random, so every visitor does not come back at once),
       at most once per coin per poll (a later try that fails does not schedule another), dropped when the provider is switched off, cleared on unmount. */
    const scheduleLateTry = (coin: CoinId) => {
      const timers = klineLateTryRef.current;
      if (timers.has(coin)) return;
      timers.set(coin, setTimeout(() => {
        timers.delete(coin);
        if (!enabledRef.current) return;
        void readCoin(coin, true);
      }, 40_000 + Math.floor(Math.random() * 20_000)));
    };
    const readCoin = async (coin: CoinId, lateTry: boolean): Promise<void> => {
      const sym = BYBIT_SYMS[coin];
      try {
        // #1080: retry + r.ok shared with every other Bybit-klines caller
        // (lib/bybitKlines.ts). This had neither before - a refused request's
        // error body parsed as `d?.result?.list ?? []`, indistinguishable
        // from "not enough candles yet", the #1079 shape. Bounded by the 3min
        // poll below either way (a missed cycle just waits for the next one),
        // but the fix makes that recovery reliable rather than lucky.
        // #1626 C: 121 candles - the RSI reads the 120 CLOSED ones (Wilder needs the history to settle); everything else keeps reading the
        // newest 100 exactly as before (VWAP, volume profile, MA20, volume ratio).
        const d = await fetchBybitKlinesRetry(sym, '15', 121, { attemptTimeoutMs: 15_000 });
        if (d === null) { if (!lateTry) scheduleLateTry(coin); return; }
        // Bybit returns newest-first - reverse to oldest-first
        const allKlines: string[][] = [...(d.result?.list ?? [])].reverse();
        const klines: string[][] = allKlines.slice(-100);
        if (klines.length < 15) return;

        // 1000x denomination coins need price scaling to match coin.price set by fetchBybit
        const pf = sym.startsWith('1000') ? 0.001 : 1;

        const closes = klines.map(k => parseFloat(k[4]) * pf);
        const highs  = klines.map(k => parseFloat(k[2]) * pf);
        const lows   = klines.map(k => parseFloat(k[3]) * pf);
        const vols   = klines.map(k => parseFloat(k[6])); // turnover = quote vol (USD)

        // CLOSED candles only: the newest row is still forming.
        const rsi14     = computeRSI14(allKlines.slice(0, -1).map(k => parseFloat(k[4]) * pf));
        const ma20Slice = closes.slice(-20);
        const ma20      = ma20Slice.reduce((a, b) => a + b, 0) / ma20Slice.length;

        // Volume ratio (current candle vs rolling avg)
        const current = vols[vols.length - 2];
        const avg     = vols.slice(0, -1).reduce((a, b) => a + b, 0) / (vols.length - 1);
        const volRatio = avg > 0 ? current / avg : 1;

        // VWAP (base volume k[5])
        let sumTPV = 0, sumVol = 0;
        klines.forEach((k, i) => {
          const tp      = (highs[i] + lows[i] + closes[i]) / 3;
          const baseVol = parseFloat(k[5]);
          sumTPV += tp * baseVol;
          sumVol += baseVol;
        });
        const vwap = sumVol > 0 ? sumTPV / sumVol : null;

        // Volume Profile / POC / VAH / VAL
        const allPrices = [...highs, ...lows];
        const minP = Math.min(...allPrices);
        const maxP = Math.max(...allPrices);
        const range = maxP - minP;
        const BUCKETS = 60;
        const bSize = range / BUCKETS;
        const buckets = new Array<number>(BUCKETS).fill(0);
        klines.forEach((k, i) => {
          const h = highs[i], l = lows[i], v = vols[i];
          const lo = Math.max(0, Math.floor((l - minP) / bSize));
          const hi = Math.min(BUCKETS - 1, Math.floor((h - minP) / bSize));
          const span = Math.max(1, hi - lo + 1);
          for (let b = lo; b <= hi; b++) buckets[b] += v / span;
        });
        let maxVb = 0, pocBucket = 0;
        buckets.forEach((v, i) => { if (v > maxVb) { maxVb = v; pocBucket = i; } });
        const poc = minP + (pocBucket + 0.5) * bSize;
        const totalVol = buckets.reduce((a, b) => a + b, 0);
        let lo = pocBucket, hi = pocBucket, captured = buckets[pocBucket];
        while (captured < totalVol * 0.70 && (lo > 0 || hi < BUCKETS - 1)) {
          const addLo = lo > 0 ? buckets[lo - 1] : 0;
          const addHi = hi < BUCKETS - 1 ? buckets[hi + 1] : 0;
          if (addLo >= addHi && lo > 0) { lo--; captured += buckets[lo]; }
          else if (hi < BUCKETS - 1)    { hi++; captured += buckets[hi]; }
          else                           { lo--; captured += buckets[lo]; }
        }
        const val = minP + lo * bSize;
        const vah = minP + (hi + 1) * bSize;

        // Chart pattern detection (Bybit klines: [time, open, high, low, close, ...])
        // Closed bars only (S7): the newest kline is still forming, exactly as RSI and the volume ratio above treat it.
        const patternCandles = klines.slice(-26, -1).map((k: string[]) => ({
          o: parseFloat(k[1]) * pf, h: parseFloat(k[2]) * pf,
          l: parseFloat(k[3]) * pf, c: parseFloat(k[4]) * pf,
        }));
        const dead = notEnoughMovement(klines.slice(0, -1).map((k: string[]) => ({ close: parseFloat(k[4]), volume: parseFloat(k[5]) })));
        const patterns = dead ? [] : detectPatterns(patternCandles);
        updateCoin(coin, { rsi14, ma20, volRatio, vwap, poc, vah, val, chartPattern: patterns.length > 0 ? patterns.join('; ') : null });

        // Taker buy ratio from recent trades (Bybit klines don't split maker/taker)
        if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
        try {
          const tradeRes = await fetch(
            `/api/proxy?type=recent-trade&symbol=${sym}&limit=500`
          );
          const tradeData = await tradeRes.json();
          const trades: Array<{ side: string; size: string }> = tradeData?.result?.list ?? [];
          let buyVol = 0, totalVol = 0;
          trades.forEach(t => {
            const qty = parseFloat(t.size || '0');
            totalVol += qty;
            if (t.side === 'Buy') buyVol += qty;
          });
          if (totalVol > 0) updateCoin(coin, { takerBuyRatio: buyVol / totalVol, takerBasis: 'trades' });   // a sample of the last 500 trades, not the 2 h candle window (S11)
        } catch { /* */ }

      } catch { /* */ }
    };
    await Promise.allSettled(bybitOnly.map((coin) => readCoin(coin, false)));
  }, [updateCoin]);

  /* ── RSI for every coin and timeframe, in one server call ──
     Replaces five separate pollers - fetch5mRSI, fetchMultiTFRSI,
     fetchBybitMultiTFRSI, fetchDailyRSI and fetchWeeklyMonthlyRSI - each of
     which looped the whole coin list and fired one kline request per coin per
     timeframe. That was 276 requests from the visitor's own IP on every page
     load, all returning data identical for every visitor: a weekly RSI does
     not differ per user.

     app/api/market/rsi does that fan-out once per cache window on the server
     and serves everyone from the one result, so this is a single request. See
     that route for why the burst mattered - it is the suspected cause of the
     intermittent blank chart, since tripping Binance's per-IP limit makes
     unrelated kline calls start returning 429.

     Polled at the old 5m cadence. The slower timeframes are cached server-side
     at their own 15-minute TTL, so calling this every 3 minutes does not
     re-fetch weekly and monthly candles - it just serves them warm.

     Failure is silent and non-destructive by design: updateCoin runs only for
     coins the response actually carried, so a partial or missing response
     leaves the previous RSI values on screen instead of blanking the badges.
     That matches how the per-coin version behaved when one symbol was rate
     limited. */
  const fetchRSI = useCallback(async () => {
    try {
      /* #1263: the route sends 5m RSI only to a Pro caller, so it needs to
         know who is asking. Signed out, it sends every timeframe except 5m. */
      const token = await getAuthToken();
      if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
      let res = await fetch('/api/market/rsi', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      /* 401 = the token expired while the tab was idle (owner sweep 2026-11-18). Refresh the session once and ask again, so a Pro
         user keeps the 5m RSI instead of silently getting the free view until a reload. */
      if (res.status === 401 && token) {
        try { await getSupabase()?.auth.refreshSession(); } catch { /* fall through with whatever session there is */ }
        const fresh = await getAuthToken();
        if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
        res = await fetch('/api/market/rsi', { headers: fresh ? { Authorization: `Bearer ${fresh}` } : undefined });
        /* The refresh did not help (still the expired token, or none): ask once more WITHOUT a token, so the reader keeps at least the
           free timeframes instead of no RSI at all (QA review of #2555). */
        if (!enabledRef.current) return;   // P5a
        if (res.status === 401) res = await fetch('/api/market/rsi');
      }
      if (!res.ok) return;
      const body = await res.json() as {
        rsi?: Record<string, Partial<Record<
          'rsi5m' | 'rsi1h' | 'rsi4h' | 'rsiDaily' | 'rsiWeekly' | 'rsiMonthly', number
        >>>;
      };
      for (const [coin, fields] of Object.entries(body.rsi ?? {})) {
        if (fields && Object.keys(fields).length > 0) {
          updateCoin(coin as CoinId, fields);
        }
      }
    } catch { /* */ }
  }, [updateCoin]);

  /* ── CVD + Divergence + Whale detection (all Binance coins + HYPE via Bybit) ── */
  const fetchCVD = useCallback(async () => {
    // All Binance-listed coins
    const binanceCoins = (Object.keys(BINANCE_SYMS) as CoinId[]).filter(c => c !== 'hype');
    await Promise.allSettled([
      /* ── Binance aggTrades - ONE request for all coins (#200 batch 3) ──
         This was a sweep of ~45 per-symbol fetches, 360 requests per visitor.
         The map is fetched once here; each coin then reads its own entry, so the
         per-coin CVD and whale logic below is unchanged. */
      (async () => {
        /* The SERVER sums each coin's 200 trades (buy volume, sell volume, newest id, the whale-size trades) and sends only those: about 1 MB of raw trades became a few tens of KB (#1651). */
        let aggAll: Record<string, AggSummary> = {};
        let viaBybit = new Set<string>();
        try {
          const r = await fetch('/api/market/agg-trades?limit=200&shape=summary');
          if (r.ok) { const j = await r.json() as { data?: Record<string, AggSummary>; viaFallback?: unknown }; aggAll = j.data ?? {}; viaBybit = new Set(Array.isArray(j.viaFallback) ? j.viaFallback.filter((x): x is string => typeof x === 'string') : []); }
        } catch { /* every coin below then sees no trades and returns early */ }

        await Promise.allSettled(binanceCoins.map(async (coin) => {
        const sym = BINANCE_SYMS[coin];
        try {
          const sum = aggAll[sym];
          if (!sum || !Array.isArray(sum.whales) || !Number.isFinite(sum.buyVol) || !Number.isFinite(sum.sellVol)) return;

          const buyVol = sum.buyVol, sellVol = sum.sellVol;
          const lastSeenId = lastAggIdRef.current[coin] ?? 0;
          let newLastId = lastSeenId;

          // Whale detection - only emit for truly new trades (the server sends every whale-size trade in the window; this tab's own last-seen id decides which are new)
          for (const w of sum.whales) {
            if (w.a > lastSeenId) {
              const usd = w.p * w.q;
              window.dispatchEvent(new CustomEvent('whale-trade', {
                detail: { id: w.a, symbol: coin.toUpperCase(), side: w.m ? 'SELL' : 'BUY', usdValue: usd, price: w.p, qty: w.q, ts: Math.floor(Date.now() / 1000) },
              }));
            }
          }
          if (sum.maxId != null && sum.maxId > newLastId) newLastId = sum.maxId;

          lastAggIdRef.current[coin] = newLastId;
          const cvdValue = buyVol - sellVol;
          /* O5: A SOURCE CHANGE STARTS THE COMPARISON AGAIN. Binance spot trades and the Bybit perpetual's are different markets with different volumes, so a divergence read across the switch compared the two venues, not a change in flow: that coin's stored snapshots are dropped. */
          const source = viaBybit.has(sym) ? 'bybit' : 'binance';
          if (cvdSourceRef.current[coin] && cvdSourceRef.current[coin] !== source) cvdSnapsRef.current[coin] = [];
          cvdSourceRef.current[coin] = source;

          // CVD divergence: compare first vs last of 5-snapshot window
          let _newDiv: 'bullish' | 'bearish' | null = null;
          setStore(prev => {
            const currentPrice = prev.coins[coin]?.price ?? 0;
            const snaps = [...(cvdSnapsRef.current[coin] ?? []), { price: currentPrice, cvd: cvdValue }].slice(-5);
            cvdSnapsRef.current[coin] = snaps;

            let cvdDivergence: 'bullish' | 'bearish' | null = null;
            if (snaps.length >= 4 && snaps[0].price > 0) {
              const first = snaps[0], last = snaps[snaps.length - 1];
              const pricePct = (last.price - first.price) / first.price;
              const cvdDelta = last.cvd - first.cvd;
              // Direction matters more than magnitude for alts - use price % as primary gate
              if (pricePct > 0.003 && cvdDelta < 0) cvdDivergence = 'bearish';
              if (pricePct < -0.003 && cvdDelta > 0) cvdDivergence = 'bullish';
            }
            _newDiv = cvdDivergence;

            return {
              ...prev,
              coins: {
                ...prev.coins,
                [coin]: { ...prev.coins[coin], cvd: cvdValue, cvdDivergence } as CoinData,
              },
            };
          });
          cvdDivStateRef.current[coin] = _newDiv;
        } catch { /* */ }
        }));
      })(),
      // ── HYPE via Bybit recent-trade (Bybit-only coin) ──
      (async () => {
        try {
          const res = await fetch(
            '/api/proxy?type=recent-trade&symbol=HYPEUSDT&limit=200',
            { cache: 'no-store' }
          );
          // #1107: neither of these was checked before. A refused/failed
          // request (or a malformed result.list) fell through to `?? []`,
          // which computed buyVol=sellVol=0 same as a real quiet market -
          // that fabricated zero then overwrote the real CVD, entered the
          // 5-snapshot divergence window as if it were a genuine
          // observation, and could fire a real Telegram alert off data
          // that was never real. Mirrors the Binance branch's own
          // `!Array.isArray(trades)` guard above.
          if (!res.ok) return;
          const data = await res.json();
          // Bybit linear recent-trade fields: price, size, side (NOT p/v/S - those are spot fields)
          const trades: Array<{ side: string; size: string; price: string }> = data.result?.list;
          if (!Array.isArray(trades)) return;
          let buyVol = 0, sellVol = 0;
          trades.forEach(t => {
            const qty = parseFloat(t.size);
            const usd = parseFloat(t.price) * qty;
            if (!isFinite(qty) || !isFinite(usd)) return;
            if (t.side === 'Buy') buyVol += qty; else sellVol += qty;
            // Whale detection for HYPE
            if (usd >= WHALE_USD_THRESHOLD) {
              window.dispatchEvent(new CustomEvent('whale-trade', {
                detail: { id: Date.now(), symbol: 'HYPE', side: t.side === 'Buy' ? 'BUY' : 'SELL', usdValue: usd, price: parseFloat(t.price), qty, ts: Math.floor(Date.now() / 1000) },
              }));
            }
          });
          const cvdValue = buyVol - sellVol;
          let _hypeDiv: 'bullish' | 'bearish' | null = null;
          setStore(prev => {
            const currentPrice = prev.coins.hype?.price ?? 0;
            const snaps = [...(cvdSnapsRef.current.hype ?? []), { price: currentPrice, cvd: cvdValue }].slice(-5);
            cvdSnapsRef.current.hype = snaps;
            let cvdDivergence: 'bullish' | 'bearish' | null = null;
            if (snaps.length >= 4 && snaps[0].price > 0) {
              const first = snaps[0], last = snaps[snaps.length - 1];
              const pricePct = (last.price - first.price) / first.price;
              const cvdDelta = last.cvd - first.cvd;
              if (pricePct > 0.003 && cvdDelta < 0) cvdDivergence = 'bearish';
              if (pricePct < -0.003 && cvdDelta > 0) cvdDivergence = 'bullish';
            }
            _hypeDiv = cvdDivergence;
            return { ...prev, coins: { ...prev.coins, hype: { ...prev.coins.hype, cvd: cvdValue, cvdDivergence } as CoinData } };
          });
          cvdDivStateRef.current.hype = _hypeDiv;
        } catch { /* */ }
      })(),
    ]);
  }, []);  // no deps - uses refs + setStore callback

  /* ── Order Book walls (BTC + ETH only) ── */
  const fetchOrderBook = useCallback(async () => {
    await Promise.allSettled(
      (['btc', 'eth'] as CoinId[]).map(async (coin) => {
        const sym = BINANCE_SYMS[coin];
        try {
          const res = await fetch(
            `/api/proxy?type=depth&symbol=${sym}&limit=50`
          );
          const data = await res.json();
          if (!data.bids || !data.asks) return;

          const parseSide = (arr: string[][]): { price: number; size: number }[] =>
            arr
              .map(([p, s]) => ({ price: parseFloat(p), size: parseFloat(s) }))
              .sort((a, b) => b.size - a.size)
              .slice(0, 3);

          updateCoin(coin, {
            orderBidWalls: parseSide(data.bids),
            orderAskWalls: parseSide(data.asks),
          });
        } catch { /* */ }
      })
    );
  }, [updateCoin]);

  /* ── Deribit options: Put/Call ratio + Max Pain + GEX ── */
  const fetchDeribitOptions = useCallback(async () => {
    try {
      const res = await fetch(
        '/api/proxy?type=deribit-book&currency=BTC&kind=option'
      );
      const data = await res.json();
      const summaries: Array<{
        instrument_name: string;
        open_interest: number;
        mark_iv: number;           // implied volatility %
        underlying_price: number;  // BTC spot at time of snapshot
      }> = data?.result ?? [];
      if (!summaries.length) return;

      const now = Date.now();

      /* ── Black-Scholes helpers ── */
      const normalPDF = (x: number): number =>
        Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

      // Gamma = N'(d1) / (S × σ × √T)
      /* Row 224: an option with under a day left is counted with T held at one day (it used to return 0 and drop out, though those
         options carry the most gamma near the money). The floor still keeps 0/0 out of the maths; an expired one is skipped by the caller. */
      const bsGamma = (S: number, K: number, T: number, sigma: number): number => {
        if (!(T > 0) || sigma <= 0 || S <= 0 || K <= 0) return 0;
        T = Math.max(T, 1 / 365);
        const sqrtT = Math.sqrt(T);
        const d1 = (Math.log(S / K) + 0.5 * sigma * sigma * T) / (sigma * sqrtT);
        const g = normalPDF(d1) / (S * sigma * sqrtT);
        return isFinite(g) ? g : 0;   // guard against any residual Inf/NaN
      };

      const MON: Record<string, number> = {
        JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11,
      };

      // Deribit format: BTC-27JUN25-100000-C, and a one-digit day for the first nine days of a month: BTC-4SEP26-100000-C
      /* Read with a pattern, not fixed positions: slice(0, 2) took "4S" from "4SEP26", the month came back undefined and the option was
         skipped. The time is built in UTC (Deribit expires at 08:00 UTC); the local-time Date it used before moved every expiry by the
         visitor's own offset. NaN when the code cannot be read, and the option is then left out. */
      const expiryMs = (expStr: string): number => {
        const m = /^(\d{1,2})([A-Z]{3})(\d{2})$/.exec(expStr);
        if (!m || MON[m[2]] === undefined) return NaN;
        return Date.UTC(2000 + Number(m[3]), MON[m[2]], Number(m[1]), 8, 0, 0, 0); // 08:00 UTC expiry
      };

      let totalCallOI = 0, totalPutOI = 0;
      /* Row 223: max pain is a price AT ONE EXPIRY. Pooling every expiry's open interest gave a strike no single settlement would use.
         Per readable, unexpired expiry: its calls, its puts and its open interest. */
      const byExpiry = new Map<number, { calls: Record<number, number>; puts: Record<number, number>; oi: number }>();

      // GEX accumulators keyed by strike
      const gexByStrike: Record<number, number> = {};
      let spotForGex = 0;

      summaries.forEach(({ instrument_name, open_interest, mark_iv, underlying_price }) => {
        const parts = instrument_name.split('-');
        if (parts.length < 4) return;
        const strike = parseFloat(parts[2]);
        const type   = parts[3]; // 'C' or 'P'
        if (isNaN(strike)) return;
        const oi = open_interest || 0;

        /* ── P/C ratio OI tracking ── */
        if (type === 'C') totalCallOI += oi;
        if (type === 'P') totalPutOI  += oi;
        const exp = expiryMs(parts[1]);
        if (Number.isFinite(exp) && exp > now && oi > 0 && (type === 'C' || type === 'P')) {
          const e = byExpiry.get(exp) ?? { calls: {}, puts: {}, oi: 0 };
          const side = type === 'C' ? e.calls : e.puts;
          side[strike] = (side[strike] ?? 0) + oi; e.oi += oi;
          byExpiry.set(exp, e);
        }

        /* ── GEX calculation ── */
        if (oi <= 0) return;
        const iv = mark_iv;
        const S  = underlying_price;
        if (!iv || iv <= 0 || iv > 500 || !S || S <= 0) return;
        if (!spotForGex) spotForGex = S;

        const T     = Math.max(0, (expiryMs(parts[1]) - now) / (365.25 * 24 * 3600 * 1000));
        if (!Number.isFinite(T) || T <= 0) return; // expired, or an expiry code that could not be read
        const sigma = iv / 100;
        const gamma = bsGamma(S, strike, T, sigma);
        if (!gamma || !isFinite(gamma)) return; // skip NaN / Inf / 0 gamma

        // Calls add positive GEX (dealers long gamma above); puts subtract (dealers short gamma below)
        /* PER 1% MOVE, the usual convention: gamma x OI x S^2 x 0.01 is the dollars of delta dealers must trade when the price moves 1%.
           Without the 0.01 every figure was 100 times the size it is usually quoted at. */
        const sign = type === 'C' ? 1 : -1;
        const gexContrib = sign * gamma * oi * S * S * 0.01;
        if (!isFinite(gexContrib)) return; // guard against overflow
        gexByStrike[strike] = (gexByStrike[strike] ?? 0) + gexContrib;
      });

      /* ── P/C Ratio ── */
      const pcRatio = totalCallOI > 0 ? totalPutOI / totalCallOI : null;

      /* ── Max Pain (row 223, PM 2026-12-26): the NEAREST expiry holding at least 10% of the open interest, else the largest one. No
         readable expiry, no number: an option whose expiry code cannot be read is never guessed into one. ── */
      const expiries = [...byExpiry.entries()].sort((a, b) => a[0] - b[0]);
      const expiryOiTotal = expiries.reduce((a, [, e]) => a + e.oi, 0);
      const chosen = expiryOiTotal > 0
        ? (expiries.find(([, e]) => e.oi >= expiryOiTotal * 0.10) ?? expiries.reduce((best, cur) => (cur[1].oi > best[1].oi ? cur : best)))
        : null;
      let minPain = Infinity, maxPain: number | null = null;
      if (chosen) {
        const { calls, puts } = chosen[1];
        const strikes = Array.from(new Set([...Object.keys(calls), ...Object.keys(puts)].map(Number))).sort((a, b) => a - b);
        strikes.forEach(testPrice => {
          let pain = 0;
          strikes.forEach(k => {
            pain += (calls[k] ?? 0) * Math.max(0, testPrice - k);
            pain += (puts[k] ?? 0) * Math.max(0, k - testPrice);
          });
          if (pain < minPain) { minPain = pain; maxPain = testPrice; }
        });
      }
      const maxPainExpiry = maxPain != null && chosen ? chosen[0] : null;

      /* ── GEX summary ── */
      const hasGexData = Object.keys(gexByStrike).length > 0;
      // Use ?? 0 inside reduce so a stray NaN entry doesn't sink everything;
      // store null only when we genuinely have no options data.
      const rawNetGex = hasGexData
        ? Object.values(gexByStrike).reduce((a, b) => a + (isFinite(b) ? b : 0), 0)
        : null;
      const btcNetGex: number | null = hasGexData
        ? (isFinite(rawNetGex as number) ? (rawNetGex as number) : 0)
        : null;

      // Zero-gamma flip level: cumulative GEX from lowest strike crosses zero
      const sortedByStrike = Object.keys(gexByStrike)
        .map(Number).sort((a, b) => a - b);
      let cumGex = 0, btcGexFlip: number | null = null;
      for (let i = 0; i < sortedByStrike.length; i++) {
        const prev = cumGex;
        const v = gexByStrike[sortedByStrike[i]];
        if (!isFinite(v)) continue;
        cumGex += v;
        if (i > 0 && prev !== 0 && Math.sign(prev) !== Math.sign(cumGex)) {
          const sA = sortedByStrike[i - 1], sB = sortedByStrike[i];
          btcGexFlip = Math.round(sA + (sB - sA) * Math.abs(prev) / (Math.abs(prev) + Math.abs(cumGex)));
          break;
        }
      }

      // The 8 strikes that MATTER - i.e. the biggest gamma walls (largest |GEX|),
      // not the 8 highest strikes. Bug fix: this used to sort by strike descending
      // and slice(8), which just grabbed the top of the ±35% band (e.g. $82-89K
      // when spot is $66K) and hid the real near-spot magnets. Sort by |GEX| to
      // pick the actual pins - they naturally cluster near the money - then order
      // by strike for a readable high→low ladder.
      const btcGexLevels: GexLevel[] = Object.entries(gexByStrike)
        .map(([k, v]) => ({ strike: Number(k), gex: v }))
        .filter(e => isFinite(e.gex) && (spotForGex > 0
          ? Math.abs(e.strike - spotForGex) / spotForGex <= 0.35
          : true))
        .sort((a, b) => Math.abs(b.gex) - Math.abs(a.gex))
        .slice(0, 8)
        .sort((a, b) => b.strike - a.strike);

      setStore(s => ({
        ...s,
        btcPcRatio: pcRatio,
        btcMaxPain: maxPain,
        btcMaxPainExpiry: maxPainExpiry,
        btcNetGex,                         // proper null only when no data
        btcGexFlip: btcGexFlip ?? null,
        btcGexLevels,
      }));
    } catch { /* fail silently */ }
  }, []);

  /* ── Stablecoin supply (DefiLlama) ── */
  const fetchStablecoinFlows = useCallback(async () => {
    try {
      const res = await fetch(
        '/api/proxy?type=llama-stables&includePrices=true',
        { cache: 'no-cache' }
      );
      /* A FAILED READ KEEPS THE LAST SUPPLY (PM route audit, 2026-11-20): a 502 body has no peggedAssets, so the "both coins must answer" check below read it as an unknown supply and wrote null over the last good figures. */
      if (!res.ok) return;
      const data = await res.json();
      type Pegged = { peggedUSD?: number };
      const coins: Array<{ symbol: string; circulating: Pegged; circulatingPrevWeek?: Pegged; circulatingPrevMonth?: Pegged }> =
        data?.peggedAssets ?? [];

      /* #1631 C: the 7- and 30-day change come from DefiLlama's own earlier readings. The prompt used to compare with the previous POLL
         (minutes earlier), so "minting / burning" was noise, and on a first load there was no direction at all - and the model called
         a shrinking supply "dry powder" ($257.6B a month ago, $254.9B now). A change is only given when both coins carry the old value. */
      let total = 0, week = 0, month = 0, weekOk = true, monthOk = true;
      const answered = new Set<string>();
      coins.forEach(({ symbol, circulating, circulatingPrevWeek, circulatingPrevMonth }) => {
        if (symbol === 'USDT' || symbol === 'USDC') {
          if (typeof circulating?.peggedUSD === 'number' && circulating.peggedUSD > 0) { total += circulating.peggedUSD; answered.add(symbol); }
          if (typeof circulatingPrevWeek?.peggedUSD === 'number') week += circulatingPrevWeek.peggedUSD; else weekOk = false;
          if (typeof circulatingPrevMonth?.peggedUSD === 'number') month += circulatingPrevMonth.peggedUSD; else monthOk = false;
        }
      });

      /* QA's review of #1665: a coin whose CURRENT value is missing used to count as 0, so USDC's ~$75B vanished from the supply and the
         30-day change read "SHRINKING - capital leaving". Both coins must answer, or the supply and its changes are unknown this time. */
      if (!answered.has('USDT') || !answered.has('USDC')) {
        setStore(s => ({ ...s, stablecoinSupply: null, stablecoinChg7d: null, stablecoinChg30d: null }));
        return;
      }

      const supplyB = total / 1e9;
      if (supplyB === 0) return;

      setStore(s => ({
        ...s,
        stablecoinPrev: s.stablecoinSupply,
        stablecoinSupply: supplyB,
        stablecoinChg7d: weekOk && week > 0 ? supplyB - week / 1e9 : null,
        stablecoinChg30d: monthOk && month > 0 ? supplyB - month / 1e9 : null,
      }));
    } catch { /* fail silently */ }
  }, []);

  /* ── Coinglass: exchange net flow + liquidation levels - DISABLED ────────
   * Coinglass retired the /public/v2/ API this called. Both endpoints now
   * return HTTP 500 in prod even with COINGLASS_API_KEY attached, and the v4
   * replacement answers `{"code":"401","msg":"Upgrade plan"}` on this
   * account's tier - verified 2026-07-30. There is no free API tier; plans
   * start at $29/mo and Coinglass does not publish which tier includes the
   * exchange-balance and liquidation endpoints.
   *
   * Both call sites already failed soft (a `catch {}` plus null guards), so
   * nothing was ever fed a wrong value - btcExchangeNetFlow simply stayed
   * null and the Arena liquidation card, which renders conditionally on
   * btcLiqLevels.length, silently stopped appearing. The only live cost was
   * two doomed requests per tab every 15 minutes, which is what this removes.
   *
   * Only the fetching is gone. store.btcExchangeNetFlow / store.btcLiqLevels,
   * the prompt lines that read them, and the Arena heatmap component are all
   * still wired and correct, so restoring this means pointing the proxy at
   * open-api-v4.coinglass.com and re-filling those two fields - nothing has to
   * be rebuilt. Restore steps are in pendings/PENDING.md.
   */

  /* Google Trends fetch removed 2026-07-31. Google blocks the unofficial
     endpoint (confirmed from Render and locally), and its only consumer was
     the Grok prompt's retail-sentiment line, which came out at the same time.
     It ran on mount and hourly in every session, so it was a recurring call
     to a known-blocked host for a value nothing read. /api/proxy?type=trends
     still exists and is still health-tracked - restore a caller here if a
     working source turns up. */

  /* ── OI Trend bootstrap - Bybit historical OI + klines ── */
  // Fires once on mount to populate OI trend without waiting for two 8-min Bybit polls
  const bootstrapOITrend = useCallback(async () => {
    oiBootstrapAtRef.current = Date.now();
    /* Open interest for every symbol in ONE request (#200), fetched before the
       per-symbol work rather than inside it. This was ~50 fetches - 392 requests
       per visitor. Klines stay per-symbol because they genuinely differ per
       symbol, and they already go through the cached route from batch 1. */
    let oiAll: Record<string, Array<{ openInterest: string }>> = {};
    try {
      // #1617: five-minute points, 13 of them = the rolling last hour, the same 13 samples the Arena card's "OI % 1h" reads.
      const r = await fetch('/api/market/open-interest?intervalTime=5min&limit=13');
      if (r.ok) oiAll = (await r.json()).data ?? {};
    } catch { /* leave empty; the length guard below already handles no data */ }

    /* THE KLINES ARE ONE REQUEST TOO (#1651 D). This used to be one `fetchBybitKlinesRetry(sym, '5', 13)` per symbol - 49 requests on every page load, every route (measured 2026-11-15: 61 of the first 97 /api
       requests of a signed-in /arena load). The batch route returns the same `list` (newest first) for every symbol in one cached fan-out. A failed batch leaves every coin's oiTrend null, which is what a
       failed per-symbol fetch did for that coin: unknown until the live 8-min poll builds its own two readings. */
    let klAll: Record<string, Array<Array<unknown>>> = {};
    if (!enabledRef.current) return;   // P5a: the provider was switched off while the open-interest read was out (maintenance on a fresh load)
    try {
      /* 15 CANDLES FOR 13 POINTS (row 209): Bybit publishes the newest open-interest point a while after its candle opens, so for part of every five minutes
         the candles run one step ahead of the points and the oldest point had no candle - then no coin lined up at all. Two more candles cover it. */
      const r = await fetch('/api/market/kline-batch?interval=5&limit=15', { signal: deadlineSignal(20_000) });
      if (r.ok) klAll = (await r.json()).data ?? {};
    } catch { /* leave empty; the length guard in bootstrapReadings handles no data */ }

    await Promise.allSettled(
      Object.entries(BYBIT_SYMS).map(async ([coin, sym]) => {
        try {
          const klList = klAll[sym];
          if (!klList) return;

          // #1617: the rolling last hour, OI and price at the SAME two moments (the newest 5-minute OI point and the one 60 minutes before it, each with the
          // open of the 5-minute candle that starts then). Anything that does not line up exactly is unknown: nothing is set.
          const readings = bootstrapReadings(oiAll[sym] as Array<{ openInterest?: unknown; timestamp?: unknown }> | undefined, klList);

          /* Pre-populate history so live polls have a baseline: every five-minute point of the last hour (row 209), so each poll in the first hour finds
             a reading about an hour old and the label is re-answered, instead of the first label staying while its hour moves on. Seeded with the points
             that DO line up even when the pair itself gives no answer, so the poll can still answer. */
          const seeded = bootstrapHistory(oiAll[sym] as Array<{ openInterest?: unknown; timestamp?: unknown }> | undefined, klList);
          /* THE PRICE IN THE SAME UNIT AS THE LIVE POLL'S: the batch candles are the contract's own quote (per 1000 tokens on 1000PEPE / 1000BONK) while the
             live reading's price is per token (x bybitPriceFactor). A bootstrap baseline against a live reading would otherwise read as a -99.9% price move. */
          const pf = bybitPriceFactor(coin);
          const hist = seeded.length >= 2 ? seeded : readings ? [...readings] : null;
          if (hist) oiHistRef.current[coin as CoinId] = hist.map((r) => ({ ...r, price: r.price * pf }));

          if (!readings) return;
          oiAnsweredAtRef.current[coin as CoinId] = Date.now();
          updateCoin(coin as CoinId, { oiTrend: trendBetween(readings[0], readings[1]), oiTrendAnswered: true });
        } catch { /* fail silently */ }
      })
    );
  }, [updateCoin]);

  /* ── Coinbase Premium Index (Coinbase BTC − Bybit BTC) ── */
  const fetchCoinbasePremium = useCallback(async () => {
    try {
      const markCb = (status: 'ok' | 'failed') => setStore(s => ({ ...s, cbPremiumStatus: s.cbPremiumStatus === 'ok' ? 'ok' : status }));
      const res = await fetch('/api/coinbase-price', { cache: 'no-store' });
      /* A stale answer is the route's last good Coinbase price (#1651): the premium already on screen stays, none is worked out from an old
         price against a live one. */
      if (!res.ok || res.headers?.get('x-data-stale') === '1') { markCb('failed'); return; }
      const { price: cbPrice, usdtUsd } = await res.json() as { price: number; usdtUsd?: number | null };
      if (!cbPrice || isNaN(cbPrice)) { markCb('failed'); return; }
      setStore(s => {
        const bybitPrice = s.coins.btc?.price;
        /* #1631 C: Coinbase quotes USD, the exchange price is USDT. Converted to USD first; without the USDT rate the premium is
           unknown, not a raw difference that is mostly USDT's own discount. */
        if (!bybitPrice || !usdtUsd) return { ...s, cbPremium: null, cbPremiumPct: null, cbPremiumStatus: s.cbPremiumStatus === 'ok' ? 'ok' : 'failed' };
        const bybitUsd   = bybitPrice * usdtUsd;
        const premium    = cbPrice - bybitUsd;
        const premiumPct = (premium / bybitUsd) * 100;
        return { ...s, cbPremium: premium, cbPremiumPct: premiumPct, cbPremiumStatus: 'ok' };
      });
    } catch { setStore(s => ({ ...s, cbPremiumStatus: s.cbPremiumStatus === 'ok' ? 'ok' : 'failed' })); }
  }, []);

  /* THE FIRST PREMIUM READ WAITS FOR THE BTC PRICE, NOT FOR A FIXED 3 s (speed pass 2). It was a blind 3 s timer after the feeds started, so on
     the landing page the premium row's "…" was the last placeholder on screen, about 3 s after the price it needs had already arrived. The 3 s
     timer stays as the latest it can be asked for, so a page whose price never comes still gets its answer ('failed') when it did before. */
  const cbAskedRef = useRef(false);
  const askCoinbasePremiumOnce = useCallback(() => {
    if (cbAskedRef.current) return;
    cbAskedRef.current = true;
    void fetchCoinbasePremium();
  }, [fetchCoinbasePremium]);

  /* ── Binance premium index → next FR estimate (Binance perps) ── */
  const fetchPremiumIndex = useCallback(async () => {
    try {
      const res = await fetch('/api/proxy?type=premium-index', { cache: 'no-store' });
      if (!res.ok) return;
      // #1238: on a Binance outage, /api/proxy's fallback answers from
      // Bybit's own already-computed predicted-funding figure rather than
      // Binance's mark/index/interest inputs (Bybit has no interestRate
      // equivalent to reconstruct the formula from - see that route's own
      // comment). `lastFundingRate` carries it in that case; `interestRate`
      // is absent, not a fabricated value, so the formula branch below is
      // skipped entirely rather than run on inputs that don't exist.
      const viaFallback = res.headers.get('X-Data-Source') === 'bybit-fallback';
      /* A BYBIT-FALLBACK ANSWER IS NOT USED HERE (per-8-hours rule): it carries Bybit's raw rate with no interval, and the Bybit poll above already sets each coin's estimate scaled by its interval. */
      if (viaFallback) return;
      /* Binance's own interval per coin (4 or 1 hour for some perpetuals) comes from /api/funding, which reads it from Binance's fundingInfo. With no interval known the estimate is left as it is, never written per the wrong interval. */
      let hoursByCoin: Record<string, number | null> = {};
      if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
      try {
        const fr = await fetch('/api/funding', { cache: 'no-store' });
        if (fr.ok) {
          const fj = await fr.json() as { data?: Array<{ coin: string; binanceHours?: number | null }> };
          if (Array.isArray(fj.data)) hoursByCoin = Object.fromEntries(fj.data.map(r => [r.coin, r.binanceHours ?? null]));
        }
      } catch { /* no intervals: nothing is written below */ }
      const data: Array<{
        symbol: string; markPrice: string; indexPrice: string;
        interestRate?: string; lastFundingRate?: string; nextFundingTime: number;
      }> = await res.json();
      if (!Array.isArray(data)) return;
      data.forEach(item => {
        const id = SYM_MAP[item.symbol];
        if (!id) return;
        const mark  = parseFloat(item.markPrice);
        const index = parseFloat(item.indexPrice);
        if (!mark || !index || index === 0) return;
        // Binance: FR = P + clamp(interestRate − P, −0.05%, +0.05%)
        const P  = (mark - index) / index;
        const ir = parseFloat(item.interestRate ?? '');
        const hours = hoursByCoin[id];
        if (typeof hours !== 'number') return;
        const nextFrEstimate = (P + Math.max(-0.0005, Math.min(0.0005, ir - P))) * fundingScaleTo8h(hours);   // per 8 hours
        updateCoin(id, { nextFrEstimate, nextFundingTime: item.nextFundingTime });
      });
    } catch { /* */ }
  }, [updateCoin]);

  /* ── Oil + DXY + SPX + Gold + 10Y real yield - via /api/macro (no CORS) ── */
  const fetchMacro = useCallback(async () => {
    try {
      const res = await fetch('/api/macro', { cache: 'no-store' });
      if (!res.ok) return;
      const d: {
        // chg is null when the one-day change is unknown (#1631 C, PM audit) - never a 0 standing in for it.
        oil:  { price: number; chg: number | null; asOf?: number | null } | null;
        dxy:  { price: number; chg: number | null; asOf?: number | null } | null;
        spx:  { price: number; chg: number | null; asOf?: number | null } | null;
        gold: { price: number; chg: number | null; asOf?: number | null } | null;
        jpy:  { price: number; chg: number | null } | null;
        tnx:  { price: number; chg: number | null } | null;
        real10y: RealYield | null;
      } = await res.json();
      /* #1631 C: a yield moves in basis points, not percent of itself (4.10% -> 4.13% is +3bp, which is also +0.7%). The route gives
         the percent change; the previous close it came from is price / (1 + chg/100). */
      const tnxBp = d.tnx && d.tnx.chg != null ? Math.round((d.tnx.price - d.tnx.price / (1 + d.tnx.chg / 100)) * 100) : null;

      setStore(s => ({
        ...s,
        macroAsOf: { dxy: d.dxy?.asOf ?? null, spx: d.spx?.asOf ?? null, gold: d.gold?.asOf ?? null, oil: d.oil?.asOf ?? null },
        /* PM audit A7: only ^TNX was cleared on a failed read. DXY, S&P, gold, oil and yen kept their LAST value with no age, so a blocked quote
           source left an old DXY on the page indefinitely. Every reading is now unavailable when its read fails, the same rule as the 10Y below. */
        ...(d.oil  ? { oilPrice: d.oil.price, oilChg: d.oil.chg }        : { oilPrice: null, oilChg: null }),
        ...(d.dxy  ? { dxy:  d.dxy.price,  dxyChg:  d.dxy.chg  }       : { dxy: null, dxyChg: null }),
        ...(d.spx  ? { spx:  d.spx.price,  spxChg:  d.spx.chg  }       : { spx: null, spxChg: null }),
        ...(d.gold ? { gold: d.gold.price, goldChg: d.gold.chg  }       : { gold: null, goldChg: null }),
        ...(d.jpy  ? { jpy:  d.jpy.price,  jpyChg:  d.jpy.chg  }       : { jpy: null, jpyChg: null }),
        // PM audit of #1665: a failed ^TNX read is "unavailable", not the last yield shown as current with no age.
        ...(d.tnx  ? { bonds10y: d.tnx.price, bonds10yChgBp: tnxBp }   : { bonds10y: null, bonds10yChgBp: null }),
        // No truthiness guard: the route always returns an object, and its
        // `unknown` state is information we want to keep rather than skip.
        ...(d.real10y ? { real10y: d.real10y } : {}),
      }));
      // Reached only once the request and response both succeeded - a miss
      // (cold start, network error, non-ok status) never sets this, which is
      // what #1192's 12s retry below checks. Individual null fields above are
      // real, confirmed data (see the real10y comment) and are not a miss.
      macroOkRef.current = true;
    } catch { /* fail silently */ }
  }, []);

  /* ── Fear & Greed ── */
  const fetchFNG = useCallback(async () => {
    /* ONE RETRY (owner sweep 2026-11-18): a 502 used to be read as "no data" and left Fear & Greed unset until the next 15-minute poll;
       the proxy now answers a failed refresh with the last good value, and a failure that still gets through is asked again once. */
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        // #1309 item 25: was '&?limit=2' - see MarketConditionsWidget.tsx for
        // why the stray '?' breaks the proxy's param forwarding.
        const res = await fetch('/api/proxy?type=fng&limit=2&format=json', { cache: 'no-cache' });
        if (!res.ok) throw new Error(`fng ${res.status}`);
        const d = await res.json();
        const items = d.data;
        if (!items?.[0]?.value) throw new Error('fng: no value');
        setStore(s => ({
          ...s,
          fng: parseInt(items[0].value),
          fngLabel: items[0].value_classification || '',
          fngPrev: items[1] ? parseInt(items[1].value) : null,
          /* The day the value belongs to: the source's own timestamp (seconds, the start of that UTC day), so the screens can date a figure that changes once a day. */
          fngAsOf: Number.isFinite(Number(items[0].timestamp)) && Number(items[0].timestamp) > 0 ? Number(items[0].timestamp) * 1000 : null,
        }));
        return;
      } catch {
        if (attempt === 0) await new Promise(r => setTimeout(r, 3000));
        if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
      }
    }
  }, []);

  /* ── BTC + ETH Spot ETF Net Flows (SoSoValue) ── */
  const fetchETF = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
      const res = await fetch('/api/proxy?type=etf', {
        cache: 'no-cache',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const { btc, eth, btcDays, ethDays } = await res.json();
      /* Plain numbers in MILLIONS since #175. The route used to hand back
         SoSoValue's raw payload and this read four possible nesting shapes out
         of it; the authenticated API returns one documented field, so the route
         now extracts and converts it and this just stores it.

         `!= null` rather than a truthiness check on purpose: a zero-flow day is
         real data and `if (btc)` would discard it. */
      if (btc != null && Number.isFinite(btc)) setStore(s => ({ ...s, etfNetFlow: btc as number }));
      if (eth != null && Number.isFinite(eth)) setStore(s => ({ ...s, ethEtfNetFlow: eth as number }));
      // #1631 A: the dated days behind those numbers, for the AI read. Kept only when every day is well-formed.
      const days = (v: unknown) => Array.isArray(v) && v.length > 0 && v.every((d) => typeof d?.date === 'string' && Number.isFinite(d?.flowM))
        ? (v as Array<{ date: string; flowM: number }>) : null;
      const bd = days(btcDays), ed = days(ethDays);
      if (bd) setStore(s => ({ ...s, etfFlowDays: bd }));
      if (ed) setStore(s => ({ ...s, ethEtfFlowDays: ed }));
    } catch { /* fail silently */ }
  }, []);

  /* ── BTC + ETH Dominance via CMC (accurate - excludes stablecoins from total) ── */
  const fetchCMCGlobal = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
      const res = await fetch('/api/cmc?type=global', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const d = await res.json();
      const dom    = d?.data?.btc_dominance   as number | undefined;
      const ethDom = d?.data?.eth_dominance   as number | undefined;
      /* CoinMarketCap's own 24-hour change of BTC dominance, in percentage points (#1185). Null when the field is absent: the Briefing then falls back to the short sample window and says so. */
      const domChg24 = d?.data?.btc_dominance_24h_percentage_change as number | undefined;
      if (dom) {
        setStore(s => ({
          ...s,
          btcDom:       parseFloat(dom.toFixed(2)),
          btcDomHistory:[...s.btcDomHistory.slice(-9), parseFloat(dom.toFixed(2))],
          btcDomAt:     Date.now(),
          btcDomChg24h: typeof domChg24 === 'number' && Number.isFinite(domChg24) ? domChg24 : s.btcDomChg24h,
          ethDom:       ethDom != null ? parseFloat(ethDom.toFixed(2)) : s.ethDom,
        }));
        // #1192: real dominance data means this attempt did not miss - the
        // 12s retry below only needs to fire when this never happens.
        cmcOkRef.current = true;
        setStore(s => ({ ...s, btcDomStatus: 'ok' }));
      } else {
        setStore(s => ({ ...s, btcDomStatus: s.btcDomStatus === 'ok' ? 'ok' : 'failed' }));
      }
    } catch { setStore(s => ({ ...s, btcDomStatus: s.btcDomStatus === 'ok' ? 'ok' : 'failed' })); }
  }, []);

  /* ── Alt Season Index (top-50 alts vs BTC, 90-day) ── */
  // Symbols to exclude from the top-50 eligible list
  const STABLECOINS = new Set([
    'USDT','USDC','DAI','BUSD','TUSD','FRAX','USDP','GUSD','PYUSD',
    'USDE','FDUSD','USDS','USDD','LUSD','SUSD','CRVUSD','USDX',
  ]);
  const WRAPPED = new Set(['WBTC','WETH','WEETH','WBETH','STETH','CBETH','RETH']);

  const fetchAltSeason = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!enabledRef.current) return;   // P5a: switched off while the read above was out (maintenance)
      const res = await fetch('/api/cmc?type=altseason', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const d = await res.json();
      const coins = (d?.data ?? []) as Array<{
        symbol: string;
        tags?: string[];
        quote?: { USD?: { percent_change_90d?: number } };
      }>;

      const markAltFailed = () => setStore(s => ({ ...s, altSeasonStatus: s.altSeasonStatus === 'ok' ? 'ok' : 'failed' }));
      const btc   = coins.find(c => c.symbol === 'BTC');
      if (!btc) { markAltFailed(); return; }
      const btc90 = btc.quote?.USD?.percent_change_90d;
      /* A MISSING BTC 90-DAY CHANGE IS A FAILED READ, not 0% (PM audit 2026-11-17: 0 gave a wrong score that looked fine). */
      if (typeof btc90 !== 'number' || !Number.isFinite(btc90)) { markAltFailed(); return; }

      const eligible = coins
        .filter(c =>
          c.symbol !== 'BTC' &&
          !STABLECOINS.has(c.symbol) &&
          !WRAPPED.has(c.symbol) &&
          !c.tags?.includes('stablecoin') &&
          !c.tags?.includes('wrapped-tokens')
        )
        .slice(0, 50);

      if (!eligible.length) { markAltFailed(); return; }

      const beat  = eligible.filter(c => (c.quote?.USD?.percent_change_90d ?? -Infinity) > btc90).length;
      const score = Math.round((beat / eligible.length) * 100);

      setStore(s => ({ ...s, altSeasonScore: score, altSeasonStatus: 'ok', altSeasonAt: Date.now() }));
    } catch { setStore(s => ({ ...s, altSeasonStatus: s.altSeasonStatus === 'ok' ? 'ok' : 'failed' })); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Liquidation Cascade Detector - Binance futures all-symbols stream,
     Bybit allLiquidation on failover ──
     #1059: client-side failover - a browser that cannot reach Binance
     (blocked region, 451/403, refused handshake) still feeds the cascade
     detector instead of it going permanently silent for the tab's life, which
     is what the plain 5s-forever retry below used to do. Mirrors
     LiqFeed.tsx's connectBB (same topic, same bytick.com failover host) -
     server-side egress failover is #1077, a separate scope. None of these 7
     coins are Bybit's 1000x-prefixed symbols, so usd = price * qty needs no
     factor here either. */
  useEffect(() => {
    if (!enabled) return;          // #200 - no socket on data-free routes
    const FUTURES_MAP: Record<string, string> = {
      BTCUSDT: 'BTC', ETHUSDT: 'ETH', SOLUSDT: 'SOL',
      XRPUSDT: 'XRP', BNBUSDT: 'BNB', NEARUSDT: 'NEAR', SUIUSDT: 'SUI',
    };
    const CASCADE_COIN_IDS = ['btc', 'eth', 'sol', 'xrp', 'bnb', 'near', 'sui'] as const;
    const BB_LIQ_SYM_MAP: Record<string, string> = Object.fromEntries(
      CASCADE_COIN_IDS.map(c => [BYBIT_SYMS[c], c.toUpperCase()])
    );
    const BB_LIQ_TOPICS = CASCADE_COIN_IDS.map(c => `allLiquidation.${BYBIT_SYMS[c]}`);
    const BN_MAX_RETRIES = 5;
    const BN_RETRY_WHILE_ON_BB_MS = 60_000;
    // PR #1228 / QA's hysteresis ask: Binance must stay open this long before
    // a switch back commits, so a Binance connection that opens then drops
    // within a second or two doesn't bounce the detector between exchanges.
    const BN_STABLE_MS = 3_000;
    // PR #1228 review (PM/DevOps): a connect attempt this old without an
    // onopen is treated as failed even if neither onerror nor onclose ever
    // fires - see components/WhaleTradesFeed.tsx's identical constant for
    // the full reasoning (blackholed connections, error-without-close).
    const BN_CONNECT_TIMEOUT_MS = 10_000;

    let bnWs: WebSocket | null = null;
    let bbWs: WebSocket | null = null;
    let bnRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let bbReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let bbRetryTimer: ReturnType<typeof setInterval> | null = null;
    let confirmTimer: ReturnType<typeof setTimeout> | null = null;
    let bnRetries = 0;
    let bbHostIdx = 0;
    let bbAttempt = 0;   // Bybit failures since its last open; bbHostIdx keeps alternating hosts regardless
    let active: 'binance' | 'bybit' = 'binance';
    let alive = true;
    /* When each liquidation socket last delivered anything (or opened): an OPEN socket that has gone quiet is replaced on wake, as in LiqFeed. */
    let bnLastMsg: number | null = null;
    let bbLastMsg: number | null = null;

    /* The watch starts with the first open socket and ends when none is left (lib/liqWatch.ts). ONLY WHILE THE DETECTOR IS ON: parked on Bybit
       the cascade decision is suppressed (see the analyzer), so a Bybit socket does not start a watch, the switch to Bybit ends it, and a
       recovering Binance socket starts it again only when the switch back commits. Otherwise "none seen in the N min this page has watched"
       was said for minutes in which nothing was being judged. */
    const watchStarted = () => setStore(s => (s.liqWatchSince != null ? s : { ...s, liqWatchSince: Date.now() }));
    const watchMayHaveEnded = () => {
      if (bnWs?.readyState === 1 || bbWs?.readyState === 1) return;
      setStore(s => (s.liqWatchSince == null ? s : { ...s, liqWatchSince: null }));
    };

    function recordLiq(coin: string, side: 'LONG' | 'SHORT', usd: number) {
      if (!isFinite(usd) || usd <= 0) return;
      const now = Date.now();
      liqBufferRef.current.push({ coin, side, usd, ts: now });
      // Keep rolling buffer covering both the 60s cascade window and the
      // longer liquidation-delta window (LIQ_DELTA_WINDOW_MS) below.
      liqBufferRef.current = liqBufferRef.current.filter(l => l.ts > now - (LIQ_DELTA_WINDOW_MS + 60_000));
    }

    function connectBN() {
      if (!alive) return;
      if (bnRetryTimer) { clearTimeout(bnRetryTimer); bnRetryTimer = null; }
      const ws = new WebSocket('wss://fstream.binance.com/market/ws/!forceOrder@arr');
      bnWs = ws;
      const attemptStartedAt = Date.now();
      // #1228 review: onerror, onclose and the connect timeout below all
      // reach the same failure path, and must count as ONE failure - a real
      // close typically follows error, and the timeout must not double-fire
      // once one of the others already has.
      let settled = false;

      const timeoutTimer = setTimeout(() => {
        // `bnWs !== ws`: a socket the resume / `online` handler already replaced must not count a failure (WhaleTradesFeed has the same guard).
        if (settled || bnWs !== ws || !connectTimedOut(attemptStartedAt, Date.now(), BN_CONNECT_TIMEOUT_MS)) return;
        settled = true;
        try { ws.close(); } catch { /* */ }
        handleFailure();
      }, BN_CONNECT_TIMEOUT_MS);

      ws.onopen = () => {
        bnLastMsg = Date.now();
        if (settled) return;
        clearTimeout(timeoutTimer);
        if (!alive) return;
        bnRetries = 0;
        if (active !== 'bybit') { active = 'binance'; watchStarted(); return; }
        // Recovering from Bybit - don't commit the switch back immediately
        // (PR #1228 hysteresis ask). Bybit keeps feeding the detector until
        // Binance has proven stable for BN_STABLE_MS; a drop before then
        // just cancels the pending switch and leaves Bybit active.
        const openedAt = Date.now();
        if (confirmTimer) clearTimeout(confirmTimer);
        confirmTimer = setTimeout(() => {
          confirmTimer = null;
          if (!alive || bnWs !== ws) return; // this socket is no longer current
          if (!stableEnoughToSwitchBack(openedAt, Date.now(), BN_STABLE_MS)) return;
          active = 'binance';
          watchStarted();
          if (bbRetryTimer) { clearInterval(bbRetryTimer); bbRetryTimer = null; }
          if (bbWs) { const old = bbWs; bbWs = null; try { old.close(); } catch { /* */ } }
        }, BN_STABLE_MS);
      };
      ws.onmessage = (e) => {
        bnLastMsg = Date.now();
        try {
          const msg = JSON.parse(e.data);
          const order = msg.data?.o ?? msg.o;
          if (!order?.s) return;
          const coin = FUTURES_MAP[order.s];
          if (!coin) return;
          // S:"SELL" = long position liquidated (forced sell); S:"BUY" = short liquidated
          const side: 'LONG' | 'SHORT' = order.S === 'SELL' ? 'LONG' : 'SHORT';
          const usd = parseFloat(order.ap || order.p || '0') * parseFloat(order.z || order.q || '0');
          recordLiq(coin, side, usd);
        } catch { /* */ }
      };
      // #1228 review: onerror used to only call ws.close() and hope onclose
      // followed - confirmed live (this PR's own review) that a browser can
      // fire error without ever following it with close, so error now
      // drives the failure path directly, guarded the same way the timeout
      // is rather than depending on a second event that may never come.
      ws.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutTimer);
        try { ws.close(); } catch { /* */ }
        handleFailure();
      };
      ws.onclose = () => {
        watchMayHaveEnded();
        if (settled) return; // error or the timeout already handled this attempt
        settled = true;
        clearTimeout(timeoutTimer);
        handleFailure();
      };

      function handleFailure() {
        if (!alive) return;
        if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null; }
        bnRetries++;
        // #1059: Binance exhausted its retries - fail over to Bybit for the
        // same coins rather than the detector going silent. Keep retrying
        // Binance in the background so a recovered connection takes back over.
        const decided = nextSource(active, bnRetries, BN_MAX_RETRIES);
        if (decided === 'bybit') {
          if (active !== 'bybit') {
            active = 'bybit';
            setStore(s => (s.liqWatchSince == null ? s : { ...s, liqWatchSince: null }));   // the detector is off on Bybit: the watch ends here
            connectBB();
            if (!bbRetryTimer) {
              bbRetryTimer = setInterval(() => { bnRetries = 0; connectBN(); }, BN_RETRY_WHILE_ON_BB_MS);
            }
          }
          // else: already parked on Bybit - the background bbRetryTimer owns
          // the next attempt, so don't also fast-retry here.
          return;
        }
        // 5 s as before while online and visible; offline or hidden backs off (lib/reconnectDelay.ts).
        bnRetryTimer = setTimeout(connectBN, reconnectDelayMs(bnRetries, { ...linkState(), normalMs: 5_000 }));
      }
    }

    function connectBB() {
      if (!alive || active !== 'bybit') return;
      if (bbReconnectTimer) { clearTimeout(bbReconnectTimer); bbReconnectTimer = null; }
      // bytick.com is Bybit's alternative domain - same failover host pattern
      // as LiqFeed.tsx's connectBB, which this mirrors.
      const host = bbHostIdx % 2 === 0
        ? 'wss://stream.bybit.com/v5/public/linear'
        : 'wss://stream.bytick.com/v5/public/linear';
      const ws = new WebSocket(host);
      bbWs = ws;
      ws.onopen = () => {
        bbLastMsg = Date.now();   // no watchStarted here: the detector is off while parked on Bybit
        if (!alive) return;
        bbAttempt = 0;
        ws.send(JSON.stringify({ op: 'subscribe', args: BB_LIQ_TOPICS }));
      };
      ws.onmessage = (e) => {
        bbLastMsg = Date.now();
        try {
          const msg = JSON.parse(e.data);
          if (msg.op === 'subscribe') return; // subscription ack, not a liquidation
          if (!msg.topic?.startsWith('allLiquidation.') || !msg.data) return;
          const items = Array.isArray(msg.data) ? msg.data : [msg.data];
          items.forEach((d: Record<string, string>) => {
            const coin = BB_LIQ_SYM_MAP[d.s ?? ''];
            if (!coin) return;
            const price = parseFloat(d.p ?? '0');
            const qty   = parseFloat(d.v ?? '0');
            // allLiquidation's S is the LIQUIDATED POSITION's own side, not the
            // taker's - a different field semantic from publicTrade.S below
            // (WhaleTradesFeed.tsx), which IS the taker's side. Bybit's own
            // v5 docs: "S string: Position side. Buy, Sell. When you receive
            // a Buy update, this means that a long position has been
            // liquidated." https://bybit-exchange.github.io/docs/v5/websocket/public/all-liquidation
            // Confirmed against the raw doc page, not a summary (PM/DevOps,
            // PR #1228) - three liquidation/trade streams in this codebase
            // use three different S conventions and this one looks inverted
            // against the other two while being correct. Do not "fix" it.
            const side: 'LONG' | 'SHORT' = d.S === 'Buy' ? 'LONG' : 'SHORT';
            recordLiq(coin, side, price * qty);
          });
        } catch { /* */ }
      };
      ws.onclose = () => {
        watchMayHaveEnded();
        // Torn down deliberately by connectBN's onopen once Binance recovers -
        // `active` already flipped back before that close(), so this must not
        // reconnect a fallback that is no longer wanted.
        if (!alive || active !== 'bybit') return;
        bbHostIdx++;
        bbAttempt++;
        bbReconnectTimer = setTimeout(connectBB, reconnectDelayMs(bbAttempt, { ...linkState(), normalMs: 5_000 }));
      };
      ws.onerror = () => { try { ws.close(); } catch { /* */ } };
    }

    connectBN();

    /* Back on the network, or the tab visible again: the active source's socket, if it is not OPEN or has said nothing for 30 s, reconnects
       now with the backoff reset, rather than serving out an offline wait (the same rule as LiqFeed, lib/socketResume.ts). OPEN alone was
       the only check, and a socket left OPEN but dead by a sleep kept the detector deaf. */
    const kick = (quietMs?: number) => {
      if (!alive) return;
      const now = Date.now();
      if (active === 'binance' && socketNeedsReconnect(bnWs?.readyState, bnLastMsg, now, quietMs)) { dropSocket(bnWs); bnWs = null; bnRetries = 0; connectBN(); }
      else if (active === 'bybit' && socketNeedsReconnect(bbWs?.readyState, bbLastMsg, now, quietMs)) { dropSocket(bbWs); bbWs = null; bbAttempt = 0; connectBB(); }
    };
    const offResume = onPageResume(() => kick());
    const offOnline = onBackOnline(() => kick());
    /* THE SAME CHECK WHILE THE PAGE IS VISIBLE, for a socket that dies without a close event while nobody leaves the tab. Only an OPEN socket
       is judged here (a closed one is already on its own retry), and the limit is long: liquidations can be quiet for minutes, so ten
       minutes of nothing at all is what reads as dead (the server collector's Binance limit, lib/liqCollector.ts). */
    const LIQ_SILENT_MS = 10 * 60_000;
    const silenceCheck = setInterval(() => {
      if (document.hidden) return;
      const ws = active === 'binance' ? bnWs : bbWs;
      if (ws?.readyState === WebSocket.OPEN) kick(LIQ_SILENT_MS);
    }, 30_000);

    // Cascade analyzer - check every 5s
    const analyzer = setInterval(() => {
      const now = Date.now();

      // Liquidation delta - net long vs short liquidation $ over the longer rolling
      // window, exposed per-coin for display and for StopLossZone's bias scoring.
      /* RUN FIRST, EVERY TICK: it used to sit after the 60 s cascade check's early return, so a quiet minute skipped it and the 15-minute
         figures stayed on screen long after their window had moved on. A coin under the minimum (or with nothing in the window) is set back
         to null, the "not enough yet" state the panels already show, instead of keeping its last value for ever. */
      const wDelta = liqBufferRef.current.filter(l => l.ts > now - LIQ_DELTA_WINDOW_MS);
      const deltaByCoin: Record<string, { l: number; s: number }> = {};
      wDelta.forEach(({ coin, side, usd }) => {
        if (!deltaByCoin[coin]) deltaByCoin[coin] = { l: 0, s: 0 };
        if (side === 'LONG') deltaByCoin[coin].l += usd; else deltaByCoin[coin].s += usd;
      });
      for (const [coin, { l, s }] of Object.entries(deltaByCoin)) {
        if (l + s < LIQ_DELTA_MIN_TOTAL) continue;
        updateCoin(coin.toLowerCase() as CoinId, { liqDelta: l - s, liqLongUsd: l, liqShortUsd: s });
      }
      for (const id of CASCADE_COIN_IDS) {
        const d = deltaByCoin[id.toUpperCase()];
        if (d && d.l + d.s >= LIQ_DELTA_MIN_TOTAL) continue;
        const cur = storeRef.current.coins[id as CoinId];
        if (cur && (cur.liqDelta != null || cur.liqLongUsd != null || cur.liqShortUsd != null)) {
          updateCoin(id as CoinId, { liqDelta: null, liqLongUsd: null, liqShortUsd: null });
        }
      }

      const w = liqBufferRef.current.filter(l => l.ts > now - 60_000);
      if (!w.length) return;

      const byCoin: Record<string, { l: number; s: number }> = {};
      let mktL = 0, mktS = 0;
      w.forEach(({ coin, side, usd }) => {
        if (!byCoin[coin]) byCoin[coin] = { l: 0, s: 0 };
        if (side === 'LONG') { byCoin[coin].l += usd; mktL += usd; }
        else                 { byCoin[coin].s += usd; mktS += usd; }
      });

      /* PR #1228 (PM/DevOps + QA, merge blocker): these thresholds were tuned
         against Binance forceOrder volumes. Bybit's liquidation stream has
         different coverage and size, so on the fallback the same thresholds
         could undercount a real cascade or misfire on a normal one - and
         nothing would tell anyone which, since this detector has no UI.
         Keep collecting (the buffer feed and liqDelta stats below are
         unaffected) but suppress the ALERT decision itself while parked on
         Bybit, until the thresholds are checked against Bybit volumes. An
         unknown calibration is not a "yes" - same rule as the HYPE CVD fix. */
      if (active !== 'bybit') {
        let fired = false;
        for (const [coin, { l: lUsd, s: sUsd }] of Object.entries(byCoin)) {
          const thr = LIQ_CASCADE_THRESHOLDS[coin] ?? LIQ_CASCADE_THRESHOLDS.DEFAULT;
          if (lUsd >= thr || sUsd >= thr) {
            const side: 'LONG' | 'SHORT' | 'MIXED' =
              (lUsd >= thr && sUsd >= thr) ? 'MIXED' : lUsd >= thr ? 'LONG' : 'SHORT';
            setStore(s => ({ ...s, cascadeAlert: { coin, side, totalUsd: lUsd + sUsd, ts: now } }));
            fired = true; break;
          }
        }
        if (!fired) {
          const mktTotal = mktL + mktS;
          if (mktTotal >= MARKET_CASCADE_THRESHOLD) {
            const side: 'LONG' | 'SHORT' | 'MIXED' =
              mktL > mktS * 1.5 ? 'LONG' : mktS > mktL * 1.5 ? 'SHORT' : 'MIXED';
            setStore(s => ({ ...s, cascadeAlert: { coin: 'MARKET', side, totalUsd: mktTotal, ts: now } }));
          }
        }
      }
    }, 5_000);

    return () => {
      alive = false;
      setStore(s => (s.liqWatchSince == null ? s : { ...s, liqWatchSince: null }));
      offResume();
      offOnline();
      clearInterval(silenceCheck);
      clearInterval(analyzer);
      if (bnRetryTimer) clearTimeout(bnRetryTimer);
      if (bbReconnectTimer) clearTimeout(bbReconnectTimer);
      if (bbRetryTimer) clearInterval(bbRetryTimer);
      if (confirmTimer) clearTimeout(confirmTimer);
      try { bnWs?.close(); } catch { /* */ }
      try { bbWs?.close(); } catch { /* */ }
    };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Initialise on mount ── */
  useEffect(() => {
    /* #200: mount the context, skip the traffic. `Idle` rather than leaving
       wsStatus undefined, because NavDrawer's dot treats undefined as
       "Connecting..." and would spin forever on a page that is never going to
       connect - a permanent spinner reads as broken, which is worse than the
       210 requests it replaces. */
    if (!enabled) {
      setStore(s => ({ ...s, wsStatus: 'Idle' }));
      return;
    }
    /* Back from a data-free page: the status leaves 'Idle' while the socket connects, as on a first load. */
    setStore(s => (s.wsStatus === 'Idle' ? { ...s, wsStatus: 'Connecting...' } : s));
    startWS();
    fetchBybit();
    fetchLSR();
    fetchSnapshot();
    fetchBybitKlines();       // RSI/MA20/VWAP/POC for HYPE
    fetchFNG();
    fetchCMCGlobal();
    fetchAltSeason();
    fetchMacro();
    fetchETF();
    fetchRSI();               // all timeframes, all coins - one server call
    fetchCVD();
    fetchOrderBook();
    fetchPremiumIndex();
    fetchDeribitOptions();
    fetchStablecoinFlows();
    // CB Premium needs BTC price first: asked for the moment the first BTC price lands (the effect after this one), or after 3 s at the latest
    cbAskedRef.current = false;
    const cbFallbackTimer = setTimeout(askCoinbasePremiumOnce, 3000);
    // Retry server-proxied APIs that may miss on Render cold start - #1192:
    // conditional on the mount attempt above having actually missed, not
    // unconditional. Every visitor was making 2 extra calls to /api/cmc
    // (CoinMarketCap-backed, real quota behind it) and /api/macro regardless
    // of whether the first pair already succeeded.
    setTimeout(() => { if (!cmcOkRef.current) fetchCMCGlobal(); }, 12_000);
    setTimeout(() => { if (!macroOkRef.current) fetchMacro(); }, 12_000);
    // OI bootstrap - gives immediate trend signal without waiting for two 8-min Bybit polls
    bootstrapOITrend();

    /* THE POLLING PAUSES WHILE THE TAB IS HIDDEN (#1651, PM: A). A backgrounded tab kept polling about 8 requests a minute for a page nobody was looking at. Each timer below skips its tick while
       `document.hidden`, and when the tab comes back every fetcher whose interval has elapsed since it last ran refetches IMMEDIATELY, so a figure that went stale in the background is replaced right away
       rather than read as current until its next tick. The price WebSocket is not touched (it keeps the live price current), nor are the liquidation feeds. Nothing that must run in a background tab depends
       on these timers: the Arena's sound alerts and strategy re-read run on the chart's own live bars and their own candle-close timers, and Telegram / push are server-side. */
    const timers: ReadonlyArray<readonly [() => unknown, number]> = [
      [fetchBybit, 8  * 60 * 1000],
      [fetchLSR, 5  * 60 * 1000],
      [fetchSnapshot, 60 * 1000],   // 1 min (was 3): the server snapshot's ticker window is 45 s, so a coin without a live socket is at most about a minute and a half old (#1651)
      [fetchBybitKlines, 3  * 60 * 1000],  // same cadence as Binance klines
      /* HOURLY, NOT DAILY (#1185). The index changes once a day, but a 24-hour interval counted from page load left a long-lived tab up to a day behind. The proxy holds the read for 15 minutes, so this is at most one upstream call an hour per instance; a hidden tab skips the tick and catches up when it returns. */
      [fetchFNG, 60 * 60 * 1000],
      [fetchCMCGlobal, 5  * 60 * 1000],  // BTC/ETH dom - CMC, every 5m
      [fetchAltSeason, 15  * 60 * 1000],  // 90d score - slow-moving, every 15m
      [fetchMacro, 10  * 60 * 1000],
      [fetchETF, 30  * 60 * 1000],
      [fetchRSI, 3  * 60 * 1000],
      [fetchCVD, 5  * 60 * 1000],
      [fetchOrderBook, 2  * 60 * 1000],
      [fetchPremiumIndex, 30  * 1000],  // every 30s - premium changes frequently
      [fetchDeribitOptions, 15  * 60 * 1000],
      [fetchStablecoinFlows, 30  * 60 * 1000],
      [fetchCoinbasePremium, 30 * 1000],  // every 30s
    ];
    const lastRun = new Map<() => unknown, number>();
    const mountedAt = Date.now();
    timers.forEach(([fn]) => lastRun.set(fn, mountedAt));
    const runTimer = (fn: () => unknown) => { lastRun.set(fn, Date.now()); fn(); };
    const intervals = timers.map(([fn, ms]) => setInterval(() => { if (!document.hidden) runTimer(fn); }, ms));
    const onVisible = () => {
      if (document.hidden) return;
      const now = Date.now();
      for (const [fn, ms] of timers) if (now - (lastRun.get(fn) ?? 0) >= ms) runTimer(fn);
    };
    document.addEventListener('visibilitychange', onVisible);
    /* THE SAME CATCH-UP WHEN THE PAGE COMES BACK WITHOUT BEING HIDDEN, AND WHEN THE NETWORK RETURNS (bounty hunt, PM 2026-12-10): a laptop that slept with the tab open fires no visibilitychange, and the
       ticks that fell in an offline stretch ran and failed (their last-run time moved on), so a figure read before the drop stayed on screen until its next interval, up to an hour for Fear & Greed.
       Resume re-runs whatever is due, as above; coming back online re-runs everything last run more than 30 s ago (never faster, so a flapping link cannot hammer the feeds). */
    const offCatchUpResume = onPageResume(onVisible);

    /* AN OPEN-INTEREST LABEL LIVES AT MOST 20 MINUTES AFTER ITS LAST ANSWER (row 209, lib/oiTrendWindow.ts OI_LABEL_MAX_AGE_MS). The poll only re-answers
       when it finds a reading about an hour old; a laptop that slept or tickers that kept failing have none, and the old label stayed on the page as
       current. This sweep runs on its own timer, outside the tickers' success path, so a failed read clears it too; the page then shows its usual
       empty / measuring state. On a resume whose history is too old to give a baseline soon, the bootstrap runs again, at most once per 20 minutes. */
    /* The first-load read again, when the page is visible, the last one is at least 20 minutes ago, and some coin has no reading about an hour old. */
    const oiRebootstrapIfNeeded = () => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - oiBootstrapAtRef.current < OI_LABEL_MAX_AGE_MS) return;
      if (Object.keys(BYBIT_SYMS).some((c) => noHourOldReading(oiHistRef.current[c as CoinId], now))) bootstrapOITrend();
    };
    const oiLabelSweep = () => {
      const now = Date.now();
      let cleared = false;
      for (const [coin, at] of Object.entries(oiAnsweredAtRef.current)) {
        if (!oiLabelExpired(at, now)) continue;
        delete oiAnsweredAtRef.current[coin as CoinId];
        updateCoin(coin as CoinId, { oiTrend: null, oiTrendAnswered: false });
        cleared = true;
      }
      /* A label just cleared on a page in front (a laptop that woke with no visibility change) reads the hour again now, instead of waiting for a resume. */
      if (cleared) oiRebootstrapIfNeeded();
    };
    const oiSweepTimer = setInterval(oiLabelSweep, 60_000);
    const offOiResume = onPageResume(() => {
      oiLabelSweep();
      oiRebootstrapIfNeeded();
    });
    const offCatchUpOnline = onBackOnline(() => {
      if (document.hidden) return;
      const now = Date.now();
      for (const [fn] of timers) if (now - (lastRun.get(fn) ?? 0) >= 30_000) runTimer(fn);
    });

    /* The price socket, back on the network or the tab visible again: if it is not OPEN, reconnect now with the backoff reset instead
       of serving out an offline wait (lib/reconnectDelay.ts). Detached first, so its onclose cannot queue a second attempt. */
    /* Not OPEN, or OPEN and silent for 30 s (the ticker stream speaks every second, so 30 s of nothing is a dead socket): the same rule
       as LiqFeed (lib/socketResume.ts). OPEN alone was the only check, and a socket a sleep had left OPEN but dead froze every price. */
    const kickPrices = () => {
      const ws = wsRef.current;
      if (!socketNeedsReconnect(ws?.readyState, wsLastMsgRef.current, Date.now())) return;
      if (wsRetryRef.current) { clearTimeout(wsRetryRef.current); wsRetryRef.current = null; }
      retriesRef.current = 0;
      dropSocket(ws); wsRef.current = null;
      startWSRef.current();
    };
    const offPriceResume = onPageResume(kickPrices);
    const offPriceOnline = onBackOnline(kickPrices);
    /* The silence check while the page is visible: an OPEN price socket that has gone quiet is replaced without waiting for a resume. A socket
       that is not OPEN is left to its own retry chain, so this never cuts its backoff short. */
    const priceSilenceCheck = setInterval(() => {
      if (document.hidden) return;
      if (wsRef.current?.readyState === WebSocket.OPEN) kickPrices();
    }, 15_000);

    return () => {
      offPriceResume();
      offPriceOnline();
      clearTimeout(cbFallbackTimer);
      clearInterval(priceSilenceCheck);
      if (scannerRetryTimer.current) { clearTimeout(scannerRetryTimer.current); scannerRetryTimer.current = null; }
      intervals.forEach(clearInterval);
      document.removeEventListener('visibilitychange', onVisible);
      offCatchUpResume();
      klineLateTryRef.current.forEach(clearTimeout);   // row 208: no later candle try outlives the polling (unmount, or the provider switched off)
      klineLateTryRef.current.clear();
      offOiResume();
      clearInterval(oiSweepTimer);
      offCatchUpOnline();
      /* Detach onclose before closing. Otherwise unmounting fires the handler
         above, which starts the REST fallback and the socket-retry timer for a
         provider that no longer exists - the polling then outlives the page
         that needed it. */
      if (wsRef.current) { wsRef.current.onclose = null; wsRef.current.close(); }
      /* Cleared AND emptied. The socket's close handler starts the backup poll only while restTimerRef is empty, so a cleared but kept id
         meant that, after a data-free page, the backup never started again for the rest of the visit. */
      if (restTimerRef.current) { clearInterval(restTimerRef.current); restTimerRef.current = null; }
      if (wsRetryRef.current)  { clearTimeout(wsRetryRef.current); wsRetryRef.current = null; }
    };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  /* The first Coinbase premium read, as soon as there is a BTC price to compare it with (see askCoinbasePremiumOnce). */
  const btcPriced = Number.isFinite(store.coins.btc?.price);
  useEffect(() => {
    if (enabled && btcPriced) askCoinbasePremiumOnce();
  }, [enabled, btcPriced, askCoinbasePremiumOnce]);

  return (
    <MarketContext.Provider value={{ store, setStore, selectCoin }}>
      {children}
    </MarketContext.Provider>
  );
}
