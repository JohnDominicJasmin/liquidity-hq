import { createContext, useContext } from 'react';
import { SQUEEZE_SCORE_MAX } from '@/lib/alertThresholdRanges';
import { isValidSummaryHour } from '@/lib/dailySummaryPrefs';
import { readStrategyChips } from '@/lib/strategyChips';

// ── Types ──────────────────────────────────────────────────────────────────

export interface UserSettings {
  // Trading profile
  account_size:       number;
  account_range:      string | null;   // the range picked at setup ('1k5k' | '5k25k' | '25k100k' | '100kplus'); never a dollar figure
  risk_pct:           number;
  // Onboarding profile answers
  display_name:       string | null;
  country:            string | null;
  trading_experience: string | null;  // 'lt6m' | '6to12m' | '1to3y' | '3plus'
  trading_style:      string | null;  // 'scalp' | 'swing' | 'both' | 'learning'
  trading_challenge:  string | null;  // 'read_signals' | 'entry_exit' | 'risk_management' | 'discipline'
  how_heard:          string | null;  // attribution
  // AI Arena
  default_coin:     string;
  default_tf:       '1m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d';
  // Notification thresholds (client-side push alerts)
  fr_threshold:     number;   // e.g. 0.05 = 0.05%
  fng_fear:         number;   // alert when F&G <= this
  fng_greed:        number;   // alert when F&G >= this
  rsi_ob:           number;   // alert when RSI 1h >= this
  rsi_os:           number;   // alert when RSI 1h <= this
  squeeze_threshold: number;  // alert when squeeze/flush score >= this
  // Arena EMA Ribbon signal filter - stricter persistence-based confirmation
  // (fewer, calmer-looking BUY/SELL markers). Server-synced so Telegram/push
  // EMA signal alerts can fire under the exact same filter this user's own
  // chart is drawing with - see STRICT_FILTER_PARAMS in lib/strategyCore.ts.
  anti_chop_enabled: boolean;
  // Telegram - per-user chat ID (empty string = not connected)
  telegram_chat_id: string;
  // View mode
  beginner_mode:    boolean;
  // Personalized watchlist
  watchlist:        string[];
  // UI language - null means no explicit choice saved server-side yet, so
  // the client falls back to whatever it has in localStorage (see lib/labels.ts)
  language:         string | null;
  // IANA timezone, detected from the browser rather than asked for - the
  // server has no other way to know it, and Telegram alerts need it to stamp
  // each subscriber's own local time. Null = not detected yet; the alert route
  // falls back to UTC. See components/TimezoneSync.tsx.
  timezone:         string | null;
  // Arena Strategy Panel - which indicators are selected and any edited calc
  // params, so a Pro user's setup survives reload and syncs across devices
  // (#1020). Null = never saved: empty selection, registry defaults for every
  // param - identical to this app's pre-#1020 in-memory-only behaviour.
  strategy_selection: string[] | null;
  strategy_params:    Record<string, Record<string, string | number | boolean>> | null;
  // Arena sound alerts (owner, 2026-11-14): null = never asked (the Arena shows its one question), true = the visitor pressed Allow or turned it on, false = Not now / off.
  // Synced with the rest of the account's settings, so the answer follows the account across devices.
  arena_sound:        boolean | null;
  /** The sound picker (sound, volume, which triggers); null = the defaults (lib/arenaSoundPrefs.ts). */
  arena_sound_prefs:  Record<string, unknown> | null;
  /* The Arena strategy the trader picked (lib/strategies), or null for none. Separate from strategy_selection: that is indicator chips, this is a rule set that
     gives a buy/sell/wait verdict. An unknown id is treated as none on read. */
  arena_strategy:     string | null;
  /** Row 243: the chips the picked strategy switched on, and on a Free account the chip it replaced (lib/strategyChips.ts); null = none. Written with arena_strategy. */
  strategy_chips:     { added: string[]; replaced: string[] } | null;
  /* Telegram alert controls (owner sweep 2026-11-18), all null = not set. Quiet hours are whole hours 0-23 in `timezone` (end not included; start > end crosses
     midnight); snooze is a time before which nothing is sent; paused is set by /pause in the bot or cleared by Resume. The cron reads them through lib/alertQuiet.ts. */
  alert_quiet_start:  number | null;
  alert_quiet_end:    number | null;
  alert_snooze_until: string | null;
  alert_paused:       boolean | null;
  /* Hour (0-23) of the opt-in daily Telegram summary, in the user's own timezone. Null = never chosen, which means 07:00 (lib/dailySummary.ts). */
  daily_summary_hour: number | null;
}

