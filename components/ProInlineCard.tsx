'use client';
import Link from 'next/link';
import { useLabels } from '@/lib/labels';
import { useUpgradeHref, useSignUpOffer } from '@/components/UpgradeGateModal';
import { TRIAL_DAYS } from '@/lib/limits';

const SURFACE = { background: 'var(--bg1)', border: '1px solid var(--bdr)', boxShadow: 'none' };

/* THE "WITH PRO" ROW, OPEN, IN PLACE (PM, 2026-12-22): the same text the upgrade sheet shows, drawn where the Confluence score would be, so a Free or signed-out visitor's right column is not left with an empty box.
   It fills the room the loaded card needs (307 px at 1440 and 981), so nothing below it moves while the plan is read. "Not now" closes it and the room closes with it (the one-line row takes its place). No new copy. */
export default function ProInlineCard({ feature, onClose, ghost = false, signUpBack }: { feature: string; onClose: () => void; ghost?: boolean; signUpBack?: string }) {
  const upgradeHref = useUpgradeHref();
  /* Signed out, and the trial opens this card: the trial line and the free sign-up, back to the page (PM, item M); otherwise today's card. */
  const signUp = useSignUpOffer(signUpBack);
  const ctaHref = signUp ?? upgradeHref;
  const { t } = useLabels();
  return (
    <div {...(ghost ? { inert: true } : { id: 'arena-panel-confluence', 'data-testid': 'pro-inline-card' })} className="pro-inline-box" style={{ ...SURFACE, padding: '16px 16px 10px', minHeight: 307, boxSizing: 'border-box' }}>
      <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--accent-2)', marginBottom: 6 }}>{t('UPGRADE_GATE_PRO_FEATURE_LABEL')}</div>
      <h3 style={{ fontSize: 'var(--fs-card-title)', fontWeight: 700, color: 'var(--txt)', margin: '0 0 6px', lineHeight: 1.25 }}>{t('UPGRADE_GATE_HEADLINE_FEATURE', { feature })}</h3>
      {signUp ? (
        <p data-testid="pro-inline-trial-line" style={{ fontSize: 'var(--fs-label)', color: 'var(--txt2)', lineHeight: 1.5, margin: '0 0 12px' }}>{t('UPGRADE_GATE_TRIAL_LINE', { days: String(TRIAL_DAYS) })}</p>
      ) : (<>
      <p style={{ fontSize: 'var(--fs-label)', color: 'var(--txt2)', lineHeight: 1.5, margin: '0 0 10px' }}>{t('UPGRADE_GATE_BODY')}</p>
      <ul style={{ listStyle: 'none', margin: '0 0 12px', padding: 0, display: 'grid', gap: 5 }}>
        {(['UPGRADE_GATE_BULLET_1', 'UPGRADE_GATE_BULLET_2', 'UPGRADE_GATE_BULLET_4', 'UPGRADE_GATE_BULLET_5'] as const).map(k => (
          <li key={k} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.4 }}>
            <span style={{ color: 'var(--green)', fontSize: '0.75rem', flexShrink: 0 }} aria-hidden="true">✓</span>{t(k)}
          </li>
        ))}
      </ul>
      </>)}
      <a href={ctaHref} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, boxSizing: 'border-box', textAlign: 'center', background: 'var(--accent-solid)', color: 'var(--on-accent)', fontSize: 'var(--fs-label)', fontWeight: 700, padding: '10px 14px', borderRadius: 8, textDecoration: 'none' }}>{signUp ? t('UPGRADE_GATE_SIGN_UP_FREE') : t('UPGRADE_GATE_CTA')}</a>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
        <Link href="/upgrade" className="hit44" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', textDecoration: 'underline', textUnderlineOffset: 2, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>{t('UPGRADE_GATE_COMPARE_LINK')}</Link>
        <button type="button" onClick={onClose} className="hit44" style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', minHeight: 44, padding: '0 4px' }}>{t('UPGRADE_GATE_NOT_NOW')}</button>
      </div>
    </div>
  );
}
