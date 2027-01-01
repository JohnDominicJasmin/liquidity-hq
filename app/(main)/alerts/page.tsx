'use client';
import { fmtAlertPrice } from '@/lib/alertPrice';
import { editTook, findAdded, isTimeout, readPriceAlerts } from '@/lib/writeCheck';
import { useUndoDelete } from '@/components/UndoToast';
import { putBack } from '@/lib/undoRestore';
import SignInAgainLink from '@/components/SignInAgainLink';
import { useLivePrice, priceForInput } from '@/lib/useLivePrice';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { ALERT_COIN_CAP, ALERT_TF_CAP } from '@/lib/alertCaps';
import { useState, useEffect, useCallback, useRef } from 'react';
import AuthGate from '@/components/AuthGate';
import UpgradeGateModal, { LockedFeatureCard, EntitlementUnknownCard } from '@/components/UpgradeGateModal';
import { Warn, CoinStack } from '@/components/icons';
import { COINS } from '@/lib/marketStore';
import { useSettings } from '@/lib/settings';
import { readTypeMutes } from '@/lib/alertTypeMute';
import { getAuthToken } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import { DAILY_SUMMARY_ON_KEY, formatSummaryHour, summaryHour } from '@/lib/dailySummaryPrefs';
import DailySummaryHourPicker from '@/components/DailySummaryHourPicker';
import TelegramTestAlertButton from '@/components/TelegramTestAlertButton';
import { withAlpha } from '@/lib/color';
import AlertOutcomes from '@/components/AlertOutcomes';
import CoinMultiSelect from '@/components/CoinMultiSelect';
import TelegramQuietControls from '@/components/TelegramQuietControls';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import { reportShownHttp, shownStatusOf } from '@/lib/shownErrors';
import DialogShell from '@/components/DialogShell';
import { STRUCTURE_TFS, structureOnKey } from '@/lib/structurePrefs';
import PageHintLine from '@/components/PageHintLine';
import { track } from '@/lib/analytics';
import { SHOW_PERFORMANCE_STATS } from '@/lib/flags';
import { alertErrorText } from '@/lib/alertErrorText';
import { ACTIVE_ALERT_CAP } from '@/lib/ownRowLimits';
import { useFormDraft } from '@/lib/useFormDraft';
import { TEXT_LIMITS } from '@/lib/ownRowLimits';
import CharsLeft from '@/components/CharsLeft';
import GrowNote from '@/components/GrowNote';
import { dateLocale } from '@/lib/dateLocale';
import { ALERT_EDIT_DRAFT_KEY } from '@/lib/userDraft';

interface PriceAlert { id: number; coin: string; target_price: number; direction: string; label: string; created_at: string }

const COIN_OPTIONS = COINS;
const COIN_LABELS: Record<string, string> = Object.fromEntries(COINS.map(c => [c, c.toUpperCase()]));

// ALERT_COIN_CAP and ALERT_TF_CAP live in lib/alertCaps.ts: the page, the server's refusal and the Help and FAQ sentences read the same numbers.

// EMA Buy/Sell Signal timeframes - same list Arena's own chart TF picker
// offers (app/arena/page.tsx), so a user's choice here always matches a
// timeframe they can actually go look at on the chart. Capped at
// ALERT_TF_CAP concurrently active, same shape as ALERT_COIN_CAP above.
const EMA_SIGNAL_TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d'] as const;
// STRUCTURE_TFS is imported, not redeclared: the cron only computes those two,
// so a local copy could drift into offering a toggle for an alert that can
// never fire. Not covered by ALERT_TF_CAP - that cap exists because eight EMA
// timeframes at once is unusable, and two is not eight.
// The defaults themselves (all but the free coins muted, timeframes outside 1h/4h/1d muted) and their `seeded:` markers live in lib/alertDefaults.ts and are written by
// the server, so push subscribe, the Telegram link and this page give the same set. The two marker names are repeated here (the same strings) so this page does not import
// a server module.
const SEEDED_COINS    = 'seeded:coins';
const SEEDED_EMA_TFS  = 'seeded:ema_signal_tfs';

// Connecting Telegram finishes OUTSIDE this page: the user sends the code to
// the bot, and the webhook writes telegram_chat_id server-side. Nothing pushes
// that back to the browser, so the page re-reads its own settings on a timer
// while it waits. Two minutes is long enough to open Telegram and press Start;
// past that the user gets a "check again" button instead of an endless poll.
const LINK_POLL_MS      = 3_000;
const LINK_POLL_MAX     = 40;
const LINK_CODE_TTL_SEC = 600;

const BOT_INFO_RETRY_MS = [4_000, 12_000, 30_000];
const LOAD_RETRY_MS = [3_000, 10_000, 30_000];

