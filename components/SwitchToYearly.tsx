'use client';
import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { formatPlanDate } from '@/lib/planDate';
import { useDialogFocusTrap } from '@/lib/useDialogFocusTrap';
import { getWhopCheckoutUrl, getWhopEmbed } from '@/lib/checkout';

const WhopCheckoutEmbed = lazy(() => import('@/components/WhopCheckoutEmbed'));

/* Settings > Subscription, a monthly subscriber: switch to yearly without cancelling and buying again (142ag).
 * Step 1 says what will happen. Step 2 is the yearly checkout in the same dialog, the account email filled and locked. The monthly plan is stopped by the
 * server itself once the yearly payment lands (lib/whopGrant.ts stopSupersededMemberships), and the year starts when the paid month ends. Renders nothing
 * when there is no yearly checkout on this host or the account has no email. */
export default function SwitchToYearly({ untilDate }: { untilDate: string | null }) {
  const { t, locale } = useLabels();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'confirm' | 'pay'>('confirm');
  const [embedFailed, setEmbedFailed] = useState(false);
  const close = () => { setOpen(false); setStep('confirm'); setEmbedFailed(false); };
  const dialogRef = useDialogFocusTrap<HTMLDivElement>(open, close);
  const embed = getWhopEmbed('annual');
  const email = user?.email ?? null;
  if (!embed || !email) return null;
  const date = untilDate ? formatPlanDate(untilDate, locale) : null;
  const hosted = getWhopCheckoutUrl('annual', email);
  const returnUrl = `${window.location.origin}/settings`;

  return (
    <>
      <button type="button" className="st-save-btn" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>{t('SWITCH_YEARLY_BUTTON')}</button>
      {open && createPortal(
        <>
          <div className="smod-backdrop" onClick={close} />
          <div ref={dialogRef} tabIndex={-1} className="smod-panel" role="dialog" aria-modal="true" aria-label={t('SWITCH_YEARLY_TITLE')}
               data-testid="settings-modal" style={{ width: step === 'pay' ? 'min(520px, calc(100% - 24px))' : 'min(420px, calc(100% - 24px))', maxHeight: '90vh' }}>
            <div className="smod-header"><span className="smod-title">{t('SWITCH_YEARLY_TITLE')}</span></div>
            <div className="smod-body" style={{ overflowY: 'auto' }}>
              {step === 'confirm' ? (
                <>
                  <div className="st-field-value" style={{ fontWeight: 400, lineHeight: 1.6 }}>
                    {date ? t('SWITCH_YEARLY_BODY', { date }) : t('SWITCH_YEARLY_BODY_NO_DATE')}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                    <button type="button" className="st-save-btn" onClick={close} style={{ marginTop: 0 }}>{t('SWITCH_YEARLY_KEEP')}</button>
                    <button type="button" className="st-signout-btn" onClick={() => setStep('pay')} style={{ marginTop: 0 }}>{t('SWITCH_YEARLY_CONTINUE')}</button>
                  </div>
                </>
              ) : embedFailed ? (
                <div className="st-desc">
                  {t('UPGRADE_WHOP_EMBED_FALLBACK')}{' '}
                  {hosted && <a href={hosted} target="_blank" rel="noopener noreferrer" className="lt-inline-hit">{t('SETTINGS_SUB_OPEN_WHOP')}</a>}
                </div>
              ) : (
                <Suspense fallback={<p className="st-desc">{t('UPGRADE_WHOP_EMBED_LOADING')}</p>}>
                  <WhopCheckoutEmbed planId={embed.planId} email={email} environment={embed.environment} returnUrl={returnUrl} onFailed={() => setEmbedFailed(true)} />
                </Suspense>
              )}
            </div>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
