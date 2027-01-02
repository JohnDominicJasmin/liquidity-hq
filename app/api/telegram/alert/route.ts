import { NextRequest, NextResponse } from 'next/server';
import webpush from 'web-push';
import { classifyNews, isBreaking } from '@/lib/classify';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { detectPatterns } from '@/lib/patterns';
import { T } from '@/lib/tables';
import { isDeadChatReason } from '@/lib/telegramDeadChat';
import { formatAlertTally } from '@/lib/alertTally';
import { isOutcomeTracked, persistAlertFires } from '@/lib/alertOutcomes';
import { BINANCE_SYMS, BYBIT_SYMS, COIN_LABELS, COINS, OKX_SYMS, symbolDenominationFactor } from '@/lib/coins';
import { computeDistributionScore, DistributionInputs } from '@/lib/distribution';
import { takerWindow, hourDivergence, sellersIntoStrength, CVD_HOUR_CANDLES, SELLERS_WINDOW_CANDLES } from '@/lib/cvdRule';
import { bootstrapReadings, trendBetween } from '@/lib/oiTrendWindow';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { checkCronAuth } from '@/lib/cronAuth';
import { readFng, type FNGData } from '@/lib/fng';
import { fundingBandOf, SHARE_EDGES } from '@/lib/fundingBands';
import { selectAllRows } from '@/lib/selectAllRows';
import { loadHeldUserIds, sendPlanLapseNotices, sendPlanBackNotices } from '@/lib/telegramAlertHolds';
import { recordApiHealth, reportHealth, healthError } from '@/lib/apiHealth';
import { onCooldown, markSent, lastSentAt, exportCooldownState, importCooldownState, beginStagedMarks, commitStagedMarks, discardStagedMarks } from '@/lib/alertCooldown';
import { apiError } from '@/lib/apiError';
import { fmtAlertPrice } from '@/lib/alertPrice';
import { evaluatePriceAlert, crossingSeen, type Candle1m } from '@/lib/priceAlertEval';
import {
  EMA_SIGNAL_TFS, type EMASignalTF, fetchRibbonCandles, closedCandles, BYBIT_KLINE_SYMS, heldCandleVenue, BASE_SET_LIMIT,
} from '@/lib/ribbonCandles';
import { detectStructureSignals } from '@/lib/priceAction';
import {
  STRUCTURE_TFS, type StructureTF,
  isStructureEnabled, structureTfForRuleKey,
} from '@/lib/structurePrefs';
import { detectEMASignals, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS, OHLCV } from '@/lib/strategyCore';
import { planKindOfRow, PLAN_ROW_COLUMNS } from '@/lib/paidPeriod';
import { FREE_SIGNAL_COINS } from '@/lib/signalCoinGate';
import { wilderRsi } from '@/lib/rsi';
import { exchangeFetch, exchangeCoolingDown } from '@/lib/exchangeGuard';
import { okxCandlesParams, parseOkxCandles, OKX_MAX_LIMIT } from '@/lib/okx';
import { fundingScaleTo8h } from '@/lib/fundingInterval';
import { getBinanceFundingIntervals } from '@/lib/binanceFundingInfo';
import { readBinancePremiumIndex } from '@/lib/binancePremiumIndex';
import { validPushEndpoint, PUSH_SEND_TIMEOUT_MS } from '@/lib/pushEndpoint';
import { afterSend, dueForRetry, holdExpired, type PendingDelivery, type SendResult } from '@/lib/priceAlertDelivery';
import { TF_MS } from '@/lib/candles';
import { activeTypeMuteKeys, isTypeMuteRuleKey, typeMuteKeyboard } from '@/lib/alertTypeMute';
import { loadTypeMutesByUser } from '@/lib/telegramTypeMute';
import { appButtonRows } from '@/lib/telegramButtons';
import { localizeTelegram, localizeKeyboard, tgLocaleOf, tgDateLocale, tgKeep, tgText, type TgLocale } from '@/lib/telegramI18n';
import { tgLabelsForAll } from '@/lib/telegramLabels';
import { SQUEEZE_SCORE_MAX } from '@/lib/alertThresholdRanges';
import { squeezeEngine } from '@/lib/squeezeEngine';
import { marketSnapshotData } from '@/lib/marketSnapshotData';
import { isNyActivityHours, sessionStamp } from '@/lib/session';
import { isDailySummaryOn, summaryHour, summaryDueNow, DEFAULT_DAILY_SUMMARY_HOUR, fetchMovers24h, topMovers, squeezeSetups, buildDailySummaryMessages, type SqueezeRead } from '@/lib/dailySummary';
import { noteChatRevoked } from '@/lib/telegramRestore';
import { ALERT_PASS_DEADLINE_MS, DEADLINE, newAlertPass, runInPass, sendAllowed, trackSend, runLockHeld, releaseLock, deadlineAt, beforeDeadline, closeAtDeadline, checksCutoffAt, closeChecksAtCutoff, type AlertPass } from '@/lib/alertPassDeadline';

export const dynamic = 'force-dynamic';

/* #1266 step 1: a shared, per-run counter for checks that returned early
 * because their OWN upstream fetch failed - not a business-logic skip
 * (below threshold, muted, on cooldown). One object, created once per
 * `runAlerts()` call and passed into every check function that talks to
 * Binance directly, so `formatAlertTally` can put a real count next to
 * `fired=0` instead of a silence that reads the same as a quiet market.
 * `Record<string, number>` rather than a fixed `{ binance: number }` -
 * step 2 adds a Bybit failover per check, at which point a SWITCHED check
 * is not the same event as a fully SKIPPED one, and this shape already has
 * room for that key without another interface change. */
type SkipCounts = Record<string, number>;
function noteSkip(counts: SkipCounts, source: string): void {
  counts[source] = (counts[source] ?? 0) + 1;
}

/* PM caught this in review: a bare `await fetch(...)` followed by
 * `if (!res.ok) { noteSkip(...); return; }`, inside a try block whose catch
 * ALSO guards unrelated per-item logic (cooldown checks, queue pushes),
 * misses the case where the fetch itself throws - `AbortSignal.timeout`
 * firing, DNS failure, a TCP reset. That exception skips straight past the
 * `!res.ok` check into the outer catch, which this file deliberately does
 * NOT instrument (see the scoping note on each check function - counting
 * that catch would misattribute an unrelated bug in the business logic as
 * an upstream skip). A real block that manifests as timeouts rather than
 * clean 4xx/5xx responses would then log `skipped=0` while alerts silently
 * stop - exactly the failure #1266 exists to make visible.
 *
 * Fix: isolate JUST the fetch call in its own try/catch, so a throw AT
 * THAT POINT counts as a skip, while an exception from the surrounding
 * per-item logic still falls through to the outer catch uninstrumented, on
 * purpose. Returns null on any failure (network throw or non-2xx) so the
 * caller's existing `if (!res) return;` shape barely changes. */
async function fetchOrSkip(url: string, opts: RequestInit, skipCounts: SkipCounts, source: string): Promise<Response | null> {
  if (source === 'bybit') {
    const { res } = await bybitGet(url, opts);
    if (!res) noteSkip(skipCounts, source);
    return res;
  }
  try {
    const res = await exchangeFetch(url, opts);
    if (!res.ok) { noteSkip(skipCounts, source); return null; }
    return res;
  } catch {
    noteSkip(skipCounts, source);
    return null;
  }
}

/* #1266 step 2: which Bybit MARKET (spot or linear) to read for a
 * Binance-listed coin's PRICE (RSI, rapid-move, price alerts - all three
 * read Binance SPOT klines/ticker today, so the replacement should measure
 * the same instrument, not silently switch to the perp's mark price).
 *
 * NOT derived from BYBIT_SYMS (the app's LINEAR perp map) - spot and linear
 * are separate listing decisions on Bybit, and the two gaps run in OPPOSITE
 * directions, both confirmed live against Bybit's real API (2026-09-12),
 * not assumed:
 *   - TAOUSDT has a Bybit linear perp (BYBIT_SYMS.tao) but NO Bybit spot
 *     listing at all. Falls back to linear here - a materially different
 *     instrument (perp mark price, not spot) for this one coin, accepted as
 *     the least-bad option rather than leaving TAO on Binance alone.
 *   - FETUSDT had a Bybit SPOT listing and NO Bybit linear perp on 2026-09-12. Bybit has
 *     listed the perp since (BYBIT_SYMS.fet), so FET now reads like every other coin:
 *     Bybit spot here, Bybit linear for its whales (checkWhales) and its result
 *     (lib/outcomeVenue.ts). The FET-only Binance branches below stay as guards and do not run.
 * Checked on 2026-09-12 against the 49 BYBIT_SYMS coins of that day, not sampled: TAO was
 * the ONLY one missing a spot listing. */
function bybitSpotOrLinear(coin: string): { category: 'spot' | 'linear'; symbol: string } | null {
  if (coin === 'tao') {
    const linSym = BYBIT_SYMS[coin];
    return linSym ? { category: 'linear', symbol: linSym } : null;
  }
  const bnSym = BINANCE_SYMS[coin];
  return bnSym ? { category: 'spot', symbol: bnSym } : null;
}

// Telegram's parse_mode:HTML treats any of these characters as markup -
// user-supplied free text (e.g. a saved price alert's label) must be escaped
// before insertion into a message body, or it can inject its own tags
// (e.g. a label containing `<a href="...">`) into a message sent through
// the app's trusted bot identity.
// tgKeep (#1651): text that needed escaping is someone else's (a headline, its source, a user's note), so it is also never translated;
// the invisible markers are removed before the send on every path.
function escapeHtml(s: string): string {
  return tgKeep(s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
}

/* ── Signal queue - for confluence batching ── */
// ruleKey matches the mute-toggle key used on /alerts (e.g. 'rsi', 'squeeze',
// 'ema_setup_1h') - used at send time to filter recipients who muted this
// specific rule, independent of the coin:/dir: keys also checked per entry.
//
// metricValue/thresholdKind/canonicalHit exist only for rule_keys that have a
// user-adjustable threshold (currently rsi, squeeze - see Settings). The
// checker pushes ONE entry per coin/direction using the loosest threshold
// among current recipients (so it fires whenever anyone would want it), and
// flushSignals decides per-recipient delivery against their own setting.
// canonicalHit marks whether the value also crosses the app-wide canonical
// default (RSI 70/30, squeeze 70) - outcome-tracking (#10) only ever logs
// canonical hits, so a user's personal threshold can never change what the
// shared Alert Track Record means. Entry types with no per-user threshold
// (ema_cross, distribution, whales) leave these fields unset, which reads as
// "always passes" / "always canonical" everywhere they're checked.
interface SignalEntry {
  coin: string; title: string; body: string; name: string;
  dir?: 'long' | 'short'; ruleKey: string; price?: number;
  metricValue?: number; thresholdKind?: 'rsi_ob' | 'rsi_os' | 'squeeze'; canonicalHit?: boolean;
  /* Set only on ema_signal entries: the candle venue the entry price came from (lib/ribbonCandles.ts heldCandleVenue), written with the fire as `source`
     so its result is read from the same exchange (lib/outcomeVenue.ts). Not part of any message. */
  source?: string;
  // Set only on ema_signal entries: which filter mode produced this one
  // (Arena's Anti-Chop Filter). Undefined on every other rule_key, which
  // passesThreshold() reads as "no filter-mode gating, always eligible".
  antiChopMode?: boolean;
  /* Runs once a message carrying this entry was DELIVERED to at least one chat (owner sweep 2026-11-18). The BUY/SELL dedup used to be
     recorded before the send, so a failed send lost the signal for good. */
  onSent?: () => void;
  /* OWED PER CHAT (PM, next release): an entry without a cooldown (EMA, market structure) is marked seen once ONE chat received it, so a chat whose send
     failed never got that Buy or Sell. `key` names the signal; the chats that surely did not receive it are kept in the owed ledger until `until` (the
     signal's own age limit). `only` set: this run sends the entry to those chats alone, because everyone else already has it. */
  owed?: { key: string; until: number; only?: ReadonlySet<string> };
  /* A cooldown kept PER RECIPIENT (owner sweep 2026-11-18). RSI and squeeze used one shared key per coin: the user with the loosest
     threshold set it off and everyone else was silenced for 4 h, even when the reading later crossed their own stricter level. */
  cooldown?: { key: string; ms: number };
  /* PUSH ONLY (PM's review of #3581): an entry with no cooldown (EMA, market structure) is stopped by onSent after a Telegram delivery, which push never calls, so push keeps
     its own per-person mark under this key (no timestamp in it: the ledger is never pruned). Never onSent from push: that would silence a Telegram person whose send failed. */
  pushKey?: { key: string; ms: number };
}

/* PUSH KEEPS ITS OWN MARK FOR EVERY ENTRY (code review, PM 2 Jan 2027): rapid move, whales, open interest, CVD and distribution were marked only through the run's staged
   cooldown marks, which a run with no Telegram delivery drops (B2), so push, sent after, repeated the same alert on every run while Telegram failed. Each now carries
   pushKey with its own cooldown key and wait, the per-person push mark EMA and structure already use.
   THE PUSH WAIT IS A LITTLE SHORTER THAN THE SHARED ONE (PM's review): the shared mark is set during the check and the push mark only after the send, so when the
   same condition comes back exactly one wait later the push mark could still have seconds left, the alert was dropped for that person and they waited a whole
   wait more (these alerts are queued once per wait, there is no second chance a few minutes later). Each site writes it as Math.max(wait - 120_000, wait / 2):
   two minutes is well under one run and well over one pass. Written at the site, not as a helper, so the checks can be cut out and run on their own (QA's harnesses). */
/* Prices in alert bodies - entry, stop, take profit, broken swing level.
   Was `n.toFixed(4)` below 1000, which prints PEPE and BONK at their real
   per-token price (~0.0000027) as "0.0000". That went unnoticed only because
   those two coins were reaching this function 1000x too large; once the Bybit
   per-1000 quoting was normalised, the true price arrived and the rounding
   floor became visible. Significant digits below 0.01 so the same helper
   serves BTC at 64,000 and PEPE at 0.0000027. */
function fmtSignalPrice(n: number): string {
  if (n >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (n >= 0.01) return n.toFixed(4);
  return n.toLocaleString(undefined, { maximumSignificantDigits: 4 });
}

/* A PRICE IN A MESSAGE THAT CARRIES THE USER'S OWN NUMBER (#1651, QA). The price-alert text and the rapid-move text printed prices with a
   bare `toLocaleString()`, which keeps at most three decimals, so a sub-cent price read "$0": PEPE crossing 0.000014 arrived as "Crossed
   Above $0 / Current: $0", a wrong number to someone acting on it. A price of 1 or more is formatted exactly as before (BTC at 64,250.5
   still reads 64,250.5, and the user's own target is never rounded to a whole number, which `fmtSignalPrice` above would do from 1000 up);
   below 1 it keeps five significant digits, so 0.0000152 reads 0.0000152 and 0.6 still reads 0.6. */

/* ── Per-recipient mute-aware delivery ── */
interface Recipient { userId: string; chatId: string }

function isMutedFor(mutedByUser: Map<string, Set<string>>, userId: string, ...keys: string[]): boolean {
  const set = mutedByUser.get(userId);
  if (!set) return false;
  return keys.some(k => set.has(k));
}

function entryMuteKeys(e: Pick<SignalEntry, 'coin' | 'dir' | 'ruleKey'>): string[] {
  const keys = [e.ruleKey, `coin:${e.coin}`];
  if (e.dir) keys.push(`dir:${e.dir}`);
  return keys;
}

// The single per-recipient delivery decision, shared by Telegram (flushSignals)
// and Web Push (dispatchPush) so a signal can never be eligible on one channel
// and not the other.
//
// Two different polarities meet here. Every long-standing rule is opt-OUT: a
// row in muted_alerts means the user silenced it, so no row means deliver.
// Market-structure signals are opt-IN: the user must hold an explicit
// structure_on_<tf> row, so no row means stay silent. See lib/structurePrefs.ts
// for why that inversion exists rather than a server-side seeding step.
function isEligibleFor(
  mutedByUser: Map<string, Set<string>>,
  userId: string,
  e: Pick<SignalEntry, 'coin' | 'dir' | 'ruleKey'>,
): boolean {
  if (isMutedFor(mutedByUser, userId, ...entryMuteKeys(e))) return false;
  const structureTf = structureTfForRuleKey(e.ruleKey);
  if (structureTf) return isStructureEnabled(mutedByUser.get(userId), structureTf);
  return true;
}

// For global (non-coin) checks that send directly rather than via the queue -
// just the recipients who haven't muted this one rule key.
function recipientChatIds(recipients: Recipient[], mutedByUser: Map<string, Set<string>>, ruleKey: string): string[] {
  return recipients.filter(r => !isMutedFor(mutedByUser, r.userId, ruleKey)).map(r => r.chatId);
}

/* ── Per-recipient adjustable thresholds (Settings > Notification thresholds) ──
   Canonical/default values - unify with lib/settings.ts DEFAULT_SETTINGS and
   the Telegram cron's own prior hardcoded gates (previously 78/22, now 70/30
   to match what Arena's browser-push channel has used all along). */
interface UserThresholds { rsiOb: number; rsiOs: number; squeezeThreshold: number; antiChopEnabled: boolean; fngFear: number; fngGreed: number }
const DEFAULT_THRESHOLDS: UserThresholds = { rsiOb: 70, rsiOs: 30, squeezeThreshold: 70, antiChopEnabled: false, fngFear: 15, fngGreed: 85 };

/* UNKNOWN IS NOT "DEFAULT" (B6). A read that failed or took over 5 s used to hand every recipient the canonical thresholds (and, for mutes, an empty set), so a slow database meant users got alerts they had muted
   and the 4 h cooldown was then consumed. The result is now null when it could not be read, and the run does not send signal alerts without it (the caller). */
async function fetchThresholdsByUser(): Promise<Map<string, UserThresholds> | null> {
  const fallback = null;
  const query = (async () => {
    try {
      const db = getSupabaseAdmin();
      // Paged (#1397): one plain read stops at 1000 rows, and every user past
      // that would silently get the defaults instead of their own thresholds.
      const { data, error } = await selectAllRows('alert:thresholds', 'user_id', () =>
        db.from(T.user_settings).select('user_id, rsi_ob, rsi_os, squeeze_threshold, anti_chop_enabled, fng_fear, fng_greed'));
      if (error || !data) return fallback;
      const map = new Map<string, UserThresholds>();
      for (const row of data) {
        map.set(String(row.user_id), {
          rsiOb: typeof row.rsi_ob === 'number' ? row.rsi_ob : DEFAULT_THRESHOLDS.rsiOb,
          rsiOs: typeof row.rsi_os === 'number' ? row.rsi_os : DEFAULT_THRESHOLDS.rsiOs,
          /* Capped at the highest score the squeeze engine can produce (lib/alertThresholdRanges.ts): a row saved above it when the field allowed 95 would otherwise never fire. */
          squeezeThreshold: typeof row.squeeze_threshold === 'number' ? Math.min(row.squeeze_threshold, SQUEEZE_SCORE_MAX) : DEFAULT_THRESHOLDS.squeezeThreshold,
          antiChopEnabled: typeof row.anti_chop_enabled === 'boolean' ? row.anti_chop_enabled : DEFAULT_THRESHOLDS.antiChopEnabled,
          /* THE USER'S OWN FEAR & GREED LEVELS (path 15, PM 2026-12-12): the Telegram alert used a fixed 15 and 85 whatever Settings said. 15 and 85 are also the stored defaults, so an account that never changed them behaves as before. */
          fngFear: typeof row.fng_fear === 'number' ? row.fng_fear : DEFAULT_THRESHOLDS.fngFear,
          fngGreed: typeof row.fng_greed === 'number' ? row.fng_greed : DEFAULT_THRESHOLDS.fngGreed,
        });
      }
      return map;
    } catch { return fallback; }
  })();
  // 5s cap - a slow read is UNKNOWN (null), not the defaults
  const cap = new Promise<Map<string, UserThresholds> | null>(res => setTimeout(() => res(fallback), 5_000));
  return Promise.race([query, cap]);
}

function passesThreshold(e: SignalEntry, t: UserThresholds | undefined): boolean {
  // EMA signal entries come in two variants (one per Anti-Chop Filter mode) -
  // only deliver the one matching this recipient's own Arena chart setting.
  if (e.antiChopMode !== undefined && e.antiChopMode !== (t ?? DEFAULT_THRESHOLDS).antiChopEnabled) return false;
  if (!e.thresholdKind || e.metricValue == null) return true; // not a threshold-gated rule_key
  const th = t ?? DEFAULT_THRESHOLDS;
  if (e.thresholdKind === 'rsi_ob') return e.metricValue >= th.rsiOb;
  if (e.thresholdKind === 'rsi_os') return e.metricValue <= th.rsiOs;
  if (e.thresholdKind === 'squeeze') return e.metricValue >= th.squeezeThreshold;
  return true;
}

/* ── Coin maps (sourced from shared lib/coins.ts) ── */
const BINANCE_PERP  = BINANCE_SYMS;
const BYBIT_PERP    = BYBIT_SYMS;
const LABELS: Record<string, string> = COIN_LABELS;

const WHALE_THRESHOLD: Record<string, number> = {
  btc: 5_000_000, eth: 2_000_000, sol: 1_000_000,
  xrp: 750_000,   bnb: 750_000,   near: 500_000, sui: 500_000, hype: 500_000,
  doge: 500_000,  avax: 500_000,  link: 500_000,
  ada: 500_000,   dot: 500_000,   atom: 500_000, wif: 500_000,
  pepe: 500_000,  bonk: 500_000,
  ltc: 750_000,   bch: 750_000,   trx: 500_000,  xlm: 500_000, etc: 250_000, fil: 250_000,
  arb: 500_000,   op: 500_000,    apt: 500_000,  sei: 250_000, inj: 500_000, tia: 250_000,
  aave: 500_000,  uni: 500_000,   ldo: 250_000,  rune: 500_000, gmx: 250_000, crv: 250_000,
  stx: 250_000,   jup: 250_000,   wld: 250_000,  render: 250_000, tao: 500_000, fet: 250_000,
  ondo: 250_000,  pyth: 250_000,  ena: 250_000,  dydx: 250_000,
  sand: 250_000,  mana: 250_000,  gmt: 250_000,
  // xau excluded - a synthetic perp with non-standard trade sizing. spx is excluded for a
  // different reason and the two were wrongly grouped here: SPXUSDT is SPX6900, a memecoin at
  // about $0.36, not an index - checked against both venues' instrument metadata, with XAUUSDT
  // at $3,886 as the control that the venue's real synthetics price as you would expect.
};

/* ── In-memory state ──
   onCooldown/markSent live in lib/alertCooldown.ts (#1227) - a route file
   can only export the fixed set of names App Router recognizes as handlers,
   so a testable extraction has to move out, not just export from here. */
// EMA Buy/Sell Signal dedup - keyed `${coin}_${tf}`, value = the fired
// signal's own timestamp (the candle where it is known). More precise than a time
// cooldown: re-fires only when a genuinely NEW signal (alternation flipped)
// appears, never on every tick while the same one is still current.
const emaSignalLastTs = new Map<string, number>();

const CD: Record<string, number> = {
  rsi:        4 * 3600_000,
  move5m:    30 * 60_000,
  move1h:     2 * 3600_000,
  move4h:     4 * 3600_000,
  whale:     30 * 60_000,   // overridden per session in main handler
  news:      15 * 60_000,   // overridden per session in main handler
  oi:         2 * 3600_000,
  cvd:       60 * 60_000,
  fng:       23 * 3600_000,   // Fear & Greed extreme (once per day)
  sentiment:  4 * 3600_000,   // Sentiment Extremes - all 3 indicators aligned
  squeeze:      4 * 3600_000,   // Squeeze/Flush threshold alert per coin per direction
  distribution:  4 * 3600_000,   // Distribution - big players taking profit into strength
};

/* ── Concurrency limiter - runs tasks in chunks to avoid ETIMEDOUT under Render free tier ── */
async function runBatched<T>(tasks: Array<() => Promise<T>>, batchSize = 5): Promise<T[]> {
  const results: T[] = [];
  for (let i = 0; i < tasks.length; i += batchSize) {
    const chunk = tasks.slice(i, i + batchSize);
    results.push(...await Promise.all(chunk.map(t => t())));
  }
  return results;
}

/* ── Session helpers ──
 *
 * ONE DEFINITION OF THE SESSIONS (#1651 time hunt, PM ruling 2026-12-10). This file used to keep its own hours, written as UTC plus 8 (London from 07:00 to 13:30 UTC,
 * "NY" from 13:30 to 20:00), which agreed with neither the Hours page nor daylight saving: at 11:00 UTC the alert said "London" while the Hours page showed no window.
 * The tag now comes from lib/session.ts, the same windows the Hours page, the countdown and the journal use, with New York and London on their own clocks. */
function isHighActivity(): boolean {
  return isNyActivityHours(new Date());
}
function getSession(): string {
  return sessionStamp(new Date());
}
/* ── Per-recipient alert timestamps ──────────────────────────────────────────
   Message bodies are built once and fanned out to many chat IDs, so the time
   in them can't be baked in per recipient at build time. Instead bodies carry
   TIME_TOKEN, and tg() swaps in each recipient's own local time right before
   sending - grouping chat IDs by timezone so one Telegram call still covers
   everyone who shares a zone, exactly as the mute-subset grouping already does.

   CHAT_TZ is module scope because tg() is called from ~15 places that have no
   reason to know about timezones. It's rebuilt from the same user_settings
   rows at the top of every run, so a concurrent invocation can only ever
   overwrite it with equivalent data. */
const TIME_TOKEN = '__ALERT_TIME__';
const CHAT_TZ = new Map<string, string | null>();
/* Each chat's language (user_settings.language) and the label tables for the languages present, rebuilt every run like CHAT_TZ (#1651). tg() renders each
   message in its reader's language (lib/telegramI18n.ts). A chat not in the map, or a failed label read, gets English. */
const CHAT_LANG = new Map<string, TgLocale>();
let TG_LABELS = new Map<TgLocale, Record<string, string> | null>();
/* Paused, snoozed or in quiet hours (lib/alertQuiet.ts): no Telegram alert of any kind (price alerts included) and no Web Push signal. Rebuilt every run like CHAT_TZ. */
let HELD_USERS = new Set<string>();

/* A POINT IN THE PAST, IN THE RECIPIENT'S OWN CLOCK (hunt D4): a price alert says when the target was touched. The body carries alertAtToken(ms) and tg() swaps in that
   moment on each recipient's clock, like TIME_TOKEN does for "now". It used to print "at 06:02 UTC" next to a stamp in the reader's own zone (OWNER-RULES 27). */
const alertAtToken = (ms: number): string => `__ALERT_AT_${Math.round(ms)}__`;
const ALERT_AT_RE = /__ALERT_AT_(\d+)__/g;
function alertTimeIn(timeZone: string | null, atMs: number = Date.now()): string {
  // Unknown timezone (never opened the web app, or an older row) -> UTC, and
  // say so, rather than silently implying it's the reader's local time.
  if (!timeZone) {
    return new Date(atMs).toLocaleString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }) + ' UTC';
  }
  try {
    return new Date(atMs).toLocaleString('en-GB', {
      timeZone, hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    });
  } catch {
    // Bad/unknown IANA name stored - never let a formatting error kill an alert.
    return new Date(atMs).toLocaleString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }) + ' UTC';
  }
}

/* checkDailySummary's per-recipient window check. The clock reading itself moved to lib/dailySummaryPrefs.ts (localDateTime /
 * summaryDueNow, QA F1) with the same UTC fallback; the reasoning for that fallback stays here, beside CHAT_TZ.
 *
 * AN UNKNOWN TIMEZONE FALLS BACK TO UTC, AND THAT IS A DELIBERATE BEHAVIOUR CHANGE.
 *
 * It was the operator's own zone, and the comment here argued for it: that zone was the historical
 * anchor before per-user timezones existed, so falling back to it gave a recipient we cannot place
 * "exactly the behavior they already had". That reasoning was sound and it is overruled - the owner,
 * 2026-10-31: "don't mention where is the server and where country I live."
 *
 * WHAT IT COSTS, stated rather than discovered: a subscriber who never set a timezone had their
 * "7am summary" land at 07:00 in the operator's zone and will now get it at 07:00 UTC - eight hours
 * later. Nobody's summary stops arriving and nobody gets two.
 *
 * WHY UTC RATHER THAN ANOTHER GUESS: it is the only neutral answer. Any real zone is a guess about
 * where someone lives, and picking one because it is where WE are is the thing being removed. A
 * recipient who sets their timezone is unaffected - this is only the default. A zone Intl rejects
 * also falls back to UTC, for the same reason.
 *
 * Kept, though checkDailySummary now reads the clock through summaryDueNow: __tests__/briefingDominanceFngH23 B4 pins its h23 form. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function localHourMinute(timeZone: string | null, d: Date): { hour: number; min: number } {
  const read = (zone: string) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(d);
    return {
      hour: Number(parts.find(p => p.type === 'hour')?.value ?? '0'),
      min:  Number(parts.find(p => p.type === 'minute')?.value ?? '0'),
    };
  };
  try {
    return read(timeZone || 'UTC');
  } catch {
    return read('UTC');
  }
}

/* ── Telegram send ── */
/* Per-run delivery tally. Reset at the top of the handler, read at the end.
   Module-level because tg() is called from a dozen check functions that have
   no reason to thread a counter through their signatures - same shape as the
   dedup maps above, and with the same caveat: it survives between requests in
   a warm process, hence the explicit reset rather than lazy init. */