export const DEFAULT_SETTINGS: UserSettings = {
  account_size:       1000,
  account_range:      null,
  risk_pct:           1.5,
  display_name:       null,
  country:            null,
  trading_experience: null,
  trading_style:      null,
  trading_challenge:  null,
  how_heard:          null,
  default_coin:       'btc',
  // Free-safe: 15m is a Pro-gated timeframe (see GATED_TFS in lib/limits.ts),
  // so defaulting to it meant a free user's very first Arena load silently
  // rewrote their timeframe to 1h with no explanation. Pro users can still
  // pick any timeframe; this is only the untouched default.
  default_tf:         '1h',
  fr_threshold:       0.05,
  fng_fear:           15,
  fng_greed:          85,
  rsi_ob:             70,
  rsi_os:             30,
  squeeze_threshold:  70,
  anti_chop_enabled:  false,
  telegram_chat_id:   '',
  beginner_mode:      true,
  watchlist:          ['btc', 'eth', 'sol'],
  language:           null,
  timezone:           null,
  strategy_selection: null,
  strategy_params:    null,
  arena_sound:        null,
  arena_sound_prefs:  null,
  arena_strategy:     null,
  strategy_chips:     null,
  alert_quiet_start:  null,
  alert_quiet_end:    null,
  alert_snooze_until: null,
  alert_paused:       null,
  daily_summary_hour: null,
};

// ── Context ────────────────────────────────────────────────────────────────

// #1347 item 2/8: replaces the old `settingsLoaded: boolean`, which could
// not tell "still loading" apart from "the read failed" - both left
// `settings` at DEFAULT_SETTINGS and both were treated as a confirmed
// answer downstream (StrategyPanel's skeleton dropped, and the write guard
// at app/arena/page.tsx that exists specifically to stop a premature write
// stopped protecting anything). 'ready' covers a real row AND a confirmed
// "no row yet" for a genuinely new account - both are honest; only a failed
// read is not. Mirrors `saveStatus` below, which is already a string union
// for the same reason rather than a boolean.
export type SettingsLoadStatus = 'loading' | 'error' | 'ready';

export interface SettingsContextValue {
  settings:   UserSettings;
  loading:    boolean;
  // #1246: distinct from `loading` on purpose. `loading` flips false as soon
  // as the SYNCHRONOUS localStorage read completes on mount, before the
  // sign-in effect has even checked whether a real account exists to fetch a
  // DB row for - a consumer gating on `!loading` alone can start rendering
  // (and accepting input against) `settings` before the authoritative source
  // has been consulted at all. `settingsLoadStatus` is 'ready' only once that
  // source - a resolved DB read for a signed-in user, or a confirmed sign-out
  // with nothing to fetch - has actually landed, and it goes back to
  // 'loading' if the signed-in account changes, since a new account's row
  // hasn't been read yet even though the previous one's had. Added for the
  // Strategy Panel pre-load write race (a chip clicked before this is
  // 'ready' was writing an empty selection over a real saved one) but
  // generic: any consumer that must not act on `settings` before the
  // authoritative value is known should gate on this instead of inferring it
  // from a field being non-null, since null can legitimately mean
  // "confirmed, never saved".
  settingsLoadStatus: SettingsLoadStatus;
  // #1285: 'conflict' is distinct from 'error' - the save itself succeeded
  // (the server accepted the request and answered), it's just that this
  // client's value for one or more fields lost to a newer write from another
  // device and got overwritten locally with the server's authoritative value.
  // Telling the user "save failed" for that would be wrong twice over: it
  // did not fail, and the fix is not "try again" (retrying would just lose
  // again to the same newer write).
  saveStatus: 'idle' | 'saving' | 'saved' | 'error' | 'conflict';
  update:     (partial: Partial<UserSettings>) => void;
  // Save and wait (#1113): like update(), but flushes now and resolves true only once the server accepted the save
  // (false when every attempt failed). For a caller that must not move on until the write has landed.
  saveNow:    (partial: Partial<UserSettings>, signal?: AbortSignal) => Promise<boolean>;
  // Re-read the saved row from the server. Needed by flows where the SERVER,
  // not this client, writes the value: connecting Telegram is finished by the
  // bot webhook (see app/api/telegram/webhook/route.ts), so the page has no
  // way to learn it happened other than asking again.
  //
  // #1347 item 2: this is also StrategyPanel's Retry action once
  // settingsLoadStatus is 'error', so its own failure path must manage that
  // status too - see the sticky-'ready' comment on its implementation.
  /** True when the row was read and applied (a fresh read of the server's state); false when it failed or was superseded. */
  refresh:    () => Promise<boolean>;
  // The save toast's "Try again" (owner, 2026-10-01, #1498): re-sends the
  // last save that failed on every attempt. A no-op when nothing failed.
  retrySave:  () => void;
  /* THE FIELDS THAT HAVE BEEN SET (path 11 hunt, S1): a field is chosen once a write of it has been stored (its per-field timestamp exists) or the person has edited it on this device. Everything else holds a
     default (DEFAULT_SETTINGS) that the page must not show as the person's own number. */
  chosen:     ReadonlySet<string>;
}

