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

export default function ReportProblem() {
  const { t, locale } = useLabels();
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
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
        className="st-input" rows={5} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)}
        aria-label={t('REPORT_PROBLEM_LABEL')} placeholder={t('REPORT_PROBLEM_PLACEHOLDER')}
        style={{ width: '100%', resize: 'vertical', minHeight: 120, height: 'auto', padding: '10px 12px', lineHeight: 1.5, boxSizing: 'border-box' }}
      />
      {user?.email && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8 }}>{t('REPORT_PROBLEM_REPLY_TO', { email: user.email })}</div>}
      {!user && (
        <input className="st-input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)}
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