const sendTally = { ok: 0, failed: 0, paused: false, reasons: new Set<string>() };

/* #1667: triggered price alerts whose message has not landed yet, by alert id, with the message and its backoff (lib/priceAlertDelivery.ts).
   Process memory, like the tally above: a restart drops them, and the still-active alert fires again on its next touch. Bounded by the
   active alerts - entries for alerts that are gone are pruned on every run. */
/** What a hold owes: the touch, and the target / direction it was for (an edited alert drops its hold). */
interface HeldTouch { target: number; direction: string; level: number; atMs: number; /** X2: was the crossing seen (lib/priceAlertEval.ts crossingSeen); absent = seen (a wick, or a hold from before) */ seen?: boolean | null }
const PRICE_ALERT_PENDING = new Map<number, PendingDelivery<HeldTouch>>();
/** Alerts whose message LANDED but whose switch-off write failed. They are not sent again while they are here; each run retries the write first. Process memory like the holds above: a restart drops it and the still-active alert fires
 *  once more, which is the most a database outage can now cost (it used to be a repeat on every 5-minute tick for as long as the outage lasted). */
const PRICE_ALERT_OFF_PENDING = new Set<number>();

function resetSendTally(): void {
  sendTally.ok = 0;
  sendTally.failed = 0;
  sendTally.paused = false;
  sendTally.reasons.clear();
}

/* #1667: what one call delivered, per recipient chat, so a caller that must know (price alerts) can tell "sent", "failed" and "paused"
   apart. Every other caller still ignores it, as before. */
/* A FAILED SEND IS RETRIED BEFORE IT COUNTS AS FAILED (owner sweep 2026-11-18). Prod logged "fetch failed: TypeError" to api.telegram.org
   (transient network) and those alerts were simply lost. Up to 3 attempts for a network error, a 429 (waiting Telegram's own retry_after,
   at most 10 s) or a 5xx; a 4xx answer (blocked bot, chat not found) is final at once. Returns the last Response; throws only when
   every attempt was a network error. */
export const TG_SEND_ATTEMPTS = 3;
export function tgRetryDelayMs(attempt: number, status: number | null, retryAfterS: number | null): number | null {
  if (attempt >= TG_SEND_ATTEMPTS) return null;
  if (status === 429) return Math.min(10_000, Math.max(1_000, (retryAfterS ?? 1) * 1000));
  if (status === null || status >= 500) return 1_000 * 2 ** (attempt - 1);
  return null;
}
/* ONLY A SEND THAT NEVER LEFT IS RETRIED (PM, review of #2567). Telegram's sendMessage has no idempotency key, so a request that timed out AFTER Telegram
   accepted it would be delivered twice by a retry. A thrown error is retried only when it failed before the request went out: DNS, refused or unreachable
   connection, or a bare "fetch failed" with no socket code. An AbortSignal timeout, an abort, or a socket reset mid-request is final and counts as failed
   (delivery unknown). The cost: a timeout that in fact never reached Telegram is lost instead of retried. */
const PRE_SEND_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
type SendCause = { code?: unknown; name?: unknown; syscall?: unknown; errors?: unknown };
function failedBeforeSend(e: unknown): boolean {
  if (!(e instanceof Error) || e.name === 'TimeoutError' || e.name === 'AbortError') return false;
  const cause = e.cause as SendCause | undefined;
  /* ROW 347 (live 30 and 31 Dec: "fetch failed" with no retry, the alert 5 to 10 minutes late). api.telegram.org has an IPv4 and an IPv6 address; Node tries
     them in turn (autoSelectFamily) and, when none connects, fetch's cause is an AggregateError (code ETIMEDOUT) holding one error per address. Shown on
     Node 24.14.1 with a host whose first address never answers and whose second has no route: inner errors "connect ETIMEDOUT" and "connect ENETUNREACH",
     both syscall "connect". When EVERY inner error failed in connect, no request left, so it is retried like any other pre-send failure. */
  const inner = Array.isArray(cause?.errors) ? (cause.errors as Array<{ syscall?: unknown } | null>) : null;
  if (inner && inner.length > 0) return inner.every(i => i?.syscall === 'connect');
  /* one address that failed in connect (refused, timed out, unreachable): nothing left either. A reset or a timeout after the connection stays final. */
  if (cause?.syscall === 'connect' && typeof cause.code === 'string') return true;
  const code = cause?.code;
  if (typeof code === 'string') return PRE_SEND_CODES.has(code);
  return e instanceof TypeError && /fetch failed/i.test(e.message);
}
/** ROW 347: the recorded reason names the cause, so "fetch failed" never stands alone: its code (or name) and, for the address race, each address's code.
 *  Codes only: no address, no chat id, no token. */
function sendErrorReason(e: unknown): string {
  const base = healthError(e);
  const cause = (e instanceof Error ? e.cause : undefined) as SendCause | undefined;
  if (!cause) return base;
  const head = typeof cause.code === 'string' ? cause.code : typeof cause.name === 'string' ? cause.name : 'unknown cause';
  const inner = Array.isArray(cause.errors) ? [...new Set((cause.errors as Array<{ code?: unknown } | null>).map(i => (typeof i?.code === 'string' ? i.code : '?')))] : [];
  return `${base} (${head}${inner.length ? `: ${inner.join(', ')}` : ''})`;
}

async function sendWithRetry(token: string, chatId: string, body: string, replyMarkup?: TgReplyMarkup): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    let res: Response | null = null;
    let err: unknown = null;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: body, parse_mode: 'HTML', ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) { err = e; }
    if (res?.ok) return res;
    if (err && !failedBeforeSend(err)) throw err; // a timeout may have been delivered: never resend it (see failedBeforeSend)
    let retryAfter: number | null = null;
    if (res?.status === 429) {
      retryAfter = await res.clone().json().then((d: { parameters?: { retry_after?: number } }) => Number(d?.parameters?.retry_after) || null, () => null);
    }
    const wait = tgRetryDelayMs(attempt, res ? res.status : null, retryAfter);
    if (wait === null) { if (res) return res; throw err; }
    await new Promise(r => setTimeout(r, wait));
  }
}

/** Buttons under a message (lib/alertTypeMute.ts typeMuteKeyboard): only the OI / CVD / rapid-move alerts carry any. */
type TgReplyMarkup = { inline_keyboard: { text: string; callback_data?: string; url?: string }[][] };

/** tg's answer: the counts, and which chats the message reached, so a caller can start a cooldown only for them (the last bug-list row, PM 2026-12-25). */
type TgResult = SendResult & { delivered: string[]; notReceived: string[] };
/* ROW 354: past its pass's deadline no new message starts (it is neither sent nor counted as failed); one already on its way is noted, so the deadline awaits it. */
function tg(token: string, chatId: string | string[], text: string, replyMarkup?: TgReplyMarkup | null, userText?: readonly string[]): Promise<SendResult> {
  if (!sendAllowed()) return Promise.resolve({ sent: 0, failed: 0, paused: false, delivered: [], notReceived: [] } as TgResult);
  return trackSend(tgSend(token, chatId, text, replyMarkup, userText));
}
async function tgSend(token: string, chatId: string | string[], text: string, replyMarkup?: TgReplyMarkup | null, userText?: readonly string[]): Promise<SendResult> {   // it also carries `delivered` (TgResult)
  // Send-only kill switch (/ops/config) - detection/tracking above this call
  // keeps running either way, only the actual outbound message stops.
  if (!(await isFeatureEnabled('telegram'))) { sendTally.paused = true; return { sent: 0, failed: 0, paused: true, delivered: [], notReceived: [] } as TgResult; }
  /* `notReceived`: chats that SURELY did not get it (Telegram refused, or every attempt failed before the request left). A timeout or a reset mid-request may
     have been delivered, so it is in neither list: owing it again could send it twice (failedBeforeSend). */
  const result: TgResult = { sent: 0, failed: 0, paused: false, delivered: [], notReceived: [] };

  const ids = Array.isArray(chatId) ? chatId : [chatId];
  // One rendered body per distinct timezone and language among these recipients.
  const byZone = new Map<string, { tz: string | null; lang: TgLocale; ids: string[] }>();
  for (const id of ids) {
    const tz = CHAT_TZ.get(id) ?? null;
    const lang = CHAT_LANG.get(id) ?? 'en';
    const k = `${tz ?? ''}|${lang}`;
    const bucket = byZone.get(k);
    if (bucket) bucket.ids.push(id); else byZone.set(k, { tz, lang, ids: [id] });
  }
  // Still fire-and-forget for the CALLER - a failed send must never abort the
  // rest of a run. But it is no longer silent. This used to be a bare
  // Promise.all inside `catch {}` that ignored the response entirely, so the
  // whole class of failures Telegram reports as a resolved non-2xx - bot
  // blocked by the user, chat not found, unparseable HTML in the body - was
  // indistinguishable from a successful delivery. Nothing anywhere recorded
  // whether a message actually landed.
  /* A MESSAGE WITH A BROKEN NUMBER IS NOT SENT (owner sweep 2026-11-18): a malformed exchange row printed "NaN%" to users. A body carrying
     NaN, Infinity, undefined, a null in a number position ($null, null%, ": null") or [object ...] is held back, counted as failed with its reason,
     and (for a signal) retried next run. A plain word "null" is allowed: a news headline can say "declared null and void" (QA review of #2560). */
  /* THE GUARD READS OUR TEXT, NOT THE CUSTOMER'S (hunt D2): a price alert carries the customer's own note, and a note of `null`, `undefined` or `NaN` (the body reads "Note: null")
     matched the guard and held the alert back for ever, failing every run. `userText` lists the pieces a person typed; they are taken out before the scan. */
  let scanned = text;
  for (const u of userText ?? []) if (u) scanned = scanned.split(u).join('');
  if (/\bNaN\b|\bInfinity\b|\bundefined\b|\$null\b|\bnull%|:\s*null\b|\[object /.test(scanned)) {
    sendTally.failed += ids.length; result.failed += ids.length;
    sendTally.reasons.add('malformed message held back (NaN/undefined)');
    return result;
  }
  const deadChats = new Set<string>();
  await Promise.all([...byZone.values()].flatMap(({ tz, lang, ids: zoneIds }) => {
    const stamped = text.includes(TIME_TOKEN) ? text.replaceAll(TIME_TOKEN, alertTimeIn(tz)) : text;
    const timed = stamped.includes('__ALERT_AT_') ? stamped.replace(ALERT_AT_RE, (_m, ms: string) => alertTimeIn(tz, Number(ms))) : stamped;
    // In the reader's language (#1651): fixed English fragments only; numbers, coins and HTML are untouched, and English is unchanged.
    const labels = TG_LABELS.get(lang) ?? null;
    const body = localizeTelegram(timed, lang, labels);
    const markup = localizeKeyboard(replyMarkup ?? undefined, lang, labels) ?? undefined;
    return zoneIds.map(async id => {
      try {
        const res = await sendWithRetry(token, id, body, markup);
        if (res.ok) { sendTally.ok++; result.sent++; result.delivered.push(id); return; }
        sendTally.failed++; result.failed++; result.notReceived.push(id);
        // description is Telegram's own reason ("chat not found", "bot was
        // blocked by the user") and is what makes the /ops entry actionable.
        const why = await res.json().then(
          (d: { description?: string }) => d?.description ?? `HTTP ${res.status}`,
          () => `HTTP ${res.status}`,
        );
        sendTally.reasons.add(why);
        if ((res.status === 403 || res.status === 400) && isDeadChatReason(why)) deadChats.add(id);
      } catch (e) {
        sendTally.failed++; result.failed++;
        if (failedBeforeSend(e)) result.notReceived.push(id);
        sendTally.reasons.add(sendErrorReason(e));
      }
    });
  }));
  /* A CHAT THAT CAN NEVER RECEIVE AGAIN IS UNLINKED (C1). It used to stay linked: Alerts said "connected" and every cron run kept failing the same send. Now the link is cleared (user_settings.telegram_chat_id = null),
     so the Settings status reads not connected and the person can link again; the reason still goes to the send tally. Best effort: a failure here is reported and never aborts the run. */
  /* PM's review of #3618: a chat lib/telegramDeadChat.ts treats as gone (blocked bot, chat not found) is unlinked below and never owed a message. */
  if (deadChats.size > 0) result.notReceived = result.notReceived.filter(id => !deadChats.has(id));
  if (deadChats.size > 0) {
    for (const c of deadChats) noteChatRevoked(c);   // a chat that can never receive is not re-linked by an Undo (#3622)
    try {
      const { error } = await getSupabaseAdmin().from(T.user_settings).update({ telegram_chat_id: null }).in('telegram_chat_id', [...deadChats]);
      if (error) throw new Error(error.message);
    } catch (e) { sendTally.reasons.add(`unlink failed: ${healthError(e)}`); }
  }
  return result;
}

/* ════════════════════════════════════════
   FLUSH - group signals by coin, send single or confluence
   Per-recipient mute-aware: recipients are grouped by which subset of a
   coin's fired entries they're actually eligible for (ruleKey/coin:/dir:
   mutes), so a confluence message only bundles what each person opted into.
   In the common case (nobody's muted anything) every recipient shares one
   group, so this collapses to exactly the old one-message-per-coin behavior.
   ════════════════════════════════════════ */

async function flushSignals(
  token: string,
  recipients: Recipient[],
  mutedByUser: Map<string, Set<string>>,
  thresholdsByUser: Map<string, UserThresholds>,
  stamp: string,
  queue: SignalEntry[],
): Promise<number> {
  // Returns how many queued entries were eligible for at least one recipient,
  // for the run's log line. Computed HERE rather than re-derived at the call
  // site so there is one filter, not two that can drift apart - the whole point
  // of the number is to be trustworthy when sent=0.
  if (queue.length === 0 || recipients.length === 0) return 0;

  // Group by coin
  const byCoin = new Map<string, SignalEntry[]>();
  for (const e of queue) {
    const arr = byCoin.get(e.coin) ?? [];
    arr.push(e);
    byCoin.set(e.coin, arr);
  }

  // Entries eligible for at least one recipient, deduped across coins and
  // recipients - two users eligible for the same entry is one entry, not two.
  const eligibleEntries = new Set<SignalEntry>();

  await Promise.all([...byCoin.entries()].map(async ([coin, entries]) => {
    // Group recipients by the exact subset of this coin's entries they're
    // eligible for (identical mute config + threshold -> identical subset ->
    // one send).
    const groups = new Map<string, { entries: SignalEntry[]; chatIds: string[]; userIds: string[] }>();
    for (const r of recipients) {
      const eligible = entries.filter(e =>
        isEligibleFor(mutedByUser, r.userId, e) && passesThreshold(e, thresholdsByUser.get(r.userId))
        && !(e.cooldown && onCooldown(`${e.cooldown.key}:${r.userId}`, e.cooldown.ms))
        && (!e.owed?.only || e.owed.only.has(r.chatId)));
      for (const e of eligible) eligibleEntries.add(e);
      if (eligible.length === 0) continue;
      /* the filter mode is part of an entry's identity (PM's review, 2026-12-25): a default and an Anti-Chop entry with the same rule and side carry different prices, so their recipients never share one message */
      const sig = eligible.map(e => e.ruleKey + '_' + (e.dir ?? '') + (e.antiChopMode === undefined ? '' : e.antiChopMode ? '_ac' : '_df')).join('|');
      if (!groups.has(sig)) groups.set(sig, { entries: eligible, chatIds: [], userIds: [] });
      groups.get(sig)!.chatIds.push(r.chatId);
      groups.get(sig)!.userIds.push(r.userId);
    }
    /* After a delivered message: the per-recipient cooldowns of what it carried start (see SignalEntry.cooldown). */
    const startCooldowns = (elig: SignalEntry[], userIds: string[]) => {
      for (const e of elig) if (e.cooldown) for (const u of userIds) markSent(`${e.cooldown.key}:${u}`);
    };

    const label = LABELS[coin] ?? coin.toUpperCase();

    await Promise.all([...groups.values()].map(async ({ entries: elig, chatIds, userIds }) => {
      /* The cooldown starts only for the people whose chat received the message: a chat whose send failed gets the next alert (chatIds and userIds are pushed together). */
      const reachedUsers = (r: SendResult) => userIds.filter((_, i) => ((r as Partial<TgResult>).delivered ?? []).includes(chatIds[i]));
      /* The owed ledger: a chat that received it owes nothing more; a chat that surely did not is owed it until the signal's age limit. */
      const settleOwed = (r: SendResult) => {
        const t = r as Partial<TgResult>;
        for (const e of elig) if (e.owed) { clearOwed(e.owed.key, t.delivered ?? []); addOwed(e.owed.key, t.notReceived ?? [], e.owed.until); }
      };
      if (elig.length === 1) {
        // Single signal - send as-is
        const r = await tg(token, chatIds, elig[0].body, typeMuteKeyboard([elig[0].ruleKey]));
        if (r.sent > 0) { elig[0].onSent?.(); startCooldowns(elig, reachedUsers(r)); }
        settleOwed(r);
        return;
      }

      // Confluence - 2+ signals this group is eligible for on this coin
      const bullets = elig.map(e => `• ${e.title}`).join('\n');
      /* "Aligned" only when they point the same way (owner sweep 2026-11-18): a long and a short together are N signals, not a confluence. */
      const dirs = new Set(elig.map(e => e.dir).filter(Boolean));
      const head = dirs.size > 1 ? `${elig.length} Signals (mixed directions)` : `${elig.length} Signals Aligned`;
      const r = await tg(token, chatIds,
        `🔀 <b>${label} - ${head}</b>\n\n` +
        `${bullets}\n\n` +
        `<i>${stamp}</i>`,
        typeMuteKeyboard(elig.map(e => e.ruleKey)),
      );
      if (r.sent > 0) { for (const e of elig) e.onSent?.(); startCooldowns(elig, reachedUsers(r)); }
      settleOwed(r);
    }));
  }));

  return eligibleEntries.size;
}

/* ════════════════════════════════════════
   SHARED: Fetch funding rates + spot prices
   ════════════════════════════════════════ */
interface BBTicker  { symbol: string; fundingRate: string; fundingIntervalHour?: string }

/* #1266: the owner's rule ("if bybit can do the job then remove binance")
 * applied in full. Bybit is now the PRIMARY (only) source for every coin
 * whose funding interval matches Binance's - verified live against both
 * APIs for all 43 shared coins: 42 matched exactly (mostly 8h, several
 * genuine 4h symbols agreeing on both venues), one didn't. GMT is that one
 * exception (Binance 4h, Bybit 8h) - a Bybit-sourced rate for GMT is an
 * independently-formed number from a market on a different settlement
 * cadence, not a scaled version of Binance's, so it is not safe to splice
 * in. FET has no Bybit linear perp at all (lib/coins.ts). Both exceptions
 * read Binance instead, same "documented single-coin exception" shape as
 * checkWhales/checkOISpike's own FET branch (#1287). No fallback either
 * way, on purpose: this is a source SWITCH, not primary+backup - a partial
 * fallback here would reintroduce the exact cross-venue splicing #1240's
 * shape exists to avoid. */
const BINANCE_ONLY_FR_COINS = new Set(['gmt', 'fet']);

async function fetchAllFR(skipCounts: SkipCounts): Promise<Record<string, number | null>> {
  const result: Record<string, number | null> = {};
  COINS.forEach(c => (result[c] = null));
  const [bbR, bnR] = await Promise.allSettled([
    exchangeFetch('https://api.bybit.com/v5/market/tickers?category=linear', { cache: 'no-store', signal: AbortSignal.timeout(7_000) }),
    /* The premium index rows are one read shared with the funding table (lib/binancePremiumIndex.ts; this pass never reads that route). The pass waits for them at most 7 s, as it waited for its own read. */
    (() => {
      let t: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => { t = setTimeout(() => reject(new Error('binance premiumIndex: no answer within 7 s')), 7_000); });
      return Promise.race([readBinancePremiumIndex(), late]).finally(() => clearTimeout(t));
    })(),
  ]);
  if (bbR.status === 'fulfilled' && bbR.value.ok) {
    const d = await bbR.value.json() as { result?: { list?: BBTicker[] } };
    for (const item of d.result?.list ?? []) {
      const coin = Object.entries(BYBIT_PERP).find(([, s]) => s === item.symbol)?.[0];
      if (coin && !BINANCE_ONLY_FR_COINS.has(coin) && item.fundingRate) result[coin] = parseFloat(item.fundingRate) * fundingScaleTo8h(item.fundingIntervalHour);   // per 8 hours, like the page (S10)
    }
  } else {
    // One shared upstream call feeding every migrated coin's funding rate -
    // a single event, not one per coin, same as fetchSpotPrices below.
    noteSkip(skipCounts, 'bybit');
  }
  if (bnR.status === 'fulfilled') {
    const d = bnR.value;
    /* GMT is a 4-hour contract on Binance (the comment above): its rate is scaled to 8 hours by Binance's own interval, like every other rate here (lib/fundingInterval.ts). Intervals unreadable: the coin stays null (no alert on a
       figure whose unit is unknown), never an assumed 8 hours. */
    let intervals: Record<string, number> | null = null;
    try { intervals = await getBinanceFundingIntervals(); } catch { noteSkip(skipCounts, 'binance'); }
    for (const item of d) {
      const coin = Object.entries(BINANCE_PERP).find(([, s]) => s === item.symbol)?.[0];
      if (coin && BINANCE_ONLY_FR_COINS.has(coin) && intervals) {
        const fr = parseFloat(item.lastFundingRate);
        if (Number.isFinite(fr)) result[coin] = fr * fundingScaleTo8h(intervals[item.symbol]);
      }
    }
  } else {
    // GMT and FET's only source - a Binance failure here is a real skip for
    // exactly those two coins, not covered by Bybit at all.
    noteSkip(skipCounts, 'binance');
  }
  return result;
}

/* #1266 step 2: moved off Binance entirely - checkPriceAlerts is the most
 * literal "the number must be right" check in this file, and it, along with
 * checkOISpike's price display, previously read Binance spot. Now reads
 * Bybit spot (or linear for TAO, the one coin with no Bybit spot) via
 * bybitSpotOrLinear, one bulk call per category rather than per coin -
 * Bybit's v5/market/tickers takes no `symbol` and returns every listing in
 * that category in one request, the same shape #1236's snapshot route
 * fallback already established for tickers. */
/** How old the exchange's own response time may be before its prices are not used (hunt D1). */
const PRICE_MAX_AGE_MS = 3 * 60_000;
async function fetchSpotPrices(skipCounts: SkipCounts): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const bySpotSym  = new Map<string, string>(); // Bybit spot symbol -> coin
  const byLinSym   = new Map<string, string>(); // Bybit linear symbol -> coin (TAO only, today)
  for (const coin of Object.keys(BINANCE_SYMS)) {
    const target = bybitSpotOrLinear(coin);
    if (!target) continue;
    (target.category === 'spot' ? bySpotSym : byLinSym).set(target.symbol, coin);
  }
  /* #1626: the loop above only visits Binance-listed coins, so the coins that exist ONLY on Bybit (hype, pepe, bonk, xau, spx) never got a price here
     and a price alert on them could never fire. They are read from Bybit's linear (perp) ticker, the market the app itself shows for them. */
  for (const coin of Object.keys(BYBIT_SYMS)) {
    if (bybitSpotOrLinear(coin)) continue;
    byLinSym.set(BYBIT_SYMS[coin], coin);
  }

  const [spotRes, linRes] = await Promise.all([
    fetchOrSkip('https://api.bybit.com/v5/market/tickers?category=spot', { cache: 'no-store', signal: AbortSignal.timeout(7_000) }, skipCounts, 'bybit'),
    byLinSym.size > 0
      ? fetchOrSkip('https://api.bybit.com/v5/market/tickers?category=linear', { cache: 'no-store', signal: AbortSignal.timeout(7_000) }, skipCounts, 'bybit')
      : Promise.resolve(null),
  ]);

  /* A PRICE IS A NUMBER ABOVE ZERO, AND FRESH (hunt D1). `if (item.lastPrice)` let the string "0" through (a halted or delisted pair reports 0), and a price of 0 satisfies every
     "below" alert on that coin. A value that is not finite, or not above zero, is no price at all (the coin is skipped this run), and a whole response whose own server time is
     older than PRICE_MAX_AGE_MS is not trusted (a stale cache in front of the exchange). */
  const usable = (raw: string | undefined, factor: number): number | null => {
    const n = parseFloat(raw ?? '') * factor;
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const fresh = (d: { time?: number }): boolean => typeof d.time !== 'number' || Math.abs(Date.now() - d.time) <= PRICE_MAX_AGE_MS;
  try {
    if (spotRes) {
      const d = await spotRes.json() as { time?: number; result?: { list?: Array<{ symbol: string; lastPrice: string }> } };
      if (fresh(d)) {
        for (const item of d.result?.list ?? []) {
          const coin = bySpotSym.get(item.symbol);
          const n = coin ? usable(item.lastPrice, 1) : null;
          if (coin && n != null) out[coin] = n;
        }
      }
    }
    if (linRes) {
      const d = await linRes.json() as { time?: number; result?: { list?: Array<{ symbol: string; lastPrice: string }> } };
      if (fresh(d)) {
        for (const item of d.result?.list ?? []) {
          const coin = byLinSym.get(item.symbol);
          // 1000PEPE / 1000BONK quote per 1000 tokens: bring them to a per-token price like every other surface (lib/coins.ts symbolDenominationFactor).
          const n = coin ? usable(item.lastPrice, symbolDenominationFactor(item.symbol)) : null;
          if (coin && n != null) out[coin] = n;
        }
      }
    }
  } catch { /* whatever parsed before the throw is still returned below */ }
  return out;
}

/* #1651, FASTER ALERT CHECKING: A CLOSED CANDLE CANNOT CHANGE, SO IT IS ASKED FOR ONCE.
 *
 * checkRSI reads 300 hourly candles per coin and checkRapidMove 25 candles per coin per frame, every five minutes, from one IP,
 * whether or not anyone is looking. Bybit has no bulk klines endpoint (its bulk tickers call already carries every coin's price,
 * and fetchSpotPrices uses it), so the saving is in not re-asking for what is final: only the candle still FORMING moves, and that
 * candle's price is already in the bulk `prices` map. lib/ribbonCandles.ts does the same for the EMA and structure scans.
 *
 * The cache holds the CLOSED candles of one (category, symbol, interval) until the forming candle's own end time, then lapses and
 * the next read refetches. It lives in this process's memory: a restart empties it and the next pass simply asks again, so it can
 * only make a pass slower, never wrong. Concurrent readers of one key share a single request. A failed read is never cached.
 *
 * COUNTERS, reset at the start of every pass and reported in the log line and the JSON response (`bybitKlineCalls`,
 * `candleCacheHits`): klines requests actually made to Bybit this pass, and reads served from the cache. */
const runCounters = { bybitKlineCalls: 0, candleCacheHits: 0 };
/* One request per coin per pass for Bybit's 5-minute open-interest series: checkOISpike and checkDistribution asked for the same URL
   (same symbol, intervalTime=5min, limit=13) independently. Cleared with the counters at the start of every pass. */
const bybitOi5mThisPass = new Map<string, Promise<{ result?: { list?: Array<Record<string, unknown>> } } | null>>();
/* Row 225: ONE read per coin per pass of the Binance futures 15-minute candles both CVD readings take (lib/cvdRule.ts): the hourly
   divergence (checkCVD) and the 12-hour "sellers into strength" (checkDistribution). The same candles and the same rule as the site's
   snapshot, so the alert and the chip cannot disagree. 49 rows: the 48 closed ones of the 12-hour window, and the forming one. */