export const SettingsContext = createContext<SettingsContextValue>({
  settings:   DEFAULT_SETTINGS,
  loading:    false,
  settingsLoadStatus: 'loading',
  saveStatus: 'idle',
  update:     () => {},
  saveNow:    async () => false,
  refresh:    async () => false,
  retrySave:  () => {},
  chosen:     new Set<string>(),
});

export function useSettings(): SettingsContextValue {
  return useContext(SettingsContext);
}

// ── localStorage helpers ───────────────────────────────────────────────────

const LS_KEY = 'lhq_settings_v1';

export function loadLocalSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  // Arena's Anti-Chop Filter toggle used to be a standalone localStorage-only
  // setting (never synced server-side, so Telegram alerts couldn't see it) -
  // carry over whatever this browser already had it set to, regardless of
  // which branch below returns (an existing lhq_settings_v1 blob predates
  // this field entirely, so it never has anti_chop_enabled of its own).
  // Gated on the migrated-marker (SettingsProvider sets it after the first
  // real sync) so this stops overriding forever once a real value exists -
  // otherwise a later explicit toggle-off would keep getting silently
  // reverted by the stale legacy key on every pre-auth page load.
  let antiChopOverride: Partial<UserSettings> = {};
  try {
    if (!localStorage.getItem('lhq_anti_chop_migrated')) {
      const antiChop = localStorage.getItem('lhq_anti_chop_enabled');
      if (antiChop != null) antiChopOverride = { anti_chop_enabled: antiChop === 'true' };
    }
  } catch { /* ignore */ }

  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw), ...antiChopOverride };
  } catch { /* ignore */ }
  // Migrate legacy keys
  const acc   = localStorage.getItem('ps_account');
  const risk  = localStorage.getItem('ps_risk');
  const theme = localStorage.getItem('theme');
  return {
    ...DEFAULT_SETTINGS,
    account_size: acc  ? (parseFloat(acc)  || DEFAULT_SETTINGS.account_size) : DEFAULT_SETTINGS.account_size,
    risk_pct:     risk ? (parseFloat(risk) || DEFAULT_SETTINGS.risk_pct)     : DEFAULT_SETTINGS.risk_pct,
    ...antiChopOverride,
    // theme is handled separately by NavDrawer, just read it for the theme section
    ...(theme === 'light' ? { _theme: 'light' } as object : {}),
  };
}

export function saveLocalSettings(s: UserSettings, signedIn = true) {
  /* SIGNED OUT, THE CACHE SAYS NOTHING ABOUT THE ARENA STRATEGY (#1263 box 33, QA). This cache is not keyed by account, and the pre-paint hint (components/RootDocument.tsx) reads a cached
     `arena_strategy: null` as "this visitor has no saved strategy". A signed-out edit wrote the default null, so the first load after signing in to an account that HAS a strategy claimed "none" and
     the call box pushed the page once. Without the key the hint claims nothing; the sign-in read writes the account's real value. */
  try { localStorage.setItem(LS_KEY, JSON.stringify(signedIn ? s : { ...s, arena_strategy: undefined })); } catch { /* ignore */ }
}

