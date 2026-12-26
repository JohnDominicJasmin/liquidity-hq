'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getAuthToken } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import { useSessionKept } from '@/lib/useSessionKept';
import { LockedFeatureCard, EntitlementUnknownCard } from '@/components/UpgradeGateModal';
import { useLabels } from '@/lib/labels';
import { aiErrorText } from '@/lib/aiErrorText';
import type { LabelKey } from '@/lib/labelKeys';
import AiDisclaimer from '@/components/AiDisclaimer';

/* THE AI TOOLS THAT LIVED ONLY ON THE BLOCKED BACKTEST PAGE (owner, option B on PM-B41): strategy research, a smart money snapshot and the TradingView script. TOKEN UNLOCK IS NOT LISTED (PM, 2026-12-11): it
 * has no unlock-schedule data source (app/api/token-unlock refuses with 503 until one is wired in), so it is not sold; its route and labels stay for the day a source exists. They run on the same API routes, with the same Pro gate and daily limits, as before; only their home and their words changed. Performance stats and the backtest replay stay
 * hidden. The words are sentence case, the examples are plain, and a failed run says what happened and carries its own Try again. */

const SMC_TFS = ['5m', '15m', '30m', '1h', '4h', '1d'] as const;
type SMCTF = typeof SMC_TFS[number];

type Section = { key: string; labelKey: LabelKey; color?: string };

const SR_SECTIONS: Section[] = [
  { key: 'THEORETICAL_EDGE',      labelKey: 'RESEARCH_TOOLS_SR_SEC_EDGE' },
  { key: 'OPTIMAL_CONDITIONS',    labelKey: 'RESEARCH_TOOLS_SR_SEC_CONDITIONS' },
  { key: 'KEY_RISKS',             labelKey: 'RESEARCH_TOOLS_SR_SEC_RISKS', color: 'var(--red)' },
  { key: 'PARAMETER_SUGGESTIONS', labelKey: 'RESEARCH_TOOLS_SR_SEC_PARAMS', color: 'var(--green)' },
  { key: 'CRYPTO_NOTES',          labelKey: 'RESEARCH_TOOLS_SR_SEC_CRYPTO', color: 'var(--amber)' },
  { key: 'HONEST_ASSESSMENT',     labelKey: 'RESEARCH_TOOLS_SR_SEC_ASSESS', color: 'var(--accent)' },
];
const SMC_SECTIONS: Section[] = [
  { key: 'MARKET_STRUCTURE', labelKey: 'RESEARCH_TOOLS_SMC_SEC_STRUCTURE', color: 'var(--accent)' },
  { key: 'FAIR_VALUE_GAPS',  labelKey: 'RESEARCH_TOOLS_SMC_SEC_FVG',       color: 'var(--amber)' },
  { key: 'ORDER_BLOCKS',     labelKey: 'RESEARCH_TOOLS_SMC_SEC_OB',        color: 'var(--orange)' },
  { key: 'LIQUIDITY_ZONES',  labelKey: 'RESEARCH_TOOLS_SMC_SEC_LIQ',       color: 'var(--accent-2)' },
  { key: 'BIAS',             labelKey: 'RESEARCH_TOOLS_SMC_SEC_BIAS' },
  { key: 'KEY_LEVELS',       labelKey: 'RESEARCH_TOOLS_SMC_SEC_LEVELS',    color: 'var(--green)' },
];
/* The AI answers in `KEY: text` blocks; a section is the text after its key up to the next key. */
function parseSection(text: string, key: string, all: Section[]): string {
  const keys = all.map(s => s.key);
  const regex = new RegExp(key + ':\\s*([\\s\\S]*?)(?=' + keys.join(':|') + ':|$)');
  return (text.match(regex)?.[1] ?? '').trim();
}