const futures15mThisPass = new Map<string, Promise<unknown[][] | null>>();
function futures15m(sym: string): Promise<unknown[][] | null> {
  let p = futures15mThisPass.get(sym);
  if (!p) {
    p = exchangeFetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=15m&limit=${SELLERS_WINDOW_CANDLES + 1}`,
      { cache: 'no-store', signal: AbortSignal.timeout(8_000) })
      .then(async r => (r.ok ? (await r.json()) as unknown[][] : null))
      .then(rows => (Array.isArray(rows) ? rows : null))
      .catch(() => null);
    futures15mThisPass.set(sym, p);
  }
  return p;
}
/* Where each coin and timeframe's Buy / Sell or structure candle set came from this pass (one entry per coin and timeframe, so the two scans
   reading the same set count once), for the [alert] line's `candles=` part. */
const candleVenueThisPass = new Map<string, string>();
const VENUE_TAG: Record<string, string> = { 'binance-futures': 'bnf', bybit: 'bybit', okx: 'okx' };
function noteCandleVenue(coin: string, tf: string, nowMs: number): void {
  const v = heldCandleVenue(coin, tf as EMASignalTF, nowMs);
  candleVenueThisPass.set(`${coin}|${tf}`, v ? (VENUE_TAG[v] ?? v) : 'none');
}
function candleVenueCounts(): Record<string, number> {
  const out: Record<string, number> = { bnf: 0, bybit: 0, okx: 0, none: 0 };
  for (const v of candleVenueThisPass.values()) out[v] = (out[v] ?? 0) + 1;
  return out;
}
function resetRunCounters(): void {
  candleVenueThisPass.clear();
  runCounters.bybitKlineCalls = 0;
  runCounters.candleCacheHits = 0;
  bybitOi5mThisPass.clear();
  futures15mThisPass.clear();
  passBybit.refused = {}; passBybit.retried = 0; passBybit.rescued = 0; passBybit.fallbackOkx = 0; passBybit.sleptMs = 0;
  passBybit.startedAt = Date.now(); passBybit.wakeUntil = 0; passBybit.wakeQueued = 0;
}

/* #3407: ABOUT 30% OF PASSES SKIPPED BYBIT, AND IT WAS A RATE LIMIT, NOT A BLOCK. Production's `bybit:breaker` row reads "rate limit inside a 200; bybit calls paused for 5 s": Bybit answers HTTP 200 with
   retCode 10006 or 10018 in the body when we go over its per-IP window, and the guard (lib/exchangeGuard.ts) then refuses every Bybit call for 5 s without touching the network. A pass fires up to ~200 Bybit calls
   at once, so a pause landed inside it and every call that arrived during it was counted as a skip: whole families of Bybit-sourced coins were not evaluated and an alert a user had set did not fire. The
   refusals were never 403 (geo) and never a long breaker; they were a few seconds of "slow down".
   WHAT IS DONE NOW, in this order, per call: (1) wait out the pause the guard names (at most 8 s, plus a little jitter so the whole pass does not wake together) and ask again, up to twice; a real breaker (minutes) is not waited for.
   (2) For a CANDLE read still refused, the same candles from OKX (the venue the chart's own fallback uses), so the pass completes; only a call both venues refused is a skip. (3) Whatever happened is counted
   and written into the `alert:pass` health detail, so a pass that needed either is visible and a pass that still missed says so. Waiting is bounded in real time per pass and wakes in groups (row 294, below). */
const passBybit = { refused: {} as Record<string, number>, retried: 0, rescued: 0, fallbackOkx: 0, sleptMs: 0, startedAt: Date.now(), wakeUntil: 0, wakeQueued: 0 };
const BYBIT_RETRY_MAX_WAIT_MS = 8_000;
const BYBIT_RETRIES = 2;
/* THE WAITING BUDGET IS REAL TIME (row 294). It was a SUM of every caller's pause against 60 s, but the callers wait at the same moment: eleven or twelve
   5-second waits used it up in five seconds of real time, and every later call broke out at once into a skip or OKX. Now a call may wait only while its wait
   (and its place in the restart below) ends by BYBIT_WAIT_UNTIL_MS after the pass began. The ceiling is the host's 30 s per request, which the other
   scheduled routes keep at 28 s; a full-hour pass takes about 23 s with no waiting, so waits end by 20 s and leave the rest of the pass its time. */
const BYBIT_WAIT_UNTIL_MS = 20_000;
/* After a pause the waiting calls start again in small groups, not all at once, so their own burst does not cause the next pause: the n-th call woken by
   one pause goes BYBIT_WAKE_GAP_MS later for every BYBIT_WAKE_GROUP calls before it. Each call still asks at most 1 + BYBIT_RETRIES times, as before. */
/* The longest the RSI and rapid-move checks wait for the whale and open-interest reads to settle before they start anyway (runAlerts). */
const FIRST_READS_MAX_WAIT_MS = 6_000;
const BYBIT_WAKE_GROUP = 4;
const BYBIT_WAKE_GAP_MS = 300;
const BYBIT_LIMIT_BODY = /^\s*\{\s*"retCode"\s*:\s*100(06|18)\b/;
const sleepMs = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
function noteBybitRefusal(kind: string): void { passBybit.refused[kind] = (passBybit.refused[kind] ?? 0) + 1; }

/** One Bybit GET through the shared guard, waiting out a rate-limit pause and asking again. `res` is null when it was still refused (or failed some other way: no retry for those). The body of a good answer is read once and handed back as a fresh Response. */
async function bybitGet(url: string, opts: RequestInit): Promise<{ res: Response | null; kind: string | null }> {
  let kind: string | null = null;
  for (let attempt = 0; attempt <= BYBIT_RETRIES; attempt++) {
    try {
      const r = await exchangeFetch(url, { ...opts, signal: AbortSignal.timeout(7_000) });
      if (!r.ok) {
        kind = `http-${r.status}`; noteBybitRefusal(kind);
        if (r.status !== 429) return { res: null, kind };
      } else {
        const text = await r.text();
        if (!BYBIT_LIMIT_BODY.test(text.slice(0, 64))) {
          if (attempt > 0) passBybit.rescued += 1;
          return { res: new Response(text, { status: 200 }), kind: null };
        }
        kind = 'rate-limit-in-200'; noteBybitRefusal(kind);
      }
    } catch (e) {
      const st = (e as { status?: unknown } | null)?.status;
      kind = st === 429 ? 'paused-429' : typeof st === 'number' ? `http-${st}` : 'network';
      noteBybitRefusal(kind);
      if (st !== 429) return { res: null, kind };
    }
    if (attempt === BYBIT_RETRIES) break;
    const now = Date.now();
    const until = exchangeCoolingDown('bybit')?.until ?? now + 5_000;
    const wait = Math.max(0, until - now);
    if (wait > BYBIT_RETRY_MAX_WAIT_MS) break;   // a real breaker (minutes) is not waited for
    /* One pause wakes its callers in groups: the count restarts with each new pause. */
    if (until > passBybit.wakeUntil + 1_000) { passBybit.wakeUntil = until; passBybit.wakeQueued = 0; }
    const place = Math.floor(passBybit.wakeQueued / BYBIT_WAKE_GROUP) * BYBIT_WAKE_GAP_MS;
    const pause = wait + place + 100 + Math.floor(Math.random() * 200);
    if (now + pause > passBybit.startedAt + BYBIT_WAIT_UNTIL_MS) break;   // the real-time budget (above): later calls go to OKX or are skipped, as before
    passBybit.wakeQueued += 1;
    passBybit.retried += 1;
    passBybit.sleptMs += pause;   // kept for the pass note: the sum of the waits, no longer a budget
    await sleepMs(pause);
  }
  return { res: null, kind };
}

/** Bybit's interval to OKX's bar. Explicit, because a case transform turns '15m' into a MONTH bar (lib/okx.ts). */
const BYBIT_TO_OKX_BAR: Readonly<Record<string, string>> = { '1': '1m', '3': '3m', '5': '5m', '15': '15m', '30': '30m', '60': '1H', '120': '2H', '240': '4H', '360': '6Hutc', '720': '12Hutc', D: '1Dutc', W: '1Wutc' };   /* O2: the utc bars open on the UTC day like Bybit's own (OKX's plain 6H/12H/1D/1W follow the Hong Kong day) */
const OKX_INST_IDS: ReadonlySet<string> = new Set(Object.values(OKX_SYMS));
/** The same candles from OKX's USDT perpetual, oldest-first with the forming one last, shaped like Bybit's. [] when OKX has no such coin or bar, or fails. A symbol with a numeric prefix (1000PEPEUSDT) is not tried: OKX prices it 1:1 and a scale mix-up would be silent. */
async function fetchOkxCandlesAsBybit(symbol: string, interval: string, limit: number): Promise<BybitCandle[]> {
  const base = /^([A-Z][A-Z0-9]*?)USDT$/.exec(symbol)?.[1];
  const bar = BYBIT_TO_OKX_BAR[interval];
  const instId = base ? `${base}-USDT-SWAP` : '';
  if (!base || !bar || !OKX_INST_IDS.has(instId)) return [];
  try {
    const u = new URL('https://www.okx.com/api/v5/market/candles');
    for (const [k, v] of okxCandlesParams(instId, bar, Math.min(limit, OKX_MAX_LIMIT))) u.searchParams.set(k, v);
    const r = await exchangeFetch(u, { cache: 'no-store', signal: AbortSignal.timeout(7_000) });
    if (!r.ok) return [];
    const { candles } = parseOkxCandles(await r.json(), { includeForming: true });
    return candles.map(c => ({ t: c.time, o: c.open, h: c.high, l: c.low, c: c.close }));
  } catch { return []; }
}

/* ── Bybit klines helper (newest-first → reversed to oldest-first) ──
 * `category` defaults to 'linear' for the original callers (hype and other
 * Bybit-only coins, which have no spot listing to speak of here anyway).
 * #1266 step 2's Binance-migrated coins pass 'spot' (or 'linear' for TAO,
 * via bybitSpotOrLinear) explicitly. `skipCounts` is optional so a caller
 * that doesn't have one in scope (none do today, kept for symmetry with
 * fetchOrSkip) isn't forced to thread one through for no reason. */
interface BybitCandle { t: number; o: number; h: number; l: number; c: number }

/* Raw OHLC, oldest-first, priceFactor applied - the shape checkRapidMove
 * needs for pattern detection (detectPatterns reads o/h/l/c, not just
 * closes). fetchBybitKlines below is this with only `c` kept, for the
 * (more common) callers that only need closes. */
async function fetchBybitCandles(
  symbol: string, interval: string, limit: number,
  skipCounts?: SkipCounts, category: 'linear' | 'spot' = 'linear',
): Promise<BybitCandle[]> {
  const url = `https://api.bybit.com/v5/market/kline?category=${category}&symbol=${symbol}&interval=${interval}&limit=${limit}`;
  runCounters.bybitKlineCalls += 1;
  const { res } = await bybitGet(url, { cache: 'no-store' });
  if (!res) {
    /* Still refused after the waits: the same candles from OKX, so the pass completes (counted and named in the health detail). Only a call BOTH venues refused is a skip. */
    const okx = await fetchOkxCandlesAsBybit(symbol, interval, limit);
    if (okx.length > 0) { passBybit.fallbackOkx += 1; const pf = symbolDenominationFactor(symbol); return pf === 1 ? okx : okx.map(c => ({ ...c, o: c.o * pf, h: c.h * pf, l: c.l * pf, c: c.c * pf })); }
    if (skipCounts) noteSkip(skipCounts, 'bybit');
    return [];
  }
  try {
    const data = await res.json() as { result?: { list?: string[][] } };
    const list = data.result?.list ?? [];
    const pf = symbolDenominationFactor(symbol);
    // Bybit returns newest-first - reverse so index 0 = oldest
    return list.map(row => ({
      t: Number(row[0]), o: parseFloat(row[1]) * pf, h: parseFloat(row[2]) * pf,
      l: parseFloat(row[3]) * pf, c: parseFloat(row[4]) * pf,
    })).reverse();
  } catch { return []; }
}

/* ── Bybit klines helper (newest-first → reversed to oldest-first) ──
 * `category` defaults to 'linear' for the original callers (hype and other
 * Bybit-only coins, which have no spot listing to speak of here anyway).
 * #1266 step 2's Binance-migrated coins pass 'spot' (or 'linear' for TAO,
 * via bybitSpotOrLinear) explicitly. `skipCounts` is optional so a caller
 * that doesn't have one in scope (none do today, kept for symmetry with
 * fetchOrSkip) isn't forced to thread one through for no reason. */
async function fetchBybitKlines(
  symbol: string, interval: string, limit: number,
  skipCounts?: SkipCounts, category: 'linear' | 'spot' = 'linear',
): Promise<number[]> {
  const candles = await fetchBybitCandles(symbol, interval, limit, skipCounts, category);
  return candles.map(c => c.c);
}

interface ClosedCandleEntry { closed: BybitCandle[]; validUntilMs: number }
const closedCandleCache = new Map<string, ClosedCandleEntry>();
const closedCandleInflight = new Map<string, Promise<BybitCandle[]>>();
/** How many candles to ask for per interval: the hourly RSI needs 300 and the other frames 25. One number per interval keeps every caller of a key on the same cached list. */
const closedCandleWant = (bybitInterval: string): number => (bybitInterval === '60' ? 300 : 25);
const candleIntervalMs = (bybitInterval: string): number => (/^\d+$/.test(bybitInterval) ? parseInt(bybitInterval, 10) * 60_000 : 0);

/** The CLOSED candles (oldest-first, the forming one dropped) for one market and interval: from the cache while the forming candle is
 *  still the same one, otherwise one klines request. An empty array means the read failed, exactly as fetchBybitCandles reports it. */
async function fetchClosedCandles(
  symbol: string, bybitInterval: string, category: 'linear' | 'spot', skipCounts: SkipCounts,
): Promise<BybitCandle[]> {
  const ms = candleIntervalMs(bybitInterval);
  const key = `${category}:${symbol}:${bybitInterval}`;
  const hit = closedCandleCache.get(key);
  if (ms > 0 && hit && Date.now() < hit.validUntilMs) { runCounters.candleCacheHits += 1; return hit.closed; }
  const pending = closedCandleInflight.get(key);
  if (pending) return pending;
  const p = (async () => {
    const candles = await fetchBybitCandles(symbol, bybitInterval, closedCandleWant(bybitInterval), skipCounts, category);
    if (candles.length < 2) return [];
    const forming = candles[candles.length - 1];
    const closed = candles.slice(0, -1);
    const validUntilMs = forming.t + ms;
    // A payload whose newest candle has already ended is stale: use it this once, do not keep it.
    if (ms > 0 && validUntilMs > Date.now()) closedCandleCache.set(key, { closed, validUntilMs });
    return closed;
  })().finally(() => { closedCandleInflight.delete(key); });
  closedCandleInflight.set(key, p);
  return p;
}

/** Bybit's 5-minute open-interest series for one linear symbol, requested ONCE per pass however many checks read it. Resolves to the
 *  parsed body, or null when the request failed (a skip is noted once, by whichever check asked first). */
function fetchBybitOi5m(bybitSym: string, skipCounts: SkipCounts): Promise<{ result?: { list?: Array<Record<string, unknown>> } } | null> {
  const hit = bybitOi5mThisPass.get(bybitSym);
  if (hit) return hit;
  const p = (async () => {
    const res = await fetchOrSkip(
      `https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${bybitSym}&intervalTime=5min&limit=13`,
      { cache: 'no-store', signal: AbortSignal.timeout(8_000) }, skipCounts, 'bybit',
    );
    if (!res) return null;
    try { return await res.json() as { result?: { list?: Array<Record<string, unknown>> } }; } catch { return null; }
  })();
  bybitOi5mThisPass.set(bybitSym, p);
  return p;
}

/* ════════════════════════════════════════
   3. RSI (extremes)
   ════════════════════════════════════════ */
/* The app's one RSI (lib/rsi.ts, #1626 C): standard Wilder RSI(14). 50 (neutral, fires nothing) when there is not enough history. */
function computeRSI(closes: number[], period = 14): number {
  return wilderRsi(closes, period) ?? 50;
}

async function checkRSI(stamp: string, queue: SignalEntry[], recipients: Recipient[], thresholdsByUser: Map<string, UserThresholds>, skipCounts: SkipCounts, prices: Record<string, number>, audienceIds?: readonly string[]): Promise<string[]> {
  const fired: string[] = [];
  // Loosest (most sensitive) threshold across everyone an alert can reach - a push
  // happens whenever ANYONE would want it; exact per-recipient delivery is
  // decided later in flushSignals via passesThreshold.
  /* PUSH PEOPLE COUNT TOO (code review, PM 2 Jan 2027): this read the Telegram recipients only, so a web push subscriber's looser threshold never
     fired. `audienceIds` is the same audience as fullyMutedCoins (Telegram and push); left out, the Telegram recipients, as before. */
  const ids = audienceIds ?? recipients.map(r => r.userId);
  const obValues = ids.map(id => (thresholdsByUser.get(id) ?? DEFAULT_THRESHOLDS).rsiOb);
  const osValues = ids.map(id => (thresholdsByUser.get(id) ?? DEFAULT_THRESHOLDS).rsiOs);
  const loosestOb = obValues.length ? Math.min(...obValues) : DEFAULT_THRESHOLDS.rsiOb;
  const loosestOs = osValues.length ? Math.max(...osValues) : DEFAULT_THRESHOLDS.rsiOs;

  await runBatched(COINS.map(coin => async () => {
    try {
      // #1266 step 2: moved off Binance - see bybitSpotOrLinear's own
      // comment for why this reads Bybit spot (or linear for TAO, the one
      // coin with no Bybit spot) rather than Binance spot klines. Wilder's
      // RSI smoothing needs a long lookback to converge to the value
      // TradingView/Bybit show - 20 candles only gives ~5 smoothing
      // iterations past the initial seed, nowhere near enough. 300 matches
      // what the Arena chart reader uses for the same calculation.
      const market = bybitSpotOrLinear(coin) ?? (BYBIT_KLINE_SYMS[coin] ? { category: 'linear' as const, symbol: BYBIT_KLINE_SYMS[coin] } : null);
      if (!market) return;
      // #1626 C: CLOSED candles only - the last one Bybit returns is still forming.
      /* #1651: the closed hourly candles come from the cache (they cannot change within the hour) and the price from the bulk tickers
         already fetched this pass. A coin the bulk answer does not carry takes the original path, one full read per pass. */
      let closedCloses: number[];
      let price: number;
      const live = prices[coin];
      if (live !== undefined && Number.isFinite(live) && live > 0) {
        const closed = await fetchClosedCandles(market.symbol, '60', market.category, skipCounts);
        if (closed.length === 0) return;
        closedCloses = closed.map(c => c.c);
        price = live;
      } else {
        const all = await fetchBybitKlines(market.symbol, '60', 300, skipCounts, market.category);
        if (all.length === 0) return;
        closedCloses = all.slice(0, -1);
        price = all[all.length - 1];
      }
      const rsi    = computeRSI(closedCloses);
      const r      = rsi.toFixed(1);
      const label  = LABELS[coin];
      if (rsi >= loosestOb) {
        queue.push({
          coin, dir: 'short', ruleKey: 'rsi', name: `${label} RSI overbought (${r})`, price,
          title: `RSI Overbought ${r} (1H)`,
          body: `⚡ <b>${label} RSI Overbought (1H)</b>\n\nRSI: <b>${r}</b>\nReached your overbought level on the 1-hour chart.\n\n<i>${stamp}</i>`,
          metricValue: rsi, thresholdKind: 'rsi_ob', canonicalHit: rsi >= DEFAULT_THRESHOLDS.rsiOb,
          cooldown: { key: `rsi_ob_${coin}`, ms: CD.rsi },
        });
        fired.push(`${label} RSI overbought (${r})`);
      }
      if (rsi <= loosestOs) {
        queue.push({
          coin, dir: 'long', ruleKey: 'rsi', name: `${label} RSI oversold (${r})`, price,
          title: `RSI Oversold ${r} (1H)`,
          body: `⚡ <b>${label} RSI Oversold (1H)</b>\n\nRSI: <b>${r}</b>\nReached your oversold level on the 1-hour chart.\n\n<i>${stamp}</i>`,
          metricValue: rsi, thresholdKind: 'rsi_os', canonicalHit: rsi <= DEFAULT_THRESHOLDS.rsiOs,
          cooldown: { key: `rsi_os_${coin}`, ms: CD.rsi },
        });
        fired.push(`${label} RSI oversold (${r})`);
      }
    } catch { /* skip */ }
  }), 6);
  return fired;
}

/* ════════════════════════════════════════
   3c. RAPID PRICE MOVE (5m / 1H / 4H)
   ════════════════════════════════════════ */
async function checkRapidMove(stamp: string, queue: SignalEntry[], skipCounts: SkipCounts, prices: Record<string, number>): Promise<string[]> {
  const fired: string[] = [];
  const FRAMES = [
    { interval: '5m',  bybitInterval: '5',   threshold: 4,  cd: 'move5m', tfLabel: '5m' },
    { interval: '1h',  bybitInterval: '60',  threshold: 5,  cd: 'move1h', tfLabel: '1H' },
    { interval: '4h',  bybitInterval: '240', threshold: 10, cd: 'move4h', tfLabel: '4H' },
  ] as const;

  await runBatched(
    COINS.flatMap(coin =>
      FRAMES.map(({ interval, bybitInterval, threshold, cd, tfLabel }) => async () => {
        try {
          let prevClose: number, currClose: number;
          let patternStr = '';
          /* #1651: THE 1H AND 4H FRAMES ARE PRE-CHECKED WITHOUT A KLINES CALL. The percent below is the forming candle against the previous
             CLOSED candle's close. That close is cached until the frame's boundary and the forming price is already in the bulk `prices` map,
             so the same percent is computed from what this pass already holds. Only a coin that reaches the threshold continues into the
             original read below (25 candles, pattern, message), so what fires and what it says are unchanged. The 5m frame is not
             pre-checked: its previous close changes at the cron's own cadence, so there is nothing to keep. A coin the bulk answer does not
             carry, or a cache that could not be filled, falls through to the original read. */
          if (interval !== '5m') {
            const market = bybitSpotOrLinear(coin) ?? (BYBIT_KLINE_SYMS[coin] ? { category: 'linear' as const, symbol: BYBIT_KLINE_SYMS[coin] } : null);
            const live = prices[coin];
            if (market && live !== undefined && Number.isFinite(live) && live > 0) {
              const closed = await fetchClosedCandles(market.symbol, bybitInterval, market.category, skipCounts);
              const prev = closed.length ? closed[closed.length - 1].c : 0;
              if (prev > 0 && Math.abs((live - prev) / prev * 100) < threshold) return;
            }
          }
          // #1266 step 2: moved off Binance - see bybitSpotOrLinear's own
          // comment. Bybit's kline gives full OHLC same as Binance's did, so
          // pattern detection is preserved for every migrated coin, not just
          // dropped to match the (always pattern-less) pre-existing
          // Bybit-only branch below.
          const target = bybitSpotOrLinear(coin);
          if (target) {
            const ohlc = await fetchBybitCandles(target.symbol, bybitInterval, 25, skipCounts, target.category);
            if (ohlc.length < 2) return;
            prevClose = ohlc[ohlc.length - 2].c;
            currClose = ohlc[ohlc.length - 1].c;
            const pats = detectPatterns(ohlc);
            if (pats.length > 0) patternStr = pats[0]; // show first pattern
          } else if (BYBIT_KLINE_SYMS[coin]) {
            const closes = await fetchBybitKlines(BYBIT_KLINE_SYMS[coin], bybitInterval, 25, skipCounts);
            if (closes.length < 2) return;
            prevClose = closes[closes.length - 2];
            currClose = closes[closes.length - 1];
          } else {
            return;
          }
          if (prevClose === 0) return;
          const pct = (currClose - prevClose) / prevClose * 100;
          if (Math.abs(pct) < threshold) return;

          const label = LABELS[coin];
          const dir   = pct > 0 ? 'up' : 'down';
          const key   = `move_${dir}_${interval}_${coin}`;
          if (onCooldown(key, CD[cd])) return;

          const sign     = pct > 0 ? '+' : '';
          const emoji    = pct > 0 ? '📈' : '📉';

          queue.push({ pushKey: { key: key, ms: Math.max(CD[cd] - 120_000, CD[cd] / 2) },
            // The move's own direction, so the "Long / Short signals" mutes on /alerts apply to it (a dump is a short signal).
            coin, dir: pct > 0 ? 'long' : 'short', ruleKey: 'rapid_move', name: `${label} rapid ${dir} ${sign}${pct.toFixed(1)}% (${tfLabel})`,
            title: `Rapid ${pct > 0 ? 'Rise' : 'Fall'} ${sign}${pct.toFixed(1)}% (${tfLabel})`,
            body: `${emoji} <b>${label} Rapid ${pct > 0 ? 'Rise' : 'Fall'} ${sign}${pct.toFixed(1)}% (${tfLabel})</b>\n\n` +
              `Price: <b>$${fmtAlertPrice(currClose)}</b>\n` +
              `Candle: ${Math.abs(pct).toFixed(1)}% ${pct > 0 ? 'up' : 'down'}\n` +
              (patternStr ? `Pattern: <b>${patternStr}</b> (${bybitInterval === '60' ? '1h' : bybitInterval + 'm'})\n` : '') +
              `\n\n<i>${stamp}</i>`,
          });
          markSent(key); fired.push(`${label} rapid ${dir} ${sign}${pct.toFixed(1)}% (${tfLabel})`);
        } catch { /* skip */ }
      })
    ), 5
  );
  return fired;
}

/* ════════════════════════════════════════
   4. WHALE TRADES
   ════════════════════════════════════════ */
interface AggTrade { T: number; p: string; q: string; m: boolean }

async function checkWhales(stamp: string, queue: SignalEntry[], skipCounts: SkipCounts): Promise<string[]> {
  const fired: string[] = [];
  const since = Date.now() - 5 * 60_000;
  await runBatched([
    /* ── Bybit linear, every coin it lists (#1266 step 2) ──
     * Was two branches (Binance perp + the pre-existing Bybit-only coins);
     * now one, since both read the same Bybit endpoint with the same
     * business logic - only the input field names differed (`t.p`/`t.q`/
     * `t.m` vs `t.p`/`t.v`/`t.S`), which is exactly the kind of thing #1233's
     * PR already established a conversion for. BYBIT_SYMS covers every
     * migrated coin PLUS the coins that were always Bybit-only (hype et al)
     * - one map, not two. No `startTime` server-side filter on Bybit's
     * recent-trade (it has no such param) - filtered client-side by `t.T`
     * against the same 5-minute window, same as the pre-existing branch. */
    ...Object.entries(BYBIT_SYMS).map(([coin, sym]) => async () => {
      const threshold = WHALE_THRESHOLD[coin];
      if (!threshold) return;
      const res = await fetchOrSkip(
        `https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=${sym}&limit=1000`,
        { cache: 'no-store', signal: AbortSignal.timeout(7_000) }, skipCounts, 'bybit',
      );
      if (!res) return;
      try {
        /* #1266 step 2 found this: the pre-existing HYPE-only branch this
         * replaced read `t.T`/`t.p`/`t.v`/`t.S`, but Bybit's real
         * recent-trade fields (confirmed live, curl, 2026-09-12) are `time`/
         * `price`/`size`/`side` - none of those four names exist on the
         * actual response. Every comparison against them was `undefined`,
         * so `usd` was always `NaN`, `usd < threshold` was always false (a
         * NaN comparison), and the loop fell through to push a whale event
         * with a `NaN` price and a `$NaNK` size - if HYPE ever had a
         * qualifying trade, it would have alerted with garbage numbers, not
         * silently done nothing. Filed as #1274, separately from this
         * migration - it predates it and would exist whether or not this
         * PR ever moved anything to Bybit. */
        const data = await res.json() as { result?: { list?: Array<{ time: string; price: string; size: string; side: string }> } };
        const trades = (data.result?.list ?? []).filter(t => Number(t.time) >= since);
        const label  = LABELS[coin];
        /* THE 1000x CONVERSION, AND IT GOES ON THE PRICE ONLY - NOT ON `usd` BELOW.
         *
         * This branch iterates BYBIT_SYMS, so `sym` is `1000PEPEUSDT` for pepe and
         * `1000BONKUSDT` for bonk, and Bybit quotes those per 1000 tokens. The whale
         * price was read raw, so every pepe/bonk whale alert recorded AND PRINTED a
         * price 1000x too high - one such row reached production on 2026-09-22 at
         * 0.0053 against a true 5.3e-6. Derived from the symbol rather than keyed on
         * pepe/bonk, so a future 1000x listing that gains a WHALE_THRESHOLD is already
         * correct. July's fix covered the CANDLE path (fetchBybitCandles, which does
         * convert); this is a separate read and was untouched by it.
         *
         * `usd` MUST STAY RAW. Bybit's instruments-info reports this instrument's
         * `baseCoin` as the literal string `1000PEPE`, so `size` counts 1000-token
         * units and `price * size` is already correct USD - measured live, not assumed.
         * Applying the factor there too would divide every whale threshold by 1000 and
         * alert on $0.05 trades. */
        const pf = symbolDenominationFactor(sym);
        for (const t of trades) {
          const usd = parseFloat(t.price) * parseFloat(t.size);
          if (!(usd >= threshold)) continue;   // NaN (a garbled size) fails this, where `usd < threshold` let it through as $NaNK
          const side = t.side === 'Buy' ? 'BUY' : 'SELL';
          const key  = `whale_${coin}_${side}`;
          if (onCooldown(key, CD.whale)) continue;
          const usdFmt   = usd >= 1_000_000 ? `$${(usd / 1_000_000).toFixed(2)}M` : `$${(usd / 1000).toFixed(0)}K`;
          const price    = parseFloat(t.price) * pf;
          const priceStr = fmtSignalPrice(price);
          queue.push({ pushKey: { key: key, ms: Math.max(CD.whale - 120_000, CD.whale / 2) },
            coin, dir: side === 'BUY' ? 'long' : 'short', ruleKey: 'whales', name: `${label} whale ${side} ${usdFmt}`, price,
            title: `Large ${side} trade ${usdFmt}`,
            body: side === 'BUY'
              ? `🔷 <b>${label} Large BUY trade</b>\n\nSize: <b>${usdFmt}</b> at $${priceStr}\nTime: ${alertAtToken(Number(t.time))}\nSignal: Large aggressive buy\n\n<i>${stamp}</i>`
              : `🔷 <b>${label} Large SELL trade</b>\n\nSize: <b>${usdFmt}</b> at $${priceStr}\nTime: ${alertAtToken(Number(t.time))}\nSignal: Large aggressive sell\n\n<i>${stamp}</i>`,
          });
          markSent(key); fired.push(`${label} whale ${side} ${usdFmt}`); break;
        }
      } catch { /* skip */ }
    }),
    /* ── FET, Binance only (#1266 step 2) ──
     * Bybit lists no linear perp for FET at all (lib/coins.ts) - confirmed
     * live, not assumed. This is the one coin this check cannot move for,
     * a documented decision rather than a silent gap: if Binance blocks
     * this server, FET's whale check shows up in #1270's skip count same
     * as before this migration, and every other coin keeps working. */
    async () => {
      const coin = 'fet';
      const threshold = WHALE_THRESHOLD[coin];
      if (!threshold || BYBIT_SYMS[coin]) return; // guard: only runs if fet truly has no Bybit path
      const sym = BINANCE_PERP[coin];
      if (!sym) return;
      const res = await fetchOrSkip(`https://fapi.binance.com/fapi/v1/aggTrades?symbol=${sym}&startTime=${since}&limit=500`, { cache: 'no-store', signal: AbortSignal.timeout(7_000) }, skipCounts, 'binance');
      if (!res) return;
      try {
        const trades = await res.json() as AggTrade[];
        const label  = LABELS[coin];
        for (const t of trades) {
          const usd = parseFloat(t.p) * parseFloat(t.q);
          if (!(usd >= threshold)) continue;   // NaN (a garbled size) fails this, where `usd < threshold` let it through as $NaNK
          const side = t.m ? 'SELL' : 'BUY';
          const key  = `whale_${coin}_${side}`;
          if (onCooldown(key, CD.whale)) continue;
          const usdFmt   = usd >= 1_000_000 ? `$${(usd / 1_000_000).toFixed(2)}M` : `$${(usd / 1000).toFixed(0)}K`;
          const price    = parseFloat(t.p);
          const priceStr = fmtSignalPrice(price);
          queue.push({ pushKey: { key: key, ms: Math.max(CD.whale - 120_000, CD.whale / 2) },
            coin, dir: side === 'BUY' ? 'long' : 'short', ruleKey: 'whales', name: `${label} whale ${side} ${usdFmt}`, price,
            title: `Large ${side} trade ${usdFmt}`,
            body: side === 'BUY'
              ? `🔷 <b>${label} Large BUY trade</b>\n\nSize: <b>${usdFmt}</b> at $${priceStr}\nTime: ${alertAtToken(t.T)}\nSignal: Large aggressive buy\n\n<i>${stamp}</i>`
              : `🔷 <b>${label} Large SELL trade</b>\n\nSize: <b>${usdFmt}</b> at $${priceStr}\nTime: ${alertAtToken(t.T)}\nSignal: Large aggressive sell\n\n<i>${stamp}</i>`,
          });
          markSent(key); fired.push(`${label} whale ${side} ${usdFmt}`); break;
        }
      } catch { /* skip */ }
    },
  ], 5);
  return fired;
}

/* ════════════════════════════════════════
   5. BREAKING NEWS (global - stays direct, no coin grouping)
   ════════════════════════════════════════ */
interface FinnhubItem { id: number; headline: string; datetime: number; source: string }
const FINNHUB_KEY = process.env.FINNHUB_KEY ?? '';

async function checkNews(
  token: string, recipients: Recipient[], mutedByUser: Map<string, Set<string>>, stamp: string,
): Promise<string[]> {
  const fired: string[] = [];
  const chatId = recipientChatIds(recipients, mutedByUser, 'news');
  if (chatId.length === 0) return fired;
  /* MACRO HEADLINES HAVE THEIR OWN SWITCH (owner sweep 2026-11-18): the "Macro Alert" kind went to everyone with news on, with no way to
     keep breaking news and drop macro. `macro_news` muted removes a recipient from the macro kind only. */
  const macroChatId = recipients.filter(r => !isMutedFor(mutedByUser, r.userId, 'news') && !isMutedFor(mutedByUser, r.userId, 'macro_news')).map(r => r.chatId);
  const since = Math.floor(Date.now() / 1000) - 600;
  try {
    const [cryptoR, generalR] = await Promise.allSettled([
      fetch(`https://finnhub.io/api/v1/news?category=crypto&token=${FINNHUB_KEY}`, { cache: 'no-store', signal: AbortSignal.timeout(7_000) }),
      fetch(`https://finnhub.io/api/v1/news?category=general&token=${FINNHUB_KEY}`, { cache: 'no-store', signal: AbortSignal.timeout(7_000) }),
    ]);
    const items: FinnhubItem[] = [];
    if (cryptoR.status === 'fulfilled' && cryptoR.value.ok) {
      const d = await cryptoR.value.json() as FinnhubItem[];
      items.push(...d.filter(n => n.datetime >= since));
    }
    if (generalR.status === 'fulfilled' && generalR.value.ok) {
      const d = await generalR.value.json() as FinnhubItem[];
      items.push(...d.filter(n => n.datetime >= since && classifyNews(n.headline) === 'red'));
    }
    for (const item of items) {
      const type = classifyNews(item.headline);
      if (!type || type === 'purple') continue;
      const key = `news_${item.id}`;
      /* ONE HEADLINE, ONE ALERT (PM's review, 2026-12-25): the per-headline cooldown was 5 minutes in the New York session while a run reads a 10-minute window every 5 minutes, so a headline
         could go out twice. A headline id waits at least an hour. */
      /* Already sent: only the chats that surely did not receive it are still owed it (the headline is read again while it is in the 10-minute window). */
      const newsOwedTo = onCooldown(key, Math.max(CD.news, 60 * 60_000)) ? owedChats(`news:${item.id}`) : undefined;
      if (newsOwedTo === null) continue;
      /* ONE RULE FOR "BREAKING" (path 11, PM 2026-12-12): the same lib/classify.ts isBreaking the News page's Breaking tab uses: a market-moving headline (the ticker's keyword list) that is at most an hour old. A red headline
         without a market word no longer goes out as a Breaking Alert; it stays on the News page. */
      if (type === 'red' && !isBreaking('red', String(item.headline), Math.floor(Date.now() / 1000) - item.datetime)) continue;
      const emoji    = type === 'red' ? '🚨' : '📊';
      const label    = type === 'red' ? 'Breaking Alert' : 'Macro Alert';
      const to = (type === 'red' ? chatId : macroChatId).filter(c => !newsOwedTo || newsOwedTo.has(c));
      if (to.length === 0) continue;
      const newsRes = await tg(token, to, `${emoji} <b>${label}</b>\n\n<b>${escapeHtml(String(item.headline))}</b>\n${item.source ? `Source: ${escapeHtml(String(item.source))}\n` : ''}${Number.isFinite(item.datetime) && item.datetime > 0 ? `Published: ${alertAtToken(item.datetime * 1000)}\n` : ''}\n<i>${stamp}</i>`, null, [escapeHtml(String(item.headline)), ...(item.source ? [escapeHtml(String(item.source))] : [])]);   // no source: the line is left out (escapeHtml(undefined) threw and dropped the rest of the run). The headline and the source are the publisher's words, not ours: taken out before the broken-number guard (a headline may say "Infinity" or "NaN") (code review, PM 2 Jan 2027)
      { const t = newsRes as Partial<TgResult>; clearOwed(`news:${item.id}`, t.delivered ?? []); addOwed(`news:${item.id}`, t.notReceived ?? [], item.datetime * 1000 + 60 * 60_000); }
      if (newsRes.sent === 0) continue;   // marked only when it reached someone (PM's review, 2026-12-25)
      if (!newsOwedTo) markSent(key);
      fired.push(`news: ${item.headline.slice(0, 50)}`);
    }
  } catch { /* skip */ }
  return fired;
}

/* ════════════════════════════════════════
   6. OI SPIKE (+15% in 1h)
   ════════════════════════════════════════ */
interface OIHistItem { sumOpenInterest: string; timestamp: number }

/* THE DIRECTION AN OI ALERT CARRIES (#2560 open list): the price's own direction over the same hour as the OI move, from twelve 5-minute
   candles. Open interest alone points nowhere; rising OI into a falling price is new shorts, falling OI into a falling price is longs closing,
   and both read as a short signal, so the "Short signals" mute on /alerts stops them (and "Long signals" the rising-price ones). Asked only
   when an OI alert actually fires (rare), and not counted as a skip: when the price cannot be read the alert goes out with no direction,
   exactly as before, and only the direction mutes cannot apply to it. */
async function oiWindowPriceDir(symbol: string, category: 'linear' | 'spot'): Promise<'long' | 'short' | undefined> {
  const candles = await fetchBybitCandles(symbol, '5', 13, undefined, category);
  if (candles.length < 2) return undefined;
  const first = candles[0].o, last = candles[candles.length - 1].c;
  if (!(first > 0) || !(last > 0) || last === first) return undefined;
  return last > first ? 'long' : 'short';
}

async function checkOISpike(stamp: string, prices: Record<string, number>, queue: SignalEntry[], skipCounts: SkipCounts): Promise<string[]> {
  const fired: string[] = [];
  await runBatched([
    /* ── Bybit linear, every coin it lists (#1266 step 2) ──
     * Was two branches; merged into one for the same reason as checkWhales -
     * both read the same Bybit endpoint (verified live, 200 OK, matches the
     * field names already in use here - unlike checkWhales' recent-trade,
     * this one was NOT carrying a field-name bug). BYBIT_SYMS covers every
     * migrated coin plus the pre-existing Bybit-only ones. */
    ...Object.entries(BYBIT_SYMS).map(([coin, sym]) => async () => {
      /* #1651: one request per coin per pass, shared with checkDistribution (same URL). */
      const body = await fetchBybitOi5m(sym, skipCounts);
      if (!body) return;
      try {
        const data = body as { result?: { list?: Array<{ openInterest: string }> } };
        const list = data.result?.list ?? [];
        if (list.length < 12) return;
        // Bybit returns newest-first
        const newest = parseFloat(list[0].openInterest);
        const oldest = parseFloat(list[list.length - 1].openInterest);
        if (oldest === 0) return;
        const pct   = (newest - oldest) / oldest * 100;
        const label = LABELS[coin];
        const price = prices[coin];
        if (Math.abs(pct) >= 15) {
          const dir = pct > 0 ? 'spike' : 'drop';
          const key = `oi_${dir}_${coin}`;
          if (onCooldown(key, CD.oi)) return;
          const priceDir = await oiWindowPriceDir(sym, 'linear');
          queue.push({ pushKey: { key: key, ms: Math.max(CD.oi - 120_000, CD.oi / 2) },
            coin, dir: priceDir, ruleKey: 'oi_spike', name: `${label} OI ${dir} ${pct.toFixed(1)}%`,
            title: `Open Interest ${pct > 0 ? 'Spike' : 'Drop'} ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% (1h)`,
            body: `📈 <b>${label} Open Interest ${pct > 0 ? 'Spike' : 'Drop'} - ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% in 1h</b>\n\n` +
              `Open interest: ${(oldest / 1000).toFixed(1)}K → ${(newest / 1000).toFixed(1)}K contracts\n` +
              `${pct > 0 ? 'Open interest rising: new positions opening.' : 'Open interest falling: positions closing.'}` +
              `\n\n<i>${stamp}</i>`,
          });
          markSent(key); fired.push(`${label} OI ${dir} ${pct.toFixed(1)}%`);
        }
      } catch { /* skip */ }
    }),
    /* ── FET, Binance only (#1266 step 2) ── same reasoning as checkWhales. */
    async () => {
      const coin = 'fet';
      if (BYBIT_SYMS[coin]) return; // guard: only runs if fet truly has no Bybit path
      const sym = BINANCE_PERP[coin];
      if (!sym) return;
      const res = await fetchOrSkip(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${sym}&period=5m&limit=13`, { cache: 'no-store', signal: AbortSignal.timeout(7_000) }, skipCounts, 'binance');
      if (!res) return;
      try {
        const data  = await res.json() as OIHistItem[];
        if (data.length < 12) return;
        const oldest = parseFloat(data[0].sumOpenInterest);
        const newest = parseFloat(data[data.length - 1].sumOpenInterest);
        if (oldest === 0) return;
        const pct   = (newest - oldest) / oldest * 100;
        const label = LABELS[coin];
        const price = prices[coin];
        if (Math.abs(pct) >= 15) {
          const dir = pct > 0 ? 'spike' : 'drop';
          const key = `oi_${dir}_${coin}`;
          if (onCooldown(key, CD.oi)) return;
          const fetMarket = bybitSpotOrLinear(coin); // FET has a Bybit spot listing (no Bybit perp), see bybitSpotOrLinear
          const priceDir = fetMarket ? await oiWindowPriceDir(fetMarket.symbol, fetMarket.category) : undefined;
          queue.push({ pushKey: { key: key, ms: Math.max(CD.oi - 120_000, CD.oi / 2) },
            coin, dir: priceDir, ruleKey: 'oi_spike', name: `${label} OI ${dir} ${pct.toFixed(1)}%`,
            title: `Open Interest ${pct > 0 ? 'Spike' : 'Drop'} ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% (1h)`,
            body: `📈 <b>${label} Open Interest ${pct > 0 ? 'Spike' : 'Drop'} - ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% in 1h</b>\n\n` +
              `Open interest changed from ${(oldest / 1000).toFixed(1)}K to ${(newest / 1000).toFixed(1)}K contracts\n` +
              `${pct > 0 ? 'Open interest rising: new positions opening.' : 'Open interest falling: positions closing.'}` +
              `\n\n<i>${stamp}</i>`,
          });
          markSent(key); fired.push(`${label} OI ${dir} ${pct.toFixed(1)}%`);
        }
      } catch { /* skip */ }
    },
  ], 5);
  return fired;
}

/* ════════════════════════════════════════
   7. CVD DIVERGENCE
   ════════════════════════════════════════ */
async function checkCVD(stamp: string, queue: SignalEntry[], skipCounts: SkipCounts): Promise<string[]> {
  const fired: string[] = [];
  /* ROW 225: THE SITE'S RULE, FROM THE SAME CANDLES (lib/cvdRule.ts). This paired Binance SPOT hourly candles (the last hourly close to
     the price now, so five minutes of price at :05) with FUTURES taker volume over the last twelve 5-minute periods: two venues and two
     different windows. Now both legs are the last 4 CLOSED 15-minute futures candles, the hour the site's CVD chip shows, so every
     futures coin has one (SPX included, which spot never listed). One request per coin per pass, shared with checkDistribution. */
  await runBatched(Object.entries(BINANCE_PERP).map(([coin, sym]) => async () => {
    try {
      const rows = await futures15m(sym);
      if (!rows) { noteSkip(skipCounts, 'binance'); return; }
      const hour = takerWindow(rows, CVD_HOUR_CANDLES);
      if (!hour) return;
      const div = hourDivergence(hour);
      const priceChangePct = hour.pricePct;
      const label  = LABELS[coin];

      if (div === 'bearish' && !onCooldown(`cvd_bear_${coin}`, CD.cvd)) {
        queue.push({ pushKey: { key: `cvd_bear_${coin}`, ms: Math.max(CD.cvd - 120_000, CD.cvd / 2) },
          coin, dir: 'short', ruleKey: 'cvd', name: `${label} bearish CVD divergence`,
          title: `Bearish CVD Divergence`,
          body: `⚠️ <b>${label} Bearish CVD Divergence</b>\n\nPrice: <b>+${priceChangePct.toFixed(1)}%</b> in 1h\nNet taker volume: <b>selling</b> over the same hour\nPrice rose while net taker volume was selling.\n\n<i>${stamp}</i>`,
        });
        markSent(`cvd_bear_${coin}`); fired.push(`${label} bearish CVD divergence`);
      }
      if (div === 'bullish' && !onCooldown(`cvd_bull_${coin}`, CD.cvd)) {
        queue.push({ pushKey: { key: `cvd_bull_${coin}`, ms: Math.max(CD.cvd - 120_000, CD.cvd / 2) },
          coin, dir: 'long', ruleKey: 'cvd', name: `${label} bullish CVD divergence`,
          title: `Bullish CVD Divergence`,
          body: `⚡ <b>${label} Bullish CVD Divergence</b>\n\nPrice: <b>${priceChangePct.toFixed(1)}%</b> in 1h\nNet taker volume: <b>buying</b> over the same hour\nPrice fell while net taker volume was buying.\n\n<i>${stamp}</i>`,
        });
        markSent(`cvd_bull_${coin}`); fired.push(`${label} bullish CVD divergence`);
      }
    } catch { /* skip */ }
  }), 5);
  return fired;
}

/* ════════════════════════════════════════
   8. PRICE ALERTS (user-set, Supabase)
   Per-user: each alert fires only to its owner's Telegram.
   A row with no owner is sent to nobody.
   ════════════════════════════════════════ */
interface PriceAlert { id: number; coin: string; target_price: number; direction: string; label: string; user_id: string | null; created_at?: string | null }

/* The Bybit market a coin's price is read from: the same choice fetchSpotPrices makes (spot for Binance-listed coins, linear for TAO and for the
   coins that only exist on Bybit). */
function bybitMarketForCoin(coin: string): { category: 'spot' | 'linear'; symbol: string } | null {
  return bybitSpotOrLinear(coin) ?? (BYBIT_SYMS[coin] ? { category: 'linear', symbol: BYBIT_SYMS[coin] } : null);
}

/* How many 1-minute candles to look back for a wick: 15 = three cron periods, so one or two missed runs do not lose a touch. */
const WICK_LOOKBACK_MIN = 15;

async function checkPriceAlerts(
  token: string, stamp: string, prices: Record<string, number>,
  proUserIds: Set<string>, mutedByUser: Map<string, Set<string>> = new Map(),
  skipCounts?: SkipCounts,
): Promise<string[]> {
  const fired: string[] = [];
  try {
    const admin = getSupabaseAdmin();

    // Fetch alerts + per-user chat IDs in parallel. Both paged (#1397): a
    // plain read stops at 1000 rows, so alerts past that never fired and
    // owners past that had no chat ID to receive one.
    const [alertsRes, settingsRes] = await Promise.all([
      selectAllRows('alert:price_alerts', 'id', () =>
        admin.from(T.price_alerts).select('*').eq('active', true)),
      selectAllRows('alert:price_alert_chat_ids', 'user_id', () =>
        admin.from(T.user_settings).select('user_id, telegram_chat_id').not('telegram_chat_id', 'is', null)),   // only the people a price alert can reach
    ]);

    if (!alertsRes.data?.length) return [];

    // Build user_id → telegram_chat_id lookup - Telegram alerts are Pro-only,
    // so a free user's chat_id (however it got saved) never receives a ping.
    const chatIdByUser = new Map<string, string>();
    for (const row of settingsRes.data ?? []) {
      const userId = row.user_id as string;
      if (!proUserIds.has(userId) || HELD_USERS.has(userId)) continue;
      const id = (row.telegram_chat_id as string)?.trim();
      if (id) chatIdByUser.set(userId, id);
    }

    /* Each alert is switched off right after ITS OWN message landed, with its own write whose error is read (B1). The old batched update ran once after the whole send loop and its error was never checked: a failed write, or a
       deploy between the loop and the update, left every alert that had just been delivered active, and each fired again on the next tick. */
    const switchOff = async (id: number): Promise<boolean> => {
      const { error } = await admin.from(T.price_alerts)
        .update({ active: false, triggered_at: new Date().toISOString() })
        .in('id', [id]).eq('active', true);
      return !error;
    };

    /* CLAIM THEN SEND (hunt D3). The switch-off came after the send, so two runs that overlapped (a deploy where the old and the new instance both answered the cron, a restart that
       emptied PRICE_ALERT_OFF_PENDING) both read the alert as active and both sent it. Now the run stamps `triggered_at` on the still-active row in ONE conditional update and sends only if
       that update matched a row: a second run's update matches nothing and skips. A stamp older than CLAIM_STALE_MS is an abandoned claim (the process died after it) and can be taken again,
       so a crash costs one retry, never the alert. A failed send releases the stamp; a delivered one switches the alert off as before. No schema change: `triggered_at` is null on an active row otherwise. */
    const CLAIM_STALE_MS = 2 * 60_000;
    const claim = async (id: number): Promise<boolean> => {
      const staleIso = new Date(Date.now() - CLAIM_STALE_MS).toISOString();
      const { data, error } = await admin.from(T.price_alerts)
        .update({ triggered_at: new Date().toISOString() })
        .eq('id', id).eq('active', true)
        .or(`triggered_at.is.null,triggered_at.lt.${staleIso}`)
        .select('id');
      /* PostgREST answers this update with the matched rows (`select('id')`): an empty list means another run holds it. A response with NO representation at all (no error and no data, which a real
         PostgREST never sends for this call) is read as granted, which is exactly what this route did before the claim existed. */
      if (error) return false;
      return data == null ? true : data.length > 0;
    };
    const release = async (id: number): Promise<void> => {
      await admin.from(T.price_alerts).update({ triggered_at: null }).eq('id', id).eq('active', true);
    };

    /* #1626: a wick between two 5-minute checks. Only coins that still have an armed alert the live price did not already hit are read, one
       1-minute kline request per coin. A failed read leaves that coin on the live-price rule, exactly as before. */
    const allRows = alertsRes.data as PriceAlert[];

    /* A COIN THAT LEFT THE UNIVERSE (hunt D6). An alert is accepted only for a coin in COINS (app/api/price-alerts), so a coin later removed from it has stored alerts that get no price,
       never fire, stay active and count toward the customer's cap, with nothing said. Each such alert is switched off here (one conditional update, so a second run does not repeat it),
       which frees the cap, and its owner gets ONE plain note on Telegram (the switch-off is what makes it one). `triggered_at` stays empty: it did not fire. */
    const covered = new Set<string>(COINS as string[]);
    for (const a of allRows.filter(x => !covered.has(x.coin))) {
      const { data: off, error: offErr } = await admin.from(T.price_alerts).update({ active: false }).eq('id', a.id).eq('active', true).select('id');
      if (offErr || !off?.length) continue;   // another run took it, or the write failed: looked at again next run
      const to = a.user_id ? chatIdByUser.get(a.user_id) : undefined;
      if (!to || isMutedFor(mutedByUser, a.user_id!, 'price_alerts')) continue;
      await tg(token, to, `ℹ️ <b>Price alert removed</b>\n\nYour alert on <b>${escapeHtml(String(a.coin).toUpperCase())}</b> at <b>$${fmtAlertPrice(a.target_price)}</b> was switched off because LiquidityHQ no longer covers this coin. Nothing else changed.`);
    }
    const rows = allRows.filter(a => covered.has(a.coin));
    /* The candles of a coin are read when an alert of it may have been touched by a wick (no live hit), as before, and, since X2, when an alert of
       it has a live hit: they tell whether the crossing was seen. Only a hit adds a read, so a quiet run costs what it did. */
    const wickCoins = [...new Set(rows
      .filter(a => evaluatePriceAlert(a, prices[a.coin] ?? null, []) == null)
      .map(a => a.coin))];
    const hitCoins = rows.filter(a => evaluatePriceAlert(a, prices[a.coin] ?? null, []) != null).map(a => a.coin);
    const candleCoins = [...new Set([...wickCoins, ...hitCoins])];
    const candlesByCoin = new Map<string, Candle1m[]>();
    await runBatched(candleCoins.map(coin => async () => {
      const m = bybitMarketForCoin(coin);
      if (!m) return;
      const cs = await fetchBybitCandles(m.symbol, '1', WICK_LOOKBACK_MIN, undefined, m.category);
      /* Neither Bybit nor OKX gave the candles: the coin stays on the live-price rule, as before, and the lost read is counted (skipped=wick). */
      if (cs.length === 0 && skipCounts) noteSkip(skipCounts, 'wick');
      candlesByCoin.set(coin, cs.filter(c => Number.isFinite(c.t) && Number.isFinite(c.h) && Number.isFinite(c.l) && c.h > 0 && c.l > 0).map(c => ({ startMs: c.t, high: c.h, low: c.l })));
    }), 5);

    for (const alert of rows) {
      /* Already delivered, switch-off still owed: retry the write, never the message. */
      if (PRICE_ALERT_OFF_PENDING.has(alert.id)) {
        if (await switchOff(alert.id)) PRICE_ALERT_OFF_PENDING.delete(alert.id);
        continue;
      }
      // #1667: a message that failed earlier is resent on its backoff; the touch already happened, so price is not re-checked for it.
      // A hold for an alert whose target or direction was edited since, or one older than a day, is dropped: the alert is judged afresh.
      let pending = PRICE_ALERT_PENDING.get(alert.id);
      if (pending && (pending.body.target !== alert.target_price || pending.body.direction !== alert.direction || holdExpired(pending, Date.now()))) {
        PRICE_ALERT_PENDING.delete(alert.id); pending = undefined;
      }
      if (pending && !dueForRetry(pending, Date.now())) continue;
      const price = prices[alert.coin];
      const touch = pending ? null : evaluatePriceAlert(alert, price ?? null, candlesByCoin.get(alert.coin) ?? []);
      if (!pending && !touch) continue;

      /* A price alert goes to its owner and to nobody else. A row with no owner, or one whose owner is not entitled or not connected,
         is never sent anywhere; it stays active and is looked at again next run. */
      if (!alert.user_id) continue;
      const recipient = chatIdByUser.get(alert.user_id);
      if (!recipient) continue;
      /* The "Price Level Alerts" switch on /alerts mutes the rule key `price_alerts`; it used to have no effect here (owner sweep
         2026-11-18). Off: the alert is not sent and stays active, so it fires once the switch is back on. */
      if (isMutedFor(mutedByUser, alert.user_id!, 'price_alerts')) continue;

      /* Another run holds this alert (or it was switched off since the read): nothing to send from here. */
      if (!(await claim(alert.id))) continue;

      const label    = LABELS[alert.coin] ?? alert.coin.toUpperCase();
      const dirLabel = alert.direction === 'above' ? '📈 Crossed Above' : '📉 Crossed Below';
      /* X2: "Crossed" only when the crossing was seen. A live-price hit with every eligible candle already past says the price is past the level and
         that it was reached earlier; with no candle to tell, it says only where the price is. A wick touch is a seen crossing. */
      const seen: boolean | null = pending ? (pending.body.seen ?? true) : touch!.via === 'wick' ? true : crossingSeen(alert, candlesByCoin.get(alert.coin) ?? null);
      const pastLabel = alert.direction === 'above' ? '📈 Price is above' : '📉 Price is below';

      /* What is owed is the TOUCH (QA's and PM's review of #1669). A retry rebuilds the message now, saying when the target was reached and
         today's price, instead of resending a "Current: $X" that was current hours ago. */
      const hit: HeldTouch = pending ? pending.body : touch!.via === 'wick'
        ? { target: alert.target_price, direction: alert.direction, level: touch!.level, atMs: touch!.atMs }
        : { target: alert.target_price, direction: alert.direction, level: touch!.price, atMs: Date.now(), seen };
      /* THE TOUCH TIME IS IN THE RECIPIENT'S OWN ZONE (bounty PM-B23, hunt D4): the body carries a token and tg() puts each recipient's own clock in, UTC only when the zone is unknown (alertTimeIn). */
      const at = alertAtToken(hit.atMs);
      const body = `🎯 <b>${label} Price Alert Triggered</b>\n\n` +
        `${seen === true ? dirLabel : pastLabel} <b>$${fmtAlertPrice(alert.target_price)}</b>\n` +
        (seen === false ? 'The level was reached earlier.\n' : '') +
        (seen !== true
          ? (price != null ? `Current: $${fmtAlertPrice(price)}` : '')
          : pending
          ? `Reached: $${fmtAlertPrice(hit.level)} at ${at}` + (price != null ? `\nCurrent: $${fmtAlertPrice(price)}` : '')
          : touch!.via === 'wick'
            ? `Reached: $${fmtAlertPrice(touch!.level)} (1-minute ${alert.direction === 'above' ? 'high' : 'low'} at ${at})` + (price != null ? `\nCurrent: $${fmtAlertPrice(price)}` : '')
            : `Current: $${fmtAlertPrice(touch!.price)}`) +
        (alert.label ? `\nNote: ${escapeHtml(alert.label)}` : '') +
        `\n\n<i>${stamp}</i>`;

      /* #1667: switched off only when the message actually landed in at least one chat. A failed send keeps the alert active and holds the
         message for a retry on a backoff; a send paused by the /ops kill switch consumes nothing. This used to switch the alert off after
         any send, so a user whose message failed lost the alert silently. */
      const next = afterSend(await tg(token, recipient, body, appButtonRows([`/arena?coin=${alert.coin}`, '/alerts']), alert.label ? [escapeHtml(alert.label)] : undefined), pending, hit, Date.now());
      if (next.pending) PRICE_ALERT_PENDING.set(alert.id, next.pending); else PRICE_ALERT_PENDING.delete(alert.id);
      if (!next.consume) { await release(alert.id); continue; }

      if (!(await switchOff(alert.id))) {
        PRICE_ALERT_OFF_PENDING.add(alert.id);
        apiError('telegram/alert', new Error(`price alert ${alert.id} was delivered but could not be switched off; it will not be sent again and the write is retried each run`));
      }
      // Deliberately NOT added to `fired`. Historically that list fed an
      // app-wide in-memory feed served by /api/telegram/history and shown on
      // /alerts to everyone, so pushing one user's coin and target price into
      // it published their private alert to every other user. That feed has
      // since been removed entirely (it was never user-scoped, so it did not
      // belong on a page describing "your" alerts), but the rule still holds:
      // `fired` is for market-wide signals only. A price alert is by
      // definition one person's, so it must not leak into a shared surface if
      // one is ever reintroduced.
    }

    // #1667: a held message for an alert that is no longer active (deleted, or switched off elsewhere) is dropped - the map stays bounded.
    const activeIds = new Set(rows.map(a => a.id));
    for (const id of [...PRICE_ALERT_PENDING.keys()]) if (!activeIds.has(id)) PRICE_ALERT_PENDING.delete(id);
    for (const id of [...PRICE_ALERT_OFF_PENDING]) if (!activeIds.has(id)) PRICE_ALERT_OFF_PENDING.delete(id);
  } catch { /* skip */ }
  return fired;
}

/* ════════════════════════════════════════
   9. FEAR & GREED EXTREME
   ════════════════════════════════════════ */
/* FNGData and readFng moved to lib/fng.ts so the predicate can be unit-tested without a route
   or a fetch stand-in (QA, #1727). The reasoning for the whole-string match lives with it. */

async function checkFearGreed(
  token: string, recipients: Recipient[], mutedByUser: Map<string, Set<string>>, stamp: string, thresholdsByUser: Map<string, UserThresholds>,
): Promise<string[]> {
  const fired: string[] = [];
  const eligible = recipients.filter(r => !isMutedFor(mutedByUser, r.userId, 'fear_greed'));
  if (eligible.length === 0) return fired;
  try {
    const res  = await fetch('https://api.alternative.me/fng/', { cache: 'no-store', signal: AbortSignal.timeout(7_000) });
    if (!res.ok) return [];
    const json = await res.json() as { data: FNGData[] };
    const read = readFng(json);
    if (!read) return [];
    const val  = read.value;
    /* The classification line disappears when alternative.me sent no wording, rather than printing
       "Classification: <b></b>" (QA, #1727). The number is the alert; the wording is decoration. */
    const clsLine = read.label ? `Classification: <b>${read.label}</b>\n` : '';
    /* THE DAY THE VALUE BELONGS TO (path 15): the index changes once a day; the source's own timestamp is the start of that UTC day. */
    const tsSec = Number((json.data?.[0] as { timestamp?: string } | undefined)?.timestamp);
    const valueLine = Number.isFinite(tsSec) && tsSec > 0 ? `Value of: ${new Date(tsSec * 1000).toISOString().slice(0, 10)} (UTC)\n` : '';

    /* EACH RECIPIENT'S OWN LEVEL (path 15, PM 2026-12-12): "Extreme fear below" and "Extreme greed above" in Settings now drive this alert, with 15 and 85 as the stored defaults. Recipients who share a level share one message, and the
       cooldown is per chat, so one person's level cannot burn another's alert. */
    for (const side of ['fear', 'greed'] as const) {
      const byLevel = new Map<number, string[]>();
      for (const r of eligible) {
        const th = thresholdsByUser.get(r.userId) ?? DEFAULT_THRESHOLDS;
        const level = side === 'fear' ? th.fngFear : th.fngGreed;
        const hit = side === 'fear' ? val <= level : val >= level;
        if (!hit || onCooldown(`fng_${side}_${r.chatId}`, CD.fng)) continue;
        byLevel.set(level, [...(byLevel.get(level) ?? []), r.chatId]);
      }
      /* EACH CHAT IS MARKED ONLY WHEN IT RECEIVED THE MESSAGE (PM's review, 2026-12-25), as the daily summary does: one send per chat, so a failed one is tried again next run. */
      for (const [level, chats] of byLevel) {
        for (const chat of chats) {
          const fngRes = await tg(token, chat, side === 'fear'
          ? `🩸 <b>Fear &amp; Greed: ${val}</b>\n\n` + clsLine + `Your alert: at or below ${level}\n` + valueLine + `\nReadings this low are often read as pessimism, not as a timing signal\n\n<i>${stamp}</i>`
          : `🔥 <b>Fear &amp; Greed: ${val}</b>\n\n` + clsLine + `Your alert: at or above ${level}\n` + valueLine + `\nReadings this high are often read as optimism, not as a timing signal\n\n<i>${stamp}</i>`);
          if (fngRes.sent > 0) markSent(`fng_${side}_${chat}`);
        }
      }
      if (byLevel.size > 0) fired.push(`Fear & Greed ${side} (${val})`);
    }
  } catch { /* skip */ }
  return fired;
}

/* ════════════════════════════════════════
   10. DAILY SUMMARY - OPT-IN, AT EACH RECIPIENT'S CHOSEN HOUR IN THEIR OWN TIMEZONE
   Who, when and what: lib/dailySummary.ts.
   ════════════════════════════════════════ */
async function checkDailySummary(
  token: string, recipients: Recipient[], mutedByUser: Map<string, Set<string>>, stamp: string,
  frMap: Record<string, number | null>, lsMap: Record<string, number | null>, thresholdsByUser: Map<string, UserThresholds>,
  extras: Record<string, SqueezeExtra>,
): Promise<string[]> {
  const d = new Date();
  const optedIn = recipients.filter(r => isDailySummaryOn(mutedByUser.get(r.userId)));
  if (optedIn.length === 0) return [];

  /* Chosen hours. Only non-default hours are stored, so a missing row means 7. A failed read sends nothing this tick (and marks
     nothing), rather than sending everyone at the default hour: the next tick in the window tries again. */
  const hourByUser = new Map<string, number>();
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await selectAllRows('alert:daily_summary_hours', 'user_id', () =>
      admin.from(T.user_settings).select('user_id, daily_summary_hour').not('daily_summary_hour', 'is', null));
    if (error) return [];
    for (const row of data ?? []) hourByUser.set(String(row.user_id), summaryHour(row.daily_summary_hour));
  } catch { return []; }

  const due: { r: Recipient; zone: string }[] = [];
  for (const r of optedIn) {
    /* UTC when we do not know the recipient's zone (owner, 2026-10-31) - see the note above CHAT_TZ's readers. "Already sent" is the user's local DATE,
       not a 23 h cooldown (QA F1): moving the hour earlier no longer skips a day. Marker unchanged: the ledger's epoch ms under daily_summary_<chatId>. */
    const zone = CHAT_TZ.get(r.chatId) || 'UTC';
    const chosen = hourByUser.get(r.userId) ?? DEFAULT_DAILY_SUMMARY_HOUR;
    if (!summaryDueNow(lastSentAt(`daily_summary_${r.chatId}`), chosen, zone, d.getTime())) continue;
    due.push({ r, zone });
  }
  if (due.length === 0) return [];

  /* No market data: nothing is sent and nothing is marked, so the next tick inside the window tries again. */
  const movers = await fetchMovers24h();
  if (movers.length === 0) return [];

  const squeezeReads: SqueezeRead[] = COINS.map(coin => {
    const fr = frMap[coin]; const ls = lsMap[coin];
    const { score, dir } = squeezeOf(fr, ls, extras[coin]);
    return { coin, label: LABELS[coin] ?? coin.toUpperCase(), score, dir, fundingPct: fr != null ? fr * 100 : null, longPct: ls != null ? ls * 100 : null, takerBuyPct: extras[coin]?.takerBuyRatio != null ? extras[coin]!.takerBuyRatio! * 100 : null, volRatio: extras[coin]?.volRatio ?? null };
  });

  const sent = await Promise.all(due.map(async ({ r, zone }) => {
    // #1632 item 1: a stored zone that Intl rejects must not reject the whole Promise.all - date-stamp that one recipient in UTC.
    let dateStr: string;
    const dateLocale = tgDateLocale(CHAT_LANG.get(r.chatId) ?? 'en'); // the date in the reader's language (#1651)
    try {
      dateStr = d.toLocaleString(dateLocale, { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' });
    } catch {
      dateStr = d.toLocaleString(dateLocale, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
    }
    const excluded = (coin: string) => isMutedFor(mutedByUser, r.userId, `coin:${coin}`);
    const threshold = (thresholdsByUser.get(r.userId) ?? DEFAULT_THRESHOLDS).squeezeThreshold;
    const messages = buildDailySummaryMessages({
      dateStr, stamp, threshold,
      movers: topMovers(movers, excluded),
      setups: squeezeSetups(squeezeReads, threshold, excluded),
      squeezeKnown: squeezeReads.some(s => s.fundingPct != null || s.longPct != null),   // no read at all: the block is left out, not "None at or above"
    });
    /* One message, or two in order when the text would pass Telegram's length limit (lib/dailySummary.ts). The day counts as sent once the first one landed: a failed second part must not resend the first on the next run. */
    const res = await tg(token, r.chatId, messages[0]);
    if (res.sent > 0) markSent(`daily_summary_${r.chatId}`);
    if (res.sent > 0) for (const part of messages.slice(1)) await tg(token, r.chatId, part);
    return res.sent > 0;
  }));

  const n = sent.filter(Boolean).length;
  return n > 0 ? [`Daily summary (${n})`] : [];
}

/* ════════════════════════════════════════
   11. SENTIMENT EXTREMES (#20)
   Fires when F&G + BTC funding rate + BTC L/S ratio all hit extremes together
   ════════════════════════════════════════ */
interface LSItem { longShortRatio: string; longAccount: string; shortAccount: string }

async function checkSentimentExtremes(
  token: string, recipients: Recipient[], mutedByUser: Map<string, Set<string>>, stamp: string,
  frMap: Record<string, number | null>, skipCounts: SkipCounts,
): Promise<string[]> {
  const fired: string[] = [];
  const chatId = recipientChatIds(recipients, mutedByUser, 'sentiment_extremes');
  if (chatId.length === 0) return fired;
  try {
    const btcFR = frMap['btc'];
    if (btcFR == null) return [];

    // Fetch F&G and BTC L/S ratio in parallel
    const [fngR, lsR] = await Promise.allSettled([
      fetch('https://api.alternative.me/fng/', { cache: 'no-store', signal: AbortSignal.timeout(7_000) }),
      exchangeFetch('https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=5m&limit=1', { cache: 'no-store', signal: AbortSignal.timeout(7_000) }),
    ]);

    // fngR (alternative.me) is not Binance - only lsR's failure counts here.
    if (fngR.status !== 'fulfilled' || !fngR.value.ok) return [];

    const fngJson = await fngR.value.json() as { data: FNGData[] };
    const fngRead = readFng(fngJson);
    if (!fngRead) return [];
    const fng     = fngRead.value;
    // Already parenthesised, or empty - so a missing classification leaves no "( )" behind.
    const fngCls  = fngRead.label ? ` (${fngRead.label})` : '';

    /* #1651 (QA finding C): an unguarded parseFloat here made both sentiment gates false, so the alert simply did not fire - "no
       extreme" and "we could not read positioning" looked identical. Return early instead: nothing is sent either way, but the
       reason is now in the code rather than in the arithmetic. */
    let longFrac = NaN;
    let ratioFromBybit = false; // the message says so when Bybit supplied the ratio (QA B7b)
    if (lsR.status === 'fulfilled' && lsR.value.ok) {
      const lsData = await lsR.value.json() as LSItem[];
      longFrac = lsData?.length ? parseFloat(lsData[0].longAccount) : NaN;
    } else {
      noteSkip(skipCounts, 'binance');
    }
    /* BYBIT USES THE SAME THRESHOLDS (PM decision 2026-11-18, #1651 / OWNER-BLOCKERS row 13): when Binance's BTC ratio cannot be read,
       Bybit's BTC account ratio (buyRatio = long share) is read instead and judged by the same 60 % lines, as the squeeze check already does. */
    if (!Number.isFinite(longFrac)) {
      try {
        const res = await exchangeFetch('https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=BTCUSDT&period=5min&limit=1', { cache: 'no-store', signal: AbortSignal.timeout(7_000) });
        if (res.ok) {
          const d = await res.json() as { result?: { list?: Array<{ buyRatio: string }> } };
          const item = d.result?.list?.[0];
          longFrac = item ? parseFloat(item.buyRatio) : NaN;
          ratioFromBybit = true;
        }
      } catch { /* both venues failed: nothing is sent */ }
    }
    if (!Number.isFinite(longFrac) || longFrac < 0 || longFrac > 1) return [];
    const longPct  = longFrac * 100;   // e.g. 60.87
    const shortPct = 100 - longPct;
    const frPct    = btcFR * 100;

    // ── BEARISH EXTREME: F&G greedy + FR long-heavy + L/S long-heavy ──
    // All 3 screaming "longs are overcrowded" → dump risk is elevated
    /* THE SHARED BANDS (path 15): funding is heavy at lib/fundingBands.ts and a side at SHARE_EDGES.heavy, the same lines the dashboard's contrarian flag uses. It had its own +0.04% and 60%. */
    const frBand = fundingBandOf(btcFR);
    if (fng >= 75 && frBand === 'heavyPos' && longFrac >= SHARE_EDGES.heavy && !onCooldown('sentiment_bear', CD.sentiment)) {
      const sentRes = await tg(token, chatId,
        `🚨 <b>Sentiment Extremes - Greed and Long-Heavy Positioning</b>\n\n` +
        `😱 F&amp;G: <b>${fng}</b>${fngCls}\n` +
        `💸 BTC funding: <b>+${frPct.toFixed(4)}%</b> per 8 h - longs paying shorts\n` +
        `📊 L/S Ratio${ratioFromBybit ? ' (Bybit)' : ''}: <b>${longPct.toFixed(1)}% Long</b> / ${shortPct.toFixed(1)}% Short\n\n` +
        `Signal: All 3 sentiment gauges at extremes - <b>long-heavy positioning</b>` +
        `\n\n<i>${stamp}</i>`
      );
      if (sentRes.sent === 0) return fired;   // marked only when it reached someone (PM's review, 2026-12-25)
      markSent('sentiment_bear');
      fired.push(`Sentiment extremes - greed, long-heavy (F&G ${fng}, FR +${frPct.toFixed(4)}%, Long ${longPct.toFixed(0)}%)`);
    }

    // ── BULLISH EXTREME (contrarian): F&G fearful + FR short-heavy + L/S short-heavy ──
    // All 3 screaming "shorts are overcrowded" → squeeze / reversal risk
    if (fng <= 25 && frBand === 'heavyNeg' && (1 - longFrac) >= SHARE_EDGES.heavy && !onCooldown('sentiment_bull', CD.sentiment)) {
      const sentRes = await tg(token, chatId,
        `🟢 <b>Sentiment Extremes - Fear and Short-Heavy Positioning</b>\n\n` +
        `😨 F&amp;G: <b>${fng}</b>${fngCls}\n` +
        `💸 BTC FR: <b>${frPct.toFixed(4)}%</b> per 8 h - Shorts paying\n` +
        `📊 L/S Ratio${ratioFromBybit ? ' (Bybit)' : ''}: <b>${longPct.toFixed(1)}% Long</b> / ${shortPct.toFixed(1)}% Short\n\n` +
        `Signal: All 3 sentiment gauges at fear extremes - <b>short-heavy positioning</b>` +
        `\n\n<i>${stamp}</i>`
      );
      if (sentRes.sent === 0) return fired;   // marked only when it reached someone (PM's review, 2026-12-25)
      markSent('sentiment_bull');
      fired.push(`Sentiment extremes - fear, short-heavy (F&G ${fng}, FR ${frPct.toFixed(4)}%, Long ${longPct.toFixed(0)}%)`);
    }
  } catch { /* skip */ }
  return fired;
}

/* ════════════════════════════════════════
   12. SQUEEZE / FLUSH THRESHOLD ALERTS
   Fires when funding rate + L/S ratio both scream overcrowding (score ≥ 70)
   ════════════════════════════════════════ */

async function fetchAllLSR(skipCounts: SkipCounts): Promise<Record<string, number | null>> {
  const result: Record<string, number | null> = {};
  COINS.forEach(c => (result[c] = null));
  await Promise.all([
    // Binance perp L/S ratio
    ...Object.entries(BINANCE_PERP).map(async ([coin, sym]) => {
      try {
        const res = await fetchOrSkip(
          `https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${sym}&period=5m&limit=1`,
          { cache: 'no-store', signal: AbortSignal.timeout(7_000) },
          skipCounts, 'binance',
        );
        if (!res) return;
        const d = await res.json() as Array<{ longAccount: string }>;
        /* #1651 (QA finding B): was an unguarded parseFloat. `NaN != null` is TRUE, so a corrupt Binance field filled this slot, the
           Bybit branch below read the coin as already done and never ran, and a bad source silently suppressed a working one. */
        const v = d?.[0] ? parseFloat(d[0].longAccount) : NaN;
        if (Number.isFinite(v) && v >= 0 && v <= 1) result[coin] = v;
      } catch { /* skip */ }
    }),
    // Bybit-only coins L/S ratio
    ...Object.entries(BYBIT_KLINE_SYMS).map(async ([coin, sym]) => {
      if (result[coin] != null) return;
      try {
        const res = await exchangeFetch(
          `https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${sym}&period=5min&limit=1`,
          { cache: 'no-store', signal: AbortSignal.timeout(7_000) }
        );
        if (!res.ok) return;
        const d = await res.json() as { result?: { list?: Array<{ buyRatio: string }> } };
        const item = d.result?.list?.[0];
        /* Same guard on the fallback itself: a NaN here would reach squeezeEngine, where every threshold against it is false, so
           positioning would contribute nothing to the score with nothing saying positioning was missing. */
        const v = item ? parseFloat(item.buyRatio) : NaN;
        if (Number.isFinite(v) && v >= 0 && v <= 1) result[coin] = v;
      } catch { /* skip */ }
    }),
  ]);
  return result;
}

/* THE ALERT USES THE PAGE'S SQUEEZE ENGINE (path 12 hunt, PM 2026-12-12): lib/squeezeEngine.ts, with funding, long/short share, the 2-hour taker flow and the
   volume bonus, and a direction only when two inputs agree. This job used to score funding and long share alone, with the weak rungs the page had dropped and no
   two-signal gate, so the threshold in Settings was compared with a different number from the one the Scanner shows. Taker flow and volume come from the same cached
   market snapshot the page reads (lib/marketSnapshotData.ts), so this costs no exchange request of its own; when the snapshot cannot be read they are absent and the
   engine scores what arrived (it needs two inputs either way). Funding and the long/short share are still read by this job's own fetches (the page reads the same
   measures through its own sources), so the rules and cut-offs are one but the two reads can differ by a poll. */
interface SqueezeExtra { takerBuyRatio: number | null; volRatio: number | null }
async function fetchSqueezeExtras(): Promise<Record<string, SqueezeExtra>> {
  const out: Record<string, SqueezeExtra> = {};
  try {
    const res = await Promise.race([
      marketSnapshotData(),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 8_000)),
    ]);
    if (!res || !res.ok) return out;
    for (const [coin, k] of Object.entries(res.data.klines ?? {})) {
      const taker = typeof k?.takerBuyRatio === 'number' && Number.isFinite(k.takerBuyRatio) ? k.takerBuyRatio : null;
      const vol = typeof k?.volRatio === 'number' && Number.isFinite(k.volRatio) ? k.volRatio : null;
      out[coin] = { takerBuyRatio: taker, volRatio: vol };
    }
  } catch { /* the snapshot is an extra: without it the engine scores funding and long/short alone */ }
  return out;
}

function squeezeOf(fr: number | null, longRatio: number | null, extra: SqueezeExtra | undefined): { score: number; dir: 'LONG_LIQ' | 'SHORT_SQ' | 'NEUTRAL' } {
  const r = squeezeEngine({
    fundingRate: fr,
    longRatio,
    shortRatio: longRatio != null ? 1 - longRatio : null,
    takerBuyRatio: extra?.takerBuyRatio ?? null,
    takerBasis: 'candles',   // the snapshot's taker split is the 2-hour candle window, the same one the page scores
    volRatio: extra?.volRatio ?? null,
  });
  return { score: r.score, dir: r.dir };
}

async function checkSqueezeAlerts(
  stamp: string,
  frMap: Record<string, number | null>,
  lsMap: Record<string, number | null>,
  prices: Record<string, number>,
  queue: SignalEntry[],
  recipients: Recipient[],
  thresholdsByUser: Map<string, UserThresholds>,
  extras: Record<string, SqueezeExtra>,
  audienceIds?: readonly string[],
): Promise<string[]> {
  const fired: string[] = [];
  // Loosest (most sensitive) squeeze threshold across everyone an alert can reach -
  // mirrors checkRSI's approach (push people too); exact per-recipient delivery is decided
  // later in flushSignals via passesThreshold.
  const ids = audienceIds ?? recipients.map(r => r.userId);
  const thValues = ids.map(id => (thresholdsByUser.get(id) ?? DEFAULT_THRESHOLDS).squeezeThreshold);
  const loosestTh = thValues.length ? Math.min(...thValues) : DEFAULT_THRESHOLDS.squeezeThreshold;

  for (const coin of COINS) {
    const fr       = frMap[coin];
    const longRat  = lsMap[coin];
    const price    = prices[coin];
    const { score, dir } = squeezeOf(fr, longRat, extras[coin]);
    if (score < loosestTh || dir === 'NEUTRAL') continue;

    const key = `squeeze_${dir}_${coin}`;

    const label    = LABELS[coin];
    const frPct    = fr != null ? (fr >= 0 ? '+' : '') + (fr * 100).toFixed(4) + '%' : '-';
    const longPct  = longRat != null ? (longRat * 100).toFixed(1) + '%' : '-';
    const shortPct = longRat != null ? ((1 - longRat) * 100).toFixed(1) + '%' : '-';
    const canonicalHit = score >= DEFAULT_THRESHOLDS.squeezeThreshold;
    /* A LINE WHOSE SOURCE IS MISSING IS LEFT OUT, NOT PRINTED AS A DASH (off-site failing-text sweep, PM 2026-11-20): with a user threshold below 70 one input can carry the score, so the other read may be absent. */
    const lsLine = longRat != null ? `L/S Ratio: <b>${longPct} long / ${shortPct} short</b>\n` : '';
    /* THE OTHER TWO INPUTS OF THE SCORE, SAID (path 15): taker flow (the 2-hour candle window) and a volume spike count in the squeeze score, so the lines are here when they were read; a line whose input is missing is left out. */
    const ex = extras[coin];
    const extraLines = (ex?.takerBuyRatio != null ? `Taker buys (2 h): <b>${(ex.takerBuyRatio * 100).toFixed(0)}%</b>\n` : '')
      + (ex?.volRatio != null && ex.volRatio >= 1.2 ? `Volume: ${ex.volRatio.toFixed(1)}x average\n` : '');

    if (dir === 'SHORT_SQ') {
      // Shorts overcrowded - expect pump to flush them
      queue.push({
        coin, dir: 'long', ruleKey: 'squeeze', name: `${label} short-heavy positioning (${score}/100)`, price,
        title: `Short-heavy positioning - Score ${score}/100`,
        body:
          `⚡ <b>SHORT-HEAVY POSITIONING - ${label}/USDT</b>\n` +
          `Score: <b>${score}/100</b>\n\n` +
          (fr != null ? `Funding: <b>${frPct}</b> per 8 h (shorts paying heavily)\n` : '') +
          lsLine + extraLines + `\n` +
          `Positioning is short-heavy.\n\n` +
          `<i>${stamp}</i>`,
        metricValue: score, thresholdKind: 'squeeze', canonicalHit,
        cooldown: { key, ms: CD.squeeze },
      });
      fired.push(`${label} short-heavy positioning (${score}/100)`);
    } else {
      // Longs overcrowded - expect dump to flush them
      queue.push({
        coin, dir: 'short', ruleKey: 'squeeze', name: `${label} long-heavy positioning (${score}/100)`, price,
        title: `Long-heavy positioning - Score ${score}/100`,
        body:
          `🔥 <b>LONG-HEAVY POSITIONING - ${label}/USDT</b>\n` +
          `Score: <b>${score}/100</b>\n\n` +
          (fr != null ? `Funding: <b>${frPct}</b> per 8 h (longs paying heavily)\n` : '') +
          lsLine + extraLines + `\n` +
          `Positioning is long-heavy.\n\n` +
          `<i>${stamp}</i>`,
        metricValue: score, thresholdKind: 'squeeze', canonicalHit,
        cooldown: { key, ms: CD.squeeze },
      });
      fired.push(`${label} long-heavy positioning (${score}/100)`);
    }
  }
  return fired;
}

/* ════════════════════════════════════════
   12b. DISTRIBUTION - BIG PLAYERS TAKING PROFIT
   Server-side twin of the Dashboard's Distribution Tracker. Scoring lives in
   lib/distribution.ts (shared with the client) - this function only derives
   the inputs from Binance futures data: 1h klines carry taker-buy volume
   (field 9) for the sell-flow, the 15-minute ones (lib/cvdRule.ts) for sellers into strength, topLongShortPositionRatio gives
   whale positioning, funding from
   frMap. The OI trend is the one exception: it comes from BYBIT, through the
   same bootstrapReadings + trendBetween the dashboard uses, so the two cannot
   disagree about the same measurement (#1696). Fires at score >= 70 with a 4h
   per-coin cooldown. Muted coins are
   skipped before fetching.
   ════════════════════════════════════════ */

/* WHAT CHANGES ONCE AN HOUR IS READ ONCE AN HOUR: the top traders' long share (period=1h) is published once an hour, but the check runs every pass.
   The exchange labels each hourly entry with the start of its hour, and the current hour's entry appears shortly after the full hour. So an answer is
   held, until the next full hour, only when its entry carries the current hour (or later); an older entry (the exchange has not published yet, a
   restart just after the hour, a gap of hours) is used for this pass and read again on the next one. A new value is therefore used on the first pass
   that can see it, and a held value never delays an alert. A refused or unreadable answer is never held. */
const topRatio1hHeld = new Map<string, { v: number; ts: number; until: number }>();
async function topRatio1h(sym: string): Promise<number | null> {
  const now = Date.now();
  const held = topRatio1hHeld.get(sym);
  if (held && now < held.until) return held.v;
  try {
    const r = await exchangeFetch(`https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=${sym}&period=1h&limit=1`,
      { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!r.ok) return null;
    const top = await r.json() as Array<{ longAccount: string; timestamp?: number | string }>;
    const v = parseFloat(top[0]?.longAccount ?? '');
    if (!isFinite(v)) return null;
    const ts = Number(top[0]?.timestamp);
    const hourStart = Math.floor(now / 3_600_000) * 3_600_000;
    if (Number.isFinite(ts) && ts >= hourStart) topRatio1hHeld.set(sym, { v, ts, until: hourStart + 3_600_000 });
    return v;
  } catch { return null; }
}

async function checkDistribution(
  stamp: string,
  frMap: Record<string, number | null>,
  queue: SignalEntry[],
  fullyMutedCoins: Set<string>,
  skipCounts: SkipCounts,
): Promise<string[]> {
  const fired: string[] = [];

  const tasks = COINS
    .filter(coin => !fullyMutedCoins.has(coin) && BINANCE_PERP[coin])
    .map(coin => async () => {
      try {
        const sym = BINANCE_PERP[coin];
        /* #1696 (owner, 2026-10-22): the OI trend comes from BYBIT, the dashboard's source, not from Binance. The rest of this check stays
           on Binance, because taker-buy volume and the top-trader ratio exist only there. Two Bybit calls replace the one Binance OI call:
           the OI points, and the 5-minute klines whose opens date them - which is the pair bootstrapReadings takes, exactly as the
           dashboard does it in components/MarketProvider.tsx. A coin Bybit does not list gets no OI trend, the way a coin Binance did not
           list got none before. */
        const bySym = BYBIT_SYMS[coin];
        // This check reads its 5-minute candles itself (the raw rows date the OI points); they pass the same limiter, and are counted here.
        if (bySym) runCounters.bybitKlineCalls += 1;
        const [kRes, topRes, byOiRes, byKlRes] = await Promise.allSettled([
          exchangeFetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=1h&limit=26`,
            { cache: 'no-store', signal: AbortSignal.timeout(8_000) }),
          topRatio1h(sym),   // held within the hour (topRatio1h)
          bySym ? fetchBybitOi5m(bySym, skipCounts) : Promise.resolve(null), // #1651: shared with checkOISpike, one request per coin per pass
          bySym ? exchangeFetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${bySym}&interval=5&limit=20`,
            { cache: 'no-store', signal: AbortSignal.timeout(8_000) }) : Promise.resolve(null),
        ]);
        // klines is the load-bearing leg here - oiRes/topRes degrade their own
        // fields gracefully below (see oiTrend's own `if` guard) rather than
        // bailing the whole check, so only klines failing counts as a skip.
        if (kRes.status !== 'fulfilled' || !kRes.value.ok) { noteSkip(skipCounts, 'binance'); return; }
        const kl = await kRes.value.json() as Array<unknown[]>;
        if (kl.length < 26) return;

        const closes = kl.map(k => parseFloat(k[4] as string));
        const vols   = kl.map(k => parseFloat(k[5] as string));
        const tbVols = kl.map(k => parseFloat(k[9] as string)); // taker buy base volume
        const price  = closes[closes.length - 1];
        const base24 = closes[closes.length - 25];
        if (!(base24 > 0)) return;
        const change24hPct = (price - base24) / base24 * 100;

        // Taker ratio over the last ~5h
        const v5  = vols.slice(-5).reduce((a, b) => a + b, 0);
        const tb5 = tbVols.slice(-5).reduce((a, b) => a + b, 0);
        const takerBuyRatio = v5 > 0 ? tb5 / v5 : null;

        /* Sellers into strength over the last closed 12 hours (row 225): the site's distribution input, the same rule from the same
           15-minute candles (lib/cvdRule.ts). It read the hourly candles here (13 back to the forming one) and the site the hourly
           CVD divergence instead; null when the candles did not come, so the score counts it as missing rather than as "not seen". */
        const half = takerWindow(await futures15m(sym), SELLERS_WINDOW_CANDLES);
        const sellers12h = half ? sellersIntoStrength(half) : null;

        /* OI trend vs price: ONE SOURCE, ONE WINDOW and ONE CODE PATH with the dashboard (#1617 the rule, #1696 the source).
           bootstrapReadings takes Bybit's newest OI point and the one exactly 60 minutes before it, pairs each with the open of the
           5-minute candle starting at that moment, and trendBetween applies the screens' floors (OI >= 0.3% AND price >= 0.2%).
           It used to be 24 hourly Binance points against the 24 h price change with 2% / 0.5% floors, under a comment claiming it matched
           the client store - untrue since #1617 (#1651, QA finding 1), and a different exchange besides (#1696, QA's follow-up).
           This also closes QA's LOW finding for this path: bootstrapReadings requires the older point to be one window back to within a
           minute, so a gapped series is rejected on ELAPSED TIME instead of counting as an hour because it has enough samples.
           Bybit quotes some symbols per 1000 tokens, which cannot matter here: OI and price are both Bybit's own and the trend is a pair of
           percentage changes, so a constant factor cancels. */
        let oiTrend: DistributionInputs['oiTrend'] = null;
        if (byOiRes.status === 'fulfilled' && byOiRes.value && byKlRes.status === 'fulfilled' && byKlRes.value?.ok) {
          const oiJson = byOiRes.value as { result?: { list?: Array<{ openInterest?: unknown; timestamp?: unknown }> } };
          const klJson = await byKlRes.value.json() as { result?: { list?: string[][] } };
          const readings = bootstrapReadings(oiJson.result?.list, klJson.result?.list);
          if (readings) oiTrend = trendBetween(readings[0], readings[1]);
        }

        // Top-trader dollar-weighted long share
        const whaleLongRatio: number | null = topRes.status === 'fulfilled' ? topRes.value : null;

        const avg20 = vols.slice(-21, -1).reduce((a, b) => a + b, 0) / 20;
        const fr = frMap[coin];

        const res = computeDistributionScore({
          change24hPct,
          sellers12h,
          takerBuyRatio,
          oiTrend,
          whaleLongRatio,
          fundingRatePct: fr != null ? fr * 100 : null,
          volRatio: avg20 > 0 ? vols[vols.length - 1] / avg20 : null,
          priceBelowVwap: null, // not derived server-side
        });
        /* #673: scale the gate to what these inputs could actually score.
           Owner's ruling, 2026-09-03 - not a lower constant.

           This caller passes `priceBelowVwap: null` above, and whaleLongRatio
           is empty whenever the Binance lsr endpoint is down (#657). A fixed 70
           was a bar set for a complete score being applied to a partial one, so
           the gate silently TIGHTENED as feeds dropped: a genuinely
           distributing coin scored lower and never fired.

           Because every branch in the scorer adds and none subtract, this can
           only ever have suppressed true alerts - it could not produce false
           ones. That is the hard failure to notice, since a missed alert and a
           quiet market are the same observation.

           EXPECT MORE ALERTS TO FIRE, especially while lsr is unavailable.
           That is the bug being fixed, not a regression. Before reverting this
           because volume rose, check `scoreableMax` on the scores that fired -
           if it is below 100, they are alerts the fixed threshold was
           swallowing.

           Scaling rather than a constant matters because it self-corrects: at
           full data scoreableMax is 100 and this is exactly the old `< 70`. */
        /* MIN_SCOREABLE first, and it is not belt-and-braces. Scaling alone
           has a hole at the bottom: with no scoreable inputs at all,
           scoreableMax is 0 and `0 >= 0 * 0.70` is TRUE, so a coin with no data
           would alert - which the fixed `< 70` blocked for free. A unit test
           caught that before this shipped.

           Requiring 60 of the 105 possible points to be reachable is the
           marketStore.ts:290 pattern: refuse to make the claim when too little
           was measurable, rather than making it from thin evidence. It admits
           the real degraded case (85, lsr down) and rejects the pathological
           ones. */
        const MIN_SCOREABLE = 60;
        if (!res || res.scoreableMax < MIN_SCOREABLE) return;
        if (res.score < res.scoreableMax * 0.70) return;

        const key = `distribution_${coin}`;
        if (onCooldown(key, CD.distribution)) return;

        const label = LABELS[coin];

        queue.push({ pushKey: { key: key, ms: Math.max(CD.distribution - 120_000, CD.distribution / 2) },
          coin, dir: 'short', ruleKey: 'distribution', name: `${label} distribution (${res.score}/100)`, price,
          title: `Possible distribution - Score ${res.score}/100`,
          body:
            `💰 <b>POSSIBLE DISTRIBUTION - ${label}/USDT</b>\n` +
            `Score: <b>${res.score}/100</b>\n` +
            (res.scoreableMax < 100 ? `Built from inputs worth ${res.scoreableMax} of 100 points.\n` : '') + `\n` +
            `Price still up <b>+${change24hPct.toFixed(1)}%</b> in 24h, while these distribution signs show:\n` +
            res.reasons.map(r => `• ${r}`).join('\n') + '\n\n' +
            `\n\n<i>${stamp}</i>`,
        });
        markSent(key);
        fired.push(`${label} distribution detected (${res.score}/100)`);
      } catch { /* skip */ }
    });

  await runBatched(tasks, 5);
  return fired;
}

/* ════════════════════════════════════════
   13. EMA BUY/SELL SIGNAL
   Real chart-parity signal - calls the exact same detectEMASignals() the
   Arena chart uses (lib/strategyCore.ts), same DEFAULT_FILTER_PARAMS, so a
   fired alert is bit-for-bit the same BUY/SELL marker the chart would draw
   right now. Replaces the old checkEMASetup (a soft "value zone, wait for
   it" state check) and checkEMACross (an unrelated simple 200EMA cross) -
   neither matched the chart's actual rule (see pendings/ALERTS.md).
   Every timeframe the chart itself offers is checked here; which ones a
   user actually receives is entirely their own choice on /alerts (capped at
   ALERT_TF_CAP there) - fullyMutedTfs (nobody has this TF on at all) skips
   the fetch/compute entirely, same cost-control shape as fullyMutedCoins.
   ════════════════════════════════════════ */

// EMA_SIGNAL_TFS, EMASignalTF and fetchRibbonCandles now live in
// lib/ribbonCandles.ts so /api/alerts/preview evaluates the same bars this
// cron does - see the note there.

async function checkEMASignal(
  stamp: string,
  queue: SignalEntry[],
  fullyMutedTfs: Set<EMASignalTF>,
  tf: EMASignalTF,
): Promise<string[]> {
  const fired: string[] = [];
  if (fullyMutedTfs.has(tf)) return fired;
  const ruleKey = `ema_signal_${tf}`;
  const tfLabel = tf.toUpperCase();

  // Two variants per coin - Default and Anti-Chop (STRICT_FILTER_PARAMS) -
  // computed from the same fetched candles. Each recipient only ever
  // receives the variant matching their own Arena chart's Anti-Chop Filter
  // setting (see passesThreshold's antiChopMode check), so a fired alert is
  // always the same BUY/SELL marker that recipient's own chart would draw.
  const MODES: Array<{ antiChopMode: boolean; params: typeof DEFAULT_FILTER_PARAMS; dedupSuffix: string }> = [
    { antiChopMode: false, params: DEFAULT_FILTER_PARAMS, dedupSuffix: 'default' },
    { antiChopMode: true,  params: STRICT_FILTER_PARAMS,  dedupSuffix: 'strict' },
  ];

  await Promise.all(COINS.map(async coin => {
    try {
      // Closed candles only (owner decision 2026-10-22): the newest kline is still forming, and an alert sent on it cannot be taken back if
      // it closes back inside the EMA 9 / EMA 20. See closedCandles in lib/ribbonCandles.ts. The chart keeps its live marker.
      const readAt = Date.now();
      /* THE WHOLE HELD SET (row 366), not its newest 300: the chart's marks read the long set of the same candles, and on the same series the EMAs
         then start far enough back that the two give the same signals. One under BASE_SET_LIMIT, so it stays the normal set, never the long read. */
      const candles = closedCandles(await fetchRibbonCandles(coin, tf, readAt, BASE_SET_LIMIT - 1), tf);
      noteCandleVenue(coin, tf, readAt);
      if (candles.length < 55) return; // same minimum runway the chart's own hook requires
      /* the venue these candles came from, read at once (the same held set): the entry price below is one of their closes */
      const entryVenue = heldCandleVenue(coin, tf) ?? undefined;

      for (const mode of MODES) {
        const { signalLongs, signalShorts } = detectEMASignals(candles, tf, mode.params);
        const all = [...signalLongs, ...signalShorts];
        if (all.length === 0) continue;
        const latest = all.sort((a, b) => b.timestamp - a.timestamp)[0];
        if (latest.pending) continue; // still on the live edge - not a confirmed call yet

        // Identity-based dedup (not a time cooldown) - re-fires only when
        // alternation produces a genuinely NEW signal, never on every tick
        // while the same one is still current. Each filter mode dedups
        // independently since they can hold different "current" signals.
        const dedupKey = `${coin}_${tf}_${mode.dedupSuffix}`;
        const owedKey = `ema:${dedupKey}:${latest.timestamp}`;
        /* Seen, so everyone it reached has it; a chat that surely did not receive it is still owed it while the signal is inside its age limit. */
        const owedTo = emaSignalLastTs.get(dedupKey) === latest.timestamp ? owedChats(owedKey) : null;
        if (emaSignalLastTs.get(dedupKey) === latest.timestamp && !owedTo) continue;
        /* NEVER AN OLDER SIGNAL AFTER A NEWER ONE (PM 2026-12-26): when the newest signal, already sent, is hidden later (the chase rule at this deploy, or a
           move right at its limit whose ATR shifts a little with the window), the newest left is an OLDER one. It is not news; it is not sent. */
        const seenTs = emaSignalLastTs.get(dedupKey);
        if (seenTs != null && latest.timestamp < seenTs) continue;
        /* AN OLD SIGNAL IS NOT NEWS (owner sweep 2026-11-18): switching a timeframe on sent whatever signal its chart last had, days old,
           with a stale entry price. A signal more than 3 candles old is recorded as seen and not sent.
           ITS AGE COUNTS FROM THE CANDLE WHERE IT IS KNOWN (fillIndex). Since row 364 that is the signal candle itself (latest.timestamp); the dedup key stays
           latest.timestamp, so a signal already marked seen stays seen. */
        const confirmedAt = candles[latest.fillIndex]?.time ?? latest.timestamp;
        if (Date.now() - confirmedAt > 3 * (TF_MS[tf] ?? Infinity)) { emaSignalLastTs.set(dedupKey, latest.timestamp); clearOwedKey(owedKey); continue; }
        /* BUY AND SELL ALTERNATE (owner's order 2026-12-28, lib/strategyCore.ts detectEMASignals): with no earlier signal in these 300 candles, this one
           cannot be checked against the one before it, so the long set is read once and the ribbon worked out on it; a signal it does not give (a repeat
           of the last direction) is not sent, as the chart hides it. A failed long read sends as before. */
        if (all.length === 1) {
          const long = closedCandles(await fetchRibbonCandles(coin, tf, Date.now(), 1500).catch(() => [] as OHLCV[]), tf);
          if (long.length > candles.length) {
            const again = detectEMASignals(long, tf, mode.params);
            if (![...again.signalLongs, ...again.signalShorts].some(x => x.timestamp === latest.timestamp && x.dir === latest.dir)) { emaSignalLastTs.set(dedupKey, latest.timestamp); clearOwedKey(owedKey); continue; }
          }
        }
        const markSeen = () => emaSignalLastTs.set(dedupKey, latest.timestamp);

        const label   = LABELS[coin];
        const fmtP    = fmtSignalPrice;
        const dirWord = latest.dir === 'long' ? 'BUY' : 'SELL';

        queue.push({
          coin, dir: latest.dir, ruleKey, name: `${label} ${dirWord} signal (${tfLabel})`, price: latest.entryPrice,
          source: entryVenue,
          title: `${dirWord} Signal (${tfLabel})`,
          antiChopMode: mode.antiChopMode,
          // Both mode variants share this ruleKey with no other field to tell
          // them apart - without this, Anti-Chop's variant would double up
          // alongside Default's in the shared Alert Track Record every time
          // both fire. Default is the canonical EMA definition (see
          // DEFAULT_FILTER_PARAMS in strategyCore.ts), same precedent as
          // rsi/squeeze's canonicalHit excluding personal-threshold-only hits.
          canonicalHit: !mode.antiChopMode,
          onSent: markSeen,
          owed: { key: owedKey, until: confirmedAt + 3 * (TF_MS[tf] ?? 0), ...(owedTo ? { only: owedTo } : {}) },
          /* Per SIGNAL, not per direction (no chased signal, PM 2026-12-26): a skipped Buy can leave two Sells in a row, and the second is a new signal that
             must be pushed; the same signal is still pushed once. */
          pushKey: { key: `ema_${coin}_${tf}_${mode.antiChopMode ? 'ac' : 'df'}_${latest.dir}_${latest.timestamp}`, ms: 4 * (TF_MS[tf] ?? 3_600_000) },
          body:
            `${latest.dir === 'long' ? '🟢' : '🔴'} <b>${label}/USDT ${dirWord} (${tfLabel})</b>\n\n` +
            `Entry: <b>$${fmtP(latest.entryPrice)}</b>\n` +
            `SL: $${fmtP(latest.sl)} · TP: $${fmtP(latest.tp)} (2:1)` +
            // #985 gap 1: the chart's own signal now reflects a trader's
            // Strategy panel selection; this alert deliberately does not (see
            // the comment above checkEMASignal's MODES table, and
            // app/arena/page.tsx around useEMAStrategy's call site). Said
            // here so a trader who sees their chart disagree with an alert
            // for the same coin has the reason in the message that could
            // otherwise read as a bug.
            `\n<i>Standard EMA ribbon signal - not your chart's indicator selection.</i>` +
            `\n\n<i>${stamp}</i>`,
        });
        fired.push(`${label} ${dirWord} signal (${tfLabel})`);
      }
    } catch { /* skip */ }
  }));

  return fired;
}

