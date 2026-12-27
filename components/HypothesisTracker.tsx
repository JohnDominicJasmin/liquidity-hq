'use client';
import { useUndoDelete } from '@/components/UndoToast';
import { putBack } from '@/lib/undoRestore';
import ConfirmDialog from '@/components/ConfirmDialog';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { useFormDraft } from '@/lib/useFormDraft';
import { LockedFeatureCard, EntitlementUnknownCard } from './UpgradeGateModal';
import { getAuthToken } from '@/lib/supabase';
import { fetchStateFromResult, isConfirmedEmpty, type FetchState } from '@/lib/fetchState';
import EmptyState from '@/components/EmptyState';
import { withAlpha } from '@/lib/color';
import LoadingState from '@/components/LoadingState';
import { useLabels } from '@/lib/labels';
import { reportShownError } from '@/lib/shownErrors';
import { apiErrorText } from '@/lib/apiErrorText';
import { aiErrorText } from '@/lib/aiErrorText';
import type { LabelKey } from '@/lib/labelKeys';
import { TEXT_LIMITS } from '@/lib/ownRowLimits';
import AiDisclaimer from '@/components/AiDisclaimer';
import { dateLocale } from '@/lib/dateLocale';

interface Hypothesis {
  id: string;
  title: string;
  hypothesis: string;
  acceptance_criteria: string[];
  status: 'active' | 'confirmed' | 'disconfirmed' | 'expired';
  grok_verdict: string | null;
  grok_reasoning: string | null;
  grok_evidence_assessment: string | null;
  grok_confidence: string | null;
  grok_next_check: string | null;
  grok_last_run: string | null;
  target_date: string | null;
  created_at: string;
}

interface Evidence {
  id: string;
  hypothesis_id: string;
  type: 'supporting' | 'against' | 'neutral';
  content: string;
  source: string | null;
  created_at: string;
}

const STATUS_META: Record<string, { labelKey: LabelKey; col: string; bg: string }> = {
  active:        { labelKey: 'HYPOTHESIS_TRACKER_STATUS_ACTIVE',       col: '#1a7aff', bg: 'rgba(26,122,255,0.12)' },
  confirmed:     { labelKey: 'HYPOTHESIS_TRACKER_STATUS_CONFIRMED',    col: 'var(--green-2)', bg: 'rgba(52,211,153,0.12)' },
  disconfirmed:  { labelKey: 'HYPOTHESIS_TRACKER_STATUS_DISCONFIRMED', col: 'var(--red)', bg: 'rgba(248,113,113,0.12)' },
  expired:       { labelKey: 'HYPOTHESIS_TRACKER_STATUS_EXPIRED',      col: 'var(--txt-dim)', bg: 'rgba(148,163,184,0.10)' },
};

const VERDICT_META: Record<string, { col: string }> = {
  CONFIRMED:    { col: 'var(--green-2)' },
  DISCONFIRMED: { col: 'var(--red)' },
  UNCLEAR:      { col: 'var(--amber)' },
};

/* M6 (PM's review, 2026-12-25): the stored verdict codes are shown in the page's language; an unknown code is shown as it is. */
const VERDICT_LABEL: Record<string, LabelKey> = { CONFIRMED: 'HYPOTHESIS_VERDICT_CONFIRMED', DISCONFIRMED: 'HYPOTHESIS_VERDICT_DISCONFIRMED', UNCLEAR: 'HYPOTHESIS_VERDICT_UNCLEAR' };

const EV_META: Record<string, { icon: string; col: string; labelKey: LabelKey }> = {
  supporting: { icon: '↑', col: 'var(--green-2)', labelKey: 'HYPOTHESIS_TRACKER_EV_SUPPORTING' },
  against:    { icon: '↓', col: 'var(--red)', labelKey: 'HYPOTHESIS_TRACKER_EV_AGAINST' },
  neutral:    { icon: '→', col: 'var(--txt-dim)', labelKey: 'HYPOTHESIS_TRACKER_EV_NEUTRAL' },
};

function fmtDate(iso: string, loc: string | undefined) {
  return new Date(iso).toLocaleDateString(loc, { month: 'short', day: 'numeric', year: '2-digit' });
}

