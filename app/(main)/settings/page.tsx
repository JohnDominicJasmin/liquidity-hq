'use client';
import { signInReturnHref } from '@/lib/signInWall';
import { isTimeout } from '@/lib/writeCheck';
import { useState, useEffect, useRef } from 'react';
import SettingsTimeZone from '@/components/SettingsTimeZone';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { isGatedTf, FREE_FALLBACK_TF } from '@/lib/limits';
import { useSettings, DEFAULT_SETTINGS } from '@/lib/settings';
import { THRESHOLD_RANGES, clampThreshold, type ThresholdField } from '@/lib/alertThresholdRanges';
import CoinMultiSelect from '@/components/CoinMultiSelect';
import ThemeChips from '@/components/ThemeChips';
import { track } from '@/lib/analytics';
import { COINS } from '@/lib/marketStore';
import LoadingState from '@/components/LoadingState';
import PageHint from '@/components/PageHint';
import { SkeletonBar } from '@/components/Skeleton';
import LanguageSelect from '@/components/LanguageSelect';
import { useLabels } from '@/lib/labels';
import { formatPlanDate } from '@/lib/planDate';
import { playPing, unlockAudio, previewSound, SOUND_IDS, type SoundId } from '@/lib/arenaSound';
import { normaliseSoundPrefs, type ArenaSoundPrefs } from '@/lib/arenaSoundPrefs';
import type { LabelKey } from '@/lib/labelKeys';
import InstallAppRow from '@/components/InstallAppRow';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import CaptchaStuckHint from '@/components/CaptchaStuckHint';
import { subscriptionPanelView, type SubPanelView } from '@/lib/subscriptionPanel';
import { WHOP_MANAGE_URL } from '@/lib/checkout';
import DownloadMyData from '@/components/DownloadMyData';
import ChangeEmail from '@/components/ChangeEmail';
import { notificationBlockedKey } from '@/lib/notificationHelp';
import SubscriptionCancel from '@/components/SubscriptionCancel';
import DeleteAccount from '@/components/DeleteAccount';
import EmailPreferences from '@/components/EmailPreferences';
import PasswordField from '@/components/PasswordField';
import { passwordMeetsPolicy } from '@/lib/passwordPolicy';
import { Lock } from '@/components/icons';
import { readConsent, writeConsent, onConsentChange, type ConsentState } from '@/lib/consent';
import { isYearlyPlan } from '@/lib/pricing';



const TFS    = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d'] as const;
const RISK_PRESETS = ['0.25', '0.5', '1', '1.5', '2'];

/* ── Analytics consent toggle ──
   Rendered in BOTH the signed-out and signed-in branches of this page on
   purpose. The consent banner is shown to signed-out visitors too, and
   consent has to be as easy to withdraw as it was to give - a control only
   reachable behind a login would not meet that. Backed by localStorage
   (lib/consent.ts), so like the theme control beside it, it needs no account.

   No local setState on click: writeConsent publishes a change event that
   onConsentChange feeds back into state here, so the stored value stays the
   single source of truth and this toggle cannot drift from PostHogProvider. */
function AnalyticsConsentToggle() {
  const { t, locale } = useLabels();
  const [state, setState] = useState<ConsentState>('unknown');

  useEffect(() => {
    setState(readConsent());
    return onConsentChange(setState);
  }, []);

  const on = state === 'granted';

  return (
    <div className="st-field">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div className="st-field-label" style={{ marginBottom: 2 }}>{t('SETTINGS_ANALYTICS_TITLE')}</div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
            {on ? t('SETTINGS_ANALYTICS_ON') : t('SETTINGS_ANALYTICS_OFF')}
          </div>
        </div>
        <button
          className={`st-toggle${on ? ' on' : ''}`}
          /* Only the settings toggle carries this. `.st-toggle` is also on
             /alerts (page.tsx:1054), which is a different control that happens
             to share the styling - so the class is not the thing the spec
             means, and that ambiguity is what a testid removes. */
          data-testid="settings-toggle"
          role="switch"
          aria-checked={on}
          aria-label={t('SETTINGS_ANALYTICS_TITLE')}
          onClick={() => writeConsent(on ? 'denied' : 'granted')}
        >
          <span className="st-toggle-thumb" />
        </button>
      </div>
      <div className="st-desc" style={{ marginTop: 8 }}>{t('SETTINGS_ANALYTICS_DESC')}</div>
    </div>
  );
}

/* ARENA SOUND ALERTS (owner, 2026-11-14): the on/off switch for the pings. Saved with the account settings. Turning it on unlocks audio inside the click, like the Arena's first-visit question does. */
function ArenaSoundToggle() {
  const { t } = useLabels();
  const { settings, update } = useSettings();
  const on = settings.arena_sound === true;
  return (
    <div className="st-field">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div className="st-field-label" style={{ marginBottom: 2 }}>{t('SETTINGS_ARENA_SOUND_TITLE')}</div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{on ? t('SETTINGS_ARENA_SOUND_ON') : t('SETTINGS_ARENA_SOUND_OFF')}</div>
        </div>
        <button
          className={`st-toggle${on ? ' on' : ''}`}
          data-testid="arena-sound-toggle"
          role="switch"
          aria-checked={on}
          aria-label={t('SETTINGS_ARENA_SOUND_TITLE')}
          onClick={() => { if (!on) { const p = normaliseSoundPrefs(settings.arena_sound_prefs); unlockAudio(); window.setTimeout(() => { playPing('move', { sound: p.sound, volume: p.volume }); }, 60); } update({ arena_sound: !on }); }}
        >
          <span className="st-toggle-thumb" />
        </button>
      </div>
      <div className="st-desc" style={{ marginTop: 8 }}>{t('SETTINGS_ARENA_SOUND_DESC')}</div>
      {on && <ArenaSoundPicker />}
    </div>
  );
}

const SOUND_LABEL_KEYS: Record<SoundId, LabelKey> = {
  chime: 'SETTINGS_SOUND_CHIME', bell: 'SETTINGS_SOUND_BELL', pop: 'SETTINGS_SOUND_POP', marimba: 'SETTINGS_SOUND_MARIMBA',
  beep: 'SETTINGS_SOUND_BEEP', soft: 'SETTINGS_SOUND_SOFT', digital: 'SETTINGS_SOUND_DIGITAL', drop: 'SETTINGS_SOUND_DROP',
};

/* THE SOUND PICKER (owner, PM-approved spec 2026-11-18): one of 8 sounds (a tap previews it), a volume slider, and a switch per trigger.
   Shown only while sounds are on. Saved as one object (settings.arena_sound_prefs); untouched, it stays null and the defaults play. */