export default function AlertsPage() {
  const { t, locale } = useLabels();
  const undo = useUndoDelete();
  const { user, entitlementStatus, entitlementsLoading, retryEntitlements, loading: authLoading } = useAuth();
  /* #1309 item 12: `entitlementStatus` reads 'not_entitled' while a signed-in user's subscription is still
     being read, so a Pro/trial account was shown "Unlock Pro" until the read settled. Nothing is claimed
     about the plan until it has. */
  /* Sign-in still loading counts as resolving too (QA, #1501): with only the plan
     read in this, the cards fell through to the Pro "Connect Telegram" form
     while auth loaded, and a Free visitor saw it switch to locked. */
  const entitlementsResolving = authLoading || (!!user && entitlementsLoading);
  const { settings, loading: settingsLoading, settingsLoadStatus, refresh: refreshSettings } = useSettings();
  const [upgradeGate, setUpgradeGate] = useState<string | null>(null);

  // The daily summary is opt-in and goes out at the user's chosen hour in their own timezone (lib/dailySummary.ts). A saved setting, so
  // no runtime-timezone text and no hydration mismatch.
  const dailySummaryLocalTime = formatSummaryHour(summaryHour(settings.daily_summary_hour));

  // Derived from settings - no separate API call needed
  /* DISCONNECTING IS TAKEN BACK WITHIN SIX SECONDS (owner mockup, page 15): the card shows "Not connected" at once and the real disconnect waits for the Undo to run
     out, so Undo costs nothing and needs no server change. */
  const [disconnectPending, setDisconnectPending] = useState(false);
  /* Q11 (PM's review, 2026-12-25): the chat the server confirmed it unlinked; a refresh that failed afterwards cannot show it as connected again. Cleared once the settings say so themselves. */
  const [unlinkedChatId, setUnlinkedChatId] = useState<string | null>(null);
  useEffect(() => { if (unlinkedChatId && settings.telegram_chat_id !== unlinkedChatId) setUnlinkedChatId(null); }, [settings.telegram_chat_id, unlinkedChatId]);
  const isConnected = !settingsLoading && !!settings.telegram_chat_id && settings.telegram_chat_id !== unlinkedChatId && !disconnectPending;

  // Connect-Telegram state. The chat ID is never typed here any more - the
  // user proves the chat is theirs by sending a one-time code to the bot.
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [webhookOk, setWebhookOk]     = useState(true);
  // R4 (#1640): the bot status could not be read (503, ok: false, or no answer). Said on the page rather than left blank; it never
  // changes the Connected / Not connected pill, which comes from the user's own settings, and never hides the connect steps.
  const [botStatusUnavailable, setBotStatusUnavailable] = useState(false);
  const [linkCode, setLinkCode]       = useState<{ code: string; deepLink: string | null } | null>(null);
  const [linkSecondsLeft, setLinkSecondsLeft] = useState(0);
  const linkDeadlineRef = useRef(0);   // the epoch ms the outstanding code stops working
  const [linkIssuing, setLinkIssuing]   = useState(false);
  const [linkError, setLinkError]       = useState('');
  const [codeCopied, setCodeCopied]     = useState(false);
  const [disconnecting, setDisconnecting]   = useState(false);
  const [disconnectError, setDisconnectError] = useState('');

  // Muted alert groups.
  //
  // `muted` is an inverted model - a coin or timeframe is ON when it is ABSENT
  // from this set - so the empty initial value does not mean "nothing loaded
  // yet", it means "everything is on". Rendering the pickers against it before
  // the real preferences arrive therefore showed all 8 timeframes and all
  // coins active, complete with an "over limit" warning, and then snapped to
  // the true selection once the fetch landed. On a cold server that misread
  // was on screen for around five seconds.
  //
  // mutedLoaded is what the pickers actually gate on. It flips only after the
  // fetch AND any first-visit seeding writes have settled, because a brand-new
  // user gets two corrections, not one: the fetch returns an empty list, then
  // the seeding step mutes everything outside the defaults. Waiting for both
  // means the user sees one honest state instead of two wrong ones.
  const [muted, setMuted]   = useState<Set<string>>(new Set());
  const mutedRef = useRef(muted);   // J1: the current mutes for handlers made in an earlier render (the Undo of Clear all)
  mutedRef.current = muted;
  /* Types muted for 1 h / 4 h from a Telegram alert's buttons, { ruleKey: ISO until } (lib/alertTypeMute.ts), from the same GET as the mutes. */
  const [typeMutes, setTypeMutes] = useState<Record<string, string>>({});
  const [mutedLoaded, setMutedLoaded] = useState(false);
  const [muteErr, setMuteErr] = useState('');
  // #1167: getAuthToken() returning no token means either "signed out" (no
  // preferences exist) or "signed in, but the auth backend timed out" - two
  // genuinely different facts that used to collapse into the same silent
  // empty-mute default. See loadMutePrefs below, gated on authLoading/user so
  // it can tell them apart before ever calling getAuthToken().
  const [muteLoadFailed, setMuteLoadFailed] = useState(false);
  const [coinCapMsg, setCoinCapMsg] = useState('');
  const [tfCapMsg, setTfCapMsg] = useState('');

  // Price alerts
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);
  const [paLoading, setPaLoading]     = useState(false);
  const [paCoin, setPaCoin]           = useState('btc');
  const [paPrice, setPaPrice]         = useState('');
  /* AA2: the add button is never a dead end. Tapped without a price, it puts the cursor in the price field and marks it missing (aria-invalid, a red edge,
     the existing line under the form); typing clears the mark. While it sends it is disabled and looks it. */
  const [paMissing, setPaMissing]     = useState(false);
  const paPriceRef = useRef<HTMLInputElement>(null);
  /* 142ab, page 2 review: the live price is the placeholder and a helper line ("BTC now $68,058"); the box itself stays EMPTY. A price filled in as the value could be added unchanged and fire at once. */
  const paLive = useLivePrice(paCoin);
  const paNowText = paLive == null ? null : paLive >= 1000 ? paLive.toLocaleString(dateLocale(locale), { maximumFractionDigits: 0 }) : priceForInput(paLive);
  // 142am: at the limit the error offers one step: remove the oldest alert and add this one.
  const [paAtLimit, setPaAtLimit]       = useState(false);
  const [paDir, setPaDir]             = useState<'above' | 'below'>('above');
  const [paLabel, setPaLabel]         = useState('');
  // 142ay: an unsent price alert comes back after leaving the page or a reload.
  useFormDraft('alerts-price', user?.id, { coin: paCoin, price: paPrice, dir: paDir, label: paLabel }, !paPrice && !paLabel, kept => {
    setPaCoin(kept.coin); setPaPrice(kept.price); setPaDir(kept.dir); setPaLabel(kept.label);
  });
  const [paAdding, setPaAdding]       = useState(false);
  const [paError, setPaError]         = useState('');
  /* #1702: whether the LOAD failed, which is not the same question as `paError`. That one is shared with add, delete and test, so it
     cannot say why the list is empty. Without this, a failed read left `priceAlerts` as [] and the length check below rendered
     "No price alerts" underneath the error - the page reporting a failure and a confident negative about the same read, to a user who
     may have ten alerts. */
  const [paLoadFailed, setPaLoadFailed] = useState(false);
  /* How many reads in a row have failed; each one schedules the next quiet retry (see the effect after loadPriceAlerts). */
  const [paFailTick, setPaFailTick] = useState(0);
  const paFailTickRef = useRef(0);

  /* THE BOT STATUS IS READ AGAIN IN THE BACKGROUND (4 s / 12 s / 30 s) before the amber "status unavailable" line is allowed to show: one failed read is
     the common case, and it used to stay on screen until the page was reloaded. A read that lands clears the line. */
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    function failed() {
      if (cancelled) return;
      if (attempt < BOT_INFO_RETRY_MS.length) { timer = setTimeout(load, BOT_INFO_RETRY_MS[attempt]); attempt += 1; return; }
      setBotStatusUnavailable(true);
    }
    function load() {
      fetch('/api/telegram/bot-info', { signal: deadlineSignal(10_000) })
        .then(async r => {
          const d = await r.json().catch(() => null) as { ok?: boolean; username?: string | null; webhook_ok?: boolean } | null;
          if (cancelled) return;
          if (d) { setBotUsername(d.username ?? null); setWebhookOk(d.webhook_ok !== false); }
          if (!r.ok || d?.ok !== true) { failed(); return; }
          setBotStatusUnavailable(false);
        })
        .catch(failed);
    }
    load();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, []);

  // #1167: waits for AuthProvider's own session resolve before doing anything,
  // so "signed out" (user === null once authLoading settles) and "signed in,
  // token fetch timed out" (getAuthToken() still returns nothing after that)
  // are answered from two different, correctly-timed sources instead of one
  // early call that could not tell them apart.
  /* A FAILED READ IS RETRIED QUIETLY (3 s / 10 s / 30 s) with the toggles still on their loading bars. They used to open as "everything on" after one
     failure, a wrong picture of the user's settings. The line and its button show only once the retries are used up. */
  const muteAttempt = useRef(0);
  const muteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const loadMuteRef = useRef<() => void>(() => {});
  const retryMuteLater = useCallback((): boolean => {
    if (muteAttempt.current >= LOAD_RETRY_MS.length) return false;
    muteTimer.current = setTimeout(() => loadMuteRef.current(), LOAD_RETRY_MS[muteAttempt.current]);
    muteAttempt.current += 1;
    return true;
  }, []);
  useEffect(() => () => { if (muteTimer.current) clearTimeout(muteTimer.current); }, []);
  const loadMutePrefs = useCallback(() => {
    if (!user) { setMutedLoaded(true); return; }
    setMuteLoadFailed(false);
    let muteFailed = false;
    getAuthToken().then(token => {
      // Reached only when AuthProvider already confirmed a real signed-in
      // user above - this is a genuine timeout/backend miss, not "signed
      // out". Surfaced instead of silently presenting the empty-mute default
      // as if it were the user's real, confirmed preferences.
      if (!token) { if (!retryMuteLater()) { setMuteLoadFailed(true); setMutedLoaded(true); } return; }
      fetch('/api/alert-prefs', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) })
        // #1309 item 10: a non-ok response means the DB read failed server-side
        // (see app/api/alert-prefs/route.ts) - throw so this falls into the
        // same .catch() as a network failure below, rather than reading
        // whatever error body came back as if it were {muted: [...]} and
        // seeding the default mutes on top of the user's real choices.
        .then(r => { if (!r.ok) throw new Error(`alert-prefs ${r.status}`); return r.json(); })
        .then(async d => {
          const mutedList: string[] = d.muted ?? [];
          setMuted(new Set<string>(mutedList));
          setTypeMutes(readTypeMutes(d.typeMutes));
          // Seeding is gated on an explicit marker rather than on "this user has
          // no coin:/ema_signal_ rows", because those two conditions are not the
          // same thing. Turning a key ON deletes its row (see /api/alert-prefs
          // POST), so a user who switched every coin on has zero coin: rows -
          // identical to a brand-new user - and the old row-count test re-muted
          // all but three of them on their next visit. Same for timeframes. The
          // marker is written once and never removed, so "already configured"
          // stays true no matter what the user later turns on or off.
          // Written by the server now (PM's review, 2026-12-25, Q2/Q8): the same call push subscribe and the Telegram link make (lib/alertDefaults.ts), one batch write with
          // its markers, so a failure writes nothing and marks nothing. A failed answer is a failed load, retried like one.
          if (!mutedList.includes(SEEDED_COINS) || !mutedList.includes(SEEDED_EMA_TFS)) {
            const sr = await fetch('/api/alert-prefs', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ seedDefaults: true }),
              signal: deadlineSignal(15_000),
            });
            if (!sr.ok) throw new Error(`alert-prefs seed ${sr.status}`);
            const sd = await sr.json() as { ok?: boolean; muted?: unknown };
            if (!sd.ok || !Array.isArray(sd.muted)) throw new Error('alert-prefs seed');
            setMuted(new Set<string>(sd.muted.map(String)));
          }
          // No seeding step for market structure. Those keys are opt-IN
          // (structure_on_<tf>, see lib/structurePrefs.ts): absence already
          // means off, everywhere, without anyone having to open this page.
          // There used to be a block here that wrote structure_<tf> mute rows
          // for anyone who had none - which is how the feature shipped OFF in
          // the UI and ON in the cron, since the cron never waits for a page
          // load. It also silently re-muted anyone who turned both timeframes
          // on, because turning a key on deletes its row, leaving them
          // indistinguishable from a brand-new user on the next visit.
        })
        .then(() => { muteAttempt.current = 0; })
        .catch(() => { muteFailed = true; })
        // Runs after the seeding awaits above, so the pickers unblock on the
        // final state rather than the intermediate one. On failure it still
        // fires: a user who cannot reach the API should get the pickers back
        // (defaulting to everything-on, as before) rather than a permanent
        // skeleton.
        .finally(() => {
          if (muteFailed && retryMuteLater()) return;
          if (muteFailed) setMuteLoadFailed(true);
          setMutedLoaded(true);
        });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  useEffect(() => { loadMuteRef.current = loadMutePrefs; });

  useEffect(() => {
    if (authLoading) return;
    loadMutePrefs();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id]);

  // ── Waiting for the user to finish in Telegram ──────────────────────────
  // Re-read settings on a timer while a code is outstanding: the webhook, not
  // this page, writes telegram_chat_id, so polling is the only way to notice.
  /* 142q: it keeps checking for as long as the code can still be used (the countdown below), not for a fixed number of tries and then a "Check again"
     button. The pace slows after LINK_POLL_MAX checks so a long wait stays cheap. When the code has run out there is nothing left to wait for, and the
     panel says so with the New code button. */
  const codeLive = linkSecondsLeft > 0;
  useEffect(() => {
    if (!linkCode || !codeLive) return;
    let attempts = 0;
    let id: ReturnType<typeof setTimeout>;
    const tick = () => {
      attempts += 1;
      /* A FRESH READ WHILE A CODE IS OUT IS THE SERVER'S TRUTH (PM's row, 2026-12-26): the mask of a disconnected chat (unlinkedChatId) exists for a LATE read that started
         before the disconnect landed. A read made while a new code is out started long after it, so it lifts the mask: linking the SAME chat again shows Connected at once,
         even when the settings read right after the disconnect had failed. */
      void refreshSettings().then(ok => { if (ok) setUnlinkedChatId(null); }).catch(() => {});
      id = setTimeout(tick, attempts > LINK_POLL_MAX ? LINK_POLL_MS * 5 : LINK_POLL_MS);
    };
    id = setTimeout(tick, LINK_POLL_MS);
    return () => clearTimeout(id);
  }, [linkCode, codeLive, refreshSettings]);

  // Countdown on the outstanding code, so "expired" is visible rather than a
  // silent failure the next time the user sends it.
  useEffect(() => {
    if (!linkCode) return;
    /* THE COUNTDOWN IS READ FROM A DEADLINE, NOT COUNTED DOWN (#1651 hunt): while the customer is in the Telegram app this tab is in the background and a one-second interval runs far slower, so a counted-down number said "6:00 left"
       for a code that had expired. The deadline is fixed when the code is issued; every tick, and the moment the tab is visible again, shows what is left on the clock. */
    const tick = () => setLinkSecondsLeft(Math.max(0, Math.ceil((linkDeadlineRef.current - Date.now()) / 1000)));
    const id = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [linkCode]);

  /* 142av: the page looks after the connect step itself. An expired code is replaced while the page is open (three times at most, then the button as before), and while the bot
     is not answering the status is read again every 30 s so the warning goes by itself. */
  const autoRenewals = useRef(0);
  useEffect(() => {
    if (!linkCode || linkSecondsLeft > 0 || isConnected || autoRenewals.current >= 3 || document.visibilityState !== 'visible') return;
    autoRenewals.current += 1;
    void requestLinkCode();
    // requestLinkCode is declared below and only reads fresh state; this runs when the countdown reaches zero.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkCode, linkSecondsLeft, isConnected]);
  useEffect(() => {
    if (webhookOk) return;
    const id = setInterval(() => {
      fetch('/api/telegram/bot-info', { signal: deadlineSignal(10_000) })
        .then(r => r.json())
        .then((d: { webhook_ok?: boolean }) => { if (d.webhook_ok !== false) setWebhookOk(true); })
        .catch(() => { /* asked again in 30 s */ });
    }, 30_000);
    return () => clearInterval(id);
  }, [webhookOk]);

  // Connection landed - drop the code panel and show the connected state.
  useEffect(() => {
    if (isConnected && linkCode) {
      setLinkCode(null);
      setLinkSecondsLeft(0);
    }
  }, [isConnected, linkCode]);

  const toggleMute = async (key: string) => {
    const willMute = !muted.has(key);
    setMuted(prev => { const n = new Set(prev); willMute ? n.add(key) : n.delete(key); return n; });
    setMuteErr('');
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/alert-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ key, muted: willMute }),
        signal: deadlineSignal(15_000),
      });
      const d = await res.json();
      if (!d.ok) {
        console.warn(`[mute] ${res.status} ${d.error ?? ''}`);
        /* The server refuses a switch past the cap too (another device or a stale tab); it says which, in the page's own words. */
        throw new Error(res.status === 401 ? t('ALERTS_ERR_SIGN_IN')
          : d.error === 'ALERT_COIN_CAP' ? t('ALERTS_COIN_CAP_REACHED_MSG', { cap: Number(d.cap) || ALERT_COIN_CAP })
          : d.error === 'ALERT_TF_CAP' ? t('ALERTS_TF_CAP_REACHED_MSG', { cap: Number(d.cap) || ALERT_TF_CAP })
          : t('ALERTS_SAVE_FAILED'));
      }
    } catch (e) {
      setMuted(prev => { const n = new Set(prev); willMute ? n.delete(key) : n.add(key); return n; });
      // Only the sentences written above reach the screen; a network or parser error is the plain one.
      const said = e instanceof Error ? e.message : '';
      const known = said === t('ALERTS_ERR_SIGN_IN') || said === t('ALERTS_COIN_CAP_REACHED_MSG', { cap: ALERT_COIN_CAP }) || said === t('ALERTS_TF_CAP_REACHED_MSG', { cap: ALERT_TF_CAP });
      if (!known) reportShownHttp('alerts', 'ALERTS_SAVE_FAILED', null);
      setMuteErr(known ? said : t('ALERTS_SAVE_FAILED'));
    }
  };

  /* 142bk: ends a mute set from a Telegram alert's buttons before its time. */
  const clearTypeMute = async (key: string) => {
    const until = typeMutes[key];
    setTypeMutes(prev => { const n = { ...prev }; delete n[key]; return n; });
    setMuteErr('');
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/alert-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ key, clearTypeMute: true }),
        signal: deadlineSignal(15_000),
      });
      const d = await res.json();
      if (!d.ok) { console.warn(`[mute] ${res.status} ${d.error ?? ''}`); throw new Error(String(res.status)); }
    } catch (e) {
      setTypeMutes(prev => ({ ...prev, [key]: until }));
      setMuteErr(e instanceof Error && e.message === '401' ? t('ALERTS_ERR_SIGN_IN') : t('ALERTS_SAVE_FAILED'));
    }
  };

  const toggleCoin = (c: string) => {
    const key = `coin:${c}`;
    const isOff = muted.has(key);
    if (isOff) {
      const onCount = COINS.filter(x => !muted.has(`coin:${x}`)).length;
      if (onCount >= ALERT_COIN_CAP) {
        setCoinCapMsg(
          onCount > ALERT_COIN_CAP
            ? t('ALERTS_COIN_CAP_OVER_MSG', { onCount, cap: ALERT_COIN_CAP })
            : t('ALERTS_COIN_CAP_REACHED_MSG', { cap: ALERT_COIN_CAP })
        );
        return;
      }
    }
    setCoinCapMsg('');
    toggleMute(key);
  };

  const toggleTf = (tf: string) => {
    const key = `ema_signal_${tf}`;
    const isOff = muted.has(key);
    if (isOff) {
      const onCount = EMA_SIGNAL_TFS.filter(x => !muted.has(`ema_signal_${x}`)).length;
      if (onCount >= ALERT_TF_CAP) {
        setTfCapMsg(
          onCount > ALERT_TF_CAP
            ? t('ALERTS_TF_CAP_OVER_MSG', { onCount, cap: ALERT_TF_CAP })
            : t('ALERTS_TF_CAP_REACHED_MSG', { cap: ALERT_TF_CAP })
        );
        return;
      }
    }
    setTfCapMsg('');
    toggleMute(key);
  };

  // No cap check: only two timeframes exist for this rule, so there is nothing
  // to protect the user from.
  //
  // Inverted against every other toggle on this page. toggleMute() writes the
  // key when it is absent and deletes it when present; for an opt-in key that
  // reads as "write the row = turn the alert ON", which is exactly what we
  // want, but it means `muted.has(structureOnKey(tf))` is the ENABLED state
  // here, not the muted one. See lib/structurePrefs.ts.
  const toggleStructureTf = (tf: string) => toggleMute(structureOnKey(tf));

  const signedIn = !!user;
  const loadPriceAlerts = useCallback(async () => {
    /* NO SESSION, NO REQUEST: a signed-out visitor used to fire GET /api/price-alerts and log a 401. While auth is still loading nothing is asked; once it settles signed-out, the list is simply empty. A SIGNED-IN user whose token read fails still takes the error path below (#1165). */
    if (authLoading) return;
    if (!signedIn) { setPriceAlerts([]); setPaLoadFailed(false); setPaError(''); setPaLoading(false); return; }
    /* A retry after a failure does not bring the "Loading…" line back each time. */
    if (paFailTickRef.current === 0) setPaLoading(true);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/price-alerts', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: deadlineSignal(15_000),
      });
      const d = await res.json();
      /* !res.ok, not just a bare await - #1165. Missing this meant a 401
         (no token - signed out, OR a signed-in user whose getAuthToken()
         call timed out) rendered identically to a genuinely empty list:
         `d.alerts` is absent on the error body, `?? []` silently supplied
         one, and a signed-in user with real alerts saw "you have no
         alerts" with no error, no retry, nothing to report. Every sibling
         mutation below (add/delete/test/link/preview) already checks this;
         the one GET did not. */
      if (!res.ok) throw new Error(`price-alerts ${res.status}`);
      setPriceAlerts(d.alerts ?? []);
      setPaLoadFailed(false);
      setPaError('');
      paFailTickRef.current = 0; setPaFailTick(0);
    } catch (e) {
      reportShownHttp('alerts', 'ALERTS_LIST_LOAD_FAILED', shownStatusOf(e));
      /* A failed LOAD prints nothing (no server text, no "Network error"): the list that was already on screen stays, and the read is retried quietly
         by the effect below. `paError` is left for add, delete and test, which are the user's own actions. */
      setPaLoadFailed(true);
      paFailTickRef.current += 1; setPaFailTick(paFailTickRef.current);
    }
    setPaLoading(false);
  }, [signedIn, authLoading]);

  useEffect(() => { loadPriceAlerts(); }, [loadPriceAlerts]);

  /* The quiet retry: 3 s, 10 s, 30 s, then every minute until a read lands. */
  useEffect(() => {
    if (paFailTick === 0) return;
    const id = setTimeout(() => { void loadPriceAlerts(); }, LOAD_RETRY_MS[paFailTick - 1] ?? 60_000);
    return () => clearTimeout(id);
  }, [paFailTick, loadPriceAlerts]);

  const addPriceAlert = async () => {
    if (!paPrice || isNaN(parseFloat(paPrice))) return false;   // nothing (usable) typed: nothing is added and nothing is said (the button is off anyway)
    // 142qb2: a typed 0 or a negative price says what is wrong and sends nothing; everything typed stays.
    if (!(parseFloat(paPrice) > 0)) { setPaAtLimit(false); setPaError(t('ALERTS_PA_PRICE_ABOVE_ZERO')); return false; }
    setPaAdding(true);
    setPaError('');
    setPaAtLimit(false);
    let token: string | null = null;
    const knownIds = new Set(priceAlerts.map(a => String(a.id)));
    try {
      /* J3: a delete still inside its Undo time is carried out first, so the server's 50-alert limit no longer counts it and the reload after the add does not
         bring it back. */
      await undo.commitNow();
      token = (await getAuthToken()) ?? null;
      const res = await fetch('/api/price-alerts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ coin: paCoin, target_price: parseFloat(paPrice), direction: paDir, label: paLabel }),
        signal: deadlineSignal(15_000),
      });
      const d = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) { reportShownHttp('alerts', 'ALERTS_ADD_ALERT_FAILED', res.status); setPaAtLimit(d.error === 'ALERT_LIMIT'); setPaError(alertErrorText(t, res.status, d.error, 'ALERTS_ADD_ALERT_FAILED')); setPaAdding(false); setPaAdding(false); return false; }
      setPaPrice(''); setPaLabel('');
      window.dispatchEvent(new CustomEvent('onboarding:done', { detail: 'priceAlert' }));
      track.alertCreated(paCoin, paDir);
      await loadPriceAlerts();
      setPaAdding(false);
      return true;
    } catch (e) {
      /* ROW 310: a time-out may still have been saved: the server's list is read first, and an alert it holds counts as added (so it is never added twice,
         and "replace the oldest" does not put the removed one back beside it). */
      if (isTimeout(e) && findAdded(await readPriceAlerts(token), { coin: paCoin, target_price: parseFloat(paPrice), direction: paDir }, knownIds)) {
        setPaPrice(''); setPaLabel('');
        window.dispatchEvent(new CustomEvent('onboarding:done', { detail: 'priceAlert' }));
        track.alertCreated(paCoin, paDir);
        await loadPriceAlerts();
        setPaAdding(false);
        return true;
      }
      // A request that never got an answer: the browser's own English message is not shown.
      reportShownHttp('alerts', 'ALERTS_ADD_ALERT_FAILED', null);
      setPaError(t('ALERTS_ADD_ALERT_FAILED'));
    }
    setPaAdding(false);
    return false;
  };

  /* 142ca: a price alert goes out over Telegram only, and only with its switch on. Both were accepted without a word and then never sent. Said only once the
     read has answered: a failed read must not claim either. */
  const paNotConnected = settingsLoadStatus === 'ready' && !settings.telegram_chat_id;
  const paTurnedOff = mutedLoaded && !muteLoadFailed && muted.has('price_alerts');
  /* 142cb: a level the price has already passed fires on the next check. Said before saving, with the other direction one tap away. */
  const paTarget = parseFloat(paPrice);
  const paPassed = paLive != null && paTarget > 0 && (paDir === 'above' ? paLive >= paTarget : paLive <= paTarget);
  const connectForPriceAlerts = () => {
    document.getElementById('connect-telegram')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!linkCode && !linkIssuing) void requestLinkCode();
  };

  const oldestAlert = priceAlerts.length ? priceAlerts.reduce((a, b) => (new Date(b.created_at).getTime() < new Date(a.created_at).getTime() ? b : a)) : null;
  const removeOldestAndAdd = async () => {
    if (!oldestAlert) return;
    const removed = oldestAlert;   // J4: the alert this removes, kept to create it again if the add fails
    setPaAdding(true); setPaError(''); setPaAtLimit(false);
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/price-alerts?id=${oldestAlert.id}`, { method: 'DELETE', headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: deadlineSignal(15_000) });
      if (!res.ok) reportShownHttp('alerts', 'ALERTS_REMOVE_ALERT_FAILED', res.status);
      if (!res.ok) { setPaError(t('ALERTS_REMOVE_ALERT_FAILED')); setPaAdding(false); return; }
      setPriceAlerts(prev => prev.filter(a => a.id !== oldestAlert.id));
    } catch {
      setPaError(t('ALERTS_REMOVE_ALERT_FAILED')); setPaAdding(false); return;
    }
    setPaAdding(false);
    /* J4: the oldest is removed to make room; when the add then fails it is created again (same coin, price, direction and note), so a failed add never costs
       an alert. Its new id comes with the reload. */
    if (await addPriceAlert()) return;
    let back = false;
    try {
      const token = await getAuthToken();
      const r = await fetch('/api/price-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ coin: removed.coin, target_price: removed.target_price, direction: removed.direction, label: removed.label ?? '' }),
        signal: deadlineSignal(15_000),
      });
      back = r.ok;
    } catch { /* the reload below shows what the server holds */ }
    /* J4 (PM's review of #3589): when it could not be created again either, the add error shows and the removed alert's price is left in the form to add it again. */
    if (!back) { setPaError(t('ALERTS_ADD_ALERT_FAILED')); setPaPrice(String(removed.target_price)); }
    await loadPriceAlerts();
  };

  /* 142cc: a saved alert is changed where it is, not deleted and typed again. Only what was changed is sent, so a new note alone does not re-arm it. */
  const [paEdit, setPaEdit] = useState<{ id: number; price: string; dir: 'above' | 'below'; label: string; saving: boolean } | null>(null);
  /* V3 (navigation plan, 2026-12-25): an edit not saved yet survives leaving the page and coming back. Kept in this tab for the account that typed it,
     brought back once that alert is in the list again, and forgotten on Save, Cancel and sign-out (lib/userDraft.ts). */
  const editRestored = useRef(false);
  useEffect(() => {
    if (editRestored.current || authLoading || !user?.id || priceAlerts.length === 0) return;
    editRestored.current = true;
    try {
      const kept = JSON.parse(sessionStorage.getItem(ALERT_EDIT_DRAFT_KEY) ?? 'null') as { u?: unknown; e?: { id?: unknown; price?: unknown; dir?: unknown; label?: unknown } } | null;
      const e = kept?.e;
      if (!kept || kept.u !== user.id || !e || typeof e.id !== 'number' || !priceAlerts.some(a => a.id === e.id)) { sessionStorage.removeItem(ALERT_EDIT_DRAFT_KEY); return; }
      setPaEdit({ id: e.id, price: String(e.price ?? ''), dir: e.dir === 'below' ? 'below' : 'above', label: String(e.label ?? ''), saving: false });
    } catch { /* storage blocked: nothing kept */ }
  }, [authLoading, user?.id, priceAlerts]);
  useEffect(() => {
    if (!editRestored.current || !user?.id) return;
    try {
      if (paEdit) sessionStorage.setItem(ALERT_EDIT_DRAFT_KEY, JSON.stringify({ u: user.id, e: { id: paEdit.id, price: paEdit.price, dir: paEdit.dir, label: paEdit.label } }));
      else sessionStorage.removeItem(ALERT_EDIT_DRAFT_KEY);
    } catch { /* storage blocked */ }
  }, [paEdit, user?.id]);
  const savePriceAlertEdit = async () => {
    if (!paEdit || paEdit.saving) return;
    const before = priceAlerts.find(a => a.id === paEdit.id);
    const price = parseFloat(paEdit.price);
    if (!before || !(price > 0)) { setPaError(t('ALERTS_PA_PRICE_ABOVE_ZERO')); return; }
    const change: { target_price?: number; direction?: 'above' | 'below'; label?: string } = {};
    if (price !== Number(before.target_price)) change.target_price = price;
    if (paEdit.dir !== before.direction) change.direction = paEdit.dir;
    if (paEdit.label !== (before.label ?? '')) change.label = paEdit.label;
    if (Object.keys(change).length === 0) { setPaEdit(null); return; }
    setPaError('');
    setPaEdit({ ...paEdit, saving: true });
    let token: string | null = null;
    try {
      token = (await getAuthToken()) ?? null;
      const res = await fetch(`/api/price-alerts?id=${paEdit.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(change),
        signal: deadlineSignal(15_000),
      });
      const d = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) { reportShownHttp('alerts', 'ALERTS_SAVE_FAILED', res.status); setPaError(alertErrorText(t, res.status, d.error, 'ALERTS_SAVE_FAILED')); setPaEdit({ ...paEdit, saving: false }); return; }
      setPriceAlerts(prev => prev.map(a => (a.id === before.id ? { ...a, ...change } : a)));
      setPaEdit(null);
    } catch (e) {
      /* ROW 310: a time-out may still have been saved: when the server's alert already holds every change, it is saved. */
      if (isTimeout(e) && editTook(await readPriceAlerts(token), before.id, change).took) {
        setPriceAlerts(prev => prev.map(a => (a.id === before.id ? { ...a, ...change } : a)));
        setPaEdit(null);
        return;
      }
      reportShownHttp('alerts', 'ALERTS_SAVE_FAILED', null);
      setPaError(t('ALERTS_SAVE_FAILED'));
      setPaEdit({ ...paEdit, saving: false });
    }
  };

  /* 142cd: what fired lately, each one set again with a tap. A failed read just shows no list. */
  const [paFired, setPaFired] = useState<{ id: number; coin: string; target_price: number; direction: string; label: string; triggered_at: string }[]>([]);
  useEffect(() => {
    if (!user?.id) { setPaFired([]); return; }
    let live = true;
    (async () => {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch('/api/price-alerts?fired=1', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) });
      if (!res.ok) return;
      const d = await res.json() as { fired?: typeof paFired };
      if (live) setPaFired(d.fired ?? []);
    })().catch(() => { /* no list */ });
    return () => { live = false; };
  }, [user?.id, priceAlerts.length]);
  const setAlertAgain = (a: { coin: string; target_price: number; direction: string; label: string }) => {
    setPaCoin(a.coin); setPaPrice(String(a.target_price)); setPaDir(a.direction === 'below' ? 'below' : 'above'); setPaLabel(a.label ?? '');
    document.getElementById('price-alert-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const deletePriceAlert = (id: number) => {
    setPaError('');
    const index = priceAlerts.findIndex(a => a.id === id);
    const item = priceAlerts[index];
    if (!item) return;
    const putItBack = () => setPriceAlerts(prev => putBack(prev, item, index, a => a.id));
    /* SENT NOW, NOT WHEN THE UNDO RUNS OUT (PM, 2026-12-26): a delete sent as the page closed could be lost (QA run 51863563398), and the alert then came back and kept firing.
       Off the screen and deleted on the server at once; a refused delete puts it back, with the reason. Undo asks the server for it back (restorePriceAlert). The toast's own
       time-up step only waits for the delete, so an add right after it (removeOldestAndAdd) still sees the delete done first. */
    setPriceAlerts(prev => prev.filter(a => a.id !== id));
    const sent = removePriceAlert(id, putItBack);
    undo.start(() => sent.then(() => undefined), () => { void restorePriceAlert(id, sent, putItBack); }, 'alert');
  };
  /* ROW 304: an account without Pro sees its saved alerts read-only and can delete them. The Undo needs Pro (the restore is a Pro action), so this delete asks first. */
  const [paConfirmDelete, setPaConfirmDelete] = useState<number | null>(null);
  const confirmLockedDelete = () => {
    const id = paConfirmDelete;
    setPaConfirmDelete(null);
    if (id == null) return;
    setPaError('');
    const index = priceAlerts.findIndex(a => a.id === id);
    const item = priceAlerts[index];
    if (!item) return;
    setPriceAlerts(prev => prev.filter(a => a.id !== id));
    void removePriceAlert(id, () => setPriceAlerts(prev => putBack(prev, item, index, a => a.id)));
  };
  /* The coin, direction, price and note of one saved alert: the same row on the Pro list and on the read-only one (row 304). */
  const alertRowMain = (alert: PriceAlert) => (
    <div className="ax-row-main">
      <div>
        <span className="ax-coin">{COIN_LABELS[alert.coin] ?? alert.coin.toUpperCase()}</span>{' '}
        <span className={`ax-dir ${alert.direction === 'above' ? 'up' : 'dn'}`}>
          <span aria-hidden="true">{alert.direction === 'above' ? '↑' : '↓'}</span>
          <span className="sr-only">{alert.direction === 'above' ? t('ALERTS_DIR_ABOVE_SR') : t('ALERTS_DIR_BELOW_SR')}</span>
        </span>{' '}
        <b className="mono">${fmtAlertPrice(Number(alert.target_price), dateLocale(locale))}</b>
      </div>
      {alert.label && <div className="ax-row-note">{alert.label}</div>}
    </div>
  );
  /* The Undo: waits for the delete's answer, then asks for the alert back. Back = shown at its old place; refused or failed = it stays deleted, and the page says so. */
  const restorePriceAlert = async (id: number, sent: Promise<boolean>, putItBack: () => void) => {
    if (!(await sent)) return;   // the delete was refused: the alert is already back on screen
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/price-alerts?id=${id}`, {
        method: 'PATCH',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
        body: JSON.stringify({ restore: true }),
        signal: deadlineSignal(15_000),
      });
      const d = await res.json().catch(() => ({} as { ok?: boolean; error?: string }));
      if (!res.ok || !d.ok) { setPaError(alertErrorText(t, res.status, d.error, 'UNDO_FAILED')); reportShownHttp('alerts', 'UNDO_FAILED', res.status); return; }
      putItBack();
    } catch {
      setPaError(t('UNDO_FAILED'));
      reportShownHttp('alerts', 'UNDO_FAILED', null);
    }
  };
  const removePriceAlert = async (id: number, putItBack: () => void): Promise<boolean> => {
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/price-alerts?id=${id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: deadlineSignal(15_000),
      });
      const d = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) { putItBack(); setPaError(alertErrorText(t, res.status, d.error, 'ALERTS_REMOVE_ALERT_FAILED')); reportShownHttp('alerts', 'ALERTS_REMOVE_ALERT_FAILED', res.status); return false; }
      return true;
    } catch {
      putItBack();
      setPaError(t('ALERTS_REMOVE_ALERT_FAILED'));
      reportShownHttp('alerts', 'ALERTS_REMOVE_ALERT_FAILED', null);
      return false;
    }
  };

  // Ask the server for a one-time code. The user hands it to the bot, the bot
  // webhook writes the chat ID - the browser never supplies it, which is the
  // whole point (see supabase/migrations/20260807j_telegram_link_codes.sql).
  const requestLinkCode = async () => {
    setLinkIssuing(true);
    setLinkError('');
    setCodeCopied(false);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/telegram/link-code', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: deadlineSignal(15_000),
      });
      const d = await res.json() as { code?: string; expires_in_seconds?: number; deep_link?: string | null; error?: string };
      /* The server refuses a non-Pro account too: it says what the lock card says (a stale tab after a plan change, or a lapsed trial). */
      if (res.status === 403 && d.error === 'PRO_REQUIRED') { setLinkError(t('ALERTS_LOCKED_FEATURE_DESC')); setLinkIssuing(false); return; }
      if (!res.ok || !d.code) throw new Error('link code failed');
      setLinkCode({ code: d.code, deepLink: d.deep_link ?? null });
      linkDeadlineRef.current = Date.now() + (d.expires_in_seconds ?? LINK_CODE_TTL_SEC) * 1000;
      setLinkSecondsLeft(d.expires_in_seconds ?? LINK_CODE_TTL_SEC);
    } catch {
      reportShownHttp('alerts', 'ALERTS_CONNECT_FAILED', null);
      setLinkError(t('ALERTS_CONNECT_FAILED'));
    }
    setLinkIssuing(false);
  };

  const copyStartCommand = async () => {
    if (!linkCode) return;
    try {
      await navigator.clipboard.writeText(`/start ${linkCode.code}`);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2500);
    } catch { /* no clipboard access - the code is on screen anyway */ }
  };

  /* 142au: one tap used to unlink, and reconnecting is the whole flow again. */
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  /* ROW 116 (PM, 2026-12-26): THE DISCONNECT IS SENT AT THE CONFIRM, while the page is alive. It used to wait for the six-second Undo and go out as the page closed (pagehide),
     and a request sent from a closing page cannot be trusted: QA's run 51863563398 lost 4 of 10 with the request already made. Now the card changes at once AND the DELETE goes
     out at once; a failure puts the card back with ALERTS_DISCONNECT_FAILED. The Undo toast is unchanged (six seconds, same text): Undo asks the server to put the link back
     (PATCH, with the sealed value the DELETE returned; lib/telegramRestore.ts), and leaving, closing or doing nothing sends nothing. Undo before the DELETE has answered waits for
     the answer first. A refused or failed put-back says so and leaves the card at Not connected, which is then true.
     Q11 (row 123) holds: the chat being removed is masked from the confirm (unlinkedChatId), so a late settings read cannot show Connected; a put-back that worked lifts the mask. */
  const disconnectReqRef = useRef<Promise<{ ok: boolean; restore: string | null }> | null>(null);
  const disconnectToastLiveRef = useRef(false);   // the Undo on screen is this disconnect's (another Undo started on the page ends it)
  const afterDisconnectReadRef = useRef<Promise<void> | null>(null);   // the settings read after the DELETE; the read after a put-back starts only once it is over (reads are applied in the order they answer)
  const sendDisconnect = async (chatBefore: string | null): Promise<{ ok: boolean; restore: string | null }> => {
    setDisconnecting(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('no token');
      const res = await fetch('/api/telegram/link-code', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        keepalive: true,   // a person can confirm and leave within half a second, while this is still on its way (PM)
        signal: deadlineSignal(15_000),
      });
      const d = await res.json() as { ok?: boolean; restore?: unknown };
      if (!res.ok || !d.ok) throw new Error('disconnect failed');
      /* the answer decides; the settings read after it is on its own, so a slow or failed read neither delays Undo nor reads as a failed disconnect (the mask covers the card) */
      afterDisconnectReadRef.current = Promise.resolve().then(() => refreshSettings()).then(() => undefined, () => undefined);
      return { ok: true, restore: typeof d.restore === 'string' ? d.restore : null };
    } catch {
      /* the card goes back: the mask is lifted, the toast (if still this one) is closed, the error shows on the Connected card */
      if (chatBefore) setUnlinkedChatId(prev => (prev === chatBefore ? null : prev));
      reportShownHttp('alerts', 'ALERTS_DISCONNECT_FAILED', null);
      setDisconnectError(t('ALERTS_DISCONNECT_FAILED'));
      if (disconnectToastLiveRef.current) undo.undoNow();
      setDisconnectPending(false);
      return { ok: false, restore: null };
    } finally {
      setDisconnecting(false);
    }
  };

  /* The Undo of the toast, and of Connect Telegram while the toast is up. */
  const undoDisconnect = async () => {
    disconnectToastLiveRef.current = false;
    const req = disconnectReqRef.current;
    disconnectReqRef.current = null;
    if (!req) { setDisconnectPending(false); return; }
    const r = await req;   // Undo before the DELETE answered: its answer first
    if (!r.ok) { setDisconnectPending(false); return; }   // nothing was disconnected; the card is already back
    try {
      if (!r.restore) throw new Error('no restore value');
      const token = await getAuthToken();
      if (!token) throw new Error('no token');
      const res = await fetch('/api/telegram/link-code', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ restore: r.restore }),
        signal: deadlineSignal(15_000),
      });
      const d = await res.json() as { ok?: boolean };
      if (!res.ok || !d.ok) throw new Error('restore refused');
      setUnlinkedChatId(null);
    } catch {
      reportShownHttp('alerts', 'ALERTS_UNDO_DISCONNECT_FAILED', null);
      setLinkError(t('ALERTS_UNDO_DISCONNECT_FAILED'));
      setDisconnectPending(false);
      return;
    }
    /* put back: the card is Connected again as soon as the settings hold the chat. The read is on its own, after the read the DELETE started, so that older read cannot land last. */
    setDisconnectPending(false);
    const earlier = afterDisconnectReadRef.current;
    afterDisconnectReadRef.current = null;
    void (async () => { try { if (earlier) await earlier; await refreshSettings(); } catch { /* the next read shows it */ } })();
  };

  /* The sheet's Disconnect: the card changes now and the DELETE goes now; the toast offers the Undo for six seconds. Connect Telegram while the toast is up means Undo (PM: it keeps
     the existing connection and burns no new code). */
  const confirmDisconnectNow = () => {
    setConfirmDisconnect(false);
    setDisconnectError('');
    setLinkError('');
    const chatBefore = settings.telegram_chat_id || null;
    if (chatBefore) setUnlinkedChatId(chatBefore);
    setDisconnectPending(true);
    disconnectReqRef.current = sendDisconnect(chatBefore);
    disconnectToastLiveRef.current = true;
    undo.start(() => { disconnectToastLiveRef.current = false; disconnectReqRef.current = null; setDisconnectPending(false); }, () => { void undoDisconnect(); }, 'telegram');
  };

  const botLink = botUsername ? `https://t.me/${botUsername}` : null;
  const botLabel = botUsername ? `@${botUsername}` : t('ALERTS_BOT_FALLBACK_NAME');

  // optIn: the row's PRESENCE means on (lib/structurePrefs.ts model); every other item is opt-out (a row means muted).
  const ALERT_GROUPS: { section: string; items: { key: string; dot: string; title: string; desc: string; optIn?: boolean }[] }[] = [
    { section: t('ALERTS_SECTION_MOMENTUM'), items: [
      { key: 'rsi',        dot: 'var(--amber)', title: t('ALERTS_RSI_TITLE'), desc: t('ALERTS_RSI_DESC2') },
      { key: 'rapid_move', dot: 'var(--orange)', title: t('ALERTS_RAPID_MOVES_TITLE'),     desc: t('ALERTS_RAPID_MOVES_DESC2') },
    ]},
    { section: t('ALERTS_SECTION_FLOW'), items: [
      { key: 'whales',   dot: '#1a7aff', title: t('ALERTS_WHALES_TITLE'),        desc: t('ALERTS_WHALES_DESC2') },
      { key: 'oi_spike', dot: 'var(--amber)', title: t('ALERTS_OI_SPIKE_TITLE'), desc: t('ALERTS_OI_SPIKE_DESC2') },
      { key: 'cvd',      dot: 'var(--green-2)', title: t('ALERTS_CVD_TITLE'),      desc: t('ALERTS_CVD_DESC2') },
      { key: 'squeeze',  dot: '#f43f5e', title: t('ALERTS_SQUEEZE_TITLE2'), desc: t('ALERTS_SQUEEZE_DESC3') },
      { key: 'distribution', dot: '#f97316', title: t('ALERTS_DISTRIBUTION_TITLE'), desc: t('ALERTS_DISTRIBUTION_DESC3') },
    ]},
    { section: t('ALERTS_SECTION_NEWS_SENTIMENT'), items: [
      { key: 'news',               dot: 'var(--red)', title: t('ALERTS_NEWS_TITLE'),         desc: t('ALERTS_NEWS_DESC2') },
      { key: 'macro_news',         dot: '#9ba4ff', title: t('ALERTS_MACRO_NEWS_TITLE'),  desc: t('ALERTS_MACRO_NEWS_DESC') },
      { key: 'fear_greed',         dot: '#f97316', title: t('ALERTS_FEAR_GREED_TITLE'), desc: t('ALERTS_FEAR_GREED_DESC2') },
      { key: 'sentiment_extremes', dot: '#f43f5e', title: t('ALERTS_SENTIMENT_EXTREMES_TITLE'),    desc: t('ALERTS_SENTIMENT_EXTREMES_DESC2') },
    ]},
    { section: t('ALERTS_SECTION_PRICE_SUMMARY'), items: [
      { key: 'price_alerts',  dot: '#9ba4ff', title: t('ALERTS_PRICE_LEVEL_TITLE'), desc: t('ALERTS_PRICE_LEVEL_DESC2') },
      { key: DAILY_SUMMARY_ON_KEY, optIn: true, dot: 'var(--amber)', title: t('ALERTS_DAILY_SUMMARY_TITLE', { time: dailySummaryLocalTime }), desc: t('ALERTS_DAILY_SUMMARY_DESC', { time: dailySummaryLocalTime }) },
    ]},
  ];

  const stepStyle: React.CSSProperties = { display: 'flex', gap: 12, marginBottom: 16 };
  const numStyle: React.CSSProperties = {
    width: 24, height: 24, borderRadius: '50%', background: 'var(--accent-solid)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    /* var(--on-accent), not '#fff' (#775). White on terminal dark's
       --accent-solid (#d9a626) is 2.23:1. Found by QA reading the file, not by
       the JSX scan: this is a named React.CSSProperties constant rather than a
       `style={{ }}` prop, so the scan walked past it. The scan is widened in
       this same change. */
    fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--on-accent)', flexShrink: 0, marginTop: 1,
  };

  return (
    <div className="alerts-term-wrap">
      {undo.node}
      {/* The same sheet as delete trade and cancel subscription (DialogShell): Cancel is the safe one and takes focus. */}
      <DialogShell open={confirmDisconnect} title={t('ALERTS_DISCONNECT_DIALOG_TITLE')} safeLabel={t('ALERTS_DISCONNECT_CANCEL')} actionLabel={t('ALERTS_DISCONNECT_BUTTON')} tone="danger"
                   onSafe={() => setConfirmDisconnect(false)} onAction={confirmDisconnectNow} testId="telegram-disconnect-confirm">
        {t('ALERTS_DISCONNECT_DIALOG_BODY')}
      </DialogShell>
      {/* Header: the title, its one-line subtitle, then the tip as one plain line (owner-approved picture, 2026-12-10) */}
      <div className="mb-header">
        <h1 className="mb-title">{t('ALERTS_PAGE_TITLE')}</h1>
        <div className="mb-subtitle">{t('ALERTS_PAGE_SUBTITLE')}</div>
      </div>
      <PageHintLine pageKey="alerts" body={t('ALERTS_HINT_BODY')} />

      {SHOW_PERFORMANCE_STATS && <AlertOutcomes />}

      {/* ── Telegram: Pro gate ──
          AUTH-3 fix: this used to show the upsell banner ABOVE a fully-
          rendered Connect Telegram wizard, just dimmed to 0.4 opacity with
          pointer-events:none - a dead, unusable form sitting right under an
          upgrade pitch. Free users now get a single locked-feature card
          (same component/pattern as Arena's other Pro-gated cards) instead
          of a form they can look at but not touch. */}
      {entitlementsResolving ? (
        <div className="ax-panel"><SkeletonBar width={160} height={14} /></div>
      ) : !authLoading && entitlementStatus === 'unknown' ? (
        <EntitlementUnknownCard title={t('ALERTS_CONNECT_TELEGRAM_TITLE')} onRetry={retryEntitlements} />
      ) : !authLoading && entitlementStatus !== 'entitled' ? (
        /* row 320: the page's 12 px gap (as .ax-panel) between the hint line and the one "With Pro" row */
        <div style={{ marginTop: 12 }}>
          <LockedFeatureCard
            title={t('ALERTS_CONNECT_TELEGRAM_TITLE')}
            description={t('ALERTS_LOCKED_FEATURE_DESC')}
            onUnlock={() => setUpgradeGate(t('ALERTS_UPGRADE_GATE_FEATURE_LABEL'))}
          />
        </div>
      ) : (
      /* ── Connect Telegram ───────────────────────────────────────────────
          One-time code, not a pasted chat ID: the user sends the code to the
          bot and the webhook writes the chat ID server-side. See
          supabase/migrations/20260807j_telegram_link_codes.sql for why the
          old paste-your-chat-ID form had to go. */
      <section className="ax-panel" id="connect-telegram" aria-label={t('ALERTS_CONNECT_TELEGRAM_TITLE')}>
        <div className="tg-card-head">
          <svg className="tg-card-mark" width="36" height="36" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M8.5 15.5l14-5.4c.7-.3 1.3.2 1.1 1l-2.4 11.3c-.2.8-.7 1-1.4.6l-3.7-2.7-1.8 1.7c-.2.2-.4.3-.7.3l.3-3.8 6.9-6.2c.3-.3-.1-.4-.5-.2l-8.5 5.4-3.7-1.1c-.8-.3-.8-.8.1-1.1z" fill="currentColor" />
          </svg>
          <div>
            <div className="tg-card-title">{t('ALERTS_TELEGRAM_CARD_TITLE')}</div>
            {settingsLoading ? (
              <SkeletonBar width={70} height={12} />
            ) : (
              <div className={`ax-status ${isConnected ? 'on' : 'off'}`}><i aria-hidden="true" />{isConnected ? t('ALERTS_STATUS_CONNECTED') : t('ALERTS_STATUS_NOT_CONNECTED')}</div>
            )}
          </div>
        </div>

        {isConnected ? (
          /* ── Connected state ──
              The chat ID itself is deliberately not shown: the user never
              supplied it and never needs it, and printing it back only
              teaches people it is a value worth copying around. */
          <div>
            <p className="ax-body">{t('ALERTS_CONNECTED_DESC2')}</p>
            <div className="ax-actions">
              <TelegramTestAlertButton />
            </div>
            <button type="button" className="tg-disconnect-link" onClick={() => setConfirmDisconnect(true)} disabled={disconnecting} aria-haspopup="dialog">
              {disconnecting ? t('ALERTS_DISCONNECTING') : t('ALERTS_DISCONNECT_TELEGRAM_BUTTON')}
            </button>
            {disconnectError && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{disconnectError}</div>}
            <TelegramQuietControls />
          </div>
        ) : (
          /* ── Not connected ── */
          <div>
            <p className="ax-body">{t('ALERTS_WIZARD_INTRO2')}</p>

            {!webhookOk && (
              <div style={{
                fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 14, padding: '8px 12px',
                background: 'var(--alerts-warn-tint)', borderRadius: 6, border: '0.5px solid var(--alerts-warn-line)',
              }}>
                <Warn /> {t('ALERTS_CONNECT_WEBHOOK_WARNING')}
              </div>
            )}

            {/* #1672: amber, not the subtitle's grey. The defect this line exists to report is that a failed status check LOOKED like a
                working one, and a grey line in a grey paragraph reproduces that at one remove. Amber is this app's "not right, not broken"
                (the webhook warning above it is red because that one IS broken). Tokens, not literals: --amber is per-context - #fbbf24 on
                the dark canvas, #8F4508 in light, #755100 in terminal light, each already measured against its own surface.

                NO BORDER, and that is the owner's choice between two shot variants, not a default. Bordered, this sits directly above the
                bordered amber Connect Telegram button at the same width: at 390 they read as two controls and the top one does nothing
                when tapped. Tint and icon carry the emphasis; the button stays the only bordered thing in the card. */}
            {botStatusUnavailable && (
              <div style={{
                fontSize: 'var(--fs-caption)', color: 'var(--amber)', marginBottom: 14, padding: '8px 12px',
                background: 'var(--amber-bg)',
              }}>
                <Warn /> {t('ALERTS_BOT_STATUS_UNAVAILABLE')}
              </div>
            )}

            {!linkCode ? (
              <>
                <button
                  className="tjx-primary block"
                  onClick={disconnectPending ? undo.undoNow : requestLinkCode}
                  disabled={linkIssuing}
                >
                  {linkIssuing ? t('ALERTS_CONNECT_PREPARING') : t('ALERTS_CONNECT_TELEGRAM_TITLE')}
                </button>
                {linkError && (
                  <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{linkError}</div>
                )}
              </>
            ) : (
              <div>
                {linkCode.deepLink && (
                  <div style={{ marginBottom: 14 }}>
                    <a
                      href={linkCode.deepLink}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                        /* TELEGRAM'S BRAND BLUE, DARKENED UNTIL WHITE READS
                           ON IT (issue 786). The brand pair #0088cc -> #229ed9
                           measures 3.89 and 3.02 against white, and
                           --fs-caption at 700 is small text, so the bar is
                           4.5. WCAG 1.4.3 exempts logotypes; it does not
                           exempt a text button that borrows a brand's palette.

                           These are the same two hues scaled to 90% and 78%
                           lightness - the least darkening that clears the bar,
                           so the button still reads as Telegram rather than as
                           a generic blue.

                           SWEPT ALONG THE WHOLE GRADIENT, not just the stops.
                           QA's recommendation of #0077b3 -> #1b86b8 clears at
                           the dark end and measures 4.08 at the light one; a
                           gradient's worst point is wherever it is lightest,
                           and checking two endpoints is not checking a
                           gradient. This pair's worst is 4.69, at 0%. */
                        fontSize: 'var(--fs-caption)', fontWeight: 700, color: '#fff',
                        background: 'linear-gradient(135deg, var(--tg-brand-a) 0%, var(--tg-brand-b) 100%)',
                        padding: '10px 18px', borderRadius: 8, textDecoration: 'none',
                      }}
                    >
                      {t('ALERTS_CONNECT_OPEN_TELEGRAM')}
                    </a>
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8, lineHeight: 1.6 }}>
                      {t('ALERTS_CONNECT_DEEP_LINK_HINT')}
                    </div>
                  </div>
                )}

                {/* Manual path - the only path when the bot username isn't
                    configured server-side, a fallback otherwise. */}
                <div style={{
                  paddingTop: linkCode.deepLink ? 14 : 0,
                  borderTop: linkCode.deepLink ? '0.5px solid var(--bdr)' : 'none',
                }}>
                  <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 12 }}>
                    {linkCode.deepLink ? t('ALERTS_CONNECT_MANUAL_FALLBACK') : t('ALERTS_CONNECT_MANUAL_ONLY')}
                  </div>

                  <div style={stepStyle}>
                    <div style={numStyle}>1</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)', marginBottom: 8 }}>
                        {t('ALERTS_STEP1_TITLE')}
                      </div>
                      {botLink ? (
                        <a
                          href={botLink}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--accent-2)',
                            textDecoration: 'underline',
                          }}
                        >
                          {t('ALERTS_OPEN_BOT_BUTTON2', { bot: botLabel })}
                        </a>
                      ) : (
                        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
                          {t('ALERTS_SEARCH_BOT_PRE')} <strong>{t('ALERTS_SEARCH_BOT_BOLD')}</strong> {t('ALERTS_SEARCH_BOT_POST')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ ...stepStyle, marginBottom: 0 }}>
                    <div style={numStyle}>2</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)', marginBottom: 8 }}>
                        {t('ALERTS_CONNECT_SEND_MESSAGE')}
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <code style={{
                          background: 'var(--bg2)', padding: '7px 12px', borderRadius: 6,
                          fontSize: 'var(--fs-caption)', fontWeight: 700,
                          fontFamily: 'var(--font-mono), monospace', color: 'var(--txt)',
                          border: '0.5px solid var(--bdr)',
                        }}>
                          /start {linkCode.code}
                        </code>
                        <button
                          className="tjx-outline fit"
                          onClick={copyStartCommand}
                          style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                        >
                          {codeCopied ? t('ALERTS_CONNECT_COPIED') : t('ALERTS_CONNECT_COPY_BUTTON')}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expiry + waiting state */}
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '0.5px solid var(--bdr)' }}>
                  {linkSecondsLeft > 0 ? (
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
                      {t('ALERTS_CONNECT_EXPIRES_IN', {
                        time: `${Math.floor(linkSecondsLeft / 60)}:${String(linkSecondsLeft % 60).padStart(2, '0')}`,
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)' }}>
                      {t('ALERTS_CONNECT_CODE_EXPIRED')}
                    </div>
                  )}

                  <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', marginTop: 6, lineHeight: 1.6 }}>
                    {codeLive ? t('ALERTS_CONNECT_WAITING') : null}
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                    <button
                      className="tjx-outline fit"
                      onClick={requestLinkCode}
                      disabled={linkIssuing}
                    >
                      {linkIssuing ? t('ALERTS_CONNECT_PREPARING') : t('ALERTS_CONNECT_NEW_CODE_BUTTON')}
                    </button>
                  </div>

                  {linkError && (
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{linkError}</div>
                  )}

                  <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 10, lineHeight: 1.6 }}>
                    {t('ALERTS_CONNECT_SECURITY_NOTE')}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {/* ── Price Alerts ─────────────────────────────────────────────────── */}
      <AuthGate
        title={t('ALERTS_AUTHGATE_TITLE')}
        desc={t('ALERTS_AUTHGATE_DESC2')}
        signUp
      >
        {entitlementsResolving ? (
          <div className="ax-panel"><SkeletonBar width={160} height={14} /></div>
        ) : !authLoading && entitlementStatus === 'unknown' ? (
          <EntitlementUnknownCard title={t('ALERTS_PRICE_ALERTS_LABEL')} onRetry={retryEntitlements} />
        ) : !authLoading && entitlementStatus !== 'entitled' ? (
          /* Price alerts are delivered over Telegram, which the alert cron
             only sends to Pro/trial users. Creation used to be open to
             everyone, so a free user's alert saved and then silently never
             fired. Lock it up front instead - same pattern as the Telegram
             card above - and the API enforces it too (PRO_REQUIRED). */
          <>
          <LockedFeatureCard
            title={t('ALERTS_PRICE_ALERTS_LABEL')}
            description={t('ALERTS_PRICE_LOCKED_DESC')}
            onUnlock={() => setUpgradeGate(t('ALERTS_PRICE_ALERTS_LABEL'))}
          />
          {/* SAVED ALERTS ARE KEPT, NOT LOST (PM, next batch B): an account that made price alerts on the trial or on Pro keeps them active when its plan
              ends; the alert job only skips an owner who is not Pro (app/api/telegram/alert checkPriceAlerts), and they fire again once it is. Said here,
              so the customer is not left thinking they were deleted or are still watching. */}
          {priceAlerts.length > 0 && (
            <p className="ax-small" data-testid="price-alerts-paused" style={{ marginTop: 12 }}>{/* row 320: clear of the "With Pro" row above */}
              {priceAlerts.length === 1 ? t('ALERTS_PRICE_SAVED_PAUSED_ONE') : t('ALERTS_PRICE_SAVED_PAUSED', { n: priceAlerts.length })}
            </p>
          )}
          {/* Row 304: the saved alerts, read-only, each with Delete (asks first). No create, no edit without Pro. */}
          {priceAlerts.length > 0 && (
            <div className="ax-rows" data-testid="price-alerts-saved-locked" style={{ marginTop: 10 }}>
              {priceAlerts.map(alert => (
                <div key={alert.id} className="ax-row ax-row-single">{/* row 320: one action, kept at the row's right end on the phone too */}
                  {alertRowMain(alert)}
                  <button type="button" className="tj-del-btn" aria-label={t('ALERTS_DELETE_ARIA')} data-testid="price-alert-locked-delete" onClick={() => { setPaError(''); setPaConfirmDelete(alert.id); }}>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" /></svg>
                  </button>
                </div>
              ))}
            </div>
          )}
          {paError && <div role="alert" style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{paError}{paError === t('ALERTS_ERR_SIGN_IN') && <SignInAgainLink />}</div>}
          <DialogShell open={paConfirmDelete !== null} title={t('ALERTS_DELETE_ARIA')} safeLabel={t('CONFIRM_KEEP_BUTTON')} actionLabel={t('CONFIRM_DELETE_BUTTON')} tone="danger"
                       onSafe={() => setPaConfirmDelete(null)} onAction={confirmLockedDelete} testId="price-alert-delete-confirm">
            {t('CONFIRM_CANNOT_UNDO')}
          </DialogShell>
          </>
        ) : (
        <section className="ax-panel">
          <h4>{t('ALERTS_PRICE_ALERTS_LABEL')}</h4>
          <div className="ax-form" id="price-alert-form">
            <div className="ax-field">
              <label htmlFor="pa-coin">{t('ALERTS_COIN_ARIA')}</label>
              <select id="pa-coin" className="ax-ctl" value={paCoin} onChange={e => setPaCoin(e.target.value)}>
                {COIN_OPTIONS.map(c => <option key={c} value={c}>{COIN_LABELS[c]}</option>)}
              </select>
            </div>
            <div className="ax-field">
              <label htmlFor="pa-dir">{t('ALERTS_DIRECTION_ARIA')}</label>
              <select id="pa-dir" className="ax-ctl" value={paDir} onChange={e => setPaDir(e.target.value as 'above' | 'below')}>
                <option value="above">{t('ALERTS_DIR_ABOVE_OPTION')}</option>
                <option value="below">{t('ALERTS_DIR_BELOW_OPTION')}</option>
              </select>
            </div>
            <div className="ax-field wide">
              <label htmlFor="pa-price">{t('ALERTS_PRICE_ARIA')}</label>
              <input id="pa-price" ref={paPriceRef} className="ax-ctl mono" type="number" placeholder={t('ALERTS_PRICE_PLACEHOLDER')} aria-describedby={paNowText ? 'pa-price-now' : undefined} aria-invalid={paMissing || undefined} style={paMissing ? { borderColor: 'var(--red)' } : undefined} value={paPrice} onChange={e => { setPaPrice(e.target.value); if (paMissing) { setPaMissing(false); setPaError(''); } }} />
              {paNowText && <div id="pa-price-now" className="ax-small">{t('ALERTS_PRICE_NOW', { coin: COIN_LABELS[paCoin] ?? paCoin.toUpperCase(), price: paNowText })}</div>}
            </div>
            <div className="ax-field wide">
              <label htmlFor="pa-note">{t('ALERTS_NOTE_ARIA')}</label>
              <GrowNote id="pa-note" maxLength={TEXT_LIMITS.alertLabel} placeholder={t('ALERTS_NOTE_PLACEHOLDER')} value={paLabel} onValue={setPaLabel} describedBy="pa-note-left" />
              <CharsLeft id="pa-note-left" length={paLabel.length} max={TEXT_LIMITS.alertLabel} />
            </div>
          </div>
          <button type="button" className="tjx-outline accent" disabled={paAdding} style={paAdding ? { opacity: 0.5 } : undefined}
            onClick={() => { if (!paPrice) { setPaMissing(true); setPaError(t('ALERTS_PA_PRICE_ABOVE_ZERO')); paPriceRef.current?.focus(); return; } void addPriceAlert(); }}>
            {paAdding ? t('ALERTS_ADDING') : t('ALERTS_ADD_ALERT_BUTTON')}
          </button>
          <div role="status">
            {paPassed && (
              <div data-testid="price-alert-passed" className="ax-small" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', marginTop: 10 }}>
                <span style={{ color: 'var(--txt2)' }}>{t(paDir === 'above' ? 'ALERTS_PA_ALREADY_ABOVE' : 'ALERTS_PA_ALREADY_BELOW')}</span>
                <button type="button" className="tjx-outline fit" data-testid="price-alert-flip" onClick={() => setPaDir(paDir === 'above' ? 'below' : 'above')}>
                  {t(paDir === 'above' ? 'ALERTS_PA_USE_BELOW' : 'ALERTS_PA_USE_ABOVE')}
                </button>
              </div>
            )}
          </div>
          {paError && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{paError}{paError === t('ALERTS_ERR_SIGN_IN') && <SignInAgainLink />}</div>}
          {paAtLimit && oldestAlert && (
            <div style={{ marginTop: 8 }}>
              <button type="button" className="tjx-outline fit" data-testid="remove-oldest-and-add" aria-describedby="pa-replace-note" disabled={paAdding} onClick={() => { void removeOldestAndAdd(); }}>
                {t('ALERTS_REPLACE_OLDEST_BUTTON')}
              </button>
              <div id="pa-replace-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 6 }}>
                {t('ALERTS_REPLACE_OLDEST_NOTE', { alert: `${oldestAlert.coin.toUpperCase()} ${oldestAlert.direction === 'above' ? t('ALERTS_DIR_ABOVE_OPTION') : t('ALERTS_DIR_BELOW_OPTION')} ${oldestAlert.target_price}` })}
              </div>
            </div>
          )}
          {/* Under the form and above the saved alerts, so it is read both when saving one and beside the ones already saved. Plain lines, the button is the one action (#2875 G2, G3). */}
          <div role="status">
            {paNotConnected && (
              <div data-testid="price-alert-unreachable" className="ax-small" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', marginTop: 10 }}>
                <span style={{ color: 'var(--txt2)' }}>{t('ALERTS_PA_NOT_CONNECTED')}</span>
                <button type="button" className="tjx-outline fit" data-testid="price-alert-connect" onClick={connectForPriceAlerts}>{t('ALERTS_CONNECT_TELEGRAM_TITLE')}</button>
              </div>
            )}
            {paTurnedOff && (
              <div data-testid="price-alert-unreachable" className="ax-small" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', marginTop: 10 }}>
                <span style={{ color: 'var(--txt2)' }}>{t('ALERTS_PA_TURNED_OFF')}</span>
                <button type="button" className="tjx-outline fit" data-testid="price-alert-turn-on" onClick={() => { void toggleMute('price_alerts'); }}>{t('ALERTS_PA_TURN_ON')}</button>
              </div>
            )}
          </div>
          {undo.inlineFor('alert')}
          {paLoading ? (
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 10 }}>{t('ALERTS_LOADING')}</div>
          ) : paLoadFailed ? null : priceAlerts.length === 0 ? (
            /* #1702: nothing is rendered here when the read failed. The error line above is true and already there; "No price alerts"
               would be a claim we cannot make. A friendlier "Couldn't load this - try again" is deliberately NOT added in this change:
               it is new copy, which needs the owner's word and a locale migration, and the lie is removed without it. */
            <div className="tjx-empty in">
              <h4>{t('ALERTS_NO_PRICE_ALERTS_TITLE')}</h4>
              <p>{t('ALERTS_NO_PRICE_ALERTS_SUB')}</p>
            </div>
          ) : (
            <div className="ax-rows">
              {priceAlerts.map(alert => paEdit?.id === alert.id ? (
                <div key={alert.id} className="ax-form" data-testid="price-alert-edit">
                  <div className="ax-field">
                    <label htmlFor="pa-edit-dir">{t('ALERTS_DIRECTION_ARIA')}</label>
                    <select id="pa-edit-dir" className="ax-ctl" value={paEdit.dir} onChange={e => setPaEdit({ ...paEdit, dir: e.target.value as 'above' | 'below' })}>
                      <option value="above">{t('ALERTS_DIR_ABOVE_OPTION')}</option>
                      <option value="below">{t('ALERTS_DIR_BELOW_OPTION')}</option>
                    </select>
                  </div>
                  <div className="ax-field">
                    <label htmlFor="pa-edit-price">{t('ALERTS_PRICE_ARIA')}</label>
                    <input id="pa-edit-price" className="ax-ctl mono" type="number" value={paEdit.price} onChange={e => setPaEdit({ ...paEdit, price: e.target.value })} autoFocus />
                  </div>
                  <div className="ax-field wide">
                    <label htmlFor="pa-edit-note">{t('ALERTS_NOTE_ARIA')}</label>
                    <GrowNote id="pa-edit-note" maxLength={TEXT_LIMITS.alertLabel} placeholder={t('ALERTS_NOTE_PLACEHOLDER')} value={paEdit.label} onValue={v => setPaEdit({ ...paEdit, label: v })} describedBy="pa-edit-note-left" />
                    <CharsLeft id="pa-edit-note-left" length={paEdit.label.length} max={TEXT_LIMITS.alertLabel} />
                  </div>
                  <div className="ax-field wide" style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="tjx-outline accent" disabled={paEdit.saving} onClick={() => { void savePriceAlertEdit(); }}>{t('TRADE_JOURNAL_HISTORY_SAVE_BUTTON')}</button>
                    <button type="button" className="tjx-outline" disabled={paEdit.saving} onClick={() => { setPaEdit(null); setPaError(''); }}>{t('TRADE_JOURNAL_HISTORY_CANCEL_BUTTON')}</button>
                  </div>
                </div>
              ) : (
                <div key={alert.id} className="ax-row">
                  {alertRowMain(alert)}
                  <button type="button" className="tjx-outline fit" data-testid="price-alert-edit-open" onClick={() => { setPaError(''); setPaEdit({ id: alert.id, price: String(alert.target_price), dir: alert.direction === 'below' ? 'below' : 'above', label: alert.label ?? '', saving: false }); }}>{t('TRADE_JOURNAL_HISTORY_EDIT_TITLE')}</button>
                  <button type="button" className="tj-del-btn" aria-label={t('ALERTS_DELETE_ARIA')} onClick={() => deletePriceAlert(alert.id)}>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" /></svg>
                  </button>
                </div>
              ))}
            </div>
          )}
          {paFired.length > 0 && (
            <div data-testid="price-alerts-fired" className="ax-rows" style={{ marginTop: 14 }}>
              <div className="ax-small" style={{ fontWeight: 600 }}>{t('ALERTS_PA_FIRED_TITLE')}</div>
              {paFired.map(a => (
                <div key={a.id} className="ax-row">
                  <div className="ax-row-main">
                    <div>
                      <span className="ax-coin">{COIN_LABELS[a.coin] ?? a.coin.toUpperCase()}</span>{' '}
                      <span className={`ax-dir ${a.direction === 'above' ? 'up' : 'dn'}`}>
                        <span aria-hidden="true">{a.direction === 'above' ? '↑' : '↓'}</span>
                        <span className="sr-only">{a.direction === 'above' ? t('ALERTS_DIR_ABOVE_SR') : t('ALERTS_DIR_BELOW_SR')}</span>
                      </span>{' '}
                      <b className="mono">${fmtAlertPrice(Number(a.target_price), dateLocale(locale))}</b>
                    </div>
                    <div className="ax-row-note">{new Date(a.triggered_at).toLocaleString(dateLocale(locale), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                  </div>
                  <button type="button" className="tjx-outline fit" onClick={() => setAlertAgain(a)}>{t('ALERTS_PA_SET_AGAIN')}</button>
                </div>
              ))}
            </div>
          )}
          <p className="ax-small">{t('ALERTS_PRICE_ALERT_FOOTER')}</p>
        </section>
        )}
      </AuthGate>


      {/* ── Alert Conditions ─────────────────────────────────────────────── */}
      {/* Locked state already shown once, above (Telegram card) - repeating
          the same "Unlock Pro" pitch here read as a hard sell, not a second
          real gate. Free/signed-out users just don't see this section at all. */}
      {entitlementStatus === 'entitled' && (
      <section className="ax-panel">
        <h4>{t('ALERTS_CONDITIONS_LABEL')}</h4>
        <p className="ax-small">{t('ALERTS_MUTE_HINT_PREFIX')}</p>
        {muteErr && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 8 }}>{muteErr}</div>}
        {/* #1167: distinct from muteErr above - this is "we don't actually know
            your real mute settings yet", not a save failure. The toggles below
            still render (safe default: nothing muted, same as before), this
            just says not to trust them yet. */}
        {muteLoadFailed && (
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)', marginBottom: 8 }}>
            {t('ALERTS_MUTE_LOAD_FAILED')}{' '}
            <button
              onClick={loadMutePrefs}
              style={{ color: 'var(--amber)', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }}
            >
              {t('ALERTS_MUTE_LOAD_RETRY')}
            </button>
          </div>
        )}

        {/* ── Alert coin selection - first, because it scopes everything below it:
            every condition further down only ever fires for the coins picked
            here, so asking "which coins?" before "which conditions?" matches
            the actual order of the decision. ── */}
        <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: '0.5px solid var(--bdr)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
            <CoinStack size={15} style={{ color: 'var(--accent-2)', flexShrink: 0 }} />
            <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)' }}>
              {/* Held back until prefs load - an unloaded `muted` reads as
                  "every coin on", which briefly rendered a false over-limit
                  warning. */}
              {!mutedLoaded ? <SkeletonBar width={110} height={10} /> : (() => {
                const onCount = COINS.filter(c => !muted.has(`coin:${c}`)).length;
                return onCount > ALERT_COIN_CAP
                  ? t('ALERTS_COINS_OVER_LIMIT', { onCount, cap: ALERT_COIN_CAP })
                  : t('ALERTS_COINS_COUNT', { onCount, cap: ALERT_COIN_CAP });
              })()}
            </div>
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 8 }}>
            {t('ALERTS_COIN_SELECTION_DESC')}
          </div>
          {coinCapMsg && (
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 8 }}>
              {coinCapMsg}
            </div>
          )}
          {/* Same reasoning as the timeframe chips: an unloaded `muted` makes
              this render every coin as selected before correcting itself. */}
          {!mutedLoaded ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {COINS.slice(0, 7).map(c => <SkeletonBar key={c} width={62} height={26} radius={7} />)}
            </div>
          ) : (
          <CoinMultiSelect
            value={COINS.filter(c => !muted.has(`coin:${c}`))}
            onChange={next => {
              const nextSet: Set<string> = new Set(next);
              // J1: the mutes as they are NOW (mutedRef), not this render's: the Undo of Clear all runs a handler made before the coins were cleared.
              const curSet: Set<string>  = new Set(COINS.filter(c => !mutedRef.current.has(`coin:${c}`)));
              for (const c of next) if (!curSet.has(c)) toggleCoin(c);
              for (const c of COINS) if (curSet.has(c) && !nextSet.has(c)) toggleCoin(c);
            }}
            previewCount={7}
          />
          )}
        </div>

        {/* ── EMA Buy/Sell Signal - real chart-parity signal, capped timeframe picker ── */}
        <div style={{ marginBottom: 10, paddingBottom: 10, borderBottom: '0.5px solid var(--bdr)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
            <span className="tg-cond-dot" style={{ background: 'var(--alerts-dot-green)' }} />
            <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)' }}>{t('ALERTS_EMA_SIGNAL_TITLE')}</div>
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 8, paddingLeft: 14 }}>
            {t('ALERTS_EMA_SIGNAL_DESC')}
          </div>
          <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 4, paddingLeft: 14 }}>
            {/* Same gate as the coin counter above: before prefs land this read
                "8 on (limit 3 - turn some off)", which is the bug being fixed. */}
            {!mutedLoaded ? <SkeletonBar width={130} height={10} /> : (() => {
              const onCount = EMA_SIGNAL_TFS.filter(tf => !muted.has(`ema_signal_${tf}`)).length;
              return onCount > ALERT_TF_CAP
                ? t('ALERTS_TF_OVER_LIMIT', { onCount, cap: ALERT_TF_CAP })
                : t('ALERTS_TF_COUNT', { onCount, cap: ALERT_TF_CAP });
            })()}
          </div>
          {tfCapMsg && (
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 8, paddingLeft: 14 }}>
              {tfCapMsg}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingLeft: 14 }}>
            {/* Placeholder chips rather than real ones while prefs load. The
                chips are the part the user actually watched flip: all 8 lit,
                then five of them switching off a few seconds later. */}
            {!mutedLoaded && EMA_SIGNAL_TFS.map(tf => (
              <SkeletonBar key={tf} width={52} height={26} radius={7} />
            ))}
            {mutedLoaded && EMA_SIGNAL_TFS.map(tf => {
              const off = muted.has(`ema_signal_${tf}`);
              return (
                <button
                  key={tf}
                  onClick={() => toggleTf(tf)}
                  aria-pressed={!off}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5,
                    padding: '4px 12px', borderRadius: 7, cursor: 'pointer',
                    fontSize: 'var(--fs-caption)', fontWeight: 700,
                    fontFamily: 'var(--font-mono), monospace',
                    background: off ? 'transparent' : 'var(--accent-bg)',
                    border: `0.5px solid ${off ? 'var(--bdr)' : 'var(--accent-bdr)'}`,
                    color: off ? 'var(--txt3)' : 'var(--accent-2)',
                    textDecoration: off ? 'line-through' : 'none',
                    transition: 'background-color .15s, border-color .15s, color .15s, opacity .15s, transform .15s',
                  }}
                >
                  {tf.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Market structure - a price-only read that runs alongside the EMA
            rule and never feeds into it. Its own dot colour (the same sky blue
            the Arena chart uses for bullish structure) so the two are visibly
            different systems here as well as on the chart. */}
        <div style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <span className="tg-cond-dot" style={{ background: 'var(--alerts-dot-sky)' }} />
            <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)' }}>
              {t('ALERTS_STRUCTURE_TITLE')}
            </div>
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 8, paddingLeft: 14 }}>
            {t('ALERTS_STRUCTURE_DESC')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingLeft: 14 }}>
            {STRUCTURE_TFS.map(tf => {
              // Opt-in: the row's presence is ON, so `off` is its absence.
              const off = !muted.has(structureOnKey(tf));
              return (
                <button
                  key={tf}
                  onClick={() => toggleStructureTf(tf)}
                  aria-pressed={!off}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5,
                    padding: '4px 12px', borderRadius: 7, cursor: 'pointer',
                    fontSize: 'var(--fs-caption)', fontWeight: 700,
                    fontFamily: 'var(--font-mono), monospace',
                    background: off ? 'transparent' : 'var(--accent-bg)',
                    border: `0.5px solid ${off ? 'var(--bdr)' : 'var(--accent-bdr)'}`,
                    color: off ? 'var(--txt3)' : 'var(--accent-2)',
                    textDecoration: off ? 'line-through' : 'none',
                    transition: 'background-color .15s, border-color .15s, color .15s, opacity .15s, transform .15s',
                  }}
                >
                  {tf.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>

        {ALERT_GROUPS.map(group => (
          <div key={group.section} style={{ marginBottom: 6 }}>
            <div style={{
              fontSize: 'var(--fs-micro)', fontWeight: 700,
              color: 'var(--txt3)', padding: '8px 0 4px', borderBottom: '0.5px solid var(--bdr)',
            }}>
              {group.section}
            </div>
            {group.items.map(c => {
              const isMuted = c.optIn ? !muted.has(c.key) : muted.has(c.key);
              return (
                <div key={c.key} className="tg-condition-row">
                  <span className="tg-cond-dot" style={{ background: isMuted ? 'var(--txt3)' : c.dot }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: isMuted ? 'var(--txt3)' : 'var(--txt)' }}>
                      {c.title}
                      {isMuted && !c.optIn && <span style={{ marginLeft: 6, fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt3)' }}>{t('ALERTS_MUTED_BADGE')}</span>}
                    </div>
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>{c.desc}</div>
                    {/* The server sends only the mutes still running when the page loaded; the line names its end time, so a lapsed one reads correctly too. */}
                    {!isMuted && typeMutes[c.key] && (
                      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', marginTop: 2 }}>
                        {t('ALERTS_TYPE_MUTED_UNTIL', { time: new Date(typeMutes[c.key]).toLocaleTimeString(dateLocale(locale), { hour: '2-digit', minute: '2-digit' }) })}
                        {' '}
                        <button type="button" data-testid={`type-unmute-${c.key}`} onClick={() => clearTypeMute(c.key)} aria-label={`${t('ALERTS_UNMUTE_VERB')} ${c.title}`}
                          style={{ background: 'none', border: 'none', padding: '4px 0', minHeight: 24, cursor: 'pointer', color: 'var(--accent)', textDecoration: 'underline', font: 'inherit' }}>
                          {t('ALERTS_UNMUTE_VERB')}
                        </button>
                      </div>
                    )}
                    {c.optIn && !isMuted && <DailySummaryHourPicker />}
                  </div>
                  <button
                    role="switch"
                    aria-checked={!isMuted}
                    aria-label={`${isMuted ? t('ALERTS_UNMUTE_VERB') : t('ALERTS_MUTE_VERB')} ${c.title}`}
                    className={`st-toggle${!isMuted ? ' on' : ''}`}
                    style={{ flexShrink: 0 }}
                    onClick={() => toggleMute(c.key)}
                  >
                    <span className="st-toggle-thumb" />
                  </button>
                </div>
              );
            })}
          </div>
        ))}
        <div className="tg-condition-row" style={{ borderBottom: 'none' }}>
          <span className="tg-cond-dot" style={{ background: 'var(--alerts-dot-indigo)' }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)' }}>
              {t('ALERTS_CONFLUENCE_ALERT_TITLE')} <span style={{ marginLeft: 4, fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt3)' }}>{t('ALERTS_ALWAYS_ON_BADGE')}</span>
            </div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>
              {t('ALERTS_CONFLUENCE_ALERT_DESC2')}
            </div>
          </div>
        </div>
        {/* ── Signal direction filter ── */}
        <div style={{ marginTop: 10, padding: '10px 0 0', borderTop: '0.5px solid var(--bdr)' }}>
          <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 4 }}>
            {t('ALERTS_SIGNAL_DIRECTION_LABEL')}
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 8 }}>
            {t('ALERTS_SIGNAL_DIRECTION_DESC')}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {([['dir:long', t('ALERTS_DIR_LONG_LABEL'), 'var(--green)'], ['dir:short', t('ALERTS_DIR_SHORT_LABEL'), 'var(--red)']] as const).map(([key, label, col]) => {
              const off = muted.has(key);
              return (
                <button
                  key={key}
                  onClick={() => toggleMute(key)}
                  role="switch"
                  aria-checked={!off}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '6px 14px', borderRadius: 8, cursor: 'pointer',
                    fontSize: 'var(--fs-caption)', fontWeight: 600,
                    background: off ? 'var(--bg2)' : withAlpha(col, '14'),
                    border: `0.5px solid ${off ? 'var(--bdr)' : withAlpha(col, '55')}`,
                    color: off ? 'var(--txt3)' : col,
                    transition: 'background-color .15s, border-color .15s, color .15s, opacity .15s, transform .15s',
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: off ? 'var(--txt3)' : col }} />
                  {label}{off ? ` ${t('ALERTS_MUTED_SUFFIX')}` : ''}
                </button>
              );
            })}
          </div>
        </div>

      </section>
      )}

      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textAlign: 'center', marginBottom: 16 }}>
        {t('ALERTS_COOLDOWN_FOOTER_NOTE')}
      </div>

      <UpgradeGateModal
        open={upgradeGate !== null}
        onClose={() => setUpgradeGate(null)}
        feature={upgradeGate ?? undefined}
      />
    </div>
  );
}
