'use client';
import { useState, useEffect, useRef } from 'react';
import { useOnboarding } from './OnboardingProvider';
import { useAuth } from './AuthProvider';
import { useSettings } from '@/lib/settings';
import { getSupabase } from '@/lib/supabase';
import { T } from '@/lib/tables';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import { useDialogFocusTrap } from '@/lib/useDialogFocusTrap';
import { useFormDraft } from '@/lib/useFormDraft';


interface Props { onStartTour: () => void; }

type Exp        = 'lt6m' | '6to12m' | '1to3y' | '3plus';
type TradeStyle = 'scalp' | 'swing' | 'both' | 'learning';
type Acct       = '1k5k' | '5k25k' | '25k100k' | '100kplus';
type Challenge  = 'read_signals' | 'entry_exit' | 'risk_management' | 'discipline';
type Heard      = 'social' | 'youtube' | 'tiktok' | 'search' | 'word' | 'other';

const STEP_META: { key: string; labelKey: LabelKey }[] = [
  { key: 'Profile',    labelKey: 'ONBOARDING_FLOW_STEP_PROFILE'    },
  { key: 'Experience', labelKey: 'ONBOARDING_FLOW_STEP_EXPERIENCE' },
  { key: 'Style',      labelKey: 'ONBOARDING_FLOW_STEP_STYLE'      },
  { key: 'Goals',      labelKey: 'ONBOARDING_FLOW_STEP_GOALS'      },
  { key: 'Source',     labelKey: 'ONBOARDING_FLOW_STEP_SOURCE'     },
];

/* The stored value stays the English name; the list shows the visitor's language through Intl.DisplayNames (standard CLDR region names), English when the runtime lacks it (#1185). */
const COUNTRIES: { flag: string; name: string; code?: string }[] = [
  { flag: '🇦🇷', name: 'Argentina', code: 'AR' },
  { flag: '🇦🇺', name: 'Australia', code: 'AU' },
  { flag: '🇧🇩', name: 'Bangladesh', code: 'BD' },
  { flag: '🇧🇷', name: 'Brazil', code: 'BR' },
  { flag: '🇨🇦', name: 'Canada', code: 'CA' },
  { flag: '🇨🇳', name: 'China', code: 'CN' },
  { flag: '🇪🇹', name: 'Ethiopia', code: 'ET' },
  { flag: '🇫🇷', name: 'France', code: 'FR' },
  { flag: '🇩🇪', name: 'Germany', code: 'DE' },
  { flag: '🇬🇭', name: 'Ghana', code: 'GH' },
  { flag: '🇮🇳', name: 'India', code: 'IN' },
  { flag: '🇮🇩', name: 'Indonesia', code: 'ID' },
  { flag: '🇯🇵', name: 'Japan', code: 'JP' },
  { flag: '🇰🇪', name: 'Kenya', code: 'KE' },
  { flag: '🇲🇾', name: 'Malaysia', code: 'MY' },
  { flag: '🇲🇽', name: 'Mexico', code: 'MX' },
  { flag: '🇳🇬', name: 'Nigeria', code: 'NG' },
  { flag: '🇵🇰', name: 'Pakistan', code: 'PK' },
  { flag: '🇵🇭', name: 'Philippines', code: 'PH' },
  { flag: '🇷🇺', name: 'Russia', code: 'RU' },
  { flag: '🇸🇬', name: 'Singapore', code: 'SG' },
  { flag: '🇿🇦', name: 'South Africa', code: 'ZA' },
  { flag: '🇰🇷', name: 'South Korea', code: 'KR' },
  { flag: '🇹🇭', name: 'Thailand', code: 'TH' },
  { flag: '🇹🇷', name: 'Turkey', code: 'TR' },
  { flag: '🇦🇪', name: 'UAE', code: 'AE' },
  { flag: '🇺🇦', name: 'Ukraine', code: 'UA' },
  { flag: '🇬🇧', name: 'United Kingdom', code: 'GB' },
  { flag: '🇺🇸', name: 'United States', code: 'US' },
  { flag: '🇻🇳', name: 'Vietnam', code: 'VN' },
  { flag: '🌐', name: 'Other' },
];