/* ════════════════════════════════════════
   WEB PUSH DISPATCH
   ════════════════════════════════════════ */
/** The per-person push mark of an entry: its cooldown, or for EMA and structure entries their push key. */
const pushMark = (e: SignalEntry): { key: string; ms: number } | undefined => e.cooldown ?? e.pushKey;

async function dispatchPush(queue: SignalEntry[], mutedByUser: Map<string, Set<string>>, thresholdsByUser: Map<string, UserThresholds>, proUserIds: Set<string>): Promise<void> {
  // Same send-only kill switch as tg() - shares the 'telegram' flag rather
  // than a separate one, since /ops/config's "Telegram + Push alerts" switch
  // is meant to silence both outbound channels together.
  if (!(await isFeatureEnabled('telegram'))) return;

  const pubKey  = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privKey = process.env.VAPID_PRIVATE_KEY;
  const email   = process.env.VAPID_EMAIL;
  if (!pubKey || !privKey || !email) return;
  /* Nothing queued this run, nothing to push: the subscriptions are not read at all (they were read in full on every run). */
  if (!queue.length) return;

  const admin = getSupabaseAdmin();
  // Paged (#1397) - a plain read stops at 1000 subscriptions. Ordered by
  // endpoint, the column push/subscribe upserts on, so it is unique. Only the four columns a send uses.
  const { data: allSubs } = await selectAllRows('alert:push_subscriptions', 'endpoint', () =>
    admin.from(T.push_subscriptions).select('endpoint, p256dh, auth, user_id'));
  if (!allSubs?.length) return;

  // Signal alerts are a Pro feature. Telegram delivery already filters on
  // proUserIds (see checkPriceAlerts / flushSignals recipients), but this
  // push path used to fan out to EVERY stored subscription - so a free user
  // who enabled browser notifications received the full Pro alert stream.
  const subs = (allSubs as Array<{ endpoint: string; p256dh: string; auth: string; user_id: string }>)
    .filter(s => proUserIds.has(s.user_id) && !HELD_USERS.has(s.user_id)); // paused / snoozed / quiet hours hold push too ("pause all alerts")
  if (!subs.length) return;

  webpush.setVapidDetails(email, pubKey, privKey);

  /* THE PUSH SPEAKS THE SUBSCRIBER'S LANGUAGE (alerts hunt, PM 2026-12-11), through the same label tables as the Telegram alert. A failed read leaves English. */
  const pushLang = new Map<string, TgLocale>();
  let pushLabels = new Map<TgLocale, Record<string, string> | null>();
  try {
    const userIds = [...new Set(subs.map(s => s.user_id))];
    for (let i = 0; i < userIds.length; i += 200) {
      const { data: langRows } = await admin.from(T.user_settings).select('user_id, language').in('user_id', userIds.slice(i, i + 200));
      for (const row of langRows ?? []) pushLang.set(row.user_id as string, tgLocaleOf(row.language as string | null | undefined));
    }
    pushLabels = await tgLabelsForAll(pushLang.values());
  } catch { /* English */ }

  // Group by coin - same logic as flushSignals
  const byCoin = new Map<string, SignalEntry[]>();
  for (const e of queue) {
    const arr = byCoin.get(e.coin) ?? [];
    arr.push(e);
    byCoin.set(e.coin, arr);
  }

  const expired: string[] = [];
  let pushSent = 0;
  let pushFailed = 0;

  for (const [coin, entries] of byCoin) {
    const label = LABELS[coin] ?? coin.toUpperCase();

    await Promise.allSettled(
      subs.map(async sub => {
        /* THE SAME PER-PERSON COOLDOWN AS TELEGRAM, ON ITS OWN KEY (PM's review, 2026-12-25): a condition that holds (RSI, squeeze) is queued on every 5-minute run, and push sent it every
           time. A push starts its cooldown only after it was delivered. */
        const eligible = entries.filter(e =>
          isEligibleFor(mutedByUser, sub.user_id, e) && passesThreshold(e, thresholdsByUser.get(sub.user_id))
          && !(pushMark(e) && onCooldown(`push:${pushMark(e)!.key}:${sub.user_id}`, pushMark(e)!.ms)));
        if (eligible.length === 0) return;
        // #985 gap 1: "standard EMA" on the single-signal case only - the
        // multi-signal line already covers several rule types (not just
        // ema_signal_*) and naming one of them here would misrepresent it as
        // covering the whole notification the way the single-signal body does.
        const lang = pushLang.get(sub.user_id) ?? 'en';
        const labels = pushLabels.get(lang) ?? null;
        const body = eligible.length === 1
          ? localizeTelegram(`${label}: ${eligible[0].title}${eligible[0].ruleKey.startsWith('ema_signal_') ? ` · ${tgText('TG_PUSH_STANDARD_EMA', labels)}` : ''}`, lang, labels)
          : tgText('TG_PUSH_ALIGNED', labels, { label, n: eligible.length });
        // The tap opens the coin the push is about (142cf).
        const payload = JSON.stringify({ title: 'LiquidityHQ', body, tag: `lhq-${coin}`, url: `/arena?coin=${encodeURIComponent(coin)}` });
        /* Re-checked at SEND time, not only at subscribe time (security audit #1413): a stored row that is not an https URL on a known push service is skipped, never called. Skipped is not a delivery failure, so it does not touch pushFailed. */
        const endpoint = validPushEndpoint(sub.endpoint);
        if (!endpoint) return;
        if (!sendAllowed()) return;   // row 354: past the pass's deadline no new push starts
        try {
          await trackSend(webpush.sendNotification(
            { endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { timeout: PUSH_SEND_TIMEOUT_MS }
          ));
          pushSent++;
          for (const e of eligible) { const m = pushMark(e); if (m) markSent(`push:${m.key}:${sub.user_id}`); }
        } catch (err: unknown) {
          /* 404 and 410 both mean the push service no longer knows this subscription: removed, not retried every run. */
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) expired.push(sub.endpoint);
          else pushFailed++;
        }
      })
    );
  }

  // Reported here rather than from a tally in the main handler, because this
  // function is void-ed at the call site and finishes after the response has
  // gone out - the handler has already returned by the time these results
  // exist. Render runs a normal long-lived Node process, so the floating
  // promise does complete; this would need rethinking only on a runtime that
  // freezes the container at response time.
  //
  // A 410 is NOT a failure of the push service: it means that particular
  // subscription is gone (browser uninstalled, permission revoked), which is
  // why they are pruned below rather than retried. Counting them as delivery
  // failures would show Web Push as broken every time a user cleared their
  // browser data.
  if (pushSent + pushFailed > 0) {
    reportHealth('webpush:vapid', 'delivery', pushFailed === 0,
      pushFailed === 0
        ? `${pushSent} sent${expired.length ? `, ${expired.length} expired` : ''}`
        : `${pushFailed} of ${pushSent + pushFailed} failed`,
      pushSent);
  }

  if (expired.length > 0) {
    await admin.from(T.push_subscriptions).delete().in('endpoint', expired);
  }
}

