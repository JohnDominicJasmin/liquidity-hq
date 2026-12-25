'use client';
import { lazy, Suspense, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { formatPlanDate } from '@/lib/planDate';
import DialogShell from '@/components/DialogShell';
import { askCheckoutPlan, hostedCheckoutUrlFor, type ServerCheckoutChoice } from '@/lib/checkout';
import { getAuthToken } from '@/lib/supabase';
import { usd } from '@/lib/pricing';

const WhopCheckoutEmbed = lazy(() => import('@/components/WhopCheckoutEmbed'));

/* Settings > Subscription, a monthly subscriber: switch to yearly without cancelling and buying again (142ag).
 * Step 1 says what will happen. Step 2 is the yearly checkout in the same dialog, the account email filled and locked. The monthly plan is stopped by the
 * server itself once the yearly payment lands (lib/whopGrant.ts stopSupersededMemberships), and the year starts when the paid month ends. Renders nothing
 * when the account has no email.
 * #1630: the yearly plan and its price come from the server when the dialog opens (app/api/checkout/plan): a running founding member gets the founding
 * yearly plan ($190) whatever the founding count says, everyone else the standard one ($290). Nothing is read from a public plan link. */
export default function SwitchToYearly({ untilDate }: { untilDate: string | null }) {
  const { t, locale } = useLabels();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'confirm' | 'pay'>('confirm');
  const [embedFailed, setEmbedFailed] = useState(false);
  const [embedKey, setEmbedKey] = useState(0);
  /* The server's yearly plan for this account: null while asking, 'unavailable' when it could not be opened. */
  const [choice, setChoice] = useState<ServerCheckoutChoice | 'unavailable' | null>(null);
  const close = () => { setOpen(false); setStep('confirm'); setEmbedFailed(false); };
  const retry = () => { setEmbedFailed(false); setEmbedKey(k => k + 1); };
  const ask = async () => {
    setChoice(null);
    const a = await askCheckoutPlan('annual', (await getAuthToken().catch(() => null)) ?? null);
    setChoice(a.kind === 'ok' ? a.choice : 'unavailable');
  };
  const email = user?.email ?? null;
  if (!email) return null;
  const date = untilDate ? formatPlanDate(untilDate, locale) : null;
  const ready = choice && choice !== 'unavailable' ? choice : null;
  const price = ready ? usd(ready.usd) : '';
  const hosted = ready ? hostedCheckoutUrlFor(ready, email) : null;
  /* `checkout=yearly` marks the return (Settings then hides this button and checks for the yearly plan). Display only: the plan comes from the webhook. */
  const returnUrl = `${window.location.origin}/settings?checkout=yearly`;
  return (
    <>
      <button type="button" className="st-save-btn" style={{ marginTop: 8 }} onClick={() => { setOpen(true); void ask(); }}>{t('SWITCH_YEARLY_BUTTON')}</button>
      {/* Step 1: Keep monthly is the safe choice (left, first focus), Continue to payment the primary action (not destructive, so not red). Step 2 is the checkout in the same sheet.
          Continue waits for the server's yearly price, so the sentence above it always names the price that will be charged. */}
      <DialogShell open={open} title={t('SWITCH_YEARLY_TITLE')} tone="primary" hideActions={step === 'pay' || !ready}
                   safeLabel={t('SWITCH_YEARLY_KEEP')} actionLabel={t('SWITCH_YEARLY_CONTINUE')} onSafe={close} onAction={() => setStep('pay')}>
        {!ready ? (
          choice === 'unavailable' ? (
            <>
              <p className="st-desc" style={{ margin: 0 }}>{t('UPGRADE_OFFER_TRY_AGAIN')}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                <button type="button" className="dlg-btn dlg-btn-primary" style={{ minHeight: 48, width: '100%' }} onClick={() => { void ask(); }}>{t('COMMON_TRY_AGAIN')}</button>
                <button type="button" className="dlg-btn dlg-btn-safe" style={{ minHeight: 48, width: '100%' }} onClick={close}>{t('SWITCH_YEARLY_KEEP')}</button>
              </div>
            </>
          ) : (
            <p className="st-desc" role="status" style={{ margin: 0 }}>{t('UPGRADE_LOADING')}</p>
          )
        ) : step === 'confirm' ? (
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
            <WhopCheckoutEmbed key={embedKey} planId={ready.whopPlanId} email={email} environment={ready.environment} returnUrl={returnUrl} onFailed={() => setEmbedFailed(true)} />
          </Suspense>
        )}
      </DialogShell>
    </>
  );
}