const STEP_COPY: { headlineKeys: [LabelKey, LabelKey]; descKey: LabelKey }[] = [
  { headlineKeys: ['ONBOARDING_FLOW_HEADLINE_PROFILE_1',    'ONBOARDING_FLOW_HEADLINE_PROFILE_2'],    descKey: 'ONBOARDING_FLOW_DESC_PROFILE'    },
  { headlineKeys: ['ONBOARDING_FLOW_HEADLINE_EXPERIENCE_1', 'ONBOARDING_FLOW_HEADLINE_EXPERIENCE_2'], descKey: 'ONBOARDING_FLOW_DESC_EXPERIENCE' },
  { headlineKeys: ['ONBOARDING_FLOW_HEADLINE_STYLE_1',      'ONBOARDING_FLOW_HEADLINE_STYLE_2'],      descKey: 'ONBOARDING_FLOW_DESC_STYLE'      },
  { headlineKeys: ['ONBOARDING_FLOW_HEADLINE_GOALS_1',      'ONBOARDING_FLOW_HEADLINE_GOALS_2'],      descKey: 'ONBOARDING_FLOW_DESC_GOALS'      },
  { headlineKeys: ['ONBOARDING_FLOW_HEADLINE_SOURCE_1',     'ONBOARDING_FLOW_HEADLINE_SOURCE_2'],     descKey: 'ONBOARDING_FLOW_DESC_SOURCE'     },
];