/* ════════════════════════════════════════
   MAIN HANDLER
   ════════════════════════════════════════ */
/* Muted alert groups - set on /alerts page, stored in Supabase, one row per
   (user_id, key) since 2026-07-17 (previously a single global table - any
   user's mute silenced everyone's Telegram feed, see
   supabase/migrations/20260717_muted_alerts_per_user.sql). null = the read failed or timed out: UNKNOWN, not "nothing muted" (B6, see fetchThresholdsByUser). */
async function fetchMutedKeysByUser(): Promise<Map<string, Set<string>> | null> {
  const fallback = null;
  const query = (async () => {
    try {
      const db = getSupabaseAdmin();
      // Paged (#1397), ordered by the (user_id, key) primary key. A plain read
      // stops at 1000 rows, and a mute past that point was ignored. One user
      // can hold many rows here, so this table can reach 1000 well before the
      // per-user tables do.
      const { data, error } = await selectAllRows('alert:muted_alerts', ['user_id', 'key'], () =>
        db.from(T.muted_alerts).select('user_id, key'));
      if (error || !data) return fallback;
      const map = new Map<string, Set<string>>();
      for (const row of data) {
        const uid = String(row.user_id);
        if (!map.has(uid)) map.set(uid, new Set());
        map.get(uid)!.add(String(row.key));
      }
      return map;
    } catch { return fallback; }
  })();
  // 5s cap - a slow read is UNKNOWN (null), not an empty mute list
  const cap = new Promise<Map<string, Set<string>> | null>(res => setTimeout(() => res(fallback), 5_000));
  return Promise.race([query, cap]);
}

