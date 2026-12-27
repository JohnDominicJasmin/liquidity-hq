'use client';
import { useState } from 'react';
import { useLabels } from '@/lib/labels';
import { reportShownHttp, shownStatusOf } from '@/lib/shownErrors';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';

/* Settings > Account: download what we hold about the account as one file (142e). The file comes from /api/account/export. */
export default function DownloadMyData() {
  const { t } = useLabels();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const token = await getAuthToken();
      const r = await fetch('/api/account/export', { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: deadlineSignal(60_000) });
      if (!r.ok) throw new Error(`export failed ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `liquidityhq-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      reportShownHttp('account', 'ACCOUNT_EXPORT_FAILED', shownStatusOf(e));
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <div className="st-field" data-testid="download-my-data">
      <div className="st-field-label">{t('ACCOUNT_EXPORT_LABEL')}</div>
      <div className="st-desc" style={{ marginTop: 4, marginBottom: 8 }}>{t('ACCOUNT_EXPORT_HINT')}</div>
      <button type="button" className="st-plain-btn" disabled={busy} onClick={() => { void download(); }} style={{ marginTop: 0 }}>
        {t(busy ? 'ACCOUNT_EXPORT_WORKING' : 'ACCOUNT_EXPORT_BUTTON')}
      </button>
      {failed && <div className="st-desc" role="alert" style={{ marginTop: 8 }}>{t('ACCOUNT_EXPORT_ERROR')}</div>}
    </div>
  );
}