/* ── Reusable check glyph for selection indicators ── */
function CheckGlyph() {
  return (
    <svg aria-hidden="true" width="10" height="8" viewBox="0 0 10 8" fill="none">
      <path d="M1 4L3.5 6.5L9 1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ── Custom country dropdown with emoji flags ── */
function CountrySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t, locale } = useLabels();
  const label = (c: { name: string; code?: string }): string => {
    if (!c.code) return c.name === 'Other' ? t('ONBOARDING_FLOW_COUNTRY_OTHER') : c.name;
    if (locale === 'en') return c.name;
    try { return new Intl.DisplayNames([locale], { type: 'region' }).of(c.code) ?? c.name; } catch { return c.name; }
  };
  const [open, setOpen]   = useState(false);
  const [query, setQuery] = useState('');
  const containerRef      = useRef<HTMLDivElement>(null);
  const searchRef         = useRef<HTMLInputElement>(null);
  const triggerRef        = useRef<HTMLButtonElement>(null);

  const selected = COUNTRIES.find(c => c.name === value);
  const filtered = query
    ? COUNTRIES.filter(c => c.name.toLowerCase().includes(query.toLowerCase()) || label(c).toLowerCase().includes(query.toLowerCase()))
    : COUNTRIES;

  useEffect(() => {
    if (!open) { setQuery(''); return; }
    setTimeout(() => searchRef.current?.focus(), 50);
  }, [open]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(o => !o)}
        /* No aria-haspopup (QA, #1499): "true" means a role=menu popup, and this one is a
           search box and plain buttons - no menu, listbox or dialog role. aria-expanded
           alone is the accurate claim: this button shows and hides the panel below. */
        aria-expanded={open}
        /* Label AND value (QA, #1499): naming the button by its label alone
           dropped the chosen country, so a screen reader heard only "Country". */
        aria-labelledby="obw-country-label obw-country-value"
        className={`obw-select ${value ? 'is-selected' : 'is-empty'}`}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {selected ? (
            <>
              <span style={{ fontSize: '1.25rem', flexShrink: 0, lineHeight: 1 }}>{selected.flag}</span>
              <span id="obw-country-value" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label(selected)}</span>
            </>
          ) : (
            <span id="obw-country-value">{t('ONBOARDING_FLOW_SELECT_COUNTRY_PLACEHOLDER')}</span>
          )}
        </span>
        <svg
          aria-hidden="true"
          width="12" height="12" viewBox="0 0 12 12" fill="none"
          style={{ flexShrink: 0, opacity: 0.5, transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'none' }}
        >
          <path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="obw-menu">
          <div className="obw-menu-search">
            <input
              ref={searchRef}
              type="text"
              aria-label={t('ONBOARDING_FLOW_SEARCH_COUNTRY_PLACEHOLDER')}
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={t('ONBOARDING_FLOW_SEARCH_COUNTRY_PLACEHOLDER')}
              className="obw-input"
              style={{ padding: '8px 12px', fontSize: 'var(--fs-label)' }}
            />
          </div>
          <div className="obw-menu-list">
            {filtered.length === 0 ? (
              <div style={{ padding: 16, textAlign: 'center', fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('ONBOARDING_FLOW_NO_MATCH')}</div>
            ) : filtered.map(c => {
              const isActive = value === c.name;
              return (
                <button
                  key={c.name}
                  type="button"
                  className={`obw-menu-opt ${isActive ? 'is-selected' : ''}`}
                  aria-pressed={isActive}
                  /* Back to the picker button: closing the list removes the option that
                     had focus, which otherwise dropped it to <body> (QA, #1499). */
                  onClick={() => { onChange(c.name); setOpen(false); triggerRef.current?.focus(); }}
                >
                  <span style={{ fontSize: '1.125rem', lineHeight: 1, flexShrink: 0 }}>{c.flag}</span>
                  <span style={{ flex: 1 }}>{label(c)}</span>
                  {isActive && (
                    <svg aria-hidden="true" width="12" height="10" viewBox="0 0 12 10" fill="none" style={{ flexShrink: 0 }}>
                      <path d="M1 5L4.5 8.5L11 1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Selection row (radio-style) ── */
function OptionRow<T extends string>({ value, selected, label, sub, onClick }: {
  value: T; selected: T | null; label: string; sub?: string; onClick: (v: T) => void;
}) {
  const active = selected === value;
  return (
    <button type="button" className={`obw-row ${active ? 'is-selected' : ''}`} aria-pressed={active} onClick={() => onClick(value)}>
      <div className="obw-row-main">
        <div className="obw-row-label">{label}</div>
        {sub && <div className="obw-row-sub">{sub}</div>}
      </div>
      <span className="obw-ind">{active && <CheckGlyph />}</span>
    </button>
  );
}

/* ── Account size 2x2 grid ── */
function AcctGrid({ acct, setAcct }: { acct: Acct | null; setAcct: (v: Acct) => void }) {
  const { t } = useLabels();
  const opts: { value: Acct; labelKey: LabelKey }[] = [
    { value: '1k5k',     labelKey: 'ONBOARDING_FLOW_ACCT_1K_5K'     },
    { value: '5k25k',    labelKey: 'ONBOARDING_FLOW_ACCT_5K_25K'    },
    { value: '25k100k',  labelKey: 'ONBOARDING_FLOW_ACCT_25K_100K'  },
    { value: '100kplus', labelKey: 'ONBOARDING_FLOW_ACCT_100K_PLUS' },
  ];
  return (
    <div className="obw-grid" role="group" aria-labelledby="obw-acct-label">
      {opts.map(o => (
        <button
          key={o.value}
          type="button"
          className={`obw-tile ${acct === o.value ? 'is-selected' : ''}`}
          aria-pressed={acct === o.value}
          onClick={() => setAcct(o.value)}
        >
          {t(o.labelKey)}
        </button>
      ))}
    </div>
  );
}

/* ── Main onboarding component ── */
export default function OnboardingFlow({ onStartTour }: Props) {
  const { t }                       = useLabels();
  const { user }                    = useAuth();
  const { state, loaded, markDone } = useOnboarding();
  const { saveNow }                 = useSettings();

  const [step,        setStep]       = useState(0);
  const [saving,      setSaving]     = useState(false);
  // #1309 item 21: the profile save's failure used to be ignored - the wizard closed as if
  // done, then came back on the next load because nothing had been written.
  /* Which part did not save: the answers (settings), or the mark that setup is finished. The answers are kept once they are saved, so a retry sends only what is missing. */
  const [saveError,   setSaveError]  = useState<false | 'answers' | 'profile'>(false);
  const answersSavedRef = useRef(false);
  const [stillSaving, setStillSaving] = useState(false);
  const [displayName, setDisplayName]= useState('');
  const [country,     setCountry]    = useState('');
  /* 142v: the country starts as the one the browser says (its language's region, e.g. en-GB -> United Kingdom), when it is in the list; the customer can change it. Nothing is
     assumed when the browser gives no region. Set once, only while the field is still empty. */
  useEffect(() => {
    setCountry(prev => {
      if (prev) return prev;
      try {
        for (const lang of navigator.languages ?? [navigator.language]) {
          const region = new Intl.Locale(lang).region;   // only a region the browser really names ("en" alone says none)
          const hit = region ? COUNTRIES.find(c => c.code === region) : undefined;
          if (hit) return hit.name;
        }
      } catch { /* no usable language: the field stays empty */ }
      return prev;
    });
  }, []);
  const [acct,        setAcct]       = useState<Acct | null>(null);
  const [exp,         setExp]        = useState<Exp | null>(null);
  const [tradeStyle,  setTradeStyle] = useState<TradeStyle | null>(null);
  const [challenge,   setChallenge]  = useState<Challenge | null>(null);
  const [heard,       setHeard]      = useState<Heard | null>(null);

  // 142qa1: a reload part way through comes back to the same step with the answers given. Forgotten once the profile is saved.
  const untouched = step === 0 && !displayName && !country && !acct && !exp && !tradeStyle && !challenge && !heard;
  useFormDraft('setup-wizard', user?.id, { step, displayName, country, acct, exp, tradeStyle, challenge, heard }, (loaded && state.profileComplete) || untouched, kept => {
    setStep(Math.min(Math.max(Number(kept.step) || 0, 0), STEP_META.length - 1));
    setDisplayName(kept.displayName ?? ''); setCountry(kept.country ?? ''); setAcct(kept.acct ?? null); setExp(kept.exp ?? null);
    setTradeStyle(kept.tradeStyle ?? null); setChallenge(kept.challenge ?? null); setHeard(kept.heard ?? null);
  });

  // #1243: no universal dismiss exists here by design - the wizard is
  // required except for its final, optional step, which already has its own
  // Tab-reachable "skip this question" button (onClick={finish}, isLast &&
  // !saving only, further down). Escape is wired as a shortcut for exactly
  // that existing capability, not a new one - it no-ops on every earlier
  // step, same as the skip button not being rendered there. Hooks cannot
  // follow the early returns below (react-hooks/rules-of-hooks), so this
  // reads `step` directly rather than the `isLast` const computed after
  // them - same value, `finish` is a hoisted function declaration so it is
  // safe to reference here despite being defined later in the file.
  // #1309 item 4: `open` used to be a constant `true`, so the trap's setup ran once, at
  // mount - while the "Setting up your account" loading screen was showing. That screen
  // has no dialog ref, so the hook found no container, returned early, and (its effect
  // being keyed on `open` alone) never ran again once the real dialog rendered: focus was
  // never moved in, Tab could leave, Escape did nothing. Open it when the dialog itself
  // is what is on screen.
  const dialogOpen = !!user && !state.profileComplete && loaded;
  const dialogRef = useDialogFocusTrap<HTMLDivElement>(dialogOpen, () => {
    if (step === STEP_META.length - 1 && !saving) finish();
  });
  const stepRef  = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  // QA, #1499 (WCAG 2.4.3 / 2.4.11): Back is not rendered on step 0, and while saving Back
  // and Skip are removed and the main button is disabled. Whichever of those had focus
  // took it with them, so it fell to <body> and the next Tab reached the page under the
  // overlay. Put it back inside: on the dialog itself while saving (no control there can
  // act yet), otherwise on the current step's first control.
  useEffect(() => {
    const root = dialogRef.current;
    if (!dialogOpen || !root) return;
    const active = document.activeElement as HTMLElement | null;
    const lost = !active || active === document.body || (root.contains(active) && active.matches(':disabled'));
    if (!lost) return;
    if (saving) { root.focus(); return; }
    const first = stepRef.current?.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled])');
    (first ?? root).focus();
  }, [dialogRef, dialogOpen, step, saving]);

  // A failed save says so where focus is, not only through the live region (QA, #1499).
  // Keyed on the error alone, so it fires once per failure and never pulls focus back
  // when the user later moves between steps with the message still showing.
  useEffect(() => {
    if (saveError) alertRef.current?.focus();
  }, [saveError]);

  if (!user || state.profileComplete) return null;

  // `loaded` is a separate, async-resolved state (Supabase fetch to
  // user_onboarding) from `user` itself - while it's still resolving we don't
  // yet know whether to show the wizard. Returning null here let the
  // dashboard render fully underneath for that window, then this overlay
  // would snap in once the fetch finished, producing a visible flash for
  // brand-new signups. Block with the same full-screen backdrop instead so
  // nothing shows through.
  //
  // #1147: a brand-new signup hits this exact branch with zero context for
  // what a bare skeleton means - LoadingState's message is deliberately
  // sr-only (see that component's own comment), which is right for the ~26
  // warm-return call sites elsewhere but leaves a first-time user staring at
  // an unexplained shimmer. This is the one call site where the viewer has
  // never seen the product before, so it gets bespoke visible copy instead of
  // reusing LoadingState - that shared component stays sr-only everywhere else.
  if (!loaded) {
    return (
      <div className="obw-root obw-loading" role="status" aria-live="polite">
        <div className="obw-loading-spinner login-spinner-lg" aria-hidden="true" />
        <div className="obw-loading-title">{t('ONBOARDING_FLOW_PREPARING_TITLE')}</div>
        <div className="obw-loading-sub">{t('ONBOARDING_FLOW_PREPARING_SUB')}</div>
      </div>
    );
  }

  const meta   = STEP_META[step];
  const isLast = step === STEP_META.length - 1;
  const copy   = STEP_COPY[step];

  function canNext() {
    if (step === 0) return country !== '' && acct !== null;
    if (step === 1) return exp !== null;
    if (step === 2) return tradeStyle !== null;
    if (step === 3) return challenge !== null;
    return true; // step 4 (source) is always optional
  }

  /* A SAVE IS RETRIED FOR UP TO ABOUT 45 SECONDS (QA new-user recording, 2026-12-09: the last step failed on a fresh account). A cold or busy server answers late for a few seconds; three quick tries
     inside one second of each other gave up before it woke. QA measured the staging cold start at 28 s, so the budget is 45 s, and the page says "Still saving" after 5 s so the wait is not silent (PM, 2026-12-09). The wait between rounds grows from 1.5 s to 6 s, and each round is itself the provider's own three tries. */
  /* EVERY TRY HAS ITS OWN TIMEOUT, AND THE BUDGET IS A HARD DEADLINE (QA, #3133). A single try had none, so a server that answered after 50 seconds kept the customer on "Still saving" for two minutes and
     never showed the failure line. Now a try is given up after `tryMs` (or when the budget is spent, whichever is first) and counts as a failure; the answers stay in the form, and pressing the button
     again starts a fresh run (the answers are not re-sent once they have saved: answersSavedRef). An abandoned try may still land on the server later; that is harmless, it carries the same answers.
     `run` receives the try's signal so a request that can be cancelled is cancelled. */
  async function withRetry(run: (signal: AbortSignal) => Promise<boolean>, budgetMs = 45_000, tryMs = 15_000): Promise<boolean> {
    const start = Date.now();
    let wait = 1500;
    for (;;) {
      const left = budgetMs - (Date.now() - start);
      if (left <= 0) return false;
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), Math.min(tryMs, left));
      const ok = await Promise.race([
        run(ac.signal).catch(() => false),
        new Promise<boolean>(resolve => { ac.signal.addEventListener('abort', () => resolve(false)); }),
      ]);
      clearTimeout(timer);
      if (ok) return true;
      if (Date.now() - start + wait > budgetMs) return false;
      await new Promise(r => setTimeout(r, wait));
      wait = Math.min(wait * 2, 6000);
    }
  }

  async function finish() {
    if (saving) return;
    setSaving(true);
    setSaveError(false);
    setStillSaving(false);
    const slowTimer = setTimeout(() => setStillSaving(true), 5_000);
    const beginner = exp === 'lt6m' || exp === '6to12m' || tradeStyle === 'learning';
    const tfMap: Record<TradeStyle, '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d'> = {
      scalp: '5m', swing: '4h', both: '15m', learning: '15m',
    };
    const acctMap: Record<Acct, number> = {
      '1k5k': 2500, '5k25k': 10000, '25k100k': 50000, '100kplus': 150000,
    };
    /* THE ANSWERS ARE SAVED FIRST, AND THE PROFILE IS MARKED COMPLETE ONLY IF THAT SUCCEEDED (#1113, QA).
       This used to call `update()`, which returns at once and saves 800ms later, and then wrote `profile_complete: true` straight away.
       So a failed settings save left the account marked done with every answer missing: the wizard never came back and the answers
       were gone, with nothing said. `saveNow` waits for the save to land. If it fails, nothing is marked complete, the wizard stays on
       this step with the "Couldn't save your answers" line, and pressing the button again re-sends the same answers. */
    const sb = getSupabase();
    if (sb && user && !answersSavedRef.current) {
      const saved = await withRetry(signal => saveNow({
        beginner_mode:      beginner,
        display_name:       displayName || null,
        country:            country     || null,
        trading_experience: exp         ?? null,
        trading_style:      tradeStyle  ?? null,
        trading_challenge:  challenge   ?? null,
        how_heard:          heard       ?? null,
        ...(acct       ? { account_size: acctMap[acct]      } : {}),
        ...(tradeStyle ? { default_tf:   tfMap[tradeStyle]  } : {}),
      }, signal));
      if (!saved) {
        console.error('[onboarding] settings save failed, profile not marked complete');
        setSaveError('answers');
        clearTimeout(slowTimer); setStillSaving(false);
        setSaving(false);
        return;
      }
      answersSavedRef.current = true;
    }
    if (sb && user) {
      /* Stay on the last step, say so, and let them try again. Marking it done anyway is what made the wizard reappear later with no explanation. */
      const marked = await withRetry(async (signal) => {
        try {
          const { error } = await sb.from(T.user_onboarding).upsert(
            { user_id: user.id, profile_complete: true, updated_at: new Date().toISOString() },
            { onConflict: 'user_id' },
          ).abortSignal(signal);
          if (error) throw error;
          return true;
        } catch (e) {
          console.error('[onboarding] profile save failed:', e);
          return false;
        }
      });
      if (!marked) {
        setSaveError('profile');
        clearTimeout(slowTimer); setStillSaving(false);
        setSaving(false);
        return;
      }
    }
    clearTimeout(slowTimer);
    markDone('profileComplete');
    onStartTour();
  }

  function goNext() {
    if (step < STEP_META.length - 1) setStep(s => s + 1);
    else finish();
  }

  function goBack() {
    setStep(s => s - 1);
  }

  return (
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" className="obw-root">

      {/* ── Segmented progress bar ── */}
      <div className="obw-progress">
        {STEP_META.map((s, i) => (
          <div key={s.key} className={`obw-seg ${i < step ? 'is-done' : ''} ${i === step ? 'is-active' : ''}`}>
            <div className="obw-seg-track"><span className="obw-seg-fill" /></div>
            <div className="obw-seg-label">{t(s.labelKey)}</div>
          </div>
        ))}
      </div>

      {/* ── Centered content ── */}
      <div className="obw-main">
        <div className="obw-panel">
          <div key={step} ref={stepRef} className="obw-step">
            {/* Step meta */}
            <div className="obw-eyebrow">
              <span className="k">{t('ONBOARDING_FLOW_STEP_PREFIX', { num: String(step + 1).padStart(2, '0') })}</span>
              <span className="d">/ {String(STEP_META.length).padStart(2, '0')}</span>
              <span className="d">- {t(meta.labelKey).toUpperCase()}</span>
            </div>

            {/* Headline */}
            <h1 className="obw-headline">
              {copy.headlineKeys.map((k, i) => (
                <span key={i} style={{ display: 'block' }} className={i === copy.headlineKeys.length - 1 ? 'accent' : undefined}>
                  {t(k)}
                </span>
              ))}
            </h1>
            <div className="obw-desc">{t(copy.descKey)}</div>

            {/* ── Step 0: Profile ── */}
            {step === 0 && (
              <>
                {/* Signing in with an address that has no account makes one (magic link, Google): the first step says which address it is for. */}
                {user?.email && <div className="obw-desc" data-testid="obw-new-account">{t('ONBOARDING_FLOW_NEW_ACCOUNT', { email: user.email })}</div>}
                <div style={{ marginBottom: 'var(--space-4)' }}>
                  <label className="obw-label" htmlFor="obw-display-name">
                    {t('ONBOARDING_FLOW_DISPLAY_NAME_LABEL')} <span className="opt">{t('ONBOARDING_FLOW_OPTIONAL')}</span>
                  </label>
                  <input
                    id="obw-display-name"
                    type="text"
                    value={displayName}
                    onChange={e => setDisplayName(e.target.value)}
                    placeholder={t('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER')}
                    maxLength={32}
                    className="obw-input"
                  />
                  <div style={{
                    marginTop: 6, textAlign: 'right', fontFamily: 'var(--font-mono), monospace',
                    fontSize: 'var(--fs-caption)', color: 'var(--txt3)',
                  }}>
                    {displayName.length}/32
                  </div>
                </div>

                <div style={{ marginBottom: 'var(--space-5)' }}>
                  <label className="obw-label" id="obw-country-label">{t('ONBOARDING_FLOW_COUNTRY_LABEL')}</label>
                  <CountrySelect value={country} onChange={setCountry} />
                </div>

                <div>
                  <label className="obw-label" id="obw-acct-label">{t('ONBOARDING_FLOW_ACCOUNT_RANGE_LABEL')}</label>
                  <AcctGrid acct={acct} setAcct={setAcct} />
                </div>
              </>
            )}

            {/* ── Step 1: Experience ── */}
            {step === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                <OptionRow<Exp> value="lt6m"   selected={exp} label={t('ONBOARDING_FLOW_EXP_LT6M_LABEL')}   sub={t('ONBOARDING_FLOW_EXP_LT6M_SUB')}   onClick={setExp} />
                <OptionRow<Exp> value="6to12m" selected={exp} label={t('ONBOARDING_FLOW_EXP_6TO12M_LABEL')} sub={t('ONBOARDING_FLOW_EXP_6TO12M_SUB')} onClick={setExp} />
                <OptionRow<Exp> value="1to3y"  selected={exp} label={t('ONBOARDING_FLOW_EXP_1TO3Y_LABEL')}  sub={t('ONBOARDING_FLOW_EXP_1TO3Y_SUB')}  onClick={setExp} />
                <OptionRow<Exp> value="3plus"  selected={exp} label={t('ONBOARDING_FLOW_EXP_3PLUS_LABEL')}  sub={t('ONBOARDING_FLOW_EXP_3PLUS_SUB')}  onClick={setExp} />
              </div>
            )}

            {/* ── Step 2: Style ── */}
            {step === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                <OptionRow<TradeStyle> value="scalp"    selected={tradeStyle} label={t('ONBOARDING_FLOW_STYLE_SCALP_LABEL')}    sub={t('ONBOARDING_FLOW_STYLE_SCALP_SUB')}    onClick={setTradeStyle} />
                <OptionRow<TradeStyle> value="swing"    selected={tradeStyle} label={t('ONBOARDING_FLOW_STYLE_SWING_LABEL')}    sub={t('ONBOARDING_FLOW_STYLE_SWING_SUB')}    onClick={setTradeStyle} />
                <OptionRow<TradeStyle> value="both"     selected={tradeStyle} label={t('ONBOARDING_FLOW_STYLE_BOTH_LABEL')}     sub={t('ONBOARDING_FLOW_STYLE_BOTH_SUB')}     onClick={setTradeStyle} />
                <OptionRow<TradeStyle> value="learning" selected={tradeStyle} label={t('ONBOARDING_FLOW_STYLE_LEARNING_LABEL')} sub={t('ONBOARDING_FLOW_STYLE_LEARNING_SUB')} onClick={setTradeStyle} />
              </div>
            )}

            {/* ── Step 3: Goals ── */}
            {step === 3 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                <OptionRow<Challenge> value="read_signals"    selected={challenge} label={t('ONBOARDING_FLOW_CHALLENGE_SIGNALS_LABEL')}    sub={t('ONBOARDING_FLOW_CHALLENGE_SIGNALS_SUB')}    onClick={setChallenge} />
                <OptionRow<Challenge> value="entry_exit"      selected={challenge} label={t('ONBOARDING_FLOW_CHALLENGE_ENTRY_EXIT_LABEL')} sub={t('ONBOARDING_FLOW_CHALLENGE_ENTRY_EXIT_SUB')} onClick={setChallenge} />
                <OptionRow<Challenge> value="risk_management" selected={challenge} label={t('ONBOARDING_FLOW_CHALLENGE_RISK_LABEL')}       sub={t('ONBOARDING_FLOW_CHALLENGE_RISK_SUB')}       onClick={setChallenge} />
                <OptionRow<Challenge> value="discipline"      selected={challenge} label={t('ONBOARDING_FLOW_CHALLENGE_DISCIPLINE_LABEL')} sub={t('ONBOARDING_FLOW_CHALLENGE_DISCIPLINE_SUB')} onClick={setChallenge} />
              </div>
            )}

            {/* ── Step 4: Source ── */}
            {step === 4 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                {([
                  ['social',  'ONBOARDING_FLOW_SOURCE_SOCIAL'],
                  ['youtube', 'ONBOARDING_FLOW_SOURCE_YOUTUBE'],
                  ['tiktok',  'ONBOARDING_FLOW_SOURCE_TIKTOK'],
                  ['search',  'ONBOARDING_FLOW_SOURCE_SEARCH'],
                  ['word',    'ONBOARDING_FLOW_SOURCE_WORD'],
                  ['other',   'ONBOARDING_FLOW_SOURCE_OTHER'],
                ] as [Heard, LabelKey][]).map(([val, labelKey]) => (
                  <button
                    key={val}
                    type="button"
                    className={`obw-chip ${heard === val ? 'is-selected' : ''}`}
                    aria-pressed={heard === val}
                    onClick={() => setHeard(val)}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ── Navigation ── */}
          <div className="obw-nav">
            {step > 0 && !saving && (
              <button type="button" className="obw-btn obw-btn-back" onClick={goBack}>
                {t('ONBOARDING_FLOW_BACK')}
              </button>
            )}
            <button
              type="button"
              className="obw-btn obw-btn-next"
              onClick={goNext}
              disabled={!canNext() || saving}
            >
              {saving ? t('ONBOARDING_FLOW_SAVING') : isLast ? t('ONBOARDING_FLOW_LAUNCH_DASHBOARD2') : t('ONBOARDING_FLOW_CONTINUE2')}
            </button>
          </div>

          {/* A slow server (a cold start can take about 30 s): a calm line instead of a silent wait; the answers stay in the page. */}
          {saving && stillSaving && (
            <div role="status" style={{ marginTop: 'var(--space-3)', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textAlign: 'center' }}>
              {t('ONBOARDING_FLOW_STILL_SAVING')}
            </div>
          )}

          {saveError && (
            <div ref={alertRef} tabIndex={-1} role="alert" style={{ marginTop: 'var(--space-3)', fontSize: 'var(--fs-caption)', color: 'var(--red)', textAlign: 'center' }}>
              {saveError === 'profile' ? t('ONBOARDING_FLOW_FINISH_FAILED') : t('ONBOARDING_FLOW_SAVE_FAILED')}
            </div>
          )}

          {isLast && !saving && (
            <button type="button" className="obw-skip" onClick={finish}>
              {t('ONBOARDING_FLOW_SKIP_QUESTION2')}
            </button>
          )}
        </div>
      </div>

      {/* ── Footer: disclaimer + legal links ── */}
      <footer className="obw-footer">
        <p className="obw-footer-disc">
          {t('ONBOARDING_FLOW_FOOTER_DISCLAIMER')}
        </p>
        <div className="obw-footer-links">
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="obw-footer-link">{t('ONBOARDING_FLOW_FOOTER_TERMS')}</a>
          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="obw-footer-link">{t('ONBOARDING_FLOW_FOOTER_PRIVACY')}</a>
          <a href="/disclaimer" target="_blank" rel="noopener noreferrer" className="obw-footer-link">{t('ONBOARDING_FLOW_FOOTER_DISCLAIMER_LINK')}</a>
        </div>
        <div className="obw-footer-copy">{t('ONBOARDING_FLOW_FOOTER_COPYRIGHT', { year: String(new Date().getFullYear()) })}</div>
      </footer>
    </div>
  );
}