async function apiFetch(path: string, opts?: RequestInit) {
  // getAuthToken(), not a raw getSession() - #1168.
  const token = await getAuthToken();
  return fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}`, ...(opts?.headers ?? {}) },
  });
}

export default function HypothesisTracker() {
  const { user, entitlementStatus, entitlementsLoading, retryEntitlements, loading: authLoading } = useAuth();
  const { t, locale } = useLabels();
  const router = useRouter();
  const [hypotheses, setHypotheses] = useState<Hypothesis[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [evidenceState, setEvidenceState] = useState<Record<string, FetchState<Evidence[]>>>({});
  const undo = useUndoDelete();
  const [showCreate, setShowCreate] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  // Set when the server refuses the analysis with a Pro gate, so entitlement
  // lapsing mid-session (a trial ending while the page is open) swaps in the
  // same locked card instead of a button that quietly does nothing.
  const [proLocked, setProLocked] = useState(false);
  // #1263: entitlementStatus also reads 'not_entitled' while the plan is still
  // LOADING, and authLoading ends before that read does - waiting on
  // authLoading alone showed a Pro or trial account the locked card for the
  // plan-load window. Same guard as the Arena's timeframe clamp: lock on the
  // answer, not the placeholder. Until then the button renders as it already
  // did during authLoading, and runAnalysis leaves it to the server.
  const confirmedNotEntitled = !entitlementsLoading && !authLoading && entitlementStatus === 'not_entitled';

  // Create form state
  const [cfTitle, setCfTitle] = useState('');
  const [cfHypothesis, setCfHypothesis] = useState('');
  const [cfCriteria, setCfCriteria] = useState(['', '', '']);
  const [cfTargetDate, setCfTargetDate] = useState('');
  /* 142at: an unsent hypothesis is kept across leaving the page. */
  useFormDraft('hypothesis-new', user?.id, { title: cfTitle, hypothesis: cfHypothesis, criteria: cfCriteria, targetDate: cfTargetDate },
    !cfTitle && !cfHypothesis && !cfTargetDate && cfCriteria.every(c => !c), kept => {
      setCfTitle(kept.title); setCfHypothesis(kept.hypothesis); setCfCriteria(kept.criteria); setCfTargetDate(kept.targetDate);
      setShowCreate(true);
    });
  const [cfSaving, setCfSaving] = useState(false);
  const [cfError, setCfError] = useState('');
  const [hypError, setHypError] = useState('');
  /* Reported from here, not from the retry helper: the network line is the only one this page words itself (the others are the server's own text), and it shows only after the quiet retries gave up. */
  useEffect(() => { if (hypError && hypError === t('HYPOTHESIS_TRACKER_NETWORK_ERROR')) reportShownError('tracking', 'HYPOTHESIS_TRACKER_NETWORK_ERROR', { source: 'network' }); }, [hypError, t]);

  // Evidence form state
  const [evType, setEvType] = useState<'supporting' | 'against' | 'neutral'>('supporting');
  const [evContent, setEvContent] = useState('');
  const [evSource, setEvSource] = useState('');
  const [evSaving, setEvSaving] = useState(false);
  /* M1, M2 (release review): a check or a save that did not go through says so on its card, in the spot of the button that was pressed. */
  const [cardError, setCardError] = useState<{ id: string; where: 'analysis' | 'evidence' | 'card'; text: string } | null>(null);
  /* M1: an answer the route could not store (saved: false) is still shown, since the use is spent; it stands over the stored card until a reload. */
  const [unsavedAnswer, setUnsavedAnswer] = useState<Partial<Hypothesis> & { id: string } | null>(null);
  /* M2: a half-written piece of evidence is kept per hypothesis until it is saved, so opening or closing a card no longer wipes it. */
  const evDraftsRef = useRef<Record<string, { content: string; source: string }>>({});
  /* PM's review of #3615: the card open NOW (a save that finishes after the trader opened another card must not clear that card's boxes). */
  const expandedRef = useRef<string | null>(null);
  useEffect(() => { expandedRef.current = expandedId; }, [expandedId]);

  /* A FAILED READ IS RETRIED QUIETLY, twice (3 s, then 10 s), with the loading state kept, before the error line and its Retry button show. One failed
     read (a token not ready, a network blip) is the common case. */
  const hypAttempt = useRef(0);
  const hypTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fetchHypRef = useRef<() => void>(() => {});
  useEffect(() => () => { if (hypTimer.current) clearTimeout(hypTimer.current); }, []);

  const fetchHypotheses = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    let retrying = false;
    /* True when a quiet retry was scheduled; false when the retries are used up and the error line is set. */
    const failRead = (): boolean => {
      if (hypAttempt.current < 2) {
        hypTimer.current = setTimeout(() => fetchHypRef.current(), hypAttempt.current === 0 ? 3_000 : 10_000);
        hypAttempt.current += 1;
        return true;
      }
      setHypError(t('HYPOTHESIS_TRACKER_NETWORK_ERROR'));
      return false;
    };
    try {
      const res = await apiFetch('/api/hypotheses');
      if (!res.ok) {
        // A failed/timed-out read must not silently overwrite a real list
        // with an empty one - same defect shape as loadPriceAlerts, #1168.
        retrying = failRead();
        return;
      }
      const json = await res.json() as { hypotheses?: Hypothesis[]; error?: string };
      hypAttempt.current = 0;
      setHypError('');
      setHypotheses(json.hypotheses ?? []);
    } catch {
      retrying = failRead();
    } finally {
      if (!retrying) setLoading(false);
    }
  }, [user, t]);
  useEffect(() => { fetchHypRef.current = fetchHypotheses; });

  useEffect(() => { fetchHypotheses(); }, [fetchHypotheses]);

  // #1342: "never fetched," "in flight" and "failed" used to collapse into
  // the same `evidenceMap[id] ?? []` empty render (found on #1345, before
  // this fix - see that PR). Loading and error are now distinct states, so
  // a failed read shows a retry, not a false "no evidence logged yet."
  const fetchEvidence = useCallback(async (id: string) => {
    setEvidenceState(prev => ({ ...prev, [id]: { status: 'loading' } }));
    let result: { ok: true; data: Evidence[] } | { ok: false; message: string };
    try {
      const res = await apiFetch(`/api/hypotheses/${id}/evidence`);
      if (!res.ok) {
        result = { ok: false, message: t('HYPOTHESIS_TRACKER_EVIDENCE_ERROR') };
      } else {
        const json = await res.json() as { evidence?: Evidence[] };
        result = { ok: true, data: json.evidence ?? [] };
      }
    } catch {
      result = { ok: false, message: t('HYPOTHESIS_TRACKER_EVIDENCE_ERROR') };
    }
    setEvidenceState(prev => ({ ...prev, [id]: fetchStateFromResult(result) }));
  }, [t]);

  const toggleExpand = useCallback(async (id: string) => {
    if (expandedId) evDraftsRef.current[expandedId] = { content: evContent, source: evSource };   // M2: the open card's draft is kept
    if (expandedId === id) { setExpandedId(null); return; }
    setExpandedId(id);
    const draft = evDraftsRef.current[id];
    setEvContent(draft?.content ?? '');
    setEvSource(draft?.source ?? '');
    if (!evidenceState[id]) await fetchEvidence(id);
  }, [expandedId, evidenceState, fetchEvidence, evContent, evSource]);

  /* 142cn: a half-written piece of evidence comes back too, with its hypothesis open. */
  useFormDraft('hypothesis-evidence', user?.id, { id: expandedId, type: evType, content: evContent, source: evSource }, !expandedId || (!evContent && !evSource), kept => {
    if (!kept.id) return;
    setExpandedId(kept.id); setEvType(kept.type); setEvContent(kept.content); setEvSource(kept.source);
    void fetchEvidence(kept.id);
  });

  const createHypothesis = async () => {
    if (!cfTitle.trim() || !cfHypothesis.trim()) return;
    setCfSaving(true);
    setCfError('');
    try {
      const res = await apiFetch('/api/hypotheses', {
        method: 'POST',
        body: JSON.stringify({
          title: cfTitle,
          hypothesis: cfHypothesis,
          acceptance_criteria: cfCriteria.filter(c => c.trim()),
          target_date: cfTargetDate || undefined,
        }),
      });
      if (res.ok) {
        setCfTitle(''); setCfHypothesis(''); setCfCriteria(['', '', '']); setCfTargetDate('');
        setShowCreate(false);
        await fetchHypotheses();
      } else {
        const e = await res.json().catch(() => ({})) as { error?: string };
        setCfError(apiErrorText(t, res.status, undefined, e.error, 'HYPOTHESIS_TRACKER_SAVE_ERROR_FALLBACK'));
      }
    } catch {
      setCfError(t('HYPOTHESIS_TRACKER_NETWORK_ERROR'));
    } finally { setCfSaving(false); }
  };

  // Asked first with our own dialog (OWNER-RULES 30); the delete itself runs when it is confirmed.
  const [confirmHypothesisId, setConfirmHypothesisId] = useState<string | null>(null);
  const deleteHypothesis = (id: string) => setConfirmHypothesisId(id);
  const doDeleteHypothesis = async (id: string) => {
    setCardError(null);
    const res = await apiFetch(`/api/hypotheses/${id}`, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) {
      setHypotheses(prev => prev.filter(h => h.id !== id));
      if (expandedId === id) setExpandedId(null);
    } else setCardError({ id, where: 'card', text: res ? t('TG_BOT_SAVE_FAILED') : t('HYPOTHESIS_TRACKER_NETWORK_ERROR') });   // M2: a refused delete says so
  };

  const updateStatus = async (id: string, status: string) => {
    setCardError(null);
    const res = await apiFetch(`/api/hypotheses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }).catch(() => null);
    if (res?.ok) {
      setHypotheses(prev => prev.map(h => h.id === id ? { ...h, status: status as Hypothesis['status'] } : h));
    } else setCardError({ id, where: 'card', text: res ? t('TG_BOT_SAVE_FAILED') : t('HYPOTHESIS_TRACKER_NETWORK_ERROR') });   // M2: a refused status change says so
  };

  const addEvidence = async (hypothesisId: string) => {
    if (!evContent.trim()) return;
    setEvSaving(true);
    setCardError(null);
    try {
      const res = await apiFetch(`/api/hypotheses/${hypothesisId}/evidence`, {
        method: 'POST',
        body: JSON.stringify({ type: evType, content: evContent, source: evSource || undefined }),
      });
      if (res.ok) {
        if (expandedRef.current === hypothesisId) { setEvContent(''); setEvSource(''); }   // only the boxes of the card that was saved
        delete evDraftsRef.current[hypothesisId];   // M2: saved, so the draft goes
        await fetchEvidence(hypothesisId);
      } else setCardError({ id: hypothesisId, where: 'evidence', text: t('TG_BOT_SAVE_FAILED') });   // M2: a refused save says so; the text stays in the box
    } catch {
      setCardError({ id: hypothesisId, where: 'evidence', text: t('HYPOTHESIS_TRACKER_NETWORK_ERROR') });
    } finally { setEvSaving(false); }
  };

  const deleteEvidence = (hypothesisId: string, evidenceId: string) => {
    const cur = evidenceState[hypothesisId];
    if (cur?.status !== 'ready') return;
    const index = cur.data.findIndex(e => e.id === evidenceId);
    const item = cur.data[index];
    if (!item) return;
    // Only this row goes back (at its old place) when it is undone or the server refuses; evidence added in the meantime stays.
    const putItBack = () => setEvidenceState(prev => {
      const now = prev[hypothesisId];
      return now?.status === 'ready' ? { ...prev, [hypothesisId]: { ...now, data: putBack(now.data, item, index, e => e.id) } } : prev;
    });
    /* SENT NOW, NOT WHEN THE UNDO RUNS OUT (PM, 2026-12-26): a delete sent as the page closed could be lost (QA run 51863563398) and the evidence came back. Off the screen and
       deleted on the server at once; a refused delete puts it back. The delete answers with the row sealed (lib/undoSeal.ts), and Undo sends that back (PATCH): same id and time,
       so it returns to its place. A refused or failed put-back says so and the evidence stays deleted. */
    setEvidenceState(prev => ({ ...prev, [hypothesisId]: { status: 'ready', data: cur.data.filter(e => e.id !== evidenceId) } }));
    const sent: Promise<string | null | false> = (async () => {
      const res = await apiFetch(`/api/hypotheses/${hypothesisId}/evidence?evidenceId=${evidenceId}`, { method: 'DELETE' }).catch(() => null);
      if (!res?.ok) { putItBack(); return false; }
      const d = await res.json().catch(() => ({})) as { restore?: unknown };
      return typeof d.restore === 'string' ? d.restore : null;
    })();
    undo.start(() => sent.then(() => undefined), () => { void (async () => {
      const restore = await sent;   // Undo before the delete answered: its answer first
      if (restore === false) return;   // the delete was refused: the row is already back
      const res = restore ? await apiFetch(`/api/hypotheses/${hypothesisId}/evidence`, { method: 'PATCH', body: JSON.stringify({ restore }) }).catch(() => null) : null;
      if (res?.ok) putItBack();
      else setCardError({ id: hypothesisId, where: 'evidence', text: t('UNDO_FAILED') });
    })(); }, 'evidence');
  };

  const runAnalysis = async (id: string) => {
    // The analysis endpoint is Pro-only (403 PRO_REQUIRED), so a free user's
    // click never reaches it - show the locked card instead of a round trip.
    // 'unknown' is NOT intercepted here (#1119): we can't confirm they are
    // locked out, so the honest thing is to let the real request answer -
    // the PRO_REQUIRED check two lines down is the safety net either way.
    // Same for a plan still loading (#1263): 'not_entitled' is only its
    // placeholder then.
    if (confirmedNotEntitled) { setProLocked(true); return; }
    setAnalyzingId(id);
    setCardError(null);
    try {
      const res = await apiFetch(`/api/hypotheses/${id}/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locale }) });
      const json = await res.json().catch(() => ({})) as {
        verdict?: string; status?: string; error?: string; code?: string; saved?: boolean;
        evidence_assessment?: string; confidence?: string | number; next_check?: string; full_analysis?: string;
      };
      if (res.status === 403 && json.error === 'PRO_REQUIRED') { setProLocked(true); return; }
      /* M1: a daily limit, an AI error or any other refusal says so (the AI's own wording rules, lib/aiErrorText.ts). */
      if (!res.ok || !json.verdict) { setCardError({ id, where: 'analysis', text: aiErrorText(t, res, json, 'AI_ERR_UNAVAILABLE_PLAIN', locale) }); return; }
      if (json.saved === false) {
        /* M1: the answer was given but not stored: shown as it came, over the stored card. */
        setUnsavedAnswer({
          id, grok_verdict: json.verdict, grok_reasoning: json.evidence_assessment ?? null, grok_evidence_assessment: json.full_analysis ?? null,
          grok_confidence: json.confidence != null ? String(json.confidence) : null, grok_next_check: json.next_check ?? null, grok_last_run: new Date().toISOString(),
        });
        return;
      }
      setUnsavedAnswer(prev => (prev?.id === id ? null : prev));
      await fetchHypotheses();
      // re-fetch evidence so the expanded card reflects any DB changes
      await fetchEvidence(id);
    } catch {
      setCardError({ id, where: 'analysis', text: t('HYPOTHESIS_TRACKER_NETWORK_ERROR') });   // M1: no network
    } finally { setAnalyzingId(null); }
  };

  /* WHILE THE SESSION IS BEING READ THE TRACKER SAYS NOTHING (it held the user as 'no user' and told a signed-in visitor to sign in until the read ended): the space is held, the words come only when the answer is no. */
  if (authLoading && !user) return <div aria-busy="true" style={{ minHeight: 96 }} />;
  if (!user) {
    return (
      <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--txt3)', fontSize: 'var(--fs-label)' }}>
        {t('HYPOTHESIS_TRACKER_SIGN_IN_PROMPT')}
      </div>
    );
  }

  return (
    // lhq-private: the user's own written hypotheses - same class of content as
    // a trade's notes. Masked in session replay, see lib/sessionRecording.ts.
    <div className="lhq-private">
      {undo.node}
      <ConfirmDialog
        open={confirmHypothesisId !== null}
        title={t('HYPOTHESIS_TRACKER_DELETE_CONFIRM')}
        keepLabel={t('HYPOTHESIS_TRACKER_CONFIRM_KEEP_BUTTON')}
        confirmLabel={t('HYPOTHESIS_TRACKER_CONFIRM_DELETE_BUTTON')}
        onCancel={() => setConfirmHypothesisId(null)}
        onConfirm={() => { const id = confirmHypothesisId; setConfirmHypothesisId(null); if (id) void doDeleteHypothesis(id); }}
      />
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)' }}>
            {t('HYPOTHESIS_TRACKER_TITLE')}
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>
            {t('HYPOTHESIS_TRACKER_SUBTITLE')}
          </div>
        </div>
        <button
          onClick={() => setShowCreate(v => !v)}
          style={{
            background: showCreate ? 'var(--bg2)' : 'rgba(26,122,255,0.2)',
            border: '0.5px solid rgba(26,122,255,0.4)',
            borderRadius: 7,
            padding: '6px 12px',
            fontSize: 'var(--fs-caption)',
            fontWeight: 700,
            color: 'var(--accent)',
            cursor: 'pointer',
          }}
        >
          {showCreate ? t('HYPOTHESIS_TRACKER_CANCEL_BUTTON') : t('HYPOTHESIS_TRACKER_NEW_BUTTON')}
        </button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div style={{
          background: 'var(--bg2)',
          border: '0.5px solid rgba(26,122,255,0.3)',
          borderRadius: 10,
          padding: '14px',
          marginBottom: 14,
        }}>
          <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--accent)', marginBottom: 12 }}>{t('HYPOTHESIS_TRACKER_FORM_HEADING')}</div>

          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 4, fontWeight: 600 }}>{t('HYPOTHESIS_TRACKER_TITLE_FIELD_LABEL')}</div>
            <input
              value={cfTitle}
              maxLength={TEXT_LIMITS.hypothesisTitle}
              onChange={e => setCfTitle(e.target.value)}
              placeholder={t('HYPOTHESIS_TRACKER_TITLE_PLACEHOLDER')}
              style={inputStyle}
            />
          </div>

          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 4, fontWeight: 600 }}>
              {t('HYPOTHESIS_TRACKER_THESIS_FIELD_LABEL')}
            </div>
            <textarea
              value={cfHypothesis}
              maxLength={TEXT_LIMITS.hypothesis}
              onChange={e => setCfHypothesis(e.target.value)}
              placeholder={t('HYPOTHESIS_TRACKER_THESIS_PLACEHOLDER')}
              rows={3}
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
            />
          </div>

          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 4, fontWeight: 600 }}>
              {t('HYPOTHESIS_TRACKER_CRITERIA_FIELD_LABEL')}
            </div>
            {cfCriteria.map((c, i) => (
              <input
                key={i}
                value={c}
                maxLength={TEXT_LIMITS.criterion}
                onChange={e => setCfCriteria(prev => prev.map((x, j) => j === i ? e.target.value : x))}
                placeholder={t('HYPOTHESIS_TRACKER_CRITERION_PLACEHOLDER', { n: i + 1 })}
                style={{ ...inputStyle, marginBottom: 6 }}
              />
            ))}
            <button
              onClick={() => setCfCriteria(prev => [...prev, ''])}
              style={ghostBtnStyle}
            >
              {t('HYPOTHESIS_TRACKER_ADD_CRITERION_BUTTON')}
            </button>
          </div>

          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 4, fontWeight: 600 }}>
              {t('HYPOTHESIS_TRACKER_TARGET_DATE_LABEL')}
            </div>
            <input
              type="date"
              value={cfTargetDate}
              onChange={e => setCfTargetDate(e.target.value)}
              style={{ ...inputStyle, width: 'auto' }}
            />
          </div>

          {cfError && (
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 8 }}>{cfError}</div>
          )}
          <button
            onClick={createHypothesis}
            disabled={cfSaving || !cfTitle.trim() || !cfHypothesis.trim()}
            style={primaryBtnStyle(cfSaving || !cfTitle.trim() || !cfHypothesis.trim())}
          >
            {cfSaving ? t('HYPOTHESIS_TRACKER_SAVING') : t('HYPOTHESIS_TRACKER_SAVE_BUTTON')}
          </button>
        </div>
      )}

      {/* List */}
      {hypError && !loading && hypotheses.length === 0 && (
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
          {hypError}
          <button
            onClick={fetchHypotheses}
            style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', background: 'transparent', border: '0.5px solid var(--bdr)', borderRadius: 4, padding: '2px 8px', cursor: 'pointer' }}
          >
            {t('DRY_POWDER_RETRY')}
          </button>
        </div>
      )}
      {loading ? (
        <LoadingState message={t('HYPOTHESIS_TRACKER_LOADING')} />
      ) : hypError && hypotheses.length === 0 ? null : hypotheses.length === 0 ? (
        <EmptyState dashed title={t('HYPOTHESIS_TRACKER_EMPTY_STATE')} />
      ) : (
        hypotheses.map(stored => {
          const h = unsavedAnswer?.id === stored.id ? { ...stored, ...unsavedAnswer } : stored;   // M1: an unsaved answer stands over the stored one
          const sm = STATUS_META[h.status] ?? STATUS_META.active;
          const vm = h.grok_verdict ? VERDICT_META[h.grok_verdict] : null;
          const isExpanded = expandedId === h.id;
          const evState = evidenceState[h.id];
          const evList = evState?.status === 'ready' ? evState.data : [];
          const isAnalyzing = analyzingId === h.id;

          return (
            <div
              key={h.id}
              style={{
                background: 'var(--bg2)',
                border: '0.5px solid var(--bdr)',
                borderRadius: 10,
                marginBottom: 8,
                overflow: 'hidden',
              }}
            >
              {/* Card header.

                  A <button>, not a <div onClick> (#939). It was the second:
                  no role, no tabIndex, no keydown - so this panel was not
                  badly announced, it was UNREACHABLE. A keyboard-only user
                  could not open it at all, screen reader or none.

                  Same shape as arena/page.tsx:1414 - a real button carrying
                  aria-expanded and filling the bar, so the click target does
                  not change. That pattern already existed here; it just never
                  reached this file, which is the whole of #939.

                  The inner containers are <span> with an explicit display
                  rather than <div>: a button's content model is phrasing
                  content, so block children are invalid HTML even though
                  browsers render them. Same layout, valid markup. */}
              <button
                type="button"
                onClick={() => toggleExpand(h.id)}
                aria-expanded={isExpanded}
                aria-controls={`hyp-detail-${h.id}`}
                style={{
                  padding: '11px 14px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  width: '100%',
                  background: 'none',
                  border: 'none',
                  textAlign: 'left',
                  color: 'inherit',
                  font: 'inherit',
                }}
              >
                <span style={{ display: 'block', flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                    <span style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)' }}>{h.title}</span>
                    <span style={{
                      fontSize: 'var(--fs-caption)', fontWeight: 700,
                      color: sm.col,
                    }}>{t(sm.labelKey)}</span>
                    {vm && (
                      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: vm.col }}>
                        ● {h.grok_verdict && VERDICT_LABEL[h.grok_verdict] ? t(VERDICT_LABEL[h.grok_verdict]) : h.grok_verdict}
                      </span>
                    )}
                  </span>
                  <span style={{ display: 'block', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.4 }}>
                    {h.hypothesis.length > 120 ? h.hypothesis.slice(0, 120) + '…' : h.hypothesis}
                  </span>
                  <span style={{ display: 'flex', gap: 10, marginTop: 5, fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
                    <span>{fmtDate(h.created_at, dateLocale(locale))}</span>
                    {h.target_date && <span>{t('HYPOTHESIS_TRACKER_TARGET_DATE_DISPLAY', { date: h.target_date })}</span>}
                    {h.grok_last_run && <span>{t('HYPOTHESIS_TRACKER_LAST_ANALYSIS', { date: fmtDate(h.grok_last_run, dateLocale(locale)) })}</span>}
                  </span>
                </span>
                {/* aria-hidden: aria-expanded on the button already says open or
                    closed, so the glyph would only add "▼" to the name. */}
                <span aria-hidden="true" style={{ color: 'var(--txt3)', fontSize: 'var(--fs-caption)', flexShrink: 0, marginTop: 2 }}>
                  {isExpanded ? '▲' : '▼'}
                </span>
              </button>

              {/* Expanded detail */}
              {isExpanded && (
                <div id={`hyp-detail-${h.id}`} style={{ borderTop: '0.5px solid var(--bdr)', padding: '14px' }}>
                  {/* Full hypothesis */}
                  <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt)', lineHeight: 1.6, marginBottom: 12 }}>
                    {h.hypothesis}
                  </div>

                  {/* Acceptance criteria */}
                  {h.acceptance_criteria?.length > 0 && (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 6 }}>
                        {t('HYPOTHESIS_TRACKER_CRITERIA_HEADING')}
                      </div>
                      {h.acceptance_criteria.map((c, i) => (
                        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
                          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', flexShrink: 0 }}>{i + 1}.</span>
                          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt)', lineHeight: 1.5 }}>{c}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Grok analysis result */}
                  {h.grok_verdict && (
                    <div style={{
                      marginBottom: 14,
                      padding: '10px 12px',
                      background: 'rgba(255,255,255,0.03)',
                      borderRadius: 8,
                      border: `0.5px solid ${withAlpha(VERDICT_META[h.grok_verdict]?.col ?? 'var(--bdr)', '30')}`,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span style={{
                          fontSize: 'var(--fs-caption)', fontWeight: 800,
                          color: VERDICT_META[h.grok_verdict]?.col ?? 'var(--txt)',
                        }}>
                          {t('HYPOTHESIS_TRACKER_AI_VERDICT_PREFIX', { verdict: VERDICT_LABEL[h.grok_verdict] ? t(VERDICT_LABEL[h.grok_verdict]) : h.grok_verdict })}
                        </span>
                        {h.grok_confidence && (
                          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>· {h.grok_confidence}</span>
                        )}
                      </div>
                      {h.grok_reasoning && (
                        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.55, marginBottom: 6 }}>
                          {h.grok_reasoning}
                        </div>
                      )}
                      {h.grok_next_check && (
                        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--accent)', borderTop: '0.5px solid var(--bdr)', paddingTop: 6, marginTop: 4 }}>
                          <span style={{ fontWeight: 700 }}>{t('HYPOTHESIS_TRACKER_NEXT_CHECK_LABEL')} </span>{h.grok_next_check}
                        </div>
                      )}
                      {/* #1631: this block shows a model verdict AND a model confidence against the user's own hypothesis, which is
                          the exact shape the label is for. Inside the block, so it travels with the verdict rather than the card. */}
                      <AiDisclaimer />
                    </div>
                  )}

                  {/* Grok analysis button - the rest of the tracker (creating
                      hypotheses, logging evidence) stays free, only the AI
                      analysis is Pro, so just this control gets locked. */}
                  {proLocked || confirmedNotEntitled ? (
                    <div style={{ marginBottom: 14 }}>
                      <LockedFeatureCard
                        title={t('HYPOTHESIS_TRACKER_ANALYSIS_LOCKED_TITLE')}
                        description={t('HYPOTHESIS_TRACKER_ANALYSIS_LOCKED_DESC')}
                        onUnlock={() => router.push('/upgrade')}
                      />
                    </div>
                  ) : !authLoading && entitlementStatus === 'unknown' ? (
                    <div style={{ marginBottom: 14 }}>
                      <EntitlementUnknownCard
                        title={t('HYPOTHESIS_TRACKER_ANALYSIS_LOCKED_TITLE')}
                        onRetry={retryEntitlements}
                      />
                    </div>
                  ) : (
                    <button
                      onClick={() => runAnalysis(h.id)}
                      disabled={isAnalyzing}
                      style={{
                        ...ghostBtnStyle,
                        color: isAnalyzing ? 'var(--txt3)' : 'var(--accent)',
                        borderColor: 'rgba(26,122,255,0.3)',
                        marginBottom: 14,
                        width: '100%',
                      }}
                    >
                      {isAnalyzing ? t('HYPOTHESIS_TRACKER_ANALYZING') : h.grok_verdict ? t('HYPOTHESIS_TRACKER_RERUN_ANALYSIS_BUTTON') : t('HYPOTHESIS_TRACKER_RUN_ANALYSIS_BUTTON')}
                    </button>
                  )}
                  {cardError?.id === h.id && cardError.where === 'analysis' && (
                    <div role="alert" style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: -6, marginBottom: 12 }}>{cardError.text}</div>
                  )}

                  {/* Evidence log.
                      evState undefined/loading and 'error' render distinctly
                      from a confirmed-empty ready state (#1342) - a failed or
                      not-yet-settled read must never look like "no evidence." */}
                  <div style={{ marginBottom: 10 }}>
                    {evState?.status === 'error' ? (
                      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 8 }}>
                        {evState.message}
                        <button
                          onClick={() => fetchEvidence(h.id)}
                          style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', background: 'transparent', border: '0.5px solid var(--bdr)', borderRadius: 4, padding: '2px 8px', cursor: 'pointer' }}
                        >
                          {t('DRY_POWDER_RETRY')}
                        </button>
                      </div>
                    ) : evState?.status !== 'ready' ? (
                      <LoadingState message={t('HYPOTHESIS_TRACKER_EVIDENCE_LOADING')} />
                    ) : (
                    <>
                    <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 8 }}>
                      {t('HYPOTHESIS_TRACKER_EVIDENCE_HEADING', { count: evList.length })}
                    </div>
                    {isConfirmedEmpty(evState) ? (
                      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
                        {t('HYPOTHESIS_TRACKER_NO_EVIDENCE')}
                      </div>
                    ) : (
                      evList.map(ev => {
                        const em = EV_META[ev.type];
                        return (
                          <div key={ev.id} style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 8,
                            marginBottom: 8,
                            padding: '8px 10px',
                            background: 'rgba(255,255,255,0.02)',
                            borderRadius: 6,
                            border: '0.5px solid var(--bdr)',
                          }}>
                            {/* #1200: was the icon alone - the only thing distinguishing
                                supporting/against/neutral evidence, since ev.content is the
                                evidence text itself, not a type label. Same {icon} {label}
                                pattern already used for this exact EV_META set at the type
                                selector button below. */}
                            <span style={{ fontSize: 'var(--fs-label)', color: em.col, flexShrink: 0, fontWeight: 700, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                              <span aria-hidden="true">{em.icon}</span>
                              <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 400 }}>{t(em.labelKey)}</span>
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt)', lineHeight: 1.5 }}>{ev.content}</div>
                              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>
                                {fmtDate(ev.created_at, dateLocale(locale))}{ev.source ? `, ${ev.source}` : ''}
                              </div>
                            </div>
                            <button
                              onClick={() => deleteEvidence(h.id, ev.id)}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--txt3)', fontSize: '0.875rem', padding: 0, opacity: 0.5, flexShrink: 0 }}
                              title={t('HYPOTHESIS_TRACKER_DELETE_EVIDENCE_TOOLTIP')}
                              aria-label={t('HYPOTHESIS_TRACKER_DELETE_EVIDENCE_TOOLTIP')}
                            >×</button>
                          </div>
                        );
                      })
                    )}
                    </>
                    )}
                  </div>

                  {/* Add evidence form */}
                  <div style={{
                    background: 'rgba(255,255,255,0.02)',
                    borderRadius: 8,
                    border: '0.5px solid var(--bdr)',
                    padding: '10px 12px',
                    marginBottom: 12,
                  }}>
                    <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 8 }}>
                      {t('HYPOTHESIS_TRACKER_ADD_EVIDENCE_HEADING')}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                      {(['supporting', 'against', 'neutral'] as const).map(opt => (
                        <button
                          key={opt}
                          onClick={() => setEvType(opt)}
                          style={{
                            background: evType === opt ? withAlpha(EV_META[opt].col, '22') : 'transparent',
                            border: `0.5px solid ${evType === opt ? EV_META[opt].col : 'var(--bdr)'}`,
                            borderRadius: 5,
                            padding: '4px 10px',
                            fontSize: 'var(--fs-caption)',
                            fontWeight: evType === opt ? 700 : 400,
                            color: evType === opt ? EV_META[opt].col : 'var(--txt3)',
                            cursor: 'pointer',
                            textTransform: 'capitalize',
                          }}
                        >{EV_META[opt].icon} {t(EV_META[opt].labelKey)}</button>
                      ))}
                    </div>
                    <textarea
                      value={evContent}
                      maxLength={TEXT_LIMITS.evidenceContent}
                      onChange={e => setEvContent(e.target.value)}
                      placeholder={t('HYPOTHESIS_TRACKER_EVIDENCE_PLACEHOLDER')}
                      rows={2}
                      style={{ ...inputStyle, resize: 'vertical', marginBottom: 6 }}
                    />
                    <input
                      value={evSource}
                      maxLength={TEXT_LIMITS.evidenceSource}
                      onChange={e => setEvSource(e.target.value)}
                      placeholder={t('HYPOTHESIS_TRACKER_SOURCE_PLACEHOLDER')}
                      style={{ ...inputStyle, marginBottom: 8 }}
                    />
                    <button
                      onClick={() => addEvidence(h.id)}
                      disabled={evSaving || !evContent.trim()}
                      style={primaryBtnStyle(evSaving || !evContent.trim())}
                    >
                      {evSaving ? t('HYPOTHESIS_TRACKER_SAVING') : t('HYPOTHESIS_TRACKER_ADD_EVIDENCE_BUTTON')}
                    </button>
                    {cardError?.id === h.id && cardError.where === 'evidence' && (
                      <div role="alert" style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 6 }}>{cardError.text}</div>
                    )}
                  </div>

                  {/* Status controls + delete */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('HYPOTHESIS_TRACKER_STATUS_LABEL')}</span>
                    {(['active','confirmed','disconfirmed','expired'] as const).map(s => (
                      <button
                        key={s}
                        onClick={() => updateStatus(h.id, s)}
                        style={{
                          background: h.status === s ? withAlpha(STATUS_META[s].col, '22') : 'transparent',
                          border: `0.5px solid ${h.status === s ? STATUS_META[s].col : 'var(--bdr)'}`,
                          borderRadius: 5,
                          padding: '3px 8px',
                          fontSize: 'var(--fs-caption)',
                          fontWeight: h.status === s ? 700 : 400,
                          color: h.status === s ? STATUS_META[s].col : 'var(--txt3)',
                          cursor: 'pointer',
                          textTransform: 'capitalize',
                        }}
                      >{t(STATUS_META[s].labelKey)}</button>
                    ))}
                    <button
                      onClick={() => deleteHypothesis(h.id)}
                      style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', fontSize: 'var(--fs-caption)', opacity: 0.6, padding: '3px 0' }}
                    >
                      {t('HYPOTHESIS_TRACKER_DELETE_BUTTON')}
                    </button>
                  </div>
                  {cardError?.id === h.id && cardError.where === 'card' && (
                    <div role="alert" style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 6 }}>{cardError.text}</div>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

/* ── Shared inline styles ── */
const inputStyle: React.CSSProperties = {
  width: '100%',
  background: 'rgba(255,255,255,0.04)',
  border: '0.5px solid var(--bdr)',
  borderRadius: 6,
  padding: '7px 10px',
  fontSize: 'var(--fs-caption)',
  color: 'var(--txt)',
  boxSizing: 'border-box',
};

const ghostBtnStyle: React.CSSProperties = {
  background: 'none',
  border: '0.5px solid var(--bdr)',
  borderRadius: 6,
  padding: '6px 12px',
  fontSize: 'var(--fs-caption)',
  color: 'var(--txt3)',
  cursor: 'pointer',
  display: 'block',
};

const primaryBtnStyle = (disabled: boolean): React.CSSProperties => ({
  background: disabled ? 'rgba(26,122,255,0.1)' : 'rgba(26,122,255,0.2)',
  border: '0.5px solid rgba(26,122,255,0.4)',
  borderRadius: 6,
  padding: '6px 14px',
  fontSize: 'var(--fs-caption)',
  fontWeight: 700,
  color: disabled ? 'var(--txt3)' : 'var(--accent)',
  cursor: disabled ? 'default' : 'pointer',
  opacity: disabled ? 0.6 : 1,
});