/* Settings are reset per account at sign-out: the account the cached copy belongs to is noted beside it. */
const OWNER_KEY = 'lhq_settings_owner_v1';
export function localSettingsOwner(): string | null {
  try { return localStorage.getItem(OWNER_KEY); } catch { return null; }
}
export function markLocalSettingsOwner(userId: string) {
  try { localStorage.setItem(OWNER_KEY, userId); } catch { /* ignore */ }
}
export function clearLocalSettings() {
  try { localStorage.removeItem(LS_KEY); localStorage.removeItem(OWNER_KEY); } catch { /* ignore */ }
}

/** A confirmed sign-out: the cached strategy belonged to the account that left, so it stops speaking for the next one (same reason as above). */
export function forgetCachedArenaStrategy() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return;
    const j = JSON.parse(raw) as Record<string, unknown> | null;
    if (j && typeof j === 'object' && 'arena_strategy' in j) { delete j.arena_strategy; localStorage.setItem(LS_KEY, JSON.stringify(j)); }
  } catch { /* ignore */ }
}

// ── Unconfirmed-write tracking (#1188 part 3) ─────────────────────────────
//
// THE ACTUAL DEFECT #1188 IS ABOUT. update() writes optimistically to local
// state + localStorage immediately, then debounces a save to the DB. If that
// save fails (even after #1188 parts 1/2's retry), the field's local value
// and the DB's value now disagree - and SettingsProvider's sign-in effect
// re-fetches the DB row on every fresh session and used to overwrite local
// state and localStorage from it UNCONDITIONALLY. A user could change a
// setting, see it apply, and find it silently reverted on their next sign-in,
// with no error ever shown for that second half.
//
// This set is the answer to "can the provider tell a field is dirty at seed
// time?" - yes, if `update()` records it the moment the optimistic write
// happens, PERSISTED (not just an in-memory ref) so it survives the exact
// reload this bug depends on. A key is added here synchronously in update(),
// before the debounce even fires, and removed only when flushToDb's own
// success path confirms that exact key was actually written to the DB - never
// on failure, and never by the sign-in/refresh reads themselves, which must
// treat this set as read-only input to a merge, not something they clear.
// #1202 symptom 3: was a single global key, same scope as `lhq_settings_v1`
// itself. That meant a stale marker surviving a skipped sign-out cleanup (a
// crash, or any path that doesn't run the effect that calls this) could
// wrongly protect a field for the NEXT account signed in on a shared
// browser. Namespacing by user id removes the failure mode at the root:
// two accounts now simply never share a key, so there is nothing left for a
// missed cleanup to leak into.
//
// PM/DevOps caught a real regression in the first version of this (#1214):
// namespacing the MARKER isn't enough on its own, because that first version
// only ever stored KEY NAMES here and restored the actual value from
// `settingsRef.current` / `lhq_settings_v1` - which is NOT namespaced and
// can hold whichever account most recently used this tab. Account A's failed
// edit, unconfirmed under `…:A`, would restore whatever value the SHARED
// cache happened to hold at merge time - which could be account B's real,
// confirmed value if B signed in and out in between. B's setting would then
// display as A's own, permanently, since nothing would ever know it was
// wrong. Storing the VALUE alongside the marker, per account, removes the
// shared-cache dependency entirely - the merge in applyDbSettings (below,
// SettingsProvider.tsx) never reads from `lhq_settings_v1` for an
// unconfirmed field again.
const UNCONFIRMED_LS_KEY = 'lhq_settings_unconfirmed_v1';
const unconfirmedKeyFor = (userId: string) => `${UNCONFIRMED_LS_KEY}:${userId}`;

// Keyed by UserSettings field name; `unknown` because everything here has
// crossed a JSON.parse boundary and cannot be trusted to be well-typed
// without a runtime check, same reasoning rowToSettings already applies to
// a DB row.
export type UnconfirmedMap = Record<string, unknown>;

export function loadUnconfirmed(userId: string): UnconfirmedMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(unconfirmedKeyFor(userId));
    if (!raw) return {};
    const obj: unknown = JSON.parse(raw);
    return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj as UnconfirmedMap : {};
  } catch { return {}; }
}

/* WHAT THE DEVICE KNEW WHEN IT MADE AN UNSAVED EDIT (code review, PM 2 Jan 2027). An unsaved value is laid over the server's on the next read (applyDbSettings) and was
 * never sent again after a reload. Sent again, it must carry the server time this device knew when the edit was made, not the time it has just read: otherwise a newer
 * edit from another device would always lose. Kept beside the unconfirmed values, per account; null = no time was known (the field was never saved before). */