/* ════════════════════════════════════════
   MARKET STRUCTURE (price action) - lib/priceAction.ts
   A second, price-only read that runs alongside the EMA ribbon alerts and
   never feeds into them. Its own rule_key, its own dedup, its own wording,
   so a recipient can always tell which system fired - and can mute one
   without losing the other.

   Only 1h and 4h. Structure on a 1m chart is noise, and the EMA rule already
   covers every timeframe the chart offers; the point of this alert is the
   swing levels a swing trader would actually mark. STRUCTURE_TFS now lives in
   lib/structurePrefs.ts so /alerts renders exactly the timeframes this cron
   computes, instead of the two lists being kept in sync by a comment.
   ════════════════════════════════════════ */

// A structure break is only worth a notification while it is still news. On a
// fresh process the dedup map is empty, so without this the first run would
// happily announce whatever break happened to be latest - possibly days old.
const STRUCTURE_MAX_AGE_BARS = 3;

const structureLastTs = new Map<string, number>();

// Still deliberately does NOT take fullyMutedTfs. That set means "no user has
// this EMA timeframe switched on", and reusing it here would couple two
// unrelated systems: muting the EMA 1h alert would silently also kill 1h
// structure alerts. unusedTfs is the structure-specific equivalent, computed
// from the structure keys alone - see where it is built in the main handler.
async function checkStructureSignal(
  stamp: string,
  queue: SignalEntry[],
  tf: StructureTF,
  unusedTfs: Set<string>,
): Promise<string[]> {
  const fired: string[] = [];
  // Opt-in at the system level, defaulting OFF (lib/featureFlags.ts). The
  // per-recipient opt-in below is the other half: this flag decides whether the
  // feature runs at all, structure_on_<tf> rows decide who hears about it.
  // Both default to silence, which is the point - the original bug was a
  // default that only applied to users who opened the /alerts page, while the
  // cron ran regardless and delivered to every connected chat.
  if (!(await isFeatureEnabled('structure_alerts'))) return fired;
  // Nobody has this timeframe switched on, so every candle fetch below would be
  // discarded at the delivery filter. Cheapest possible skip, same shape as
  // fullyMutedTfs for the EMA rule.
  if (unusedTfs.has(tf)) return fired;
  const ruleKey = `structure_${tf}`;
  const tfLabel = tf.toUpperCase();

  await Promise.all(COINS.map(async coin => {
    try {
      // Closed candles only, like the EMA alert (owner, 2026-10-22: "alert only on finished candles"). The message says "price closed
      // above the prior swing high"; on the forming candle that close has not happened yet. See closedCandles in lib/ribbonCandles.ts.
      const readAt = Date.now();
      const candles = closedCandles(await fetchRibbonCandles(coin, tf, readAt), tf);
      noteCandleVenue(coin, tf, readAt);
      if (candles.length < 30) return;

      const signals = detectStructureSignals(
        candles.map(c => ({
          timestamp: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
        })),
      );
      if (!signals.length) return;
      const latest = signals[signals.length - 1];

      // Must be on one of the last few bars - see STRUCTURE_MAX_AGE_BARS.
      const lastBarTs = candles[candles.length - 1].time;
      const barMs = candles.length > 1
        ? candles[candles.length - 1].time - candles[candles.length - 2].time
        : 0;
      if (barMs > 0 && lastBarTs - latest.timestamp > barMs * STRUCTURE_MAX_AGE_BARS) return;
      /* ...and by the clock too: on a stale candle set (its newest bar itself old) a break near that bar is still old news, and its seen mark may already be
         trimmed (SEEN_KEEP_BARS), so without this it could go out twice. One bar of give for the candle still forming. */
      if (barMs > 0 && Date.now() - latest.timestamp > barMs * (STRUCTURE_MAX_AGE_BARS + 1)) return;

      // Identity dedup on the breaking candle, same shape as the EMA rule:
      // re-fires only on a genuinely new break, never every tick while the
      // same one is still the latest.
      const dedupKey = `${coin}_${tf}`;
      const owedKey = `structure:${dedupKey}:${latest.timestamp}`;
      const owedTo = structureLastTs.get(dedupKey) === latest.timestamp ? owedChats(owedKey) : null;   // seen: only the chats still owed it
      if (structureLastTs.get(dedupKey) === latest.timestamp && !owedTo) return;
      // Recorded only once a message carrying it was delivered (onSent below), not before the send (owner sweep 2026-11-18).
      const markSeen = () => structureLastTs.set(dedupKey, latest.timestamp);

      const label = LABELS[coin];
      const fmtP  = fmtSignalPrice;
      const isBull = latest.dir === 'bull';
      const kindWord = latest.kind === 'CHOCH' ? 'Change of Character' : 'Break of Structure';
      const shortKind = latest.kind === 'CHOCH' ? 'CHoCH' : 'BOS';

      queue.push({
        coin,
        dir: isBull ? 'long' : 'short',
        ruleKey,
        name: `${label} ${shortKind} ${isBull ? 'up' : 'down'} (${tfLabel})`,
        price: latest.price,
        title: `${shortKind} ${isBull ? '▲' : '▼'} (${tfLabel})`,
        // Not counted in the shared Alert Track Record. That record measures
        // the EMA rule's hit rate, and mixing a different system's signals
        // into it would make both numbers meaningless.
        canonicalHit: false,
        onSent: markSeen,
        owed: { key: owedKey, until: latest.timestamp + barMs * (STRUCTURE_MAX_AGE_BARS + 2), ...(owedTo ? { only: owedTo } : {}) },
        pushKey: { key: `structure_${coin}_${tf}_${latest.dir}`, ms: 4 * (TF_MS[tf] ?? 3_600_000) },
        body:
          `${isBull ? '🔵' : '🟣'} <b>${label}/USDT ${shortKind} ${isBull ? 'UP' : 'DOWN'} (${tfLabel})</b>\n\n` +
          `${kindWord} - price closed ${isBull ? 'above' : 'below'} the prior swing ` +
          `${isBull ? 'high' : 'low'} at <b>$${fmtP(latest.level)}</b>\n` +
          `Close: <b>$${fmtP(latest.price)}</b>\n` +
          (latest.volumeRatio != null
            ? `Volume: ${latest.volumeRatio.toFixed(1)}x average${latest.volumeBacked ? ' ⚡' : ' (light)'}\n`
            : '') +
          `\n<i>Price-action signal - separate from the EMA buy/sell rule.</i>`,
      });
      fired.push(`${ruleKey}:${coin}`);
    } catch { /* one coin failing must not take down the rest of the run */ }
  }));

  return fired;
}

