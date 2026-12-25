'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { SUPPORT_EMAIL } from '@/lib/supportContact';
import { parseReportTopic, REPORT_TOPIC_LABEL_KEYS, type ReportTopic } from '@/lib/reportTopics';

/* "Report a problem" (142al): the customer writes what went wrong; the page they came from, their coin, plan and the app version go with it, so nobody has to open a mail
 * app and describe all that. The page and coin are read from where the visitor came from (the referrer, same site only) and from the address of this page. */
function fromWhere(): { page: string; coin: string } {
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (ref && ref.origin === window.location.origin) return { page: ref.pathname + ref.search, coin: ref.searchParams.get('coin') ?? '' };
  } catch { /* no usable referrer */ }
  return { page: '', coin: '' };
}

const REPORT_DRAFT_KEY = 'lhq_report_draft';

export default function ReportProblem() {
  const { t, locale } = useLabels();
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  /* V1 (navigation plan, 2026-12-25): a typed report survives leaving the page and coming back (Back, a link and Back). Kept in this tab only
     (sessionStorage), signed in or out, and emptied once the report is sent. Read after mount so the first render matches the server's. */
  useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(REPORT_DRAFT_KEY) ?? 'null') as { m?: unknown; e?: unknown } | null;
      if (kept && typeof kept.m === 'string') setMessage(kept.m);
      if (kept && typeof kept.e === 'string') setEmail(kept.e);
    } catch { /* storage blocked: nothing kept */ }
  }, []);
  const keep = (m: string, e: string) => {
    try { if (m || e) sessionStorage.setItem(REPORT_DRAFT_KEY, JSON.stringify({ m, e })); else sessionStorage.removeItem(REPORT_DRAFT_KEY); } catch { /* storage blocked */ }
  };
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<'idle' | 'sent' | 'failed'>('idle');
  /* A link from Refund, Status, Security or Accessibility presets the topic (?topic=). Read after mount so the first render matches the server's. */
  const [topic, setTopic] = useState<ReportTopic | ''>('');
  useEffect(() => { setTopic(parseReportTopic(new URLSearchParams(window.location.search).get('topic'))); }, []);

  const send = async () => {
    if (message.trim().length < 5) return;
    setBusy(true);
    setState('idle');
    try {
      const token = await getAuthToken();
      const { page, coin } = fromWhere();
      const r = await fetch('/api/report-problem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ message: message.trim(), email: user ? undefined : email.trim() || undefined, page, coin, locale, topic: topic || undefined }),
        signal: deadlineSignal(20_000),
      });
      if (!r.ok) throw new Error('report failed');
      setState('sent');
      setMessage('');
      setEmail('');
      keep('', '');   // V1: a sent report is not kept, both fields empty
    } catch {
      setState('failed');
    }
    setBusy(false);
  };

  return (
    <div className="card" id="report-problem" style={{ marginTop: 16 }} data-testid="report-problem">
      <div className="lbl">{t('REPORT_PROBLEM_LABEL')}</div>
      {topic && <div data-testid="report-problem-topic" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', marginTop: 4 }}>{t('REPORT_PROBLEM_TOPIC', { topic: t(REPORT_TOPIC_LABEL_KEYS[topic]) })}</div>}
      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', margin: '4px 0 10px', lineHeight: 1.6 }}>{t('REPORT_PROBLEM_HINT')}</div>
      <textarea
        className="st-input" rows={5} maxLength={2000} value={message} onChange={(e) => { setMessage(e.target.value); keep(e.target.value, email); }}
        aria-label={t('REPORT_PROBLEM_LABEL')} placeholder={t('REPORT_PROBLEM_PLACEHOLDER')}
        style={{ width: '100%', resize: 'vertical', minHeight: 120, height: 'auto', padding: '10px 12px', lineHeight: 1.5, boxSizing: 'border-box' }}
      />
      {user?.email && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8 }}>{t('REPORT_PROBLEM_REPLY_TO', { email: user.email })}</div>}
      {!user && (
        <input className="st-input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); keep(message, e.target.value); }}
               aria-label={t('REPORT_PROBLEM_EMAIL')} placeholder={t('REPORT_PROBLEM_EMAIL')} style={{ width: '100%', marginTop: 8, boxSizing: 'border-box' }} />
      )}
      <button type="button" className="st-save-btn" disabled={busy || message.trim().length < 5} onClick={() => { void send(); }} style={{ marginTop: 10 }}>
        {t(busy ? 'REPORT_PROBLEM_SENDING' : 'REPORT_PROBLEM_SEND')}
      </button>
      {state === 'sent' && <div className="login-success-desc" role="status" style={{ marginTop: 10 }}>{t('REPORT_PROBLEM_SENT')}</div>}
      {state === 'failed' && <div className="login-error" data-testid="login-error" role="alert" style={{ marginTop: 10 }}>{t('REPORT_PROBLEM_FAILED', { email: SUPPORT_EMAIL })}</div>}
    </div>
  );
}
