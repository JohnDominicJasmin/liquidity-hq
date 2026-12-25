'use client';
import { lazy, Suspense, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { formatPlanDate } from '@/lib/planDate';
import DialogShell from '@/components/DialogShell';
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
  const [embedKey, setEmbedKey] = useState(0);
  const close = () => { setOpen(false); setStep('confirm'); setEmbedFailed(false); };
  /* The failed checkout offers a way on: Try again loads the embed anew, Keep monthly closes the sheet, and the hosted link stays. */
  const retry = () => { setEmbedFailed(false); setEmbedKey(k => k + 1); };
  const embed = getWhopEmbed('annual');
  const email = user?.email ?? null;
  if (!embed || !email) return null;
  const date = untilDate ? formatPlanDate(untilDate, locale) : null;
  /* The money is stated from the label /upgrade shows for the yearly plan, so the two cannot disagree. The yearly payment is taken at this checkout. */
  const price = t('UPGRADE_PRICE_ANNUAL');
  const hosted = getWhopCheckoutUrl('annual', email);
  /* `checkout=yearly` marks the return (Whop adds `payment` and `status` after an off-site step, and may send a payment finished in the element back with neither), so Settings knows to
     hide this button and check for the yearly plan. Display only: the plan comes from the webhook. */
  const returnUrl = `${window.location.origin}/settings?checkout=yearly`;

  return (
    <>
      <button type="button" className="st-save-btn" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>{t('SWITCH_YEARLY_BUTTON')}</button>
      {/* Step 1: Keep monthly is the safe choice (left, first focus), Continue to payment the primary action (not destructive, so not red). Step 2 is the checkout in the same sheet. */}
      <DialogShell open={open} title={t('SWITCH_YEARLY_TITLE')} tone="primary" hideActions={step === 'pay'}
                   safeLabel={t('SWITCH_YEARLY_KEEP')} actionLabel={t('SWITCH_YEARLY_CONTINUE')} onSafe={close} onAction={() => setStep('pay')}>
        {step === 'confirm' ? (
          date ? t('SWITCH_YEARLY_BODY', { price, date }) : t('SWITCH_YEARLY_BODY_NO_DATE', { price })
        ) : embedFailed ? (
          <>
            <p className="st-desc" style={{ margin: 0 }}>{t('SWITCH_YEARLY_EMBED_FAILED')}</p>
            {/* Try again is the filled primary, Keep monthly the outline one, Open Whop a plain text link: full-width 48px rows like step 1. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
              <button type="button" className="dlg-btn dlg-btn-primary" style={{ minHeight: 48, width: '100%' }} onClick={retry}>{t('COMMON_TRY_AGAIN')}</button>
              <button type="button" className="dlg-btn dlg-btn-safe" style={{ minHeight: 48, width: '100%' }} onClick={close}>{t('SWITCH_YEARLY_KEEP')}</button>
              {hosted && <a href={hosted} target="_blank" rel="noopener noreferrer" className="lt-inline-hit" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 48, width: '100%', boxSizing: 'border-box' }}>{t('SETTINGS_SUB_OPEN_WHOP')}</a>}
            </div>
          </>
        ) : (
          <Suspense fallback={<p className="st-desc">{t('UPGRADE_WHOP_EMBED_LOADING')}</p>}>
            <WhopCheckoutEmbed key={embedKey} planId={embed.planId} email={email} environment={embed.environment} returnUrl={returnUrl} onFailed={() => setEmbedFailed(true)} />
          </Suspense>
        )}
      </DialogShell>
    </>
  );
}