let structureDedupHydrated = false;

/* THE SEEN MARKS KEEP ONLY WHAT A CHECK CAN STILL USE, AND ARE WRITTEN ONLY WHEN THEY CHANGE. A mark is read only against a signal of its own key, and a
   signal more than 3 candles old is never sent (EMA: the age rule in checkEMASignal; structure: STRUCTURE_MAX_AGE_BARS), so a mark older than
   SEEN_KEEP_BARS candles of its timeframe cannot stop anything and is dropped; a key whose timeframe is not known is kept. Without this both maps only
   grew (a coin taken off the list kept its marks) and were written whole on every run. */
const SEEN_KEEP_BARS = 6;
function keyTfMs(key: string): number | undefined {
  for (const part of key.split('_').slice(1)) if (TF_MS[part]) return TF_MS[part];
  return undefined;
}
function pruneSeen(map: Map<string, number>, nowMs: number): void {
  for (const [k, ts] of map) { const ms = keyTfMs(k); if (ms && nowMs - ts > SEEN_KEEP_BARS * ms) map.delete(k); }
}
/** The last value saved per app_config key, so an unchanged value is not written again. */
const savedConfigJson = new Map<string, string>();
async function saveConfigIfChanged(key: string, value: unknown): Promise<void> {
  const json = JSON.stringify(value);
  if (savedConfigJson.get(key) === json) return;
  const { error } = await getSupabaseAdmin().from(T.app_config).upsert({ key, value }, { onConflict: 'key' });
  if (!error) savedConfigJson.set(key, json);
}

async function hydrateStructureDedup(): Promise<void> {
  if (structureDedupHydrated) return;
  structureDedupHydrated = true;
  try {
    const admin = getSupabaseAdmin();
    const { data } = await admin.from(T.app_config).select('value').eq('key', 'structure_signal_dedup').maybeSingle();
    const saved = data?.value as Record<string, number> | undefined;
    if (saved) for (const [k, v] of Object.entries(saved)) structureLastTs.set(k, v);
    if (saved) savedConfigJson.set('structure_signal_dedup', JSON.stringify(saved));
  } catch { /* fail open - worst case this run behaves like a fresh process */ }
}

async function persistStructureDedup(): Promise<void> {
  try {
    pruneSeen(structureLastTs, Date.now());
    await saveConfigIfChanged('structure_signal_dedup', Object.fromEntries(structureLastTs));
  } catch { /* best-effort - a missed persist just re-derives next run */ }
}

/* ── Push owed past the deadline (app_config 'push_owed') ──────────────────────
   PUSH WAS SKIPPED AFTER THE PASS'S DEADLINE while the marks of what Telegram delivered were committed (code review, PM 2 Jan 2027), so the next run did not
   queue those alerts again and a push subscriber never got them. The entries of a pass whose push did not start are kept here, with what push needs to judge
   each person (no Telegram-only parts), and the next pass pushes them first. Each person's own push mark (cooldown or pushKey) still stops a second send,
   and an entry older than PUSH_OWED_MS is dropped: an alert that late is no longer news. */
const PUSH_OWED_MS = 10 * 60_000;
const PUSH_OWED_MAX = 100;
type PushOwed = Omit<SignalEntry, 'onSent' | 'owed'> & { until: number };
let pushOwed: PushOwed[] = [];
let pushOwedHydrated = false;
let pushOwedSaved = '[]';   // the list as it stands in app_config, so it is written only when it changed
async function hydratePushOwed(): Promise<void> {
  if (pushOwedHydrated) return;
  pushOwedHydrated = true;
  try {
    const { data } = await getSupabaseAdmin().from(T.app_config).select('value').eq('key', 'push_owed').maybeSingle();
    const saved = Array.isArray(data?.value) ? data.value as PushOwed[] : [];
    pushOwedSaved = JSON.stringify(saved);   // what is stored now: an emptied list is then written (PM's review)
    const now = Date.now();
    pushOwed = saved.filter(e => e && typeof e.title === 'string' && typeof e.body === 'string' && typeof e.ruleKey === 'string' && Number(e.until) > now).slice(-PUSH_OWED_MAX);
  } catch { /* fail open: a lost list means an owed push is not sent, never sent twice */ }
}
/* An owed entry keeps the time it first became owed through a pass (PM's review): owed again by a pass that also runs late, it keeps that first `until`, so an
   alert does not stay news for ever across a run of slow passes. */
const owedUntil = new WeakMap<SignalEntry, number>();
/** The entries still owed to push, taken out of the list (the caller pushes them now, or owes them again). */
function takePushOwed(now: number): SignalEntry[] {
  const out = pushOwed.filter(e => e.until > now).map(e => { const c: Record<string, unknown> = { ...e }; delete c.until; const entry = c as unknown as SignalEntry; owedUntil.set(entry, e.until); return entry; });
  pushOwed = [];
  return out;
}
/* ONE ENTRY PER PUSH MARK AND COIN (PM's review): a pass that hit the deadline with nothing delivered on Telegram drops its marks, so the next pass queues the
   same alert again while the owed copy is still here; both would be pushed and read as "2 signals aligned". The newer one is kept. */
function oncePerMark(list: readonly SignalEntry[]): SignalEntry[] {
  const byKey = new Map<string, SignalEntry>();
  for (const e of list) { const m = e.cooldown ?? e.pushKey; byKey.set(`${m ? m.key : `${e.ruleKey}|${e.title}`}|${e.coin}`, e); }
  return [...byKey.values()];
}
function owePush(entries: readonly SignalEntry[], now: number): void {
  const keep = entries.map(e => { const c: Record<string, unknown> = { ...e, until: owedUntil.get(e) ?? now + PUSH_OWED_MS }; delete c.onSent; delete c.owed; return c as unknown as PushOwed; });
  pushOwed = [...pushOwed.filter(e => e.until > now), ...keep.filter(e => e.until > now)].slice(-PUSH_OWED_MAX);
}
async function persistPushOwed(): Promise<void> {
  const value = JSON.stringify(pushOwed);
  if (value === pushOwedSaved) return;   // written only when it changed
  try {
    await getSupabaseAdmin().from(T.app_config).upsert({ key: 'push_owed', value: pushOwed }, { onConflict: 'key' });
    pushOwedSaved = value;
  } catch { /* best effort, like the owed ledger */ }
}

/* ── Owed per chat (app_config 'telegram_owed') ──────────────────────────────
   A signal or headline marked done once ONE chat received it (EMA and structure seen marks, news) used to be lost for every chat whose send
   failed. The ledger keeps, per signal, the chats that SURELY did not receive it (TgResult.notReceived) until the signal's own age limit; the next
   run sends it to those chats alone, and a delivery takes the chat off. Kept in app_config like the seen marks, so a restart keeps it. */
/* `chats` maps each owed chat to the failed attempts so far. A chat that refuses every time is not retried every 5 minutes until the age limit (three days on a
   1d signal): after OWED_MAX_ATTEMPTS failures it is dropped (PM's review of #3618). */
const OWED_MAX_ATTEMPTS = 6;
const owedLedger = new Map<string, { chats: Map<string, number>; until: number }>();
function owedChats(key: string): ReadonlySet<string> | null {
  const o = owedLedger.get(key);
  if (!o || o.until <= Date.now() || o.chats.size === 0) return null;
  return new Set(o.chats.keys());
}
function addOwed(key: string, chats: readonly string[], until: number): void {
  if (chats.length === 0 || !(until > Date.now())) return;
  const o = owedLedger.get(key) ?? { chats: new Map<string, number>(), until };
  for (const c of chats) {
    const n = (o.chats.get(c) ?? 0) + 1;
    if (n >= OWED_MAX_ATTEMPTS) o.chats.delete(c); else o.chats.set(c, n);   // the first send plus 5 owed retries, then it stops
  }
  o.until = Math.max(o.until, until);
  if (o.chats.size === 0) owedLedger.delete(key); else owedLedger.set(key, o);
}
function clearOwed(key: string, chats: readonly string[]): void {
  const o = owedLedger.get(key);
  if (!o) return;
  for (const c of chats) o.chats.delete(c);
  if (o.chats.size === 0) owedLedger.delete(key);
}
function clearOwedKey(key: string): void { owedLedger.delete(key); }

let owedHydrated = false;
async function hydrateOwed(): Promise<void> {
  if (owedHydrated) return;
  owedHydrated = true;
  try {
    const { data } = await getSupabaseAdmin().from(T.app_config).select('value').eq('key', 'telegram_owed').maybeSingle();
    const saved = data?.value as Record<string, { chats?: unknown; until?: unknown }> | undefined;
    if (saved) for (const [k, v] of Object.entries(saved)) {
      const until = Number(v?.until);
      const chats = new Map<string, number>();
      if (v?.chats && typeof v.chats === 'object' && !Array.isArray(v.chats)) {
        for (const [c, n] of Object.entries(v.chats as Record<string, unknown>)) { const a = Number(n); if (Number.isFinite(a) && a > 0 && a < OWED_MAX_ATTEMPTS) chats.set(c, a); }
      }
      if (until > Date.now() && chats.size) owedLedger.set(k, { chats, until });
    }
  } catch { /* fail open: a lost ledger means an owed message is not re-sent, never sent twice */ }
}
async function persistOwed(): Promise<void> {
  try {
    const now = Date.now();
    const value: Record<string, { chats: Record<string, number>; until: number }> = {};
    for (const [k, o] of owedLedger) { if (o.until > now && o.chats.size) value[k] = { chats: Object.fromEntries(o.chats), until: o.until }; else owedLedger.delete(k); }   // an expired entry goes from memory too
    await getSupabaseAdmin().from(T.app_config).upsert({ key: 'telegram_owed', value }, { onConflict: 'key' });
  } catch { /* best effort, like the seen marks */ }
}

/* ── EMA signal dedup persistence (app_config) ──────────────────────────────
   emaSignalLastTs is a plain in-memory Map - wiped on every deploy/restart.
   Render restarted this service 8 times in one afternoon (2026-07-27) and
   each restart made the next cron tick resend EVERY currently-active EMA
   signal to Telegram, including ones armed days earlier, because the empty
   Map treated them all as brand new (confirmed: XRP's 30M SELL, armed
   2026-07-21, got re-sent at 11:30, 14:20, 16:35 and 19:00 on 07-27, each
   time 1-3 minutes after a deploy's finishedAt). alertOutcomes.ts already
   had to work around this same failure mode for the outcome-tracking table
   (see its OUTCOME_DEDUP_MS comment) - this applies the same DB-backed fix
   to the actual Telegram send gate. Hydrated once per process lifetime,
   persisted back after every run, so a fresh process picks up exactly where
   the last one left off instead of starting from empty. */
let dedupHydrated = false;

async function hydrateEMASignalDedup(): Promise<void> {
  if (dedupHydrated) return;
  dedupHydrated = true; // set first - a failed read must never retry every tick
  try {
    const admin = getSupabaseAdmin();
    const { data } = await admin.from(T.app_config).select('value').eq('key', 'ema_signal_dedup').maybeSingle();
    const saved = data?.value as Record<string, number> | undefined;
    if (saved) for (const [k, v] of Object.entries(saved)) emaSignalLastTs.set(k, v);
    if (saved) savedConfigJson.set('ema_signal_dedup', JSON.stringify(saved));
  } catch { /* fail open - worst case this run behaves like a fresh process */ }
}

async function persistEMASignalDedup(): Promise<void> {
  try {
    pruneSeen(emaSignalLastTs, Date.now());
    await saveConfigIfChanged('ema_signal_dedup', Object.fromEntries(emaSignalLastTs));
  } catch { /* best-effort - a missed persist just re-derives correctly next run */ }
}

/* ── Alert cooldown persistence (app_config) ── #1278
 * lib/alertCooldown.ts's ledger is a plain in-memory Map - every restart
 * wipes it, so the next tick could resend anything that had fired minutes
 * earlier and was still on cooldown from a user's perspective. Same failure
 * mode, same fix, as hydrateEMASignalDedup/persistEMASignalDedup above (the
 * 2026-07-27 restart storm that motivated those) - applied here to the
 * ledger that gates EVERY check in this file, not just EMA signals.
 *
 * DELIBERATELY STRICTER than that pattern's "fail open" on a read failure.
 * EMA/structure dedup covers one rule each; a bad read there means one
 * rule's worth of possible resends, which was judged an acceptable risk
 * against just proceeding. This ledger is shared by every check - a failed
 * hydrate here risks a full-alert-engine resend burst, not one rule's
 * worth, so `hydrateAlertCooldown` returns whether it actually knows the
 * real cooldown state, and `runAlerts` skips the ENTIRE run when it does
 * not, rather than alert from a map it cannot vouch for. "Unknown is not
 * no": failing to confirm what's already on cooldown is not the same fact
 * as nothing being on cooldown, and guessing the latter risks the exact
 * burst this exists to prevent. */
let cooldownHydrated = false;
let cooldownHydrateOk = false;
let cooldownHydrateError: unknown = null;

/* healthError() (lib/apiHealth.ts) only reads .message off a real Error
 * instance, falling back to String(e) otherwise - Supabase's own
 * PostgrestError is a plain object, not an Error, so that fallback is what
 * printed the [object Object] the ABORTED log line shipped with. This reads
 * .message/.code directly off whatever shape actually comes back. */
function describeCooldownHydrateError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object') {
    const obj = e as Record<string, unknown>;
    const parts = [obj.message, obj.code].filter((p): p is string => typeof p === 'string');
    if (parts.length) return parts.join(' - ');
  }
  return String(e);
}

async function hydrateAlertCooldown(): Promise<boolean> {
  if (cooldownHydrated) return cooldownHydrateOk;
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.from(T.app_config).select('value').eq('key', 'alert_cooldown').maybeSingle();
    if (error) throw error;
    const saved = data?.value as Record<string, number> | undefined;
    if (saved) importCooldownState(saved);
    if (saved) savedConfigJson.set('alert_cooldown', JSON.stringify(saved));
    cooldownHydrateOk = true;
    // #1278/#1279 fix: latch ONLY on success. This was set unconditionally
    // before the read - one failed read then latched `cooldownHydrateOk:
    // false` for the rest of the process's life, so every run after the
    // first transient failure kept returning the SAME stale answer instead
    // of trying again, aborting with 503 until the next deploy restarted
    // the process. A failure below leaves this false, so the next run's
    // call re-attempts the read instead of trusting a result that never
    // happened.
    cooldownHydrated = true;
  } catch (e) {
    cooldownHydrateOk = false; // no prior row (first-ever run) is NOT this branch - only a thrown read is
    cooldownHydrateError = e;
  }
  return cooldownHydrateOk;
}

async function persistAlertCooldown(): Promise<void> {
  try {
    await saveConfigIfChanged('alert_cooldown', exportCooldownState());   // old marks dropped, and written only on a change
  } catch { /* best-effort - a missed persist here just means the NEXT restart
               (not this run) risks the resend this feature exists to stop;
               this run's own sends already went out correctly either way. */ }
}

export async function GET(req: NextRequest) {
  // Fail-closed: spams every connected Telegram chat and force-deactivates
  // price alerts if left reachable by anyone who finds the URL. See
  // lib/cronAuth.ts for why this denies by default instead of only checking
  // when CRON_SECRET happens to be set.
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token)
    return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN not set' }, { status: 503 });

  // Safety net - never exceed Render's 30s limit
  let timerId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<NextResponse>(res => {
    timerId = setTimeout(() => res(NextResponse.json({ ok: true, fired: [], note: 'timeout - some checks skipped' })), 28_000);
  });
  /* ONE RUN AT A TIME (owner sweep 2026-11-18). A run keeps going after the 28 s answer above, and a second trigger (a scheduler retry,
     a manual check) started a second run over the same cooldown state, so the same alert could go out twice. A run that started under
     5 minutes ago and has not finished makes this call a no-op; the lock frees itself after that in case a run never returns. */
  if (alertRunStartedAt !== null && runLockHeld(alertRunStartedAt, Date.now())) {
    clearTimeout(timerId!);
    /* #3407: a slower pass (Bybit pauses are waited out now) must not be overtaken by the next 5-minute call, and the skip must be visible, not silent. */
    console.log(`[alert] skipped: the run that started ${Math.round((Date.now() - alertRunStartedAt) / 1000)} s ago is still in progress`);
    return NextResponse.json({ ok: true, fired: [], note: 'a run is already in progress' });
  }
  const startedAt = Date.now();
  alertRunStartedAt = startedAt;
  alertPhase = 'start';
  /* ROW 354: the pass runs as its own AlertPass (lib/alertPassDeadline.ts), so what one of its checks does after the pass ended is held back; and
     the finally clears the lock only while it is still this pass's own. */
  const pass = newAlertPass();
  const run = runInPass(pass, () => runAlerts(token, pass, startedAt))
    /* A throw that escapes the run is reported WITH its phase (and answered 500 as before), instead of reaching Next as an unhandled error with no frames of ours. */
    .catch(e => apiError('telegram-alert', new Error(`run failed in phase "${alertPhase}": ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`, { cause: e }), 500, 'Alert run failed'))
    .finally(() => { alertRunStartedAt = releaseLock(alertRunStartedAt, startedAt); });
  const result = await Promise.race([run, timeout]);
  clearTimeout(timerId!);
  return result;
}

/* the lock's length, ALERT_RUN_LOCK_MS, and the pass's deadline, under it, live in lib/alertPassDeadline.ts */
let alertRunStartedAt: number | null = null;
/* Where the current run is, so a throw that escapes the run says WHERE (GlitchTip showed an unhandled TimeoutError with only Node internals as frames). */
let alertPhase = 'start';

