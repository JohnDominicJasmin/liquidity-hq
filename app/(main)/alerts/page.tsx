'use client';
import { useUndoDelete } from '@/components/UndoToast';
import SignInAgainLink from '@/components/SignInAgainLink';

import { useLivePrice, priceForInput } from '@/lib/useLivePrice';
import { deadlineSignal } from '@/lib/deadlineSignal';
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
import { telegramTestErrorText } from '@/lib/aiErrorText';
import { apiErrorText, LocalizedError } from '@/lib/apiErrorText';
import { STRUCTURE_TFS, structureOnKey } from '@/lib/structurePrefs';
import PageHint from '@/components/PageHint';
import { track } from '@/lib/analytics';
import { SHOW_PERFORMANCE_STATS } from '@/lib/flags';
import { alertErrorText } from '@/lib/alertErrorText';
import { useFormDraft } from '@/lib/useFormDraft';
import { TEXT_LIMITS } from '@/lib/ownRowLimits';

interface PriceAlert { id: number; coin: string; target_price: number; direction: string; label: string; created_at: string }

const COIN_OPTIONS = COINS;
const COIN_LABELS: Record<string, string> = Object.fromEntries(COINS.map(c => [c, c.toUpperCase()]));

const ALERT_COIN_CAP = 10; // Alerts is a Pro-only feature - single cap, no free/pro split needed here

// EMA Buy/Sell Signal timeframes - same list Arena's own chart TF picker
// offers (app/arena/page.tsx), so a user's choice here always matches a
// timeframe they can actually go look at on the chart. Capped at
// ALERT_TF_CAP concurrently active, same shape as ALERT_COIN_CAP above.
const EMA_SIGNAL_TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d'] as const;
// STRUCTURE_TFS is imported, not redeclared: the cron only computes those two,
// so a local copy could drift into offering a toggle for an alert that can
// never fire. Not covered by ALERT_TF_CAP - that cap exists because eight EMA
// timeframes at once is unusable, and two is not eight.
const ALERT_TF_CAP = 3;
const DEFAULT_ON_TFS: readonly string[] = ['1h', '4h', '1d'];

// "This user has already been given defaults" markers. Stored as ordinary rows
// in the same table, under a `seeded:` prefix that entryMuteKeys() in the alert
// cron can never produce (it emits only <ruleKey>, coin:<c> and dir:<d>), so a
// marker can never be mistaken for a mute and silence a real alert.
const SEEDED_COINS    = 'seeded:coins';
const SEEDED_EMA_TFS  = 'seeded:ema_signal_tfs';

