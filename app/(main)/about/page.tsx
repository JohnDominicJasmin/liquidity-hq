'use client';
import { useLabels } from '@/lib/labels';
import Link from 'next/link';
import EmailLinked from '@/components/EmailLinked';
import { SHOW_PERFORMANCE_STATS } from '@/lib/flags';

/* The steps name the pages; the name is the link (142gd), in the same weight and colour as before, underlined. */
const STEP_LINK: React.CSSProperties = { color: 'var(--txt)', fontWeight: 700, textDecoration: 'underline' };

export default function About() {
  const { t } = useLabels();

  return (
    <div>
      <div style={{ padding: '1rem 0 0.5rem' }}>
        {/* #1740 item 3: an <h1>, not a styled <div>. This already LOOKED like the page heading and was
            already the first thing on it - it just was not marked as one, so the page had no h1 at all.
            Same label, same styles, so nothing moves: fs-section and weight 700 are carried explicitly
            and the browser's default h1 margin is zeroed. /  and /upgrade already have one; /about was
            the only page of the three that genuinely did not, which corrects the brief. */}
        <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', margin: '0 0 14px' }}>{t('ABOUT_PAGE_TITLE')}</h1>
      </div>

      <div className="card">
        <div className="lbl">{t('ABOUT_WHAT_THIS_IS_LABEL')}</div>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt2)', lineHeight: 1.7 }}>
          {t('ABOUT_WHAT_THIS_IS_BODY')}
        </div>
      </div>

      <div className="card">
        <div className="lbl">{t('ABOUT_DATA_SOURCES_LABEL')}</div>
        {[
          [t('ABOUT_DATA_SOURCE_PRICES_LABEL'), t('ABOUT_DATA_SOURCE_PRICES_VALUE')],
          [t('ABOUT_DATA_SOURCE_ALTCOINS_LABEL'), t('ABOUT_DATA_SOURCE_ALTCOINS_VALUE')],
          [t('ABOUT_DATA_SOURCE_FUNDING_OI_LABEL'), t('ABOUT_DATA_SOURCE_FUNDING_OI_VALUE2')],
          [t('ABOUT_DATA_SOURCE_LONG_SHORT_LABEL'), t('ABOUT_DATA_SOURCE_LONG_SHORT_VALUE2')],
          [t('ABOUT_DATA_SOURCE_FEAR_GREED_LABEL'), t('ABOUT_DATA_SOURCE_FEAR_GREED_VALUE')],
          [t('ABOUT_DATA_SOURCE_BTC_DOMINANCE_LABEL'), t('ABOUT_DATA_SOURCE_BTC_DOMINANCE_VALUE')],
          [t('ABOUT_DATA_SOURCE_BREAKING_NEWS_LABEL'), t('ABOUT_DATA_SOURCE_BREAKING_NEWS_VALUE2')],
          [t('ABOUT_DATA_SOURCE_CRYPTO_NEWS_LABEL'), t('ABOUT_DATA_SOURCE_CRYPTO_NEWS_VALUE')],
          [t('ABOUT_DATA_SOURCE_ECON_CALENDAR_LABEL'), t('ABOUT_DATA_SOURCE_ECON_CALENDAR_VALUE')],
          [t('ABOUT_DATA_SOURCE_MORE_LABEL'), t('ABOUT_DATA_SOURCE_MORE_VALUE')],
          [t('ABOUT_DATA_SOURCE_AI_SIGNAL_LABEL'), t('ABOUT_DATA_SOURCE_AI_SIGNAL_VALUE')],
        ].map(([k, v]) => (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '0.5px solid var(--bdr)', fontSize: 'var(--fs-caption)' }}>
            <span style={{ color: 'var(--txt3)' }}>{k}</span>
            <span style={{ color: 'var(--txt2)', textAlign: 'right', maxWidth: '60%' }}>{v}</span>
          </div>
        ))}
        <div style={{ marginTop: 10, fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
          <Link href="/privacy" style={{ color: 'inherit', textDecoration: 'underline', display: 'inline-block', padding: '5px 0', margin: '-5px 0' }}>{t('ABOUT_DATA_SOURCES_NOTE')}</Link>
        </div>
      </div>

      <div className="card">
        <div className="lbl">{t('ABOUT_HOW_TO_USE_LABEL')}</div>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt2)', lineHeight: 1.8 }}>
          1. <strong style={{ color: 'var(--txt)' }}>{t('ABOUT_STEP1_BOLD')}</strong> - {t('ABOUT_STEP1_TEXT')}<br />
          2. <strong style={{ color: 'var(--txt)' }}>{t('ABOUT_STEP2_BOLD')}</strong> - {t('ABOUT_STEP2_TEXT')}<br />
          3. <strong style={{ color: 'var(--txt)' }}>{t('ABOUT_STEP3_BOLD')}</strong> - {t('ABOUT_STEP3_TEXT2')}<br />
          4. <strong style={{ color: 'var(--txt)' }}>{t('ABOUT_STEP4_BOLD')}</strong> - {t('ABOUT_STEP4_TEXT2')}<br />
          5. <strong style={{ color: 'var(--txt)' }}>{t('ABOUT_STEP5_BOLD')}</strong> - {t('ABOUT_STEP5_TEXT')}
          {/* Step 6 points at Signal Accuracy, which is hidden while SHOW_PERFORMANCE_STATS is off (owner, 2026-10-16, #1574). */}
          {SHOW_PERFORMANCE_STATS && <><br />6. <Link href="/journal" style={STEP_LINK}>{t('ABOUT_STEP6_BOLD')}</Link> - {t('ABOUT_STEP6_TEXT')}</>}
        </div>
      </div>

      <div className="card">
        <div className="lbl">{t('ABOUT_REMINDER_LABEL')}</div>
        <div className="pbox">
          <div className="pt">{t('ABOUT_REMINDER_TITLE')}</div>
          <div className="pb">{t('ABOUT_REMINDER_BODY')}</div>
        </div>
      </div>

      {/* #1347 item 34: Privacy and Terms both point here for a contact
          address - this card is what makes that true rather than a dead
          end. */}
      <div className="card">
        <div className="lbl">{t('ABOUT_CONTACT_LABEL')}</div>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt2)', lineHeight: 1.7 }}>
          <EmailLinked text={t('ABOUT_CONTACT_BODY')} />
        </div>
      </div>
    </div>
  );
}