const UNCONFIRMED_ASOF_LS_KEY = 'lhq_settings_unconfirmed_asof_v1';
export type UnconfirmedAsOf = Record<string, string | null>;
export function loadUnconfirmedAsOf(userId: string): UnconfirmedAsOf {
  if (typeof window === 'undefined') return {};
  try {
    const obj: unknown = JSON.parse(localStorage.getItem(`${UNCONFIRMED_ASOF_LS_KEY}:${userId}`) || '{}');
    return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj as UnconfirmedAsOf : {};
  } catch { return {}; }
}
function saveUnconfirmedAsOf(userId: string, map: UnconfirmedAsOf) {
  try {
    const key = `${UNCONFIRMED_ASOF_LS_KEY}:${userId}`;
    if (Object.keys(map).length === 0) { localStorage.removeItem(key); return; }
    localStorage.setItem(key, JSON.stringify(map));
  } catch { /* ignore */ }
}
/** Call BEFORE the keys are added to the unconfirmed values: a key that is not unsaved yet records the server time known now (`known`); one already unsaved keeps its first. */
export function noteUnconfirmedAsOf(userId: string, unconfirmedBefore: UnconfirmedMap, keys: readonly string[], known: Record<string, string>) {
  if (userId === 'anon') return;
  const asOf = loadUnconfirmedAsOf(userId);
  let changed = false;
  for (const k of keys) if (!(k in unconfirmedBefore) || !(k in asOf)) { asOf[k] = known[k] ?? null; changed = true; }
  if (changed) saveUnconfirmedAsOf(userId, asOf);
}
/** After a read of the account's row: the unsaved values that still differ from it, to be sent again with what the device knew (`asOf`). Values the row already
 *  holds are saved: they leave the unconfirmed set. Null when there is nothing to send.
 *  `only` (PM, 2 Jan 2027, QA run 53286591799): send only these keys, the ones left over from before this page opened and not edited since. An edit made on this page
 *  is already being sent by its own save (waiting, under way or queued); sending it again made two saves, the second with the older known time. */
export function unconfirmedToResend(userId: string, row: Record<string, unknown>, only?: ReadonlySet<string>): { partial: Record<string, unknown>; asOf: UnconfirmedAsOf } | null {
  const unconfirmed = loadUnconfirmed(userId);
  const asOfAll = loadUnconfirmedAsOf(userId);
  const partial: Record<string, unknown> = {}; const asOf: UnconfirmedAsOf = {};
  for (const [k, v] of Object.entries(unconfirmed)) {
    if (!(k in row)) continue;   // a removed field: left as it is
    if (JSON.stringify(row[k]) === JSON.stringify(v)) { delete unconfirmed[k]; delete asOfAll[k]; continue; }
    if (only && !only.has(k)) continue;   // this page's own save sends it
    partial[k] = v; asOf[k] = k in asOfAll ? asOfAll[k] : null;
  }
  for (const k of Object.keys(asOfAll)) if (!(k in unconfirmed)) delete asOfAll[k];
  saveUnconfirmed(userId, unconfirmed); saveUnconfirmedAsOf(userId, asOfAll);
  return Object.keys(partial).length ? { partial, asOf } : null;
}

export function saveUnconfirmed(userId: string, map: UnconfirmedMap) {
  try {
    const key = unconfirmedKeyFor(userId);
    if (Object.keys(map).length === 0) { localStorage.removeItem(key); return; }
    localStorage.setItem(key, JSON.stringify(map));
  } catch { /* ignore */ }
}

// Drops the pre-#1202 global key (shipped with #1188 part 3, genuinely live
// on deployed environments) once, on first load after authLoading settles -
// NOT migrated into whichever account happens to sign in next.
//
// An earlier version of this function migrated it, seeding the value from
// `lhq_settings_v1` (the shared local cache) since the legacy key only ever
// stored key NAMES, never values. PM/DevOps caught why that is wrong: the
// legacy key has no owner. If the old sign-out clear didn't run and a
// DIFFERENT account signs in first after this deploy, migrating would copy
// account A's key names AND account B's currently-cached values into B's own
// protected set under A's old marker - reconstructing this exact rewrite's
// cross-account leak, one step earlier than where it lived before.
//
// Dropping instead trades a narrower, visible loss for that unrecoverable
// one: an edit that had ALREADY failed to save before this deploy reverts to
// its DB value, once - the user sees their own genuinely-already-broken save
// silently resolve to the server's answer, which is what would have
// happened anyway had the original sign-out clear run as designed.
export function dropLegacyUnconfirmedKey() {
  try { localStorage.removeItem(UNCONFIRMED_LS_KEY); } catch { /* ignore */ }
}