// Written after the defaults it marks. If some of those writes failed the user
// keeps a partial default set and is not re-seeded, which is the better of the
// two failures - the alternative is re-running the seed on every visit and
// re-muting choices the user has since made, which is the bug this fixes.
function markSeeded(token: string, marker: string): Promise<unknown> {
  return fetch('/api/alert-prefs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ key: marker, muted: true }),
  }).catch(() => {});
}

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
  const { t } = useLabels();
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
  const isConnected = !settingsLoading && !!settings.telegram_chat_id;

  const [testState, setTestState]   = useState<'idle' | 'sending' | 'ok' | 'err'>('idle');
  const [testErr, setTestErr]       = useState('');

  // Connect-Telegram state. The chat ID is never typed here any more - the
  // user proves the chat is theirs by sending a one-time code to the bot.
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [webhookOk, setWebhookOk]     = useState(true);
  // R4 (#1640): the bot status could not be read (503, ok: false, or no answer). Said on the page rather than left blank; it never
  // changes the Connected / Not connected pill, which comes from the user's own settings, and never hides the connect steps.
  const [botStatusUnavailable, setBotStatusUnavailable] = useState(false);
  const [linkCode, setLinkCode]       = useState<{ code: string; deepLink: string | null } | null>(null);
  const [linkSecondsLeft, setLinkSecondsLeft] = useState(0);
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
  /* 142ab, page 2 review: the live price is the placeholder and a helper line ("BTC now $68,058"); the box itself stays EMPTY. A price filled in as the value could be added unchanged and fire at once. */
  const paLive = useLivePrice(paCoin);
  useEffect(() => { if (paLive != null && !paPriceTyped) setPaPrice(priceForInput(paLive)); }, [paLive, paPriceTyped]);
  // 142am: at the limit the error offers one step: remove the oldest alert and add this one.
  const [paAtLimit, setPaAtLimit]       = useState(false);
  const [paDir, setPaDir]             = useState<'above' | 'below'>('above');
  const [paLabel, setPaLabel]         = useState('');
  // 142ay: an unsent price alert comes back after leaving the page or a reload.
  // Only a TYPED price is kept: the filled-in current price is not the visitor's work, and without the flag the next price tick wrote over the one brought back.
  useFormDraft('alerts-price', user?.id, { coin: paCoin, price: paPrice, dir: paDir, label: paLabel, typed: paPriceTyped }, !(paPriceTyped && paPrice) && !paLabel, kept => {
    setPaCoin(kept.coin); setPaDir(kept.dir); setPaLabel(kept.label);
    if (kept.typed && kept.price) { setPaPrice(kept.price); setPaPriceTyped(true); }
  });
  // 142cb: a level the price has already passed fires on the next check. Said before saving, with the other direction one tap away.
  const paTarget = parseFloat(paPrice);
  const paPassed = paPriceTyped && paLive != null && paTarget > 0 && (paDir === 'above' ? paLive >= paTarget : paLive <= paTarget);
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
          const seeded = new Set(mutedList);
          // Seeding is gated on an explicit marker rather than on "this user has
          // no coin:/ema_signal_ rows", because those two conditions are not the
          // same thing. Turning a key ON deletes its row (see /api/alert-prefs
          // POST), so a user who switched every coin on has zero coin: rows -
          // identical to a brand-new user - and the old row-count test re-muted
          // all but three of them on their next visit. Same for timeframes. The
          // marker is written once and never removed, so "already configured"
          // stays true no matter what the user later turns on or off.
          if (!seeded.has(SEEDED_COINS)) {
            const toMute = COINS.filter(c => !['btc', 'eth', 'sol'].includes(c));
            await Promise.all(toMute.map(c =>
              fetch('/api/alert-prefs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ key: `coin:${c}`, muted: true }),
              }).catch(() => {})
            ));
            await markSeeded(token, SEEDED_COINS);
            setMuted(prev => {
              const n = new Set(prev);
              toMute.forEach(c => n.add(`coin:${c}`));
              n.add(SEEDED_COINS);
              return n;
            });
          }
          // Same pattern, same marker fix, for the EMA Buy/Sell Signal
          // timeframe picker - a brand-new user starts with DEFAULT_ON_TFS
          // active and the rest pre-muted, rather than all 8 (which would blow
          // past ALERT_TF_CAP the moment they're seen).
          if (!seeded.has(SEEDED_EMA_TFS)) {
            const toMuteTf = EMA_SIGNAL_TFS.filter(tf => !DEFAULT_ON_TFS.includes(tf));
            await Promise.all(toMuteTf.map(tf =>
              fetch('/api/alert-prefs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ key: `ema_signal_${tf}`, muted: true }),
              }).catch(() => {})
            ));
            await markSeeded(token, SEEDED_EMA_TFS);
            setMuted(prev => {
              const n = new Set(prev);
              toMuteTf.forEach(tf => n.add(`ema_signal_${tf}`));
              n.add(SEEDED_EMA_TFS);
              return n;
            });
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
      refreshSettings();
      id = setTimeout(tick, attempts > LINK_POLL_MAX ? LINK_POLL_MS * 5 : LINK_POLL_MS);
    };
    id = setTimeout(tick, LINK_POLL_MS);
    return () => clearTimeout(id);
  }, [linkCode, codeLive, refreshSettings]);

  // Countdown on the outstanding code, so "expired" is visible rather than a
  // silent failure the next time the user sends it.
  useEffect(() => {
    if (!linkCode) return;
    const id = setInterval(() => setLinkSecondsLeft(s => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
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
      });
      const d = await res.json();
      if (!d.ok) { console.warn(`[mute] ${res.status} ${d.error ?? ''}`); throw new Error(res.status === 401 ? t('ALERTS_ERR_SIGN_IN') : t('ALERTS_SAVE_FAILED')); }
    } catch (e) {
      setMuted(prev => { const n = new Set(prev); willMute ? n.delete(key) : n.add(key); return n; });
      // Only the sentences written above reach the screen; a network or parser error is the plain one.
      const said = e instanceof Error ? e.message : '';
      setMuteErr(said === t('ALERTS_ERR_SIGN_IN') ? said : t('ALERTS_SAVE_FAILED'));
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
    } catch {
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
    // 142qb2: 0 or a price that is not a number says what is wrong and sends nothing; everything typed stays.
    if (!(parseFloat(paPrice) > 0)) { setPaAtLimit(false); setPaError(t('ALERTS_PA_PRICE_ABOVE_ZERO')); return; }
    setPaAdding(true);
    setPaError('');
    setPaAtLimit(false);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/price-alerts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ coin: paCoin, target_price: parseFloat(paPrice), direction: paDir, label: paLabel }),
      });
      const d = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) { setPaAtLimit(d.error === 'ALERT_LIMIT'); setPaError(alertErrorText(t, res.status, d.error, 'ALERTS_ADD_ALERT_FAILED')); setPaAdding(false); return; }
      setPaPrice(''); setPaPriceTyped(false); setPaLabel('');
      window.dispatchEvent(new CustomEvent('onboarding:done', { detail: 'priceAlert' }));
      track.alertCreated(paCoin, paDir);
      await loadPriceAlerts();
    } catch {
      // A request that never got an answer: the browser's own English message is not shown.
      setPaError(t('ALERTS_ADD_ALERT_FAILED'));
    }
    setPaAdding(false);
  };

  /* 142ca: a price alert goes out over Telegram only, and only with its switch on. Both were accepted without a word and then never sent. Said only once the
     read has answered: a failed read must not claim either. */
  const paNotConnected = settingsLoadStatus === 'ready' && !settings.telegram_chat_id;
  const paTurnedOff = mutedLoaded && !muteLoadFailed && muted.has('price_alerts');
  const connectForPriceAlerts = () => {
    document.getElementById('connect-telegram')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!linkCode && !linkIssuing) void requestLinkCode();
  };

  const oldestAlert = priceAlerts.length ? priceAlerts.reduce((a, b) => (new Date(b.created_at).getTime() < new Date(a.created_at).getTime() ? b : a)) : null;
  const removeOldestAndAdd = async () => {
    if (!oldestAlert) return;
    setPaAdding(true); setPaError(''); setPaAtLimit(false);
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/price-alerts?id=${oldestAlert.id}`, { method: 'DELETE', headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) { setPaError(t('ALERTS_REMOVE_ALERT_FAILED')); setPaAdding(false); return; }
      setPriceAlerts(prev => prev.filter(a => a.id !== oldestAlert.id));
    } catch {
      setPaError(t('ALERTS_REMOVE_ALERT_FAILED')); setPaAdding(false); return;
    }
    setPaAdding(false);
    await addPriceAlert();
  };

  /* 142cc: a saved alert is changed where it is, not deleted and typed again. Only what was changed is sent, so a new note alone does not re-arm it. */
  const [paEdit, setPaEdit] = useState<{ id: number; price: string; dir: 'above' | 'below'; label: string; saving: boolean } | null>(null);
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
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/price-alerts?id=${paEdit.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(change),
      });
      const d = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) { setPaError(alertErrorText(t, res.status, d.error, 'ALERTS_SAVE_FAILED')); setPaEdit({ ...paEdit, saving: false }); return; }
      setPriceAlerts(prev => prev.map(a => (a.id === before.id ? { ...a, ...change } : a)));
      setPaEdit(null);
    } catch {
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
      const res = await fetch('/api/price-alerts?fired=1', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const d = await res.json() as { fired?: typeof paFired };
      if (live) setPaFired(d.fired ?? []);
    })().catch(() => { /* no list */ });
    return () => { live = false; };
  }, [user?.id, priceAlerts.length]);
  const setAlertAgain = (a: { coin: string; target_price: number; direction: string; label: string }) => {
    setPaCoin(a.coin); setPaPrice(String(a.target_price)); setPaPriceTyped(true); setPaDir(a.direction === 'below' ? 'below' : 'above'); setPaLabel(a.label ?? '');
    document.getElementById('price-alert-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const deletePriceAlert = (id: number) => {
    setPaError('');
    const before = priceAlerts;
    // Off the screen now; deleted on the server when the Undo time runs out. A refused delete puts it back, with the reason.
    setPriceAlerts(prev => prev.filter(a => a.id !== id));
    undo.start(() => removePriceAlert(id, before), () => setPriceAlerts(before), 'alert');
  };
  const removePriceAlert = async (id: number, before: PriceAlert[]) => {
    try {
      const token = await getAuthToken();
      const res = await fetch(`/api/price-alerts?id=${id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const d = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) { setPriceAlerts(before); setPaError(alertErrorText(t, res.status, d.error, 'ALERTS_REMOVE_ALERT_FAILED')); return; }
    } catch {
      setPriceAlerts(before);
      setPaError(t('ALERTS_REMOVE_ALERT_FAILED'));
    }
  };

  const sendTest = async () => {
    setTestState('sending'); setTestErr('');
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/telegram/test', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const d = await res.json();
      if (d.ok) {
        setTestState('ok');
        setTimeout(() => setTestState('idle'), 3000);
        window.dispatchEvent(new CustomEvent('onboarding:done', { detail: 'telegram' }));
      } else {
        setTestState('err'); setTestErr(telegramTestErrorText(t, res.status, d.error));
      }
    } catch { setTestState('err'); setTestErr(t('ALERTS_NETWORK_ERROR')); }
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
      });
      const d = await res.json() as { code?: string; expires_in_seconds?: number; deep_link?: string | null };
      if (!res.ok || !d.code) throw new Error('link code failed');
      setLinkCode({ code: d.code, deepLink: d.deep_link ?? null });
      setLinkSecondsLeft(d.expires_in_seconds ?? LINK_CODE_TTL_SEC);
    } catch {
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

  const disconnectTelegram = async () => {
    setConfirmDisconnect(false);
    setDisconnecting(true);
    setDisconnectError('');
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/telegram/link-code', {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const d = await res.json() as { ok?: boolean };
      if (!res.ok || !d.ok) throw new Error('disconnect failed');
      await refreshSettings();
      setTestState('idle');
      setTestErr('');
    } catch {
      setDisconnectError(t('ALERTS_DISCONNECT_FAILED'));
    }
    setDisconnecting(false);
  };

  // Hits /api/alerts/preview, NOT the alert cron. This used to call
  // /api/telegram/alert directly, which stopped working the moment the cron
  // routes were made fail-closed - a browser has no cron secret, so every
  // press returned 401 and the button showed nothing but its own failure
  // state. The preview route answers for this user only, sends nothing, and
  // mutates nothing (see the note at the top of that file for why touching the
  // cron's dedup state would be worse than the dead button).
  const checkNow = async () => {
    setCheckState('checking'); setCheckResult(null); setCheckErr('');
    /* THE CHECK TRIES AGAIN BY ITSELF (bounty PM-B31): a request that timed out or hit a server error is sent once more before anything is said, so the customer is not asked to wait and retry. */
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const token = await getAuthToken();
        const res = await fetch('/api/alerts/preview', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: deadlineSignal(30_000),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          // Pro gate, not a failure. Without this the button reports the server's
          // error code as if the request had broken - and fixing the route's
          // label alone would have made that read "PRO_REQUIRED", which is worse
          // than the "Pro required" it replaced. Same locked-state handling as
          // DryPowder, HypothesisTracker and TradeJournal.
          if (res.status === 403 && d.error === 'PRO_REQUIRED') {
            setCheckState('idle');
            setUpgradeGate(t('ALERTS_UPGRADE_GATE_FEATURE_LABEL'));
            return;
          }
          if (res.status >= 500 && attempt === 0) continue;   // a server error: once more before saying so
          throw new Error(d.error ?? t('ALERTS_SERVER_ERROR', { status: res.status }));
        }
        throw new LocalizedError(apiErrorText(t, res.status, undefined, d.error));
      }
      setCheckResult(await res.json());
      setCheckState('done');
    } catch (e) {
      setCheckErr(e instanceof LocalizedError ? e.message : t('ALERTS_CHECK_REQUEST_FAILED'));
      setCheckState('err');
    }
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
      { key: 'squeeze',  dot: '#f43f5e', title: t('ALERTS_SQUEEZE_TITLE'), desc: t('ALERTS_SQUEEZE_DESC2') },
      { key: 'distribution', dot: '#f97316', title: t('ALERTS_DISTRIBUTION_TITLE'), desc: t('ALERTS_DISTRIBUTION_DESC2') },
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
      <PageHint pageKey="alerts" title={t('ALERTS_HINT_TITLE')} body={t('ALERTS_HINT_BODY')} />
      {/* Header */}
      <div className="mb-header">
        <h1 className="mb-title">{t('ALERTS_PAGE_TITLE')}</h1>
        <div className="mb-subtitle">{t('ALERTS_PAGE_SUBTITLE')}</div>
      </div>

      {SHOW_PERFORMANCE_STATS && <AlertOutcomes />}

      {/* ── Telegram: Pro gate ──
          AUTH-3 fix: this used to show the upsell banner ABOVE a fully-
          rendered Connect Telegram wizard, just dimmed to 0.4 opacity with
          pointer-events:none - a dead, unusable form sitting right under an
          upgrade pitch. Free users now get a single locked-feature card
          (same component/pattern as Arena's other Pro-gated cards) instead
          of a form they can look at but not touch. */}
      {entitlementsResolving ? (
        <div className="card" style={{ marginBottom: 10 }}><SkeletonBar width={160} height={14} /></div>
      ) : !authLoading && entitlementStatus === 'unknown' ? (
        <EntitlementUnknownCard title={t('ALERTS_CONNECT_TELEGRAM_TITLE')} onRetry={retryEntitlements} />
      ) : !authLoading && entitlementStatus !== 'entitled' ? (
        <LockedFeatureCard
          title={t('ALERTS_CONNECT_TELEGRAM_TITLE')}
          description={t('ALERTS_LOCKED_FEATURE_DESC')}
          onUnlock={() => setUpgradeGate(t('ALERTS_UPGRADE_GATE_FEATURE_LABEL'))}
        />
      ) : (
      /* ── Connect Telegram ───────────────────────────────────────────────
          One-time code, not a pasted chat ID: the user sends the code to the
          bot and the webhook writes the chat ID server-side. See
          supabase/migrations/20260807j_telegram_link_codes.sql for why the
          old paste-your-chat-ID form had to go. */
      <div className="card" id="connect-telegram" style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div className="lbl" style={{ margin: 0 }}>{t('ALERTS_CONNECT_TELEGRAM_TITLE')}</div>
          {settingsLoading ? (
            <SkeletonBar width={70} height={12} />
          ) : isConnected ? (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--fs-caption)', fontWeight: 700,
              padding: '3px 9px', borderRadius: 20, color: 'var(--green-2)',
              background: '#34d39914', border: '0.5px solid #34d39944',
            }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#34d399', boxShadow: '0 0 5px #34d399' }} />
              {t('ALERTS_STATUS_CONNECTED')}
            </span>
          ) : (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--fs-caption)', fontWeight: 700,
              padding: '3px 9px', borderRadius: 20, color: 'var(--red)',
              background: 'transparent', border: '0.5px solid var(--bdr)',
            }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#f87171' }} />
              {t('ALERTS_STATUS_NOT_CONNECTED')}
            </span>
          )}
        </div>

        {isConnected ? (
          /* ── Connected state ──
              The chat ID itself is deliberately not shown: the user never
              supplied it and never needs it, and printing it back only
              teaches people it is a value worth copying around. */
          <div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', marginBottom: 14, lineHeight: 1.6 }}>
              {t('ALERTS_CONNECTED_DESC')}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className={`tg-action-btn${testState === 'ok' ? ' tg-btn-ok' : testState === 'err' ? ' tg-btn-err' : ''}`}
                onClick={sendTest}
                disabled={testState === 'sending'}
              >
                {testState === 'sending' ? t('ALERTS_TEST_SENDING') : testState === 'ok' ? t('ALERTS_TEST_SENT_OK2') : testState === 'err' ? t('ALERTS_TEST_FAILED') : t('ALERTS_SEND_TEST_BUTTON')}
              </button>
              <TelegramTestAlertButton />
              {/* While the question is open the confirm row below IS the Disconnect control; a second Disconnect above it would read as two (page 2 review). */}
              {!confirmDisconnect && (
                <button
                  className="tg-action-btn tg-btn-secondary"
                  onClick={() => setConfirmDisconnect(true)}
                  disabled={disconnecting}
                  aria-expanded={false}
                >
                  {disconnecting ? t('ALERTS_DISCONNECTING') : t('ALERTS_DISCONNECT_BUTTON')}
                </button>
              )}
            </div>
            {testState === 'err' && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{testErr}</div>}
            {confirmDisconnect && (
              <div data-testid="telegram-disconnect-confirm" role="group" aria-label={t('ALERTS_DISCONNECT_CONFIRM')}
                   onKeyDown={e => { if (e.key === 'Escape') setConfirmDisconnect(false); }}
                   style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 }}>
                <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', flexBasis: '100%' }}>{t('ALERTS_DISCONNECT_CONFIRM')}</span>
                {/* Keep connected is the safe choice and takes focus; Escape keeps. Disconnect is the only red control here. */}
                <button type="button" className="tg-action-btn" autoFocus disabled={disconnecting} style={{ minHeight: 44 }} onClick={() => setConfirmDisconnect(false)}>{t('ALERTS_DISCONNECT_KEEP')}</button>
                <button type="button" className="tg-action-btn tg-btn-danger" disabled={disconnecting} style={{ minHeight: 44 }} onClick={() => { void disconnectTelegram(); }}>{t(disconnecting ? 'ALERTS_DISCONNECTING' : 'ALERTS_DISCONNECT_BUTTON')}</button>
              </div>
            )}
            {disconnectError && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{disconnectError}</div>}
            <TelegramQuietControls />
          </div>
        ) : (
          /* ── Not connected ── */
          <div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 16, lineHeight: 1.6 }}>
              {t('ALERTS_WIZARD_INTRO')}
            </div>

            {!webhookOk && (
              <div style={{
                fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 14, padding: '8px 12px',
                background: '#f8717114', borderRadius: 6, border: '0.5px solid #f8717144',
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
                  className="tg-action-btn"
                  onClick={requestLinkCode}
                  disabled={linkIssuing}
                  style={{ width: '100%' }}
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
                           ON IT (#786). The brand pair #0088cc -> #229ed9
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
                        background: 'linear-gradient(135deg, #007ab8 0%, #1b7ba9 100%)',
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
                          className="tg-action-btn tg-btn-secondary"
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
                      className="tg-action-btn tg-btn-secondary"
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
      </div>
      )}

      {/* ── Price Alerts ─────────────────────────────────────────────────── */}
      <AuthGate
        title={t('ALERTS_AUTHGATE_TITLE')}
        desc={t('ALERTS_AUTHGATE_DESC')}
      >
        {entitlementsResolving ? (
          <div className="card" style={{ marginBottom: 10 }}><SkeletonBar width={160} height={14} /></div>
        ) : !authLoading && entitlementStatus === 'unknown' ? (
          <EntitlementUnknownCard title={t('ALERTS_PRICE_ALERTS_LABEL')} onRetry={retryEntitlements} />
        ) : !authLoading && entitlementStatus !== 'entitled' ? (
          /* Price alerts are delivered over Telegram, which the alert cron
             only sends to Pro/trial users. Creation used to be open to
             everyone, so a free user's alert saved and then silently never
             fired. Lock it up front instead - same pattern as the Telegram
             card above - and the API enforces it too (PRO_REQUIRED). */
          <LockedFeatureCard
            title={t('ALERTS_PRICE_ALERTS_LABEL')}
            description={t('ALERTS_PRICE_LOCKED_DESC')}
            onUnlock={() => setUpgradeGate(t('ALERTS_PRICE_ALERTS_LABEL'))}
          />
        ) : (
        <div className="card" style={{ marginBottom: 10 }}>
          <div className="lbl" style={{ marginBottom: 12 }}>{t('ALERTS_PRICE_ALERTS_LABEL')}</div>
          <div className="pa-form" id="price-alert-form">
            <select className="pa-select" aria-label={t('ALERTS_COIN_ARIA')} value={paCoin} onChange={e => { setPaCoin(e.target.value); setPaPriceTyped(false); }}>
              {COIN_OPTIONS.map(c => <option key={c} value={c}>{COIN_LABELS[c]}</option>)}
            </select>
            <select className="pa-select" aria-label={t('ALERTS_DIRECTION_ARIA')} value={paDir} onChange={e => setPaDir(e.target.value as 'above' | 'below')}>
              <option value="above">{t('ALERTS_DIR_ABOVE_OPTION')}</option>
              <option value="below">{t('ALERTS_DIR_BELOW_OPTION')}</option>
            </select>
            <input
              className="pa-input" aria-label={t('ALERTS_PRICE_ARIA')} type="number" placeholder={paNowText ?? t('ALERTS_PRICE_PLACEHOLDER')} aria-describedby={paNowText ? 'pa-price-now' : undefined}
              value={paPrice} onChange={e => setPaPrice(e.target.value)}
            />
            <input
              className="pa-input pa-input-label" aria-label={t('ALERTS_NOTE_ARIA')} type="text" maxLength={TEXT_LIMITS.alertLabel} placeholder={t('ALERTS_NOTE_PLACEHOLDER')}
              value={paLabel} onChange={e => setPaLabel(e.target.value)}
            />
            <button className="tg-action-btn" onClick={addPriceAlert} disabled={paAdding || !paPrice}>
              {paAdding ? t('ALERTS_ADDING') : t('ALERTS_ADD_ALERT_BUTTON')}
            </button>
          </div>
          <div role="status">
            {paPassed && (
              <div data-testid="price-alert-passed" style={{ marginTop: 10, padding: '8px 12px', background: 'var(--amber-bg)', display: 'grid', gap: 8, justifyItems: 'start' }}>
                <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)' }}><Warn /> {t(paDir === 'above' ? 'ALERTS_PA_ALREADY_ABOVE' : 'ALERTS_PA_ALREADY_BELOW')}</span>
                <button type="button" className="tg-action-btn tg-btn-secondary" data-testid="price-alert-flip" onClick={() => setPaDir(paDir === 'above' ? 'below' : 'above')}>
                  {t(paDir === 'above' ? 'ALERTS_PA_USE_BELOW' : 'ALERTS_PA_USE_ABOVE')}
                </button>
              </div>
            )}
          </div>
          {paError && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 8 }}>{paError}{paError === t('ALERTS_ERR_SIGN_IN') && <SignInAgainLink />}</div>}
          {undo.inlineFor('alert')}
          {paAtLimit && oldestAlert && (
            <div style={{ marginTop: 8 }}>
              <button type="button" className="tg-action-btn tg-btn-secondary" data-testid="remove-oldest-and-add" aria-describedby="pa-replace-note" disabled={paAdding} onClick={() => { void removeOldestAndAdd(); }}>
                {t('ALERTS_REPLACE_OLDEST_BUTTON')}
              </button>
              <div id="pa-replace-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 6 }}>
                {t('ALERTS_REPLACE_OLDEST_NOTE', { alert: `${oldestAlert.coin.toUpperCase()} ${oldestAlert.direction === 'above' ? t('ALERTS_DIR_ABOVE_OPTION') : t('ALERTS_DIR_BELOW_OPTION')} ${oldestAlert.target_price}` })}
              </div>
            </div>
          )}
          {/* Under the form and above the saved alerts, so it is read both when saving one and beside the ones already saved. */}
          <div role="status">
            {(paNotConnected || paTurnedOff) && (
              <div data-testid="price-alert-unreachable" style={{ marginTop: 10, padding: '8px 12px', background: 'var(--amber-bg)', display: 'grid', gap: 8, justifyItems: 'start' }}>
                {paNotConnected && (
                  <>
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)' }}><Warn /> {t('ALERTS_PA_NOT_CONNECTED')}</span>
                    <button type="button" className="tg-action-btn" data-testid="price-alert-connect" onClick={connectForPriceAlerts}>{t('ALERTS_CONNECT_TELEGRAM_TITLE')}</button>
                  </>
                )}
                {paTurnedOff && (
                  <>
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)' }}><Warn /> {t('ALERTS_PA_TURNED_OFF')}</span>
                    <button type="button" className="tg-action-btn" data-testid="price-alert-turn-on" onClick={() => { void toggleMute('price_alerts'); }}>{t('ALERTS_PA_TURN_ON')}</button>
                  </>
                )}
              </div>
            )}
          </div>
          {paLoading ? (
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 10 }}>{t('ALERTS_LOADING')}</div>
          ) : paLoadFailed ? null : priceAlerts.length === 0 ? (
            /* #1702: nothing is rendered here when the read failed. The error line above is true and already there; "No price alerts"
               would be a claim we cannot make. A friendlier "Couldn't load this - try again" is deliberately NOT added in this change:
               it is new copy, which needs the owner's word and a locale migration, and the lie is removed without it. */
            <div className="empty-state" style={{ marginTop: 8 }}>
              <div className="empty-state-title">{t('ALERTS_NO_PRICE_ALERTS_TITLE')}</div>
              <div className="empty-state-sub">{t('ALERTS_NO_PRICE_ALERTS_SUB')}</div>
            </div>
          ) : (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {priceAlerts.map(alert => paEdit?.id === alert.id ? (
                <div key={alert.id} className="pa-row" data-testid="price-alert-edit" style={{ flexWrap: 'wrap' }}>
                  <span className="pa-coin">{COIN_LABELS[alert.coin] ?? alert.coin.toUpperCase()}</span>
                  <select className="pa-select" aria-label={t('ALERTS_DIRECTION_ARIA')} value={paEdit.dir} onChange={e => setPaEdit({ ...paEdit, dir: e.target.value as 'above' | 'below' })}>
                    <option value="above">{t('ALERTS_DIR_ABOVE_OPTION')}</option>
                    <option value="below">{t('ALERTS_DIR_BELOW_OPTION')}</option>
                  </select>
                  <input className="pa-input" type="number" aria-label={t('ALERTS_PRICE_ARIA')} value={paEdit.price} onChange={e => setPaEdit({ ...paEdit, price: e.target.value })} autoFocus />
                  <input className="pa-input pa-input-label" type="text" maxLength={TEXT_LIMITS.alertLabel} aria-label={t('ALERTS_NOTE_ARIA')} placeholder={t('ALERTS_NOTE_PLACEHOLDER')} value={paEdit.label} onChange={e => setPaEdit({ ...paEdit, label: e.target.value })} />
                  <button type="button" className="tg-action-btn" disabled={paEdit.saving} onClick={() => { void savePriceAlertEdit(); }}>{t('TRADE_JOURNAL_HISTORY_SAVE_BUTTON')}</button>
                  <button type="button" className="tg-action-btn tg-btn-secondary" disabled={paEdit.saving} onClick={() => { setPaEdit(null); setPaError(''); }}>{t('TRADE_JOURNAL_HISTORY_CANCEL_BUTTON')}</button>
                </div>
              ) : (
                <div key={alert.id} className="pa-row">
                  <span className="pa-coin">{COIN_LABELS[alert.coin] ?? alert.coin.toUpperCase()}</span>
                  <span className="pa-dir">
                    <span aria-hidden="true">{alert.direction === 'above' ? '↑' : '↓'}</span>
                    <span className="sr-only">{alert.direction === 'above' ? t('ALERTS_DIR_ABOVE_SR') : t('ALERTS_DIR_BELOW_SR')}</span>
                  </span>
                  <span className="pa-price">${parseFloat(String(alert.target_price)).toLocaleString()}</span>
                  {alert.label && <span className="pa-note">{alert.label}</span>}
                  <button type="button" className="pa-del" data-testid="price-alert-edit-open" onClick={() => { setPaError(''); setPaEdit({ id: alert.id, price: String(alert.target_price), dir: alert.direction === 'below' ? 'below' : 'above', label: alert.label ?? '', saving: false }); }}>{t('TRADE_JOURNAL_HISTORY_EDIT_TITLE')}</button>
                  <button className="pa-del" style={{ marginLeft: 0 }} aria-label={t('ALERTS_DELETE_ARIA')} onClick={() => deletePriceAlert(alert.id)}>✕</button>
                </div>
              ))}
            </div>
          )}
          {paFired.length > 0 && (
            <div data-testid="price-alerts-fired" style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt2)' }}>{t('ALERTS_PA_FIRED_TITLE')}</div>
              {paFired.map(a => (
                <div key={a.id} className="pa-row">
                  <span className="pa-coin">{COIN_LABELS[a.coin] ?? a.coin.toUpperCase()}</span>
                  <span className="pa-dir">
                    <span aria-hidden="true">{a.direction === 'above' ? '↑' : '↓'}</span>
                    <span className="sr-only">{a.direction === 'above' ? t('ALERTS_DIR_ABOVE_SR') : t('ALERTS_DIR_BELOW_SR')}</span>
                  </span>
                  <span className="pa-price">${parseFloat(String(a.target_price)).toLocaleString()}</span>
                  <span className="pa-note">{new Date(a.triggered_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                  <button type="button" className="pa-del" onClick={() => setAlertAgain(a)}>{t('ALERTS_PA_SET_AGAIN')}</button>
                </div>
              ))}
            </div>
          )}
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 10, lineHeight: 1.5 }}>
            {t('ALERTS_PRICE_ALERT_FOOTER')}
          </div>
        </div>
        )}
      </AuthGate>


      {/* ── Manual Check ─────────────────────────────────────────────────── */}
      {isConnected && (
        <div className="card" style={{ marginBottom: 10 }}>
          <div className="lbl" style={{ marginBottom: 4 }}>{t('ALERTS_MANUAL_CHECK_LABEL')}</div>
          {/* States the scope. Without it "No conditions active right now"
              reads as a claim about every alert type, when this only covers
              the two rules with per-coin/timeframe settings on this page. */}
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 10, lineHeight: 1.6 }}>
            {t('ALERTS_MANUAL_CHECK_DESC')}
          </div>
          <button
            className={`tg-action-btn tg-btn-secondary${checkState === 'err' ? ' tg-btn-err' : ''}`}
            onClick={checkNow}
            disabled={checkState === 'checking'}
          >
            {checkState === 'checking' ? t('ALERTS_CHECKING') : checkState === 'err' ? t('ALERTS_CHECK_FAILED_RETRY') : t('ALERTS_CHECK_NOW_BUTTON')}
          </button>
          {checkState === 'done' && checkResult && (
            <div style={{ marginTop: 10, fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.7 }}>
              {checkResult.fired?.length === 0
                ? `${t('ALERTS_NO_CONDITIONS_ACTIVE2')}${checkResult.note ? ` (${checkResult.note})` : ''}`
                : t('ALERTS_FIRED_LIST', { list: checkResult.fired.join(', ') })}
            </div>
          )}
          {checkState === 'err' && (
            <div style={{ marginTop: 8, fontSize: 'var(--fs-caption)', color: 'var(--red)' }}>
              {checkErr || t('ALERTS_CHECK_TIMEOUT_FALLBACK2')}
            </div>
          )}
        </div>
      )}

      {/* ── Alert Conditions ─────────────────────────────────────────────── */}
      {/* Locked state already shown once, above (Telegram card) - repeating
          the same "Unlock Pro" pitch here read as a hard sell, not a second
          real gate. Free/signed-out users just don't see this section at all. */}
      {entitlementStatus === 'entitled' && (
      <div className="card" style={{ marginBottom: 10 }}>
        <div className="lbl" style={{ marginBottom: 4 }}>{t('ALERTS_CONDITIONS_LABEL')}</div>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 10 }}>
          {t('ALERTS_MUTE_HINT_PREFIX')}
        </div>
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
              const curSet: Set<string>  = new Set(COINS.filter(c => !muted.has(`coin:${c}`)));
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
            <span className="tg-cond-dot" style={{ background: '#4ade80' }} />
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
            <span className="tg-cond-dot" style={{ background: '#38bdf8' }} />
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
                <div key={c.key} className="tg-condition-row" style={{ opacity: isMuted ? 0.45 : 1, transition: 'opacity .15s' }}>
                  <span className="tg-cond-dot" style={{ background: isMuted ? 'var(--txt3)' : c.dot }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)' }}>
                      {c.title}
                      {isMuted && !c.optIn && <span style={{ marginLeft: 6, fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt3)' }}>{t('ALERTS_MUTED_BADGE')}</span>}
                    </div>
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>{c.desc}</div>
                    {/* The server sends only the mutes still running when the page loaded; the line names its end time, so a lapsed one reads correctly too. */}
                    {!isMuted && typeMutes[c.key] && (
                      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', marginTop: 2 }}>
                        {t('ALERTS_TYPE_MUTED_UNTIL', { time: new Date(typeMutes[c.key]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}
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
          <span className="tg-cond-dot" style={{ background: '#818cf8' }} />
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

      </div>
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