function Sections({ text, sections }: { text: string; sections: Section[] }) {
  const { t } = useLabels();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 10 }}>
      {sections.map(({ key, labelKey, color }) => {
        const content = parseSection(text, key, sections);
        if (!content) return null;
        return (
          <div key={key}>
            <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: color ?? 'var(--txt2)', marginBottom: 4 }}>{t(labelKey)}</div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{content}</div>
          </div>
        );
      })}
    </div>
  );
}

/** A failed run: what happened, and a button that runs it again. */
function Failure({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { t } = useLabels();
  return (
    <div role="alert" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 12px' }}>
      <span style={{ color: 'var(--red)', fontSize: 'var(--fs-caption)' }}>{text}</span>
      <button type="button" className="tg-action-btn tg-btn-secondary" style={{ minHeight: 44 }} onClick={onRetry}>{t('RESEARCH_TOOLS_RETRY')}</button>
    </div>
  );
}

const inputStyle = {
  padding: '8px 10px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg1)',
  color: 'var(--txt)', fontSize: 'var(--fs-label)', fontFamily: 'var(--font-mono), monospace', fontWeight: 700, minHeight: 44, boxSizing: 'border-box' as const,
};

export default function ResearchAiTools() {
  const { t, locale } = useLabels();
  const router = useRouter();
  const { user, entitlementStatus, entitlementsLoading, retryEntitlements, loading: authLoading } = useAuth();
  const planResolving = authLoading || (!!user && entitlementsLoading);

  const [srPrompt,  setSrPrompt]  = useSessionKept('sr-prompt', user?.id, '');
  const [srRunning, setSrRunning] = useState(false);
  const [srResult,  setSrResult]  = useSessionKept<string | null>('sr-result', user?.id, null);
  const [srError,   setSrError]   = useState<string | null>(null);

  const [smcAsset,   setSmcAsset]   = useSessionKept('smc-asset', user?.id, 'BTC');
  const [smcTf,      setSmcTf]      = useSessionKept<SMCTF>('smc-tf', user?.id, '1h');
  const [smcRunning, setSmcRunning] = useState(false);
  const [smcResult,  setSmcResult]  = useSessionKept<string | null>('smc-result', user?.id, null);
  const [smcError,   setSmcError]   = useState<string | null>(null);

  const [psRunning, setPsRunning] = useState(false);
  const [psResult,  setPsResult]  = useSessionKept<string | null>('pine-result', user?.id, null);
  const [psError,   setPsError]   = useState<string | null>(null);
  const [psCopied,  setPsCopied]  = useState(false);

  /* One call shape for all four tools; `fail` is the label the server's own answer falls back to. */
  async function call<R>(path: string, body: unknown, fail: LabelKey): Promise<{ ok: true; json: R } | { ok: false; message: string }> {
    try {
      const token = await getAuthToken();
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
      const json = await res.json() as R & { error?: string };
      if (!res.ok) return { ok: false, message: aiErrorText(t, res, json, fail) };
      return { ok: true, json };
    } catch {
      return { ok: false, message: t('RESEARCH_TOOLS_NET') };
    }
  }

  async function runStrategyResearch() {
    if (!srPrompt.trim()) return;
    setSrRunning(true); setSrError(null); setSrResult(null);
    setPsResult(null); setPsError(null); setPsCopied(false);   // M3 (release review): a new research never keeps the previous research's script
    const r = await call<{ analysis?: string }>('/api/strategy-research', { description: srPrompt, locale }, 'RESEARCH_TOOLS_SR_FAILED');
    if (r.ok) setSrResult(r.json.analysis ?? null); else setSrError(r.message);
    setSrRunning(false);
  }
  async function runPineScript() {
    if (!srResult) return;
    setPsRunning(true); setPsError(null); setPsResult(null); setPsCopied(false);
    const r = await call<{ code?: string }>('/api/pine-script', { description: srPrompt, analysisText: srResult }, 'RESEARCH_TOOLS_PINE_FAILED');
    if (r.ok) setPsResult(r.json.code ?? null); else setPsError(r.message);
    setPsRunning(false);
  }
  async function runSMCSnapshot() {
    if (!smcAsset.trim()) return;
    setSmcRunning(true); setSmcError(null); setSmcResult(null);
    const r = await call<{ analysis?: string }>('/api/smc-snapshot', { asset: smcAsset, tf: smcTf, locale }, 'RESEARCH_TOOLS_SMC_FAILED');
    if (r.ok) setSmcResult(r.json.analysis ?? null); else setSmcError(r.message);
    setSmcRunning(false);
  }
  const head = (
    <div style={{ marginBottom: 10 }}>
      <h2 style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)', margin: '0 0 2px', padding: '0 2px' }}>{t('RESEARCH_TOOLS_TITLE')}</h2>
      <div className="mb-subtitle" style={{ marginBottom: 0 }}>{t('RESEARCH_TOOLS_SUBTITLE')}</div>
    </div>
  );

  /* The plan is not known yet: nothing, not the locked card (a Pro account must not see an upsell flash). A failed plan read says so; a free account gets the one Pro row. */
  if (planResolving) return <section aria-labelledby="research-ai-tools" style={{ marginTop: 24 }}>{head}</section>;
  if (entitlementStatus === 'unknown') {
    return <section style={{ marginTop: 24 }}>{head}<EntitlementUnknownCard title={t('RESEARCH_TOOLS_TITLE')} onRetry={retryEntitlements} /></section>;
  }
  if (entitlementStatus !== 'entitled') {
    return (
      <section style={{ marginTop: 24 }}>
        {head}
        <LockedFeatureCard title={t('RESEARCH_TOOLS_TITLE')} description={t('RESEARCH_TOOLS_SUBTITLE')} onUnlock={() => router.push('/upgrade')} />
      </section>
    );
  }

  return (
    <section style={{ marginTop: 24 }} data-testid="research-ai-tools">
      {head}

      <div className="card" data-testid="research-tool-strategy">
        <h3 className="mb-title" style={{ fontSize: 'var(--fs-label)' }}>{t('RESEARCH_TOOLS_SR_TITLE')}</h3>
        <div className="mb-subtitle" style={{ marginBottom: 8 }}>{t('RESEARCH_TOOLS_SR_SUB')}</div>
        <p style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', margin: '0 0 12px', maxWidth: 560 }}>{t('RESEARCH_TOOLS_SR_EXAMPLES')}</p>
        <textarea
          value={srPrompt}
          onChange={e => setSrPrompt(e.target.value)}
          placeholder={t('BACKTEST_SR_PLACEHOLDER')}
          aria-label={t('RESEARCH_TOOLS_SR_TITLE')}
          rows={3}
          style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, border: '0.5px solid var(--bdr)', background: 'var(--bg1)', color: 'var(--txt)', fontSize: 'var(--fs-label)', resize: 'vertical', marginBottom: 10 }}
        />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <button type="button" className="tg-action-btn" style={{ minHeight: 44 }} onClick={runStrategyResearch} disabled={srRunning || !srPrompt.trim()}>
            {srRunning ? t('BACKTEST_SR_RUNNING') : t('RESEARCH_TOOLS_SR_BUTTON')}
          </button>
          {srResult && <button type="button" className="tg-action-btn tg-btn-secondary" style={{ minHeight: 44 }} onClick={() => { setSrResult(null); setSrError(null); setPsResult(null); }}>{t('RESEARCH_TOOLS_CLEAR')}</button>}
        </div>
        {srError && <Failure text={srError} onRetry={runStrategyResearch} />}
        {srResult && (
          <>
            <Sections text={srResult} sections={SR_SECTIONS} />
            <div className="mb-subtitle" style={{ marginBottom: 8 }}>{t('BACKTEST_SR_NO_SAMPLE_NOTE')}</div>
            <AiDisclaimer />
          </>
        )}
      </div>

      <div className="card" data-testid="research-tool-pine">
        <h3 className="mb-title" style={{ fontSize: 'var(--fs-label)' }}>{t('RESEARCH_TOOLS_PINE_TITLE')}</h3>
        <div className="mb-subtitle" style={{ marginBottom: 8 }}>{t('RESEARCH_TOOLS_PINE_SUB')}</div>
        {!srResult ? (
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('RESEARCH_TOOLS_PINE_NEEDS')}</div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
              {!psResult ? (
                <button type="button" className="tg-action-btn" style={{ minHeight: 44 }} onClick={runPineScript} disabled={psRunning}>
                  {psRunning ? t('RESEARCH_TOOLS_PINE_GENERATING') : t('RESEARCH_TOOLS_PINE_BUTTON')}
                </button>
              ) : (
                <>
                  <button
                    type="button" className="tg-action-btn" style={{ minHeight: 44 }}
                    onClick={() => { navigator.clipboard.writeText(psResult).then(() => { setPsCopied(true); setTimeout(() => setPsCopied(false), 2000); }); }}
                  >
                    {psCopied ? t('RESEARCH_TOOLS_PINE_COPIED') : t('RESEARCH_TOOLS_PINE_COPY')}
                  </button>
                  <button type="button" className="tg-action-btn tg-btn-secondary" style={{ minHeight: 44 }} onClick={() => { setPsResult(null); setPsError(null); }}>{t('RESEARCH_TOOLS_PINE_AGAIN')}</button>
                </>
              )}
            </div>
            {psError && <Failure text={psError} onRetry={runPineScript} />}
            {psResult && (
              <>
                <div style={{ background: 'var(--bg1)', border: '0.5px solid var(--bdr)', borderRadius: 8, padding: '12px 14px', overflowX: 'auto' }}>
                  <pre style={{ margin: 0, fontSize: 'var(--fs-caption)', color: 'var(--green-2)', fontFamily: 'var(--font-mono), monospace', lineHeight: 1.5, whiteSpace: 'pre' }}>{psResult}</pre>
                </div>
                <div className="mb-subtitle" style={{ marginTop: 8 }}>{t('BACKTEST_PINE_UNVERIFIED_NOTE')}</div>
                <AiDisclaimer />
              </>
            )}
          </>
        )}
      </div>

      <div className="card" data-testid="research-tool-smc">
        <h3 className="mb-title" style={{ fontSize: 'var(--fs-label)' }}>{t('RESEARCH_TOOLS_SMC_TITLE')}</h3>
        <div className="mb-subtitle" style={{ marginBottom: 10 }}>{t('RESEARCH_TOOLS_SMC_SUB')}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <input
            value={smcAsset}
            onChange={e => setSmcAsset(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            placeholder={t('BACKTEST_SMC_ASSET_PLACEHOLDER')}
            aria-label={t('RESEARCH_TOOLS_SMC_TITLE')}
            maxLength={10}
            style={{ ...inputStyle, width: 90 }}
          />
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {SMC_TFS.map(o => (
              <button key={o} type="button" className={`frh-range-btn${smcTf === o ? ' on' : ''}`} style={{ minHeight: 44, minWidth: 44 }} onClick={() => setSmcTf(o)} disabled={smcRunning} aria-pressed={smcTf === o}>{o}</button>
            ))}
          </div>
          <button type="button" className="tg-action-btn" style={{ minHeight: 44 }} onClick={runSMCSnapshot} disabled={smcRunning || !smcAsset.trim()}>
            {smcRunning ? t('BACKTEST_SMC_RUNNING') : t('RESEARCH_TOOLS_SMC_BUTTON')}
          </button>
          {smcResult && <button type="button" className="tg-action-btn tg-btn-secondary" style={{ minHeight: 44 }} onClick={() => { setSmcResult(null); setSmcError(null); }}>{t('RESEARCH_TOOLS_CLEAR')}</button>}
        </div>
        {smcError && <Failure text={smcError} onRetry={runSMCSnapshot} />}
        {smcResult && (<><Sections text={smcResult} sections={SMC_SECTIONS} /><AiDisclaimer /></>)}
      </div>
    </section>
  );
}