// ── DB row ↔ UserSettings conversion ─────────────────────────────────────

const isHour = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23;

export function rowToSettings(row: Record<string, unknown>): UserSettings {
  return {
    account_size:       +(row.account_size    ?? DEFAULT_SETTINGS.account_size),
    account_range:      (row.account_range      as string | null) ?? null,
    risk_pct:           +(row.risk_pct        ?? DEFAULT_SETTINGS.risk_pct),
    display_name:       (row.display_name       as string | null) ?? null,
    country:            (row.country            as string | null) ?? null,
    trading_experience: (row.trading_experience as string | null) ?? null,
    trading_style:      (row.trading_style      as string | null) ?? null,
    trading_challenge:  (row.trading_challenge  as string | null) ?? null,
    how_heard:          (row.how_heard          as string | null) ?? null,
    default_coin:       String(row.default_coin    ?? DEFAULT_SETTINGS.default_coin),
    default_tf:         (row.default_tf as UserSettings['default_tf']) ?? DEFAULT_SETTINGS.default_tf,
    fr_threshold:       +(row.fr_threshold    ?? DEFAULT_SETTINGS.fr_threshold),
    fng_fear:           +(row.fng_fear        ?? DEFAULT_SETTINGS.fng_fear),
    fng_greed:          +(row.fng_greed       ?? DEFAULT_SETTINGS.fng_greed),
    rsi_ob:             +(row.rsi_ob          ?? DEFAULT_SETTINGS.rsi_ob),
    rsi_os:             +(row.rsi_os          ?? DEFAULT_SETTINGS.rsi_os),
    // Shown capped at the highest squeeze score (80): a row saved at up to 95 before the cap would display a number no alert can reach.
    squeeze_threshold:  Math.min(+(row.squeeze_threshold ?? DEFAULT_SETTINGS.squeeze_threshold), SQUEEZE_SCORE_MAX),
    anti_chop_enabled:  !!(row.anti_chop_enabled ?? DEFAULT_SETTINGS.anti_chop_enabled),
    telegram_chat_id:   String(row.telegram_chat_id ?? ''),
    beginner_mode:      !!(row.beginner_mode ?? false),
    watchlist:          Array.isArray(row.watchlist) ? row.watchlist as string[] : DEFAULT_SETTINGS.watchlist,
    language:           (row.language as string | null) ?? null,
    timezone:           (row.timezone as string | null) ?? null,
    strategy_selection: Array.isArray(row.strategy_selection)
      ? (row.strategy_selection as unknown[]).filter((v): v is string => typeof v === 'string')
      : null,
    arena_sound: typeof row.arena_sound === 'boolean' ? row.arena_sound : null,
    arena_sound_prefs: row.arena_sound_prefs && typeof row.arena_sound_prefs === 'object' && !Array.isArray(row.arena_sound_prefs) ? row.arena_sound_prefs as Record<string, unknown> : null,
    arena_strategy: typeof row.arena_strategy === 'string' && row.arena_strategy ? row.arena_strategy : null,
    strategy_chips: readStrategyChips(row.strategy_chips),
    alert_quiet_start: isHour(row.alert_quiet_start) ? row.alert_quiet_start : null,
    alert_quiet_end: isHour(row.alert_quiet_end) ? row.alert_quiet_end : null,
    alert_snooze_until: typeof row.alert_snooze_until === 'string' && row.alert_snooze_until ? row.alert_snooze_until : null,
    alert_paused: typeof row.alert_paused === 'boolean' ? row.alert_paused : null,
    daily_summary_hour: isValidSummaryHour(row.daily_summary_hour) ? row.daily_summary_hour : null,
    strategy_params: (row.strategy_params && typeof row.strategy_params === 'object' && !Array.isArray(row.strategy_params))
      ? row.strategy_params as Record<string, Record<string, string | number | boolean>>
      : null,
  };
}