async function runAlerts(token: string, pass: AlertPass = newAlertPass(), passStartedAt: number = Date.now()): Promise<NextResponse> {
  const runStartedAt = Date.now();

  // Telegram alerts are a Pro-only feature (matches the /alerts page gate and
  // the /upgrade pricing card) - resolve which connected users are actually
  // entitled before collecting recipients, so a free user's chat_id (however it
  // got saved - the UI disables the connect form, but that's not a security
  // boundary) never receives a broadcast. "Entitled" here must match
  // lib/entitlements.ts's definition (paid Pro OR active trial) - this used to
  // check role === 'pro' only, so a brand-new signup could connect Telegram
  // and configure conditions in the UI (both correctly gated on `entitled`,
  // which includes trial) and then silently never receive a single alert for
  // the entire 14-day trial, since this cron excluded them.
  const proUserIds = new Set<string>();
  // #1630 GO-LIVE 2: the users on a TRIAL (entitled, not paid). They get the Free coin ladder (BTC / ETH / SOL) here too, see below.
  const trialUserIds = new Set<string>();
  /* A FAILED READ IS NOT "NOBODY" (code review, PM 2 Jan 2027): the plan rows or the connected chats unreadable left no recipients, yet the run went on and
     its cooldown marks were committed, so the alerts of that pass were lost for everyone. The run now ends like an unreadable mute or threshold read (B6):
     every staged mark is dropped, a health row says why, the next tick tries again. The plan lapse and plan back notices do not run on a failed read either. */
  let recipientsUnreadable: string | null = null;
  try {
    const admin = getSupabaseAdmin();
    // Paged (#1397) - a plain read stops at 1000 rows, and a Pro user past
    // that point was treated as free and dropped from every alert.
    const { data, error: subsErr } = await selectAllRows('alert:user_subscriptions', 'user_id', () =>
      admin.from(T.user_subscriptions).select(`user_id, ${PLAN_ROW_COLUMNS}`));
    if (subsErr) recipientsUnreadable = 'plans';
    const now = Date.now();
    for (const row of data ?? []) {
      // #1630 GO-LIVE 1: paid Pro ends with the paid time (period end + 48 h), not only in the AI routes. One shared rule, lib/paidPeriod.ts.
      const kind = planKindOfRow(row, now);
      if (kind !== 'free') proUserIds.add(row.user_id as string);
      if (kind === 'trial') trialUserIds.add(row.user_id as string);
    }
    if (!subsErr) {
      void sendPlanLapseNotices(token, data ?? [], now); // one "plan ended" message per lapse (lib/planLapse.ts); never throws
      void sendPlanBackNotices(token, data ?? [], now); // X3: one "alerts are on again" line when Pro is back after the pause message; never throws
    }
  } catch { /* admin key not configured - allChatIds falls back to the env var below */ }
  alertPhase = 'held-users';
  HELD_USERS = await loadHeldUserIds(Date.now());

  // Collect Pro users who have connected their Telegram
  const allChatIds: string[] = [];
  const recipients: Recipient[] = [];
  try {
    const admin = getSupabaseAdmin();
    // Paged (#1397) - a plain read stops at 1000 connected chats.
    const { data, error: chatsErr } = await selectAllRows('alert:recipients', 'user_id', () => admin
      .from(T.user_settings)
      .select('user_id, telegram_chat_id, timezone, language')
      .not('telegram_chat_id', 'is', null)
      .neq('telegram_chat_id', ''));
    if (chatsErr) recipientsUnreadable = recipientsUnreadable ? `${recipientsUnreadable} and chats` : 'chats';
    // Rebuilt every run - see the note on CHAT_TZ above.
    CHAT_TZ.clear();
    CHAT_LANG.clear();
    for (const row of data ?? []) {
      const userId = row.user_id as string;
      if (!proUserIds.has(userId) || HELD_USERS.has(userId)) continue;
      const id = (row.telegram_chat_id as string)?.trim();
      if (id && !allChatIds.includes(id)) {
        allChatIds.push(id);
        CHAT_TZ.set(id, (row.timezone as string | null) || null);
        CHAT_LANG.set(id, tgLocaleOf(row.language as string | null | undefined));
        recipients.push({ userId, chatId: id });
      }
    }
  } catch { /* admin key not configured - fall through to env var */ }
  if (recipientsUnreadable) {
    discardStagedMarks();
    reportHealth('alert:recipients', 'delivery', false, `${recipientsUnreadable} could not be read; signal and price alerts skipped this run, nothing marked as sent`);
    return NextResponse.json({ ok: true, skipped: 'recipients_unreadable', fired: [], delivery: { sent: sendTally.ok, failed: sendTally.failed, reasons: [...sendTally.reasons] } });
  }

  // Env var fallback (legacy / single-user installs) - not a per-user row,
  // predates the Pro gate. Has no user_id, so it can't be muted per-rule and
  // is not among the per-recipient sends below. It never receives a price alert.
  const envChatId = process.env.TELEGRAM_CHAT_ID;
  if (envChatId && !allChatIds.includes(envChatId)) allChatIds.push(envChatId);
  // The label tables for the languages present this run (one read each; English needs none). A failed read leaves that language in English.
  alertPhase = 'labels';
  TG_LABELS = await tgLabelsForAll(CHAT_LANG.values());

  /* No Telegram recipient is not "nobody to tell" when web push has subscribers (PM's review of #3581): the run goes on for them. A failed count read goes on too (push decides per person). */
  if (allChatIds.length === 0 && HELD_USERS.size === 0) { // everyone held is not "no recipients": the run goes on and sends nothing
    const { count: pushCount, error: pushCountErr } = await getSupabaseAdmin().from(T.push_subscriptions).select('endpoint', { count: 'exact', head: true });
    if (!pushCountErr && !pushCount) return NextResponse.json({ error: 'No Telegram recipients configured' }, { status: 503 });
  }

  // Session-based cooldowns - tighter from New York's pre-open to its cash close (08:00-16:00 New York time)
  const nyActive = isHighActivity();
  CD.whale = nyActive ? 5 * 60_000  : 30 * 60_000;
  CD.news  = nyActive ? 5 * 60_000  : 15 * 60_000;

  // TIME_TOKEN, not a rendered time: tg() replaces it per recipient with that
  // subscriber's own local clock (falling back to UTC when we don't know their
  // timezone). Was a single fixed-zone time for everyone, then a single UTC time -
  // correct but still nobody's actual wall clock. The session name beside it is
  // already timezone-independent.
  const stamp = `⏰ ${TIME_TOKEN} · ${getSession()}`;

  // Before any send in this run. The tally is module state, so a warm process
  // would otherwise carry the previous run's counts into this one's health
  // record - reporting a stale failure long after it was resolved.
  resetSendTally();
  beginStagedMarks();

  // Restore EMA signal dedup state from its last persisted snapshot before any
  // checkEMASignal call runs - no-op after the first call in this process's
  // lifetime (see hydrateEMASignalDedup).
  alertPhase = 'hydrate';
  await hydrateEMASignalDedup();
  // Same restart problem, same DB-backed fix - a fresh process must not treat
  // an existing structure break as brand new and re-announce it.
  await hydrateStructureDedup();
  await hydrateOwed();   // the chats still owed a signal or a headline (owedLedger)
  await hydratePushOwed();   // the alerts a pass past its deadline did not push (pushOwed)
  // #1278: unlike the two above, a failed read here aborts the WHOLE run -
  // see hydrateAlertCooldown's own comment for why this ledger gets the
  // stricter rule. Every check below reads onCooldown, so this must resolve
  // before any of them run, not merely before the first one that uses it.
  if (!(await hydrateAlertCooldown())) {
    // A log line, not just the response body: PM caught in review that a
    // 503 alone still reads on Render as "alerts silently stopped" unless
    // someone happens to check the JSON body - the exact "unknown read as
    // no" failure #1266 exists to fix, just one layer further out. Same
    // `[alert]` prefix everything else in this file's logging uses, so a
    // log search for it catches this too.
    console.warn(`[alert] ABORTED: cooldown hydrate failed (${describeCooldownHydrateError(cooldownHydrateError)})`);
    /* PRICE ALERTS DO NOT USE THE COOLDOWN LEDGER (hunt D5), so an unreadable ledger must not silence them: each is its own row, switched off after it is delivered. The run
       skips everything that reads the ledger (the signal alerts) and still sends the price alerts, the way the "mutes or thresholds unreadable" branch below does. */
    let priceFired: string[] = [];
    try {
      const skipCountsP: SkipCounts = {};
      const [pricesP, mutedP] = await Promise.all([fetchSpotPrices(skipCountsP), fetchMutedKeysByUser()]);
      priceFired = await checkPriceAlerts(token, stamp, pricesP, proUserIds, mutedP ?? new Map());
    } catch { /* the price alerts are retried on the next tick, as before */ }
    // 503, not the 200 an earlier draft of this had - __tests__/telegramStatusCodes.test.mts
    // enforces exactly this convention repo-wide: `ok: false` with no status
    // answers 200, and any caller checking `res.ok` reads the failure as success.
    return NextResponse.json({
      ok: false, fired: priceFired,
      note: 'cooldown state unavailable - signal alerts skipped rather than risk resending everything on cooldown; price alerts still sent',
    }, { status: 503 });
  }

  // #1266 step 1: one counter for this whole run, mutated in place by every
  // check below that talks to Binance directly - see its own declaration for
  // why a shared object rather than each function returning its own count.
  const skipCounts: SkipCounts = {};
  resetRunCounters(); // #1651: klines requests made, cache reads and the per-pass open-interest memo

  // Fetch shared data once (+ per-user muted alert groups + threshold settings)
  alertPhase = 'market-reads';
  const [frMap, prices, lsMap, mutedRaw, thresholdsRaw] = await Promise.all([
    fetchAllFR(skipCounts), fetchSpotPrices(skipCounts), fetchAllLSR(skipCounts), fetchMutedKeysByUser(), fetchThresholdsByUser(),
  ]);

  /* MUTES OR THRESHOLDS UNREADABLE (B6): the signal alerts are NOT sent this run. Without them every recipient would be treated as having muted nothing and as using the default thresholds, and the alerts they muted would go out and
     burn their cooldowns. Price alerts depend on neither, so they still run; every cooldown mark is dropped; the next tick tries again; a health row says why. */
  if (!mutedRaw || !thresholdsRaw) {
    const priceFired = await checkPriceAlerts(token, stamp, prices, proUserIds, mutedRaw ?? new Map());
    discardStagedMarks();
    reportHealth('alert:prefs', 'delivery', false, `${!mutedRaw ? 'mutes' : 'thresholds'} could not be read; signal alerts skipped this run, price alerts still sent (${priceFired.length})`);
    return NextResponse.json({ ok: true, skipped: 'prefs_unreadable', fired: priceFired, delivery: { sent: sendTally.ok, failed: sendTally.failed, reasons: [...sendTally.reasons] } });
  }
  const mutedByUser = mutedRaw;
  const thresholdsByUser = thresholdsRaw;
  /* THE TAKER FLOW AND VOLUME THE SQUEEZE SCORE USES, read only once the mutes and thresholds are known (path 12): while either is unreadable this run stops above, so nothing here may queue a health report or take time before that stop. */
  alertPhase = 'squeeze-extras';
  const squeezeExtras = await fetchSqueezeExtras();

  /* #1630 GO-LIVE 2: a trial gets signals on BTC / ETH / SOL only (owner rule, #1596), the same ladder as Free - paid Pro gets every coin. The page
     already withheld the rest; the Telegram cron did not, so a trial user received server-sent signals on every coin. The per-recipient mute path
     already decides delivery for Telegram AND Web Push (entryMuteKeys / the cost-control pre-filter below read `coin:<id>`), so the ladder is applied
     there: every coin outside the Free list counts as muted for a trial user. Not written to the database; it only exists for this run. */
  const mutedUsersStored = mutedByUser.size; // the stat below counts stored mutes, not the ladder
  for (const uid of trialUserIds) {
    const set = new Set(mutedByUser.get(uid) ?? []);
    for (const c of COINS) if (!(FREE_SIGNAL_COINS as readonly string[]).includes(c)) set.add(`coin:${c}`);
    mutedByUser.set(uid, set);
  }

  /* "Mute 1 h" / "Mute 4 h" tapped under an OI / CVD / rapid-move alert (lib/alertTypeMute.ts): while it lasts, that rule key counts as muted
     for that user, on Telegram and Web Push alike (both decide through isEligibleFor). Same shape as the trial ladder above: added for this
     run only, never written to the mute table, so the /alerts switches are untouched and the mute ends by itself. */
  const nowForTypeMutes = Date.now();
  for (const [uid, mutes] of await loadTypeMutesByUser()) {
    const keys = activeTypeMuteKeys(mutes, nowForTypeMutes);
    if (keys.length === 0) continue;
    const set = new Set(mutedByUser.get(uid) ?? []);
    for (const k of keys) set.add(k);
    mutedByUser.set(uid, set);
  }

  // Coins muted by every single recipient - the only case it's safe to skip
  // fetching entirely (checkDistribution's cost-control pre-filter).
  // Anything less than 100% agreement still has to be fetched; per-recipient
  // eligibility is decided later, at flush/push time.
  /* WEB PUSH SUBSCRIBERS COUNT TOO (PM's review, 2026-12-25): these two read the Telegram recipients only, so a timeframe or coin only a push subscriber has on was skipped before fetching and
     push never got it. A failed read of the subscriptions keeps every coin and timeframe alive (nothing is skipped). */
  let pushUserIds: string[] | null = [];
  try {
    const { data: pushRows, error: pushErr } = await selectAllRows('alert:push_users', 'endpoint', () => getSupabaseAdmin().from(T.push_subscriptions).select('endpoint, user_id'));
    if (pushErr) throw new Error('push subscriptions unreadable');
    pushUserIds = [...new Set(((pushRows ?? []) as Array<{ user_id: string }>).map(r => r.user_id).filter(Boolean))];
  } catch { pushUserIds = null; }
  const audience = pushUserIds === null ? null : [...new Set([...recipients.map(r => r.userId), ...pushUserIds])];
  /* The loosest RSI and squeeze thresholds are taken across the same audience. With the subscriptions unreadable, everyone with saved
     thresholds counts as well, so a failed read can only make the checks more sensitive, never skip a push person's alert. */
  const thresholdAudience = audience ?? [...new Set([...recipients.map(r => r.userId), ...thresholdsByUser.keys()])];
  const fullyMutedCoins = new Set(
    audience === null ? [] : COINS.filter(coin => audience.every(uid => mutedByUser.get(uid)?.has(`coin:${coin}`))),
  );

  // Same shape, per-timeframe: a TF nobody has selected at all (see
  // ALERT_TF_CAP on /alerts) is skipped before fetching for every coin.
  const fullyMutedTfs = new Set(
    audience === null ? [] : EMA_SIGNAL_TFS.filter(tf => audience.every(uid => mutedByUser.get(uid)?.has(`ema_signal_${tf}`))),
  );

  // Structure's equivalent, and a stronger check than the two above rather than
  // a copy of them. Those scan `recipients` (Telegram only), so a Web Push
  // subscriber who is not also a Telegram recipient does not keep a timeframe
  // alive. Structure keys are opt-IN, so the question has an exact answer with
  // no recipient list at all: if NOT ONE user row anywhere holds
  // structure_on_<tf>, then nobody on any channel can receive that timeframe
  // and the per-coin candle fetch is pure waste. mutedByUser covers every user
  // with any preference row, not just this run's recipients.
  const unusedStructureTfs = new Set<string>(
    STRUCTURE_TFS.filter(tf => ![...mutedByUser.values()].some(keys => isStructureEnabled(keys, tf))),
  );

  // Per-request signal queue - all coin checks push here, flushed after.
  // Every check now runs unconditionally (compute is shared/unavoidable
  // regardless of who's muted what) - the old top-level skip() gate used to
  // disable a whole rule for every recipient at once, which is exactly the
  // global-mute bug being fixed here. Muting now only affects who receives
  // the result, decided per-recipient in flushSignals/dispatchPush/below.
  const signalQueue: SignalEntry[] = [];

  /* WHERE A PASS SPENDS ITS TIME (#1651): its summary lands 22 to 53 s after the trigger and nothing said which part. Each check's own
     finishing time is noted, without waiting on or changing any of them; the line is printed at the end of the pass. */
  const checksStartedAt = Date.now();
  const checkMs: number[] = [];
  /* row 354: each check's answer as it lands, so a pass that ends at its deadline still has the answers of the checks that finished */
  const settledSoFar: Array<PromiseSettledResult<string[]> | undefined> = [];
  const timed = <P extends Promise<unknown>>(p: P, i: number): P => {
    const note = () => { checkMs[i] = Date.now() - checksStartedAt; };
    void p.then(note, note);
    void p.then(v => { settledSoFar[i] = { status: 'fulfilled', value: v as string[] }; }, e => { settledSoFar[i] = { status: 'rejected', reason: e }; });
    return p;
  };
  /* ROW 354: A HUNG CHECK COSTS ONLY ITS OWN ALERTS (lib/alertPassDeadline.ts). The checks run in their own pass, cut at checksCutoffAt (3 min from the
     pass's start, at least 30 s of checks): their sends on their way are awaited and their marks kept, then that pass is closed, so a check that answers
     later neither sends nor marks, and the queue is copied at that moment. The flush and the push then run as always on the copy, in the outer pass,
     which ends by its own deadline (ALERT_PASS_DEADLINE_MS from its start). A pass whose checks all answer in time runs exactly as before. */
  const checksPass = newAlertPass();
  const checksCutoff = deadlineAt(checksCutoffAt(passStartedAt, checksStartedAt));
  let checksCut = false;
  let queue = signalQueue;

  alertPhase = 'checks';
  /* THE WHALE AND OPEN-INTEREST READS GO OUT FIRST. They have no second venue: a Bybit read of theirs that is still refused is a skip. The RSI and
     rapid-move candle reads have OKX behind them (fetchBybitCandles). So whales and OI start at once, and RSI and rapid move start when both have
     settled or FIRST_READS_MAX_WAIT_MS after the checks began, whichever comes first (a read that never answers must not hold the others back).
     A Bybit pause early in the pass is then waited out by bybitGet within BYBIT_WAIT_UNTIL_MS; a later one meets the candle reads, which OKX can
     serve. Every other check starts at once, as before. The list keeps its order, so the names of the ms line below stay in place; the ms of RSI
     and rapid move count from the start of the checks and so include their wait. */
  const allChecks = runInPass(checksPass, () => {
  const whalesRun = checkWhales(stamp, signalQueue, skipCounts);
  const oiRun = checkOISpike(stamp, prices, signalQueue, skipCounts);
  const firstReadsDone = new Promise<void>(resolve => {
    const t = setTimeout(resolve, FIRST_READS_MAX_WAIT_MS);
    void Promise.allSettled([whalesRun, oiRun]).then(() => { clearTimeout(t); resolve(); });
  });
  const afterFirstReads = <T,>(run: () => Promise<T>): Promise<T> => firstReadsDone.then(run);
  return Promise.allSettled([
    afterFirstReads(() => checkRSI(stamp, signalQueue, recipients, thresholdsByUser, skipCounts, prices, thresholdAudience)),
    afterFirstReads(() => checkRapidMove(stamp, signalQueue, skipCounts, prices)),
    whalesRun,
    checkNews(token, recipients, mutedByUser, stamp),                     // global - sends directly
    checkFearGreed(token, recipients, mutedByUser, stamp, thresholdsByUser),                // global - sends directly
    checkDailySummary(token, recipients, mutedByUser, stamp, frMap, lsMap, thresholdsByUser, squeezeExtras), // per recipient - sends directly
    oiRun,
    checkCVD(stamp, signalQueue, skipCounts),
    checkPriceAlerts(token, stamp, prices, proUserIds, mutedByUser, skipCounts),       // already per-user (own table)
    checkSentimentExtremes(token, recipients, mutedByUser, stamp, frMap, skipCounts), // global - sends directly
    checkSqueezeAlerts(stamp, frMap, lsMap, prices, signalQueue, recipients, thresholdsByUser, squeezeExtras, thresholdAudience),
    checkDistribution(stamp, frMap, signalQueue, fullyMutedCoins, skipCounts),
    ...EMA_SIGNAL_TFS.map(tf => checkEMASignal(stamp, signalQueue, fullyMutedTfs, tf)),
    ...STRUCTURE_TFS.map(tf => checkStructureSignal(stamp, signalQueue, tf, unusedStructureTfs)),
  ].map(timed));
  });
  const checksAnswer = await beforeDeadline(allChecks, checksCutoff.hit);
  checksCutoff.stop();
  let results: PromiseSettledResult<string[]>[];
  if (checksAnswer === DEADLINE) {
    checksCut = true;
    await closeChecksAtCutoff(checksPass, () => { queue = signalQueue.slice(); });
    results = settledSoFar.filter((r): r is PromiseSettledResult<string[]> => r !== undefined);
  } else {
    results = checksAnswer as unknown as PromiseSettledResult<string[]>[];
  }
  const checksDoneAt = Date.now();
  const deadline = deadlineAt(passStartedAt + ALERT_PASS_DEADLINE_MS);
  let deadlineReached = false;

  // Flush: single signals → send as-is, 2+ same coin → confluence alert.
  // Per-recipient coin:/dir:/ruleKey eligibility is decided inside.
  alertPhase = 'flush';
  let eligible = 0;
  const flushAnswer = await beforeDeadline(flushSignals(token, recipients, mutedByUser, thresholdsByUser, stamp, queue), deadline.hit);
  if (flushAnswer === DEADLINE) deadlineReached = true; else eligible = flushAnswer;
  deadline.stop();

  /* ROW 354: A FLUSH CUT AT THE DEADLINE: no new send starts, the sends on their way are awaited and their marks kept, then what was delivered is
     committed (never discarded), and the pass is closed. */
  let deadlineEnd: 'committed' | 'discarded' | null = null;
  if (deadlineReached) deadlineEnd = await closeAtDeadline(pass, () => sendTally.ok, commitStagedMarks, () => { discardStagedMarks(); });

  /* THE COOLDOWNS ARE CONSUMED ONLY IF THE RUN DELIVERED (B2). markSent calls from every check above were staged (lib/alertCooldown.ts). Nothing reached anyone and sends failed or were paused (a 429/5xx, an outage, the /ops pause):
     the marks are discarded so the next tick tries again instead of silencing each alert for its whole cooldown. Anything delivered (or nothing owed to send at all): committed, as before. Partial failure inside one run still
     consumes the failed ones (per-alert accounting is a larger change). */
  if (deadlineEnd !== null) {
    /* already committed or discarded at the deadline, above */
  } else if (sendTally.ok === 0 && (sendTally.failed > 0 || sendTally.paused)) {
    const dropped = discardStagedMarks();
    if (dropped > 0) console.warn(`[telegram/alert] nothing delivered this run (${sendTally.paused ? 'sends paused' : 'sends failed'}); ${dropped} cooldown mark(s) not consumed, retried next tick`);
  } else {
    commitStagedMarks();
  }
  // #1278: the committed ledger is persisted so a restart between now and the next tick hydrates from here (this ran BEFORE the flush; it now follows the commit).
  alertPhase = 'persist';
  await persistAlertCooldown();
  /* Persist the seen marks so the NEXT process (post-restart or post-deploy) hydrates from here instead of starting empty (see hydrateEMASignalDedup). AFTER the flush (PM's review, 2026-12-25), as the
     cooldown record above: the flush is what marks a delivered signal seen, so saving before it stored the previous run's marks. */
  await persistEMASignalDedup();
  await persistStructureDedup();
  await persistOwed();

  // Web Push - fire-and-forget, never let it block or throw
  // The push marks are written after the persist above, so the record is saved once more when push has finished (PM's review of #3581): a restart in between kept no mark.
  /* row 354: not after the deadline; no new send starts then */
  const pushQueue = oncePerMark([...takePushOwed(Date.now()), ...queue]);   // what an earlier pass past its deadline owes push goes first; one entry per mark and coin
  if (!deadlineReached) void dispatchPush(pushQueue, mutedByUser, thresholdsByUser, proUserIds).then(() => persistAlertCooldown()).catch(() => {});
  else owePush(pushQueue, Date.now());   // past the deadline no send starts: push gets them on the next pass
  await persistPushOwed();

  // Still derived, but no longer published anywhere user-facing: it used to
  // also feed recordFires() and the app-wide "Recently Fired" list on /alerts,
  // which has been removed. Now it only powers this run's log line and the
  // cron's JSON response - both operator-facing.
  const fired = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);


  // Persist outcome-trackable fires (squeeze/ema_cross/distribution/rsi/whales -
  // the rule_keys with an unambiguous implied direction) so /alerts can later
  // show honest win-rate + avg move, misses included. Best-effort - never
  // blocks or throws (see persistAlertFires).
  //
  // canonicalHit !== false excludes rsi/squeeze entries that only crossed a
  // recipient's personal (looser-than-default) threshold - the shared Alert
  // Track Record stays anchored to ONE definition (RSI 70/30, squeeze 70)
  // regardless of what any individual user has tuned their own alerts to.
  // Entry types with no per-user threshold (ema_cross, distribution, whales)
  // never set canonicalHit, so it's undefined there and always passes.
  // Agreement snapshot, recorded alongside each fire so "does confluence
  // predict anything" is answerable later. It is measured over the WHOLE queue,
  // not just the outcome-tracked subset: a structure break or a whale print
  // agreeing with an EMA cross is real corroboration even though neither is
  // itself outcome-tracked. Counting only the tracked ones would understate
  // agreement precisely on the coins where most was happening.
  //
  // Distinct rule keys, so the same rule firing on several timeframes counts
  // once - otherwise "confluence" would mostly measure how many timeframes a
  // single indicator was switched on for.
  //
  // Deliberately NOT the Arena Confluence Score: that is computed in the
  // browser and its Order Flow factor needs OI trend, CVD, taker ratio, POC and
  // VWAP, none of which the cron holds. See migration 20260801a.
  const agreementByCoin = new Map<string, { rules: Set<string>; net: number }>();
  for (const e of queue) {
    /* OI / CVD / rapid-move entries carry a direction only so the Long / Short mutes reach them (#2560 open list). They are left out of
       this snapshot so the series recorded so far keeps meaning the same thing; counting them is a separate decision. */
    if (!e.dir || isTypeMuteRuleKey(e.ruleKey)) continue;
    const a = agreementByCoin.get(e.coin) ?? { rules: new Set<string>(), net: 0 };
    if (!a.rules.has(e.ruleKey)) {
      a.rules.add(e.ruleKey);
      a.net += e.dir === 'long' ? 1 : -1;
    }
    agreementByCoin.set(e.coin, a);
  }

  const outcomeFires = queue
    .filter(e => isOutcomeTracked(e.ruleKey, e.dir, e.price) && e.canonicalHit !== false)
    .map(e => {
      const a = agreementByCoin.get(e.coin);
      return {
        ruleKey: e.ruleKey, coin: e.coin, dir: e.dir as 'long' | 'short', label: e.name, price: e.price!,
        agreeCount: a?.rules.size,
        agreeNet: a?.net,
        metricValue: e.metricValue,
        thresholdKind: e.thresholdKind,
        source: e.source,
      };
    });
  alertPhase = 'fire-log';
  const fireLog = await persistAlertFires(outcomeFires);
  /* ONE HEALTH ROW FOR THE FIRE LOG (#1651 "coin flip"), only when something was attempted: a quiet scan is not evidence that logging works. A failed insert shows on /ops instead of vanishing. */
  if (fireLog.attempted > 0) {
    reportHealth(
      'alert:fires', 'market', fireLog.failed === 0,
      fireLog.failed === 0
        ? `${fireLog.stored} stored, ${fireLog.deduped} already logged in their cooldown`
        : `${fireLog.failed} of ${fireLog.attempted} fires failed to store`,
      fireLog.stored,
    );
  }

  // ── Delivery observability ────────────────────────────────────────────────
  // Until now this route emitted no logs at all and structure signals are
  // deliberately kept out of lhq_alert_fires (canonicalHit: false, so they
  // never pollute the shared Alert Track Record). Between the two there was no
  // server-side record of whether ANY message reached anyone - a send that
  // Telegram rejected looked exactly like one that landed, and confirming a
  // delivery meant opening the app and reading the chat.
  //
  // Only recorded when a send was actually attempted: a quiet run with no
  // signals is not evidence that Telegram is healthy, and marking the source
  // ok on every empty tick would paper over a real outage between alerts.
  const attempted = sendTally.ok + sendTally.failed;
  if (attempted > 0) {
    const reasons = [...sendTally.reasons].join('; ');
    await recordApiHealth([{
      source: 'telegram:sendMessage',
      category: 'delivery',
      // Semantic, per lib/apiHealth: partial delivery is a failure. One
      // recipient silently not receiving alerts is the exact condition worth
      // surfacing, and it would be invisible if any success counted as ok.
      ok: sendTally.failed === 0,
      detail: sendTally.failed === 0
        ? `${sendTally.ok} sent`
        : `${sendTally.failed} of ${attempted} failed: ${reasons}`,
      items: sendTally.ok,
    }]);
  }
  // One line per run, so Render logs can answer "did it fire, did it land"
  // without a database query. Deliberately includes the rule keys - that is
  // what makes a structure alert visible here at all.
  //
  // `queued`/`eligible` exist because `fired=7 sent=0 failed=0` is ambiguous and
  // was read as an outage during an investigation on 2026-08-08 (issue #82). The
  // three numbers count different populations and now say so:
  //
  //   fired    - every rule that fired, INCLUDING the direct-send checks (news,
  //              fear/greed, daily summary, sentiment) that never enter the
  //              queue, and counting each EMA signal twice, once per Anti-Chop
  //              variant, since only the one matching a recipient's setting is
  //              ever delivered.
  //   queued   - the subset subject to per-recipient eligibility in flushSignals.
  //   eligible - of those, how many survived that recipient's mutes and
  //              thresholds. Deduped: two recipients eligible for one entry is 1.
  //   sent     - Telegram messages actually dispatched, after entries are grouped
  //              by coin into one message each. So sent < eligible is normal.
  //
  // Read it as: eligible=0 with fired>0 is correct filtering, nothing is wrong.
  // eligible>0 with sent=0 is a real bug. Before this, both looked identical.
  console.log(formatAlertTally({
    fired,
    queued:     queue.length,
    eligible,
    sent:       sendTally.ok,
    failed:     sendTally.failed,
    recipients: recipients.length,
    skipped:    skipCounts,
    failReasons: [...sendTally.reasons],
    candles:    candleVenueCounts(),
  }));
  console.log(`[alert] bybit_kline_calls=${runCounters.bybitKlineCalls} candle_cache_hits=${runCounters.candleCacheHits}`);
  /* The names follow the order of the list above. */
  const checkNames = ['rsi', 'rapid_move', 'whales', 'news', 'fear_greed', 'daily_summary', 'oi_spike', 'cvd', 'price_alerts', 'sentiment', 'squeeze', 'distribution',
    ...EMA_SIGNAL_TFS.map(tf => `ema_${tf}`), ...STRUCTURE_TFS.map(tf => `structure_${tf}`)];
  const slowest = checkMs.map((ms, i) => [checkNames[i] ?? String(i), ms] as const).sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log(`[alert] ms setup=${checksStartedAt - runStartedAt} checks=${checksDoneAt - checksStartedAt} after=${Date.now() - checksDoneAt} total=${Date.now() - runStartedAt} slowest ${slowest.map(([n, ms]) => `${n}=${ms}`).join(' ')}`);
  /* ROW 354: one line when the checks were cut, with the checks still open then; one more only when the flush itself was cut at the deadline */
  if (checksCut) {
    const open = checkNames.filter((name, i) => name && settledSoFar[i] === undefined);
    console.warn(`[alert] checks cutoff: the checks were cut ${Math.round((checksDoneAt - passStartedAt) / 1000)} s after the pass's start; still open: ${open.join(',')}; the others were flushed as always`);
  }
  if (deadlineEnd !== null) console.warn(`[alert] deadline: the flush was cut ${Math.round(ALERT_PASS_DEADLINE_MS / 1000)} s after the pass's start; marks ${deadlineEnd}; sent=${sendTally.ok}`);

  /* #1651: A PASS THAT SKIPPED IS NOT A QUIET MARKET, AND UNTIL NOW THEY LOOKED THE SAME.
   *
   * On 2026-11-08 the Bybit breaker opened twice on production and three consecutive passes
   * reported `fired=0`. That is indistinguishable from "nothing met a threshold" to everyone
   * except someone reading this file's log line - so a paying user's alerts were off for about
   * 25 minutes and no surface said so. The breaker did its job; the silence was the defect.
   *
   * Reported as a health row rather than only logged, so /ops and /api/health can see it and the
   * daily health check has something to find. `ok: false` ONLY when a venue was actually skipped:
   * a clean pass must keep reporting healthy or this becomes the alarm nobody reads.
   *
   * `items` is the skip count, so a trend is visible - one skipped call is a blip, 299 is the whole
   * pass. The detail names the venues, because which one is open decides whether anything could
   * have fired at all. */
  /* #3407: what Bybit did to this pass, in words, appended to the health detail and the log: the refusal kinds and how many times, how many waits, how many calls the wait rescued, how many candle reads OKX served. Empty when Bybit never refused. */
  const bybitPassNote = (): string => {
    const kinds = Object.entries(passBybit.refused);
    if (kinds.length === 0 && passBybit.fallbackOkx === 0) return '';
    const said = kinds.map(([k, n]) => `${k} x${n}`).join(', ');
    return `; bybit ${said || 'ok'}, waited ${passBybit.retried}, rescued ${passBybit.rescued}, used okx ${passBybit.fallbackOkx}`;
  };
  if (Object.keys(passBybit.refused).length > 0 || passBybit.fallbackOkx > 0) console.log(`[alert] bybit${bybitPassNote()}`);
  const skippedVenues = Object.entries(skipCounts).filter(([, n]) => n > 0);
  const skippedTotal = skippedVenues.reduce((sum, [, n]) => sum + n, 0);
  reportHealth(
    'alert:pass',
    'market',
    skippedVenues.length === 0,
    skippedVenues.length === 0
      /* `.length`, NOT the array (#1651). Both of these interpolated a `string[]` straight into the
         health detail, so `lhq_api_health`'s `alert:pass` row recorded " fired, no venue skipped" for
         an empty run and a comma-joined list of rule keys for a busy one - where the sentence
         plainly means a count. PM read the empty-run version off production. Swept this file: the OTHER
         `reportHealth` uses `expired.length` and scalars, and `recordApiHealth`'s `${reasons}` is a
         pre-joined string from `[...set].join('; ')`, so this call was the only one affected. */
      ? `${fired.length} fired, no venue skipped${bybitPassNote()}`
      : `alerts degraded: ${skippedVenues.map(([v, n]) => `${v} skipped ${n}`).join(', ')} - fired=${fired.length}, so a quiet result here is not evidence the market was quiet${bybitPassNote()}`,
    skippedTotal,
  );

  return NextResponse.json({
    ok: true, fired,
    recipients: recipients.length,
    mutedUsers: mutedUsersStored,
    delivery: { queued: queue.length, eligible, sent: sendTally.ok, failed: sendTally.failed, reasons: [...sendTally.reasons], priceAlertsHeld: PRICE_ALERT_PENDING.size },
    skipped: skipCounts,
    bybitPass: { refused: passBybit.refused, waited: passBybit.retried, rescued: passBybit.rescued, usedOkx: passBybit.fallbackOkx },
    bybitKlineCalls: runCounters.bybitKlineCalls,
    candleCacheHits: runCounters.candleCacheHits,
    checked: [
      'RSI', 'Rapid move', 'Whales', 'News', 'Fear & Greed', 'Daily summary', 'OI spike', 'CVD',
      'Price alerts', 'Sentiment extremes', 'Squeeze/Flush threshold', 'Distribution',
      ...EMA_SIGNAL_TFS.map(tf => `EMA Buy/Sell Signal (${tf.toUpperCase()})`),
      ...STRUCTURE_TFS.map(tf => `Market structure (${tf.toUpperCase()})`),
    ],
    coins: COINS.length,
    session: nyActive ? 'NY/Pre-NY (high activity)' : 'Asia/London',
    cooldowns: { whale: `${CD.whale / 60_000}min`, news: `${CD.news / 60_000}min` },
  });
}