function ArenaSoundPicker() {
  const { t } = useLabels();
  const { settings, update } = useSettings();
  const prefs = normaliseSoundPrefs(settings.arena_sound_prefs);
  const save = (next: ArenaSoundPrefs) => update({ arena_sound_prefs: next as unknown as Record<string, unknown> });
  const triggers: Array<{ k: keyof ArenaSoundPrefs['on']; label: string }> = [
    { k: 'signal', label: t('SETTINGS_ARENA_SOUND_TRIGGER_SIGNAL') },
    { k: 'move', label: t('SETTINGS_ARENA_SOUND_TRIGGER_MOVE') },
    { k: 'volume', label: t('SETTINGS_ARENA_SOUND_TRIGGER_VOLUME') },
  ];
  return (
    <div data-testid="arena-sound-picker" style={{ marginTop: 12 }}>
      <div className="st-field-label">{t('SETTINGS_ARENA_SOUND_PICK')}</div>
      <div className="st-chip-row">
        {SOUND_IDS.map(id => (
          <button
            key={id}
            type="button"
            className={`st-chip${prefs.sound === id ? ' on' : ''}`}
            aria-pressed={prefs.sound === id}
            data-testid={`arena-sound-${id}`}
            onClick={() => { previewSound(id, prefs.volume); if (prefs.sound !== id) save({ ...prefs, sound: id }); }}
          >{t(SOUND_LABEL_KEYS[id])}</button>
        ))}
      </div>
      <label className="st-field-label" htmlFor="arena-sound-volume" style={{ marginTop: 12, display: 'block' }}>{t('SETTINGS_ARENA_SOUND_VOLUME')}</label>
      <input
        id="arena-sound-volume"
        data-testid="arena-sound-volume"
        type="range" min={0} max={100} step={5}
        value={Math.round(prefs.volume * 100)}
        onChange={e => save({ ...prefs, volume: Number(e.target.value) / 100 })}
        onPointerUp={() => previewSound(prefs.sound, prefs.volume)}
        onKeyUp={e => { if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') previewSound(prefs.sound, prefs.volume); }}
        style={{ width: '100%', maxWidth: 280 }}
      />
      <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
        {triggers.map(({ k, label }) => (
          <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>{label}</span>
            <button
              type="button"
              className={`st-toggle${prefs.on[k] ? ' on' : ''}`}
              role="switch"
              aria-checked={prefs.on[k]}
              aria-label={label}
              data-testid={`arena-sound-on-${k}`}
              onClick={() => save({ ...prefs, on: { ...prefs.on, [k]: !prefs.on[k] } })}
            ><span className="st-toggle-thumb" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Section card wrapper ── */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="st-section">
      <h2 className="st-section-title">{title}</h2>
      {children}
    </div>
  );
}


/** How long the failed-test state stays: the reason is a sentence, so it stays longer than the plain result. */
function testWhyMs(res: Response | null): number { return res?.ok ? 3000 : 8000; }

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

/* The range picked at setup, in the words the setup used (components/OnboardingFlow.tsx). */
const ACCOUNT_RANGE_LABELS: Record<string, LabelKey> = {
  '1k5k': 'ONBOARDING_FLOW_ACCT_1K_5K', '5k25k': 'ONBOARDING_FLOW_ACCT_5K_25K', '25k100k': 'ONBOARDING_FLOW_ACCT_25K_100K', '100kplus': 'ONBOARDING_FLOW_ACCT_100K_PLUS',
};

export default function SettingsPage() {
  const { t, locale } = useLabels();
  const { user, loading: authLoading, signOut, signOutAllDevices, entitlementStatus: authEntitlement, entitlementsLoading } = useAuth();
  const [confirmAll, setConfirmAll] = useState(false);
  /* the plan is not known yet (#1651): the default-timeframe chips are not drawn locked, and a Pro-only saved value is not shown selected, until it is */
  const planResolving = authLoading || (!!user && entitlementsLoading);
  /* the status as this page reads it: 'loading' while the plan resolves, so the saved-timeframe expression below (pinned by arenaSoundPrefs F2) shows no chip selected until the plan is known */
  const entitlementStatus: typeof authEntitlement | 'loading' = planResolving ? 'loading' : authEntitlement;
  const { settings, update, chosen } = useSettings();
  /* Row 303: what is typed in a threshold field, while it is focused (thresholdInput below). */
  const [thresholdDrafts, setThresholdDrafts] = useState<Partial<Record<ThresholdField, string>>>({});
  // Held WITH the account it was read for (QA, #1499): when the signed-in user changes, the
  // previous account's answer used to stay on screen until the new read landed. Anyone
  // else's answer now reads as 'loading'.
  const [tgRead, setTgRead] = useState<{ uid: string; status: 'configured' | 'paused' | 'not_configured' | 'error' } | null>(null);
  const tgStatus = tgRead && tgRead.uid === user?.id ? tgRead.status : 'loading';
  // Bumped by the "Couldn't check" retry, to re-run the status read below (QA, #1499).
  const [tgAttempt, setTgAttempt] = useState(0);
  const tgRetried  = useRef(false);
  const tgAutoRetried = useRef(false);
  const tgRetryRef = useRef<HTMLButtonElement>(null);
  const tgLinkRef  = useRef<HTMLAnchorElement>(null);
  // #1309 item 21: the push toggle used to flip to "on" whatever the server said.
  const [pushError,    setPushError]    = useState(false);
  // 142u: what used to be a browser alert() box, as a line under the toggle.
  const [pushNote,     setPushNote]     = useState<LabelKey | null>(null);
  // #1309 item 27: what the risk % field is showing while it is being edited, as TEXT.
  // null = follow the saved number. A number-only value can't hold "0" on the way to
  // "0.5": `settings.risk_pct || ''` blanked the field the moment a 0 was typed.
  const [riskDraft,    setRiskDraft]    = useState<string | null>(null);
  const [pushEnabled,  setPushEnabled]  = useState(false);
  const [pushWorking,  setPushWorking]  = useState(false);
  const [testResult,   setTestResult]   = useState<'idle' | 'sent' | 'error'>('idle');
  /* WHY the test notification did not go (bounty PM-B28): the reason the server gave, in words, so "Test failed" never stands alone. */
  const [testWhy,      setTestWhy]      = useState<'rate' | 'nosub' | 'down' | 'undelivered' | 'other' | null>(null);
  // #1149: signOut()'s network call can be slow, not just fail - without
  // this the button gave no indication anything was happening, same shape
  // as pwLoading below.
  const [signingOut,   setSigningOut]   = useState(false);
  const [signOutAllError, setSignOutAllError] = useState('');   // J2: the global sign-out failed; this device is still signed in

  // ── Subscription / cancel-a-plan (#1396) ──
  // `provider` and `cancelAtPeriodEnd` are #1630 Step 1: which processor the row is on, and whether it is set to stop renewing.
  type SubState = { role: string; lsStatus: string | null; currentPeriodEnd: string | null; hasSubscription: boolean; canCancel: boolean; provider?: string | null; cancelAtPeriodEnd?: boolean; canResume?: boolean; testMode?: boolean; plan?: string | null; renewsAt?: string | null; trialAddedSeconds?: number | null };
  const [sub, setSub] = useState<SubState | null>(null);
  /* Back from the yearly checkout after a payment (`checkout=yearly`, or `status=succeeded` with a payment id): the subscription is read again every 6 s for two
     minutes, then every 30 s for ten more, until the plan reads yearly, so the panel changes without a reload. */
  const [subNonce, setSubNonce] = useState(0);
  const [yearlyReturn, setYearlyReturn] = useState(false);
  const [linkExpired, setLinkExpired] = useState(false);   // J5: back from an expired email-change link (auth callback, ?link=expired)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setLinkExpired(q.get('link') === 'expired');
    const status = q.get('status');
    setYearlyReturn((q.get('checkout') === 'yearly' && !status) || (status === 'succeeded' && /^pay_[A-Za-z0-9]+$/.test(q.get('payment') ?? '')));
  }, []);
  useEffect(() => {
    if (!yearlyReturn || !sub || isYearlyPlan(sub.plan) || subNonce >= 40) return;
    const id = window.setTimeout(() => setSubNonce((n) => n + 1), subNonce < 20 ? 6_000 : 30_000);
    return () => window.clearTimeout(id);
  }, [yearlyReturn, sub, subNonce]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    /* A failed read (no token yet, a 401 or 503, a network blip) is retried quietly, 3 s / 10 s / 30 s then every minute, and draws NOTHING:
       the panel exists only for a paying user, so "Couldn't load your subscription" printed to every signed-in user, free ones included. */
    const load = async () => {
      try {
        const token = await getAuthToken();
        const r = await fetch('/api/subscription', { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: deadlineSignal(15_000) });
        if (!alive) return;
        if (!r.ok) throw new Error('subscription read failed');
        setSub(await r.json());
      } catch {
        if (!alive) return;
        timer = setTimeout(() => { void load(); }, [3_000, 10_000, 30_000][attempt] ?? 60_000);
        attempt += 1;
      }
    };
    void load();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [user, subNonce]);

  // Pure state -> view (lib/subscriptionPanel).
  const subView: SubPanelView | null = sub === null ? null : subscriptionPanelView(sub);

  // ── Password (set or change) - the client User object has no reliable
  // "has a password" flag (a magic-link-only account and a password account
  // both show identity provider 'email'), so this always renders as a
  // generic "set/update" action rather than trying to branch copy on
  // account type. updateUser() works identically either way. ──
  const [pwNew, setPwNew]           = useState('');
  const [pwCurrent, setPwCurrent]   = useState('');
  const [pwNeedsSignIn, setPwNeedsSignIn] = useState(false);
  const [pwCaptcha, setPwCaptcha]     = useState('');
  const [pwCaptchaErr, setPwCaptchaErr] = useState(false);
  const [pwCaptchaTry, setPwCaptchaTry] = useState(0);
  const pwTurnstileRef = useRef<TurnstileInstance>(null);
  const [pwConfirm, setPwConfirm]   = useState('');
  const [pwLoading, setPwLoading]   = useState(false);
  const [pwError, setPwError]       = useState('');
  const [pwSaved, setPwSaved]       = useState(false);

  // Fetch THIS user's Telegram status once auth has resolved (#1309 item 16). The
  // route answers per user only when it gets a bearer token; without one it returns
  // the server's own env-var configuration, so every user saw the same answer. And a
  // failed check is its own state, not "Not configured": that told a user with Telegram
  // set up that it wasn't, on a network blip.
  useEffect(() => {
    if (authLoading || !user) return;
    const uid = user.id;
    let cancelled = false;
    let autoRetryTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) throw new Error('no session token');
        const res = await fetch('/api/telegram/status', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) });   // row 310: ends in the error line, not a long wait
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json() as { configured?: unknown; paused?: unknown };
        if (typeof d.configured !== 'boolean') throw new Error('malformed status response');
        if (!cancelled) setTgRead({ uid, status: d.configured ? (d.paused === true ? 'paused' : 'configured') : 'not_configured' });
      } catch (e) {
        console.error('[settings] telegram status check failed:', e);
        if (cancelled) return;
        /* ONE QUIET RETRY before "Couldn't check" shows: a single failed read (a token not ready yet, a network blip) is the common case. The row
           keeps its loading bar meanwhile; a second failure shows the line and its button as before. */
        if (!tgAutoRetried.current) {
          tgAutoRetried.current = true;
          autoRetryTimer = setTimeout(() => setTgAttempt(n => n + 1), 3_000);
          return;
        }
        setTgRead({ uid, status: 'error' });
      }
    })();
    return () => { cancelled = true; if (autoRetryTimer) clearTimeout(autoRetryTimer); };
  }, [authLoading, user?.id, tgAttempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Couldn't check" was a dead end short of reloading the page (QA, #1499).
  function retryTgStatus() {
    tgRetried.current = true;
    setTgRead(null);
    setTgAttempt(n => n + 1);
  }

  // Pressing retry swaps the button for the loading bar, which drops focus to <body>. If
  // it is still there when the answer lands, put it on what took the button's place.
  useEffect(() => {
    if (!tgRetried.current || tgStatus === 'loading') return;
    tgRetried.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    (tgStatus === 'error' ? tgRetryRef.current : tgLinkRef.current)?.focus();
  }, [tgStatus]);

  // Detect current push subscription state
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.ready.then(reg => {
      reg.pushManager.getSubscription().then(sub => setPushEnabled(!!sub));
    }).catch(() => {});
  }, []);

  /* A SUBSCRIPTION THIS BROWSER ALREADY HOLDS BELONGS TO WHOEVER IS SIGNED IN HERE (alerts hunt, PM 2026-12-11). Once per account on this page, when the plan allows push and the permission is granted, the browser's subscription is sent again: the
     server moves a row to the caller only when the keys match, which is this same browser, so "Push active" is true for this account and alerts reach it. */
  const pushClaimedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!user || authEntitlement !== 'entitled' || pushClaimedFor.current === user.id) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    pushClaimedFor.current = user.id;
    void (async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (!sub) return;
        const token = await getAuthToken();
        const res = await sendPushOnce({
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(sub.toJSON()),
        });
        if (res.ok) setPushEnabled(true);
      } catch { /* the toggle keeps what the browser says; the next visit tries again */ }
    })();
  }, [user?.id, authEntitlement]);  // eslint-disable-line react-hooks/exhaustive-deps

  async function savePassword() {
    if (!pwNew || pwLoading) return;   // Enter on the confirm field is not the button: no second request while one runs
    if (pwNew !== pwConfirm) { setPwError(t('SETTINGS_PASSWORD_MISMATCH')); return; }
    if (!passwordMeetsPolicy(pwNew)) { setPwError(t('LOGIN_PASSWORD_POLICY_ERROR')); return; }
    if (pwCurrent && TURNSTILE_SITE_KEY && !pwCaptcha) { setPwError(t('LOGIN_ERROR_COMPLETE_VERIFICATION')); return; }
    setPwLoading(true);
    setPwError('');
    setPwNeedsSignIn(false);
    setPwSaved(false);
    /* THROUGH THE SERVER (account hunt S3): it checks the current password with Auth (or a sign-in within 10 minutes when none was set), changes the password and ends every other session. Bounded. */
    try {
      const token = await getAuthToken();
      const r = await fetch('/api/account/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ newPassword: pwNew, ...(pwCurrent ? { currentPassword: pwCurrent } : {}), ...(pwCaptcha ? { captchaToken: pwCaptcha } : {}) }),
        signal: deadlineSignal(30_000),
      });
      if (pwCurrent && TURNSTILE_SITE_KEY) { pwTurnstileRef.current?.reset(); setPwCaptcha(''); }   // a check token is single-use
      if (!r.ok) {
        const code = ((await r.json().catch(() => null)) as { error?: string } | null)?.error;
        if (code === 'recent_signin_required') setPwNeedsSignIn(true);
        else if (code === 'wrong_current_password') setPwError(t('SETTINGS_PASSWORD_WRONG_CURRENT'));
        else if (code === 'same_password') setPwError(t('AUTH_ERR_SAME_PASSWORD'));
        else if (code === 'weak_password') setPwError(t('LOGIN_PASSWORD_POLICY_ERROR'));
        else if (code === 'captcha_failed') setPwError(t('LOGIN_ERROR_COMPLETE_VERIFICATION'));
        else if (code === 'rate_limited') setPwError(t('AUTH_ERR_RATE_LIMIT'));
        else setPwError(t('AUTH_ERR_NETWORK'));
        setPwLoading(false);
        return;
      }
    } catch {
      setPwError(t('AUTH_ERR_NETWORK'));
      setPwLoading(false);
      return;
    }
    setPwLoading(false);
    setPwNew(''); setPwConfirm(''); setPwCurrent('');
    setPwSaved(true);
    setTimeout(() => setPwSaved(false), 3000);
  }

  /* ROW 310: the notification switch's request, with a time limit. Both writes can be sent twice safely (the server stores one row per endpoint, and a delete
     of this account's row), so after a time-out the same request is sent once more and its answer is the one that counts: the switch then shows what the
     server holds, not a guess. */
  async function sendPushOnce(init: RequestInit): Promise<Response> {
    const send = () => fetch('/api/push/subscribe', { ...init, signal: deadlineSignal(15_000) });
    try { return await send(); } catch (e) { if (!isTimeout(e)) throw e; return await send(); }
  }
  async function handlePushToggle() {
    if (pushWorking) return;
    setPushWorking(true);
    setPushError(false);
    setPushNote(null);
    // The caption says "Couldn't turn on", so only a failed turn-ON may show it
    // (QA, #1499). A failed turn-off leaves the toggle on, which is the truth.
    const turningOn = !pushEnabled;
    try {
      if (pushEnabled) {
        // Unsubscribe
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const token = await getAuthToken();
          const del = await sendPushOnce({
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          });
          /* Both answers are read: the server must have dropped the row AND the browser its subscription, or the toggle stays on (it says what is true). */
          if (!del.ok) throw new Error(`push unsubscribe rejected: HTTP ${del.status}`);
          if (!(await sub.unsubscribe())) throw new Error('push unsubscribe refused by the browser');
        }
        setPushEnabled(false);
      } else {
        // Subscribe
        // #1042: an anti-fingerprinting extension's Notification stub has no
        // requestPermission method - feature-detect it rather than assume,
        // same as app/arena/page.tsx.
        if (!('Notification' in window) || typeof Notification.requestPermission !== 'function') {
          // 142ci: an iPhone or iPad gets push only from the Home Screen copy of the app; "not supported" was the whole answer.
          const appleTouch = /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;
          if (appleTouch) { setPushNote('SETTINGS_PUSH_IOS_HOMESCREEN'); return; }
          setPushNote('SETTINGS_PUSH_UNSUPPORTED');
          return;
        }
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') { if (permission === 'denied') setPushNote(notificationBlockedKey()); return; }
        const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!vapidKey) { setPushNote('SETTINGS_PUSH_UNAVAILABLE'); return; }
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKey,
        });
        const token = await getAuthToken();
        const res = await sendPushOnce({
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(sub.toJSON()),
        });
        if (!res.ok) {
          // The server refused the subscription (#1309 item 21). Turning the toggle on
          // anyway promised notifications that would never arrive, so drop the
          // browser-side subscription too - both sides then agree it is off - and say so.
          await sub.unsubscribe().catch(() => {});
          throw new Error(`push subscribe rejected: HTTP ${res.status}`);
        }
        setPushError(false);
        setPushEnabled(true);
      }
    } catch (e) {
      console.error('Push toggle error:', e);
      if (turningOn) setPushError(true);
    } finally {
      setPushWorking(false);
    }
  }

  /* The server answers 502 when no push service took the test: the page then says to check the device's notification settings (142ch), not that the test never reached the server. */
  async function handleTestPush() {
    setTestResult('idle');
    setTestWhy(null);
    const token = await getAuthToken();
    let res: Response | null = null;
    try {
      res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: deadlineSignal(15_000),   // row 310: a slow answer ends in the "could not send" line
      });
    } catch { /* offline or blocked: reported below as "other" */ }
    setTestResult(res?.ok ? 'sent' : 'error');
    setTestWhy(res?.ok ? null : !res ? 'other' : res.status === 429 ? 'rate' : res.status === 404 ? 'nosub' : res.status === 503 ? 'down' : res.status === 502 ? 'undelivered' : 'other');
    setTimeout(() => { setTestResult('idle'); setTestWhy(null); }, testWhyMs(res));
  }

  // Show limited page (Appearance only) when not signed in
  if (!authLoading && !user) {
    const LOCKED = [
      t('SETTINGS_SECTION_ACCOUNT'), t('SETTINGS_SECTION_WATCHLIST2'), t('SETTINGS_SECTION_TRADING_PROFILE2'),
      t('SETTINGS_SECTION_ARENA_DEFAULTS2'), t('SETTINGS_SECTION_NOTIFICATIONS2'),
      t('SETTINGS_SECTION_TELEGRAM2'),
    ];
    return (
      <div className="st-page settings-term-wrap" data-testid="settings-page">
        <div className="st-header"><h1 className="st-header-title">{t('SETTINGS_PAGE_TITLE')}</h1></div>

        <Section title={t('SETTINGS_SECTION_APPEARANCE')}>
          <div className="st-field">
            <label className="st-field-label">{t('SETTINGS_FIELD_THEME')}</label>
            <ThemeChips />
          </div>
          <div className="st-field">
            <label className="st-field-label">{t('SETTINGS_SECTION_LANGUAGE')}</label>
            {/* #1222: this page hid the entire nav-bar language control at
                768-899px on the theory that /settings still offers it - true
                for theme, not for language, since this signed-out branch had
                never carried LanguageSelect. Confirmed safe to add here as-is:
                LanguageSelect only calls update() `if (user)` (see that
                component), so signed-out it does exactly what ThemeChips
                above already does - setLocale() to localStorage, no DB
                write, no flushToDb path to race with anything. */}
            <LanguageSelect />
          </div>
          {/* Not gated behind sign-in - see AnalyticsConsentToggle. */}
          <AnalyticsConsentToggle />
        </Section>

        <div className="st-section">
          <div className="st-section-title">{t('SETTINGS_SIGNED_OUT_TITLE')}</div>
          <div className="st-locked-list" style={{ display: 'flex', flexDirection: 'column', marginBottom: 20, pointerEvents: 'none' }}>
            {LOCKED.map(name => (
              <div key={name} style={{
                padding: '9px 0', borderBottom: '0.5px solid var(--bdr)',
                fontSize: 'var(--fs-micro)', fontWeight: 700,
                color: 'var(--txt2)',
              }}>
                {name}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/login?signup=1" style={{
              flex: 1, display: 'block', padding: '9px 0', borderRadius: 'var(--radius-card)',
              background: 'var(--accent-bg)', border: '0.5px solid var(--accent-bdr)', color: 'var(--accent)',
              fontSize: 'var(--fs-caption)', fontWeight: 700, textAlign: 'center', textDecoration: 'none',
            }}>
              {t('SETTINGS_CREATE_FREE_ACCOUNT')}
            </Link>
            <Link href={signInReturnHref('/settings')} style={{
              flex: 1, display: 'block', padding: '9px 0', borderRadius: 'var(--radius-card)',
              border: '0.5px solid var(--bdr)', color: 'var(--txt2)',
              fontSize: 'var(--fs-caption)', fontWeight: 600, textAlign: 'center', textDecoration: 'none',
            }}>
              {t('LOGIN_SIGNIN_BUTTON')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return <LoadingState message={t('COMMON_LOADING')} fullPage />;
  }

  const num = (v: string | number) => {
    const n = parseFloat(String(v));
    return isNaN(n) ? 0 : n;
  };
  /* Leaving a threshold field brings its value inside the range (lib/alertThresholdRanges.ts), the same range the server stores, so the field
     never shows a number the alerts cannot use. Not done while typing: "7" on the way to "75" must not jump to 40. */
  const clampOnBlur = (field: ThresholdField) => () => {
    const v = clampThreshold(field, settings[field]);
    if (v !== null && v !== settings[field]) update({ [field]: v });
  };
  /* ROW 303: "A field left empty uses the standard value shown in it as an example" (SETTINGS_THRESHOLDS_DEFAULT_NOTE) is what the field does. What is typed is
     held as a draft: a number is saved as before, an empty field saves nothing (alerts keep the stored value). Leaving it empty saves the standard value
     (DEFAULT_SETTINGS, the same value the alert jobs fall back to), and a field at the standard value shows the example. A number out of range is brought
     inside the range on leaving, as before. A stored value is never changed by opening the page. */
  const thresholdInput = (field: ThresholdField) => ({
    value: thresholdDrafts[field] ?? (chosen.has(field) && settings[field] !== DEFAULT_SETTINGS[field] ? settings[field] : ''),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      setThresholdDrafts(d => ({ ...d, [field]: raw }));
      if (raw.trim() !== '') update({ [field]: num(raw) });
    },
    onBlur: () => {
      const raw = thresholdDrafts[field];
      setThresholdDrafts(d => { const { [field]: _drop, ...rest } = d; void _drop; return rest; });
      if (raw !== undefined && raw.trim() === '') { if (settings[field] !== DEFAULT_SETTINGS[field]) update({ [field]: DEFAULT_SETTINGS[field] }); return; }
      clampOnBlur(field)();
    },
  });

  return (
    <div className="st-page" data-testid="settings-page">
      <PageHint pageKey="settings" title={t('SETTINGS_HINT_TITLE')} body={t('SETTINGS_HINT_BODY')} />

      {/* ── Header ── */}
      <div className="st-header">
        <h1 className="st-header-title">{t('SETTINGS_PAGE_TITLE')}</h1>
      </div>

      {/* ── 1. Account ── */}
      <Section title={t('SETTINGS_SECTION_ACCOUNT')}>
        <div className="st-field">
          <div className="st-field-label">{t('SETTINGS_SIGNED_IN_AS')}</div>
          <div className="st-field-value">{user?.email}</div>
        </div>

        {linkExpired && <div className="st-note" role="status">{t('SETTINGS_EMAIL_LINK_EXPIRED')}</div>}
        <ChangeEmail />

        <div className="st-field">
          <div className="st-field-label">{t('SETTINGS_PASSWORD_LABEL')}</div>
          <div className="st-desc">{t('SETTINGS_PASSWORD_DESC')}</div>
          <PasswordField
            label={t('SETTINGS_PASSWORD_CURRENT_LABEL')}
            value={pwCurrent}
            onChange={setPwCurrent}
            autoComplete="current-password"
          />
          <div className="st-desc" style={{ marginTop: 4, marginBottom: 8 }}>{t('SETTINGS_PASSWORD_CURRENT_HINT')}</div>
          {TURNSTILE_SITE_KEY && !!pwCurrent && (
            <>
              <CaptchaStuckHint waiting={!pwCaptcha} widgetId="cf-turnstile-settings-password" errored={pwCaptchaErr} onRetry={() => { setPwCaptchaErr(false); setPwCaptcha(''); setPwCaptchaTry(n => n + 1); }} />
              <Turnstile
                key={pwCaptchaTry}
                id="cf-turnstile-settings-password"
                ref={pwTurnstileRef}
                siteKey={TURNSTILE_SITE_KEY}
                onSuccess={tok => { setPwCaptchaErr(false); setPwCaptcha(tok); }}
                onExpire={() => setPwCaptcha('')}
                onError={() => { setPwCaptcha(''); setPwCaptchaErr(true); }}
                className="login-turnstile"
              />
            </>
          )}
          <PasswordField
            label={t('LOGIN_PASSWORD_NEW_PLACEHOLDER')}
            value={pwNew}
            onChange={setPwNew}
            autoComplete="new-password"
            showRules
          />
          <PasswordField
            label={t('LOGIN_PASSWORD_CONFIRM_PLACEHOLDER')}
            value={pwConfirm}
            onChange={setPwConfirm}
            onEnter={savePassword}
            autoComplete="new-password"
            style={{ marginTop: 8 }}
          />
          <button
            className="st-save-btn"
            onClick={savePassword}
            disabled={pwLoading || !pwNew || !pwConfirm}
            style={{ marginTop: 8 }}
          >
            {pwLoading ? <span className="login-spinner" /> : t('SETTINGS_PASSWORD_SAVE_BUTTON')}
          </button>
          {pwError && <div className="login-error" data-testid="login-error">{pwError}</div>}
          {pwNeedsSignIn && (
            <div className="login-error" data-testid="login-error" role="alert">
              {t('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE')}{' '}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href={`/login?reauth=1&next=${encodeURIComponent('/settings')}`} data-testid="password-sign-in-again" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>{t('SIGN_IN_AGAIN_LINK')}</a>
            </div>
          )}
          {pwSaved && <div className="login-success-desc">{t('SETTINGS_PASSWORD_SAVED')}</div>}
        </div>

        <EmailPreferences />

        <DownloadMyData />

        {/* THE FIVE ACCOUNT AND SUBSCRIPTION BUTTONS ARE PLAIN (owner, 27 Dec): one neutral style, no yellow and no red, same size, place and
            corners as before (.st-plain-btn; the old colour classes are kept for the buttons elsewhere that still use them). Where the old class gave a
            10 px top margin, the margin is now written here so nothing moves. */}
        <button
          className="st-plain-btn"
          data-testid="sign-out"
          disabled={signingOut}
          style={{ marginTop: 10 }}
          onClick={async () => {
            if (signingOut) return;
            setSigningOut(true);
            track.signOut();
            await signOut();
            /* HARD navigation, not router.push (#304).
             *
             * The owner reported signing out on liquidity-hq.com and seeing "the
             * UI still same". The handler already pushed to /login and the code
             * is byte-identical on production, so the soft navigation is
             * reaching a client that has not fully torn down: router.push keeps
             * the React tree, every provider and every cached fetch alive, so
             * anything holding a stale user renders on regardless of the URL.
             *
             * assign() discards the document. There is no state left to be
             * stale, which is the one guarantee worth having on a sign-out -
             * and the cost is a page load the user is expecting anyway. */
            window.location.assign('/login');
          }}
        >
          {signingOut ? <span className="login-spinner" /> : t('SETTINGS_SIGN_OUT_BUTTON2')}
        </button>

        <div style={{ marginTop: 12 }}>
          {signOutAllError && <div className="login-error" role="alert" data-testid="login-error">{signOutAllError}</div>}
          {!confirmAll ? (
            <button type="button" className="st-plain-btn" data-testid="sign-out-all" disabled={signingOut} style={{ minHeight: 44, marginTop: 10 }} onClick={() => setConfirmAll(true)}>
              {t('SETTINGS_SIGN_OUT_ALL_BUTTON')}
            </button>
          ) : (
            <div role="group" aria-label={t('SETTINGS_SIGN_OUT_ALL_BUTTON')} data-testid="sign-out-all-confirm">
              <div className="st-desc" style={{ marginBottom: 8 }}>{t('SETTINGS_SIGN_OUT_ALL_CONFIRM')}</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="st-plain-btn" disabled={signingOut} onClick={() => setConfirmAll(false)}>{t('SETTINGS_SIGN_OUT_ALL_CANCEL')}</button>
                <button
                  type="button"
                  className="st-plain-btn"
                  disabled={signingOut}
                  style={{ minHeight: 44 }}
                  onClick={async () => {
                    if (signingOut) return;
                    setSigningOut(true);
                    setSignOutAllError('');
                    track.signOut();
                    /* J2: only a sign-out that worked goes to /login. A failure stays here and says so: the other devices are still signed in. */
                    const result = await signOutAllDevices().then(r => r, (e: unknown) => e ?? new Error('sign-out failed'));
                    if (result === false || (result != null && typeof result === 'object')) {   // an error object of any kind is a failure
                      setSigningOut(false);
                      setSignOutAllError(t('SETTINGS_SIGN_OUT_ALL_FAILED'));
                      return;
                    }
                    window.location.assign('/login');   // a hard load, as for Sign out (#304)
                  }}
                >
                  {t('SETTINGS_SIGN_OUT_ALL_YES')}
                </button>
              </div>
            </div>
          )}
        </div>
      </Section>

      {/* ── Subscription (#1396). Shown only to users who have a plan to see; free/trial users get nothing here. A Whop subscriber
             cancels here when this host can (components/SubscriptionCancel.tsx), and on Whop otherwise. ── */}
      {subView && subView.kind !== 'hidden' && (() => {
        /* PM's words: the trial time left that the first payment added, in whole days rounded down (never more than was added). When it applies it takes the
           place of "Paid until": one line names the date once, under Active. Under one whole day, "Paid until" stays. */
        const trialDays = sub?.role === 'pro' && typeof sub.trialAddedSeconds === 'number' ? Math.floor(sub.trialAddedSeconds / 86_400) : 0;
        const untilLine = (iso: string) => {
          const date = formatPlanDate(iso, locale);
          if (trialDays < 0) return { text: t('SETTINGS_SUB_PAID_UNTIL', { date }) };
          return { text: trialDays === 1 ? t('SETTINGS_SUB_TRIAL_DAY_ADDED', { date }) : t('SETTINGS_SUB_TRIAL_DAYS_ADDED', { date, n: trialDays }), testId: 'sub-trial-days-added' };
        };
        return (
        <Section title={t('SETTINGS_SECTION_SUBSCRIPTION')}>
          <div className="st-field">
            <div className="st-field-label">{t('SETTINGS_SUB_PLAN_PRO')}</div>
            {subView.kind === 'unpaid' ? (
              <SubscriptionCancel unpaid cancelled={false} untilDate={null} testMode={sub?.testMode === true} plan={null} onChanged={() => {}} />
            ) : sub?.provider === 'whop' && (subView.kind === 'cancellable' || (subView.kind === 'cancelled' && sub.canResume)) ? (
              <SubscriptionCancel
                cancelled={subView.kind === 'cancelled'}
                untilDate={subView.untilDate}
                renewsAt={sub.renewsAt ?? null}
                testMode={sub.testMode === true}
                plan={sub.plan ?? null}
                untilLine={subView.untilDate ? untilLine(subView.untilDate) : null}
                onChanged={(off) => setSub((s) => (s ? { ...s, cancelAtPeriodEnd: off, canCancel: !off, canResume: off } : s))}
              />
            ) : subView.kind === 'cancelled' ? (
              <div className="st-field-value">
                {subView.untilDate
                  ? t('SETTINGS_SUB_CANCELLED_UNTIL2', { date: formatPlanDate(subView.untilDate, locale) })
                  : t('SETTINGS_SUB_CANCELLED_NO_DATE2')}
              </div>
            ) : subView.kind === 'providerManaged' ? (
              /* A Whop subscriber: status, the real renewal date, and where to cancel. Before this they were shown "Managed by
                 support" - the admin-grant branch. This is the view without in-app cancel (no key on this host, or no linked
                 membership): the cancel is then on Whop's own Orders page, which keeps paid time to the period end. */
              <>
                <div className="st-field-value">{t('SETTINGS_SUB_ACTIVE')}</div>
                {sub?.renewsAt && (
                  <div className="st-desc" style={{ marginTop: 4 }}>
                    {t('SETTINGS_SUB_RENEWS_ON', { date: formatPlanDate(sub.renewsAt, locale) })}
                  </div>
                )}
                {subView.untilDate && ((u: { text: string; testId?: string }) => (
                  <div className="st-desc" data-testid={u.testId} style={{ marginTop: 4 }}>
                    {u.text}
                  </div>
                ))(untilLine(subView.untilDate))}
                <a className="st-plain-btn" href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" style={{ marginTop: 8, display: 'inline-block' }}>
                  {t('SETTINGS_SUB_MANAGE_ON_WHOP')}
                </a>
                <div className="st-desc" style={{ marginTop: 6 }}>{t('SETTINGS_SUB_CANCEL_KEEPS_ACCESS')}</div>
              </>
            ) : subView.kind === 'managed' ? (
              <div className="st-field-value">{t('SETTINGS_SUB_MANAGED2')}</div>
            ) : (
              <div className="st-field-value">{t('SETTINGS_SUB_ACTIVE')}</div>
            )}
          </div>
        </Section>
        );
      })()}

      {/* ── 2. Watchlist ── */}
      <Section title={t('SETTINGS_SECTION_WATCHLIST2')}>
        <div className="st-desc">{t('SETTINGS_WATCHLIST_DESC')}</div>
        <CoinMultiSelect
          label={t('SETTINGS_SECTION_WATCHLIST2')}
          value={settings.watchlist ?? []}
          onChange={next => update({ watchlist: next })}
        />
      </Section>

      {/* ── 3. Trading Profile ── */}
      <Section title={t('SETTINGS_SECTION_TRADING_PROFILE2')}>
        <div className="st-row">
          <div className="st-field st-field-half">
            <label className="st-field-label">{t('SETTINGS_FIELD_ACCOUNT_SIZE2')}</label>
            <div className="st-input-wrap">
              <span className="st-affix">$</span>
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_ACCOUNT_SIZE2')}
                type="number"
                min="0"
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.account_size })}
                value={chosen.has('account_size') ? settings.account_size || '' : ''}
                onChange={e => update({ account_size: num(e.target.value) })}
                /* 142eb: a negative size is brought back to 0 (blank) when the box is left, as the alert thresholds are. */
                onBlur={() => { if (settings.account_size < 0) update({ account_size: 0 }); }}
              />
            </div>
            {settings.account_range && ACCOUNT_RANGE_LABELS[settings.account_range] && (
              <div className="st-desc" data-testid="account-range-picked">{t('SETTINGS_ACCOUNT_RANGE_PICKED', { range: t(ACCOUNT_RANGE_LABELS[settings.account_range]) })}</div>
            )}
          </div>
          <div className="st-field st-field-half">
            <label className="st-field-label">{t('SETTINGS_FIELD_RISK_PER_TRADE2')}</label>
            <div className="st-input-wrap">
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_RISK_PER_TRADE2')}
                type="number"
                min="0.1"
                max="10"
                step="any"
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.risk_pct })}
                value={riskDraft ?? (chosen.has('risk_pct') ? settings.risk_pct || '' : '')}
                onChange={e => { setRiskDraft(e.target.value); update({ risk_pct: num(e.target.value) }); }}
                /* 142eb: the field's own limits (0.1 to 10) hold when it is left, as the alert thresholds do. */
                onBlur={() => {
                  setRiskDraft(null);
                  const r = settings.risk_pct;
                  if (r > 10) update({ risk_pct: 10 });
                  else if (r > 0 && r < 0.1) update({ risk_pct: 0.1 });
                  else if (r < 0) update({ risk_pct: 0 });
                }}
              />
              <span className="st-affix st-suffix">%</span>
            </div>
          </div>
        </div>

        {/* Risk presets */}
        <div className="st-presets">
          {RISK_PRESETS.map(p => (
            <button
              key={p}
              className={`st-preset${chosen.has('risk_pct') && (String(settings.risk_pct) === p || settings.risk_pct === parseFloat(p)) ? ' on' : ''}`}
              aria-pressed={chosen.has('risk_pct') && (String(settings.risk_pct) === p || settings.risk_pct === parseFloat(p))}
              onClick={() => { setRiskDraft(null); update({ risk_pct: parseFloat(p) }); }}
            >
              {p}%
            </button>
          ))}
        </div>

        {/* THE RISK LINE COMES FROM CHOSEN VALUES ONLY (path 11 hunt, S1): never from the defaults. */}
        {chosen.has('account_size') && chosen.has('risk_pct') && settings.account_size > 0 && settings.risk_pct > 0 && (
          <div className="st-at-risk">
            {t('SETTINGS_AT_RISK_PREFIX')}{' '}
            {/* BODY COLOUR, NOT RED (#2875 P5): the amount you chose to risk is not an error. */}
            <strong style={{ color: 'var(--txt)' }}>
              ${(settings.account_size * settings.risk_pct / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </div>
        )}
      </Section>

      {/* ── 3. AI Arena Defaults ── */}
      <Section title={t('SETTINGS_SECTION_ARENA_DEFAULTS2')}>
        <div className="st-field">
          <label className="st-field-label">{t('SETTINGS_FIELD_DEFAULT_COIN2')}</label>
          <select
            className="st-input"
            aria-label={t('SETTINGS_FIELD_DEFAULT_COIN2')}
            value={settings.default_coin}
            onChange={e => update({ default_coin: e.target.value as typeof settings.default_coin })}
          >
            {COINS.map(c => (
              <option key={c} value={c}>{c.toUpperCase()}</option>
            ))}
          </select>
        </div>
        <div className="st-field">
          <label className="st-field-label">{t('SETTINGS_FIELD_DEFAULT_TF2')}</label>
          <div className="st-chip-row">
            {/* A Free account holding a saved Pro-only timeframe (a lapsed Pro) sees the nearest Free one selected, the one the Arena opens on,
                never a disabled chip selected (PM 2026-11-18). */}
            {(() => { /* While the plan is still being read, a saved Pro-only timeframe is not shown selected on a disabled chip (QA review of #2561): no chip is selected until the plan is known. */
              const shownTf = isGatedTf(settings.default_tf) && entitlementStatus !== 'entitled' ? (entitlementStatus === 'not_entitled' ? FREE_FALLBACK_TF : null) : settings.default_tf; return TFS.map(tf => {
              // Fast timeframes are Pro-only. Previously every chip was
              // selectable for everyone, so a free user could save 5m here and
              // Arena would silently clamp it back to 1h on load.
              // #1119: 'unknown' stays locked here too - no assertion is made
              // either way (the tooltip just says "Pro only", true regardless
              // of which side of entitled a signed-in Free/unknown user is
              // on), so treating it the same as a confirmed non-entitled
              // account isn't a guess, it's just not yet granting something
              // unconfirmed.
              const locked = !planResolving && entitlementStatus !== 'entitled' && isGatedTf(tf);
              return (
                <button
                  key={tf}
                  className={`st-chip${shownTf === tf ? ' on' : ''}`}
                  aria-pressed={shownTf === tf}
                  onClick={() => { if (!locked) update({ default_tf: tf }); }}
                  disabled={locked || (planResolving && isGatedTf(tf))}   /* a Pro-only chip cannot be saved while the plan is unknown, and is not drawn locked either */
                  title={locked ? t('SETTINGS_TF_PRO_ONLY') : undefined}
                  style={locked ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
                >
                  {tf}{locked && <Lock size={12} style={{ marginLeft: 5 }} />}
                </button>
              );
            }); })()}
          </div>
          {/* 142ea: why a chip is greyed, in sight (a hover hint is not there on a phone), and the way to the plan page. */}
          {!planResolving && entitlementStatus !== 'entitled' && (
            <div className="st-desc" data-testid="settings-tf-pro-note" style={{ marginTop: 6 }}>
              {t('SETTINGS_TF_PRO_ONLY')}{' '}
              <Link href="/upgrade" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>{t('TNAV_UPGRADE_LABEL')}</Link>
            </div>
          )}
        </div>
      </Section>

      {/* ── 4. Notification Thresholds ── */}
      <Section title={t('SETTINGS_SECTION_NOTIFICATIONS2')}>
        <div className="st-desc">{t('SETTINGS_NOTIF_DESC2')}</div>
        {/* #1185: the account's time zone, which the quiet hours, the daily summary and alert times follow (components/SettingsTimeZone.tsx) */}
        <SettingsTimeZone />

        {/* Push enable/disable toggle */}
        <div className="st-field" style={{ marginBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div className="st-field-label" style={{ marginBottom: 2 }}>{t('SETTINGS_FIELD_PUSH_NOTIFICATIONS2')}</div>
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
                {pushError
                  ? <span role="alert" style={{ color: 'var(--red)' }}>{t('SETTINGS_PUSH_ENABLE_FAILED')}</span>
                  /* THE PLAN COMES FIRST (alerts hunt, PM 2026-12-11): with the plan ended the alert job sends no push, so "Push active" was a false status; the browser's own subscription is not what decides. */
                  : entitlementStatus === 'not_entitled' ? t('UPGRADE_GATE_PRO_FEATURE_LABEL')
                    : pushEnabled ? t('SETTINGS_PUSH_ACTIVE') : t('SETTINGS_PUSH_INACTIVE')}
              </div>
              {pushNote && <div role="alert" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', marginTop: 4, lineHeight: 1.5 }}>{t(pushNote)}</div>}
            </div>
            {/* aria-label was missing here while the Analytics toggle directly
                below had one - Chrome computed this switch's accessible name as
                the empty string, so a screen reader announced "switch, not
                pressed" with no indication of what it switches, and voice
                control had no phrase to match. WCAG 2.2 SC 4.1.2, Level A.
                Spotted by QA while verifying issue #48 and easy to miss: the
                visible text sits in a sibling <div>, which names nothing. */}
            <button
              className={`st-toggle${pushEnabled ? ' on' : ''}`}
              role="switch"
              aria-checked={pushEnabled}
              aria-label={t('SETTINGS_FIELD_PUSH_NOTIFICATIONS2')}
              /* Pro only: a Free account cannot turn it on (it can still turn an old one off). */
              disabled={pushWorking || (!pushEnabled && entitlementStatus === 'not_entitled')}
              onClick={handlePushToggle}
              style={{ opacity: pushWorking || (!pushEnabled && entitlementStatus === 'not_entitled') ? 0.5 : 1 }}
            >
              <span className="st-toggle-thumb" />
            </button>
          </div>
        </div>

        {/* Test notification button - only shown when subscribed */}
        {pushEnabled && (
          <button
            onClick={handleTestPush}
            style={{
              width: '100%', padding: '9px 0', borderRadius: 8, marginBottom: 16,
              background: testResult === 'sent' ? 'var(--green-bg)' : testResult === 'error' ? 'var(--red-bg)' : 'var(--accent-bg)',
              border: `0.5px solid ${testResult === 'sent' ? 'var(--green-bdr)' : testResult === 'error' ? 'var(--red-bdr)' : 'var(--bdr)'}`,
              color: testResult === 'sent' ? 'var(--green)' : testResult === 'error' ? 'var(--red)' : 'var(--txt2)',
              fontSize: 'var(--fs-caption)', fontWeight: 600, cursor: 'pointer', transition: 'background-color 0.2s, border-color 0.2s, color 0.2s, opacity 0.2s, transform 0.2s',
            }}
          >
            {testResult === 'sent' ? t('SETTINGS_TEST_PUSH_SENT') : testResult === 'error' ? t('SETTINGS_TEST_PUSH_FAILED2') : t('SETTINGS_TEST_PUSH_BUTTON')}
          </button>
        )}
        {pushEnabled && testResult === 'error' && testWhy && (
          <div role="status" style={{ marginTop: -8, marginBottom: 16, fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
            {t(testWhy === 'rate' ? 'SETTINGS_TEST_PUSH_WHY_RATE' : testWhy === 'nosub' ? 'SETTINGS_TEST_PUSH_WHY_NOSUB' : testWhy === 'down' ? 'SETTINGS_TEST_PUSH_WHY_DOWN' : testWhy === 'undelivered' ? 'SETTINGS_TEST_PUSH_NOT_DELIVERED' : 'SETTINGS_TEST_PUSH_WHY_OTHER')}
          </div>
        )}

        <InstallAppRow />

        <div style={{ height: 1, background: 'var(--bdr)', margin: '4px 0 16px' }} />

        {(['fr_threshold', 'fng_fear', 'fng_greed', 'rsi_ob', 'rsi_os', 'squeeze_threshold'] as const).some(k => !chosen.has(k) || settings[k] === DEFAULT_SETTINGS[k]) && (   /* row 303: shown while any field shows its example */
          <div className="st-desc" data-testid="thresholds-default-note">{t('SETTINGS_THRESHOLDS_DEFAULT_NOTE')}</div>
        )}
        <div className="st-row">
          {/* Row 302: alone in its row, this field is its row's last child, and .st-field:last-child drops the 12 px every other row keeps below it. */}
          <div className="st-field st-field-half" style={{ marginBottom: 12 }}>
            <label className="st-field-label">{t('SETTINGS_FIELD_FUNDING_TRIGGER3')}</label>
            <div className="st-input-wrap">
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_FUNDING_TRIGGER3')}
                type="number"
                min={THRESHOLD_RANGES.fr_threshold.min}
                max={THRESHOLD_RANGES.fr_threshold.max}
                step="0.01"
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.fr_threshold })}
                {...thresholdInput('fr_threshold')}
              />
              <span className="st-affix st-suffix">%</span>
            </div>
          </div>
        </div>

        <div className="st-row">
          <div className="st-field st-field-half">
            <label className="st-field-label">{t('SETTINGS_FIELD_FEAR_BELOW2')}</label>
            <div className="st-input-wrap">
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_FEAR_BELOW2')}
                type="number"
                min={THRESHOLD_RANGES.fng_fear.min}
                max={THRESHOLD_RANGES.fng_fear.max}
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.fng_fear })}
                {...thresholdInput('fng_fear')}
              />
            </div>
          </div>
          <div className="st-field st-field-half">
            <label className="st-field-label">{t('SETTINGS_FIELD_GREED_ABOVE2')}</label>
            <div className="st-input-wrap">
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_GREED_ABOVE2')}
                type="number"
                min={THRESHOLD_RANGES.fng_greed.min}
                max={THRESHOLD_RANGES.fng_greed.max}
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.fng_greed })}
                {...thresholdInput('fng_greed')}
              />
            </div>
          </div>
        </div>

        <div className="st-row">
          <div className="st-field st-field-half">
            <label className="st-field-label">{t('SETTINGS_FIELD_RSI_OB')}</label>
            <div className="st-input-wrap">
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_RSI_OB')}
                type="number"
                min={THRESHOLD_RANGES.rsi_ob.min}
                max={THRESHOLD_RANGES.rsi_ob.max}
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.rsi_ob })}
                {...thresholdInput('rsi_ob')}
              />
            </div>
          </div>
          <div className="st-field st-field-half">
            <label className="st-field-label">{t('SETTINGS_FIELD_RSI_OS')}</label>
            <div className="st-input-wrap">
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_RSI_OS')}
                type="number"
                min={THRESHOLD_RANGES.rsi_os.min}
                max={THRESHOLD_RANGES.rsi_os.max}
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.rsi_os })}
                {...thresholdInput('rsi_os')}
              />
            </div>
          </div>
        </div>

        <div className="st-row">
          <div className="st-field st-field-half">
            <label className="st-field-label">{t('SETTINGS_FIELD_SQUEEZE_SCORE')}</label>
            <div className="st-input-wrap">
              <input
                className="st-input"
                aria-label={t('SETTINGS_FIELD_SQUEEZE_SCORE')}
                type="number"
                min={THRESHOLD_RANGES.squeeze_threshold.min}
                max={THRESHOLD_RANGES.squeeze_threshold.max}
                placeholder={t('SETTINGS_EXAMPLE', { value: DEFAULT_SETTINGS.squeeze_threshold })}
                {...thresholdInput('squeeze_threshold')}
              />
            </div>
          </div>
        </div>

        <div className="st-note">
          {t('SETTINGS_NOTIF_NOTE2')}
        </div>
      </Section>

      {/* ── 6. Appearance ── */}
      <Section title={t('SETTINGS_SECTION_APPEARANCE')}>
        <div className="st-field">
          <label className="st-field-label">{t('SETTINGS_FIELD_THEME')}</label>
          <ThemeChips />
        </div>
        <div className="st-field">
          <label className="st-field-label">{t('SETTINGS_SECTION_LANGUAGE')}</label>
          <LanguageSelect />
        </div>
        <ArenaSoundToggle />
        <AnalyticsConsentToggle />
      </Section>

      {/* ── 7. Telegram Alerts ── */}
      <Section title={t('SETTINGS_SECTION_TELEGRAM2')}>
        <div className="st-field">
          <div className="st-field-label">{t('SETTINGS_FIELD_STATUS')}</div>
          <div className="st-tg-status">
            <span
              className="st-tg-dot"
              style={{ background: tgStatus === 'configured' ? 'var(--green)' : 'var(--txt3)' }}
            />
            {tgStatus === 'loading'
              ? <SkeletonBar width={70} height={12} />
              : tgStatus === 'configured'
              ? t('SETTINGS_TG_CONFIGURED')
              : tgStatus === 'paused'
              ? t('SETTINGS_TG_PAUSED_PRO2')
              : tgStatus === 'error'
              ? <>
                  {t('SETTINGS_TG_STATUS_ERROR')}
                  <button
                    ref={tgRetryRef}
                    type="button"
                    onClick={retryTgStatus}
                    style={{ color: 'inherit', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }}
                  >
                    {t('ALERTS_MUTE_LOAD_RETRY')}
                  </button>
                </>
              : t('SETTINGS_TG_NOT_CONFIGURED')}
          </div>
        </div>
        {/* Not while the status is unknown: "Set up Telegram" would tell a user whose
            check failed that it needs setting up, which is the claim it couldn't make. */}
        {tgStatus !== 'error' && (
          <Link ref={tgLinkRef} href="/alerts" className="st-link-btn">
            {tgStatus === 'configured' || tgStatus === 'paused' ? t('SETTINGS_TG_MANAGE_LINK2') : t('SETTINGS_TG_SETUP_LINK2')}
          </Link>
        )}
      </Section>

      {/* Its own last section, apart from Sign out (page 1 review): a destructive control does not sit under a routine one. */}
      <Section title={t('ACCOUNT_DELETE_SECTION')}>
        <DeleteAccount paying={sub?.role === 'pro' && sub?.provider === 'whop'} paidUntil={sub?.currentPeriodEnd ?? null} />
      </Section>

    </div>
  );
}
