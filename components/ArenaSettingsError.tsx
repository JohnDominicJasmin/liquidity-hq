'use client';
import { useState } from 'react';
import { useLabels } from '@/lib/labels';

/* THE FAILED SETTINGS READ, SAID ONCE, AT THE STRATEGY ROW, WHICHEVER TAB IS OPEN (PM, 2026-12-23): the row is disabled on every tab while the saved settings cannot be read, so the reason and the Retry are
   drawn right under it. The Strategy panel no longer draws its own copy of this (it was visible only on the Signals tab). */
export default function ArenaSettingsError({ onRetry }: { onRetry: () => Promise<unknown> }) {
  const { t } = useLabels();
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="arena-settings-error" data-testid="arena-settings-error" role="alert">
      <span className="arena-settings-error-text">{t('STRATEGY_PANEL_LOAD_FAILED')}</span>
      <button type="button" className="arena-settings-error-retry" disabled={retrying} onClick={async () => { setRetrying(true); try { await onRetry(); } finally { setRetrying(false); } }}>
        {retrying ? t('STRATEGY_PANEL_RETRYING') : t('SETTINGS_SAVE_RETRY_BUTTON')}
      </button>
    </div>
  );
}
