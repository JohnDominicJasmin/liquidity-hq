'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLabels } from '@/lib/labels';
import { useSettings } from '@/lib/settings';
import { getAuthToken } from '@/lib/supabase';

/* SAYS WHEN A PRICE ALERT CANNOT BE DELIVERED, where one is being saved away from the Alerts page (142ca). A price alert goes out over Telegram only, and only with its
 * switch on. Nothing is claimed until a read has answered: a failed read shows nothing. */
export default function PriceAlertReachNote({ onProblem }: { onProblem: (has: boolean) => void }) {
  const { t } = useLabels();
  const { settings, settingsLoadStatus } = useSettings();
  const [off, setOff] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch('/api/alert-prefs', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const d = await res.json() as { muted?: string[] };
      if (live) setOff(d.muted?.includes('price_alerts') === true);
    })().catch(() => { /* unknown: say nothing */ });
    return () => { live = false; };
  }, []);

  const notConnected = settingsLoadStatus === 'ready' && !settings.telegram_chat_id;
  useEffect(() => { onProblem(notConnected || off); }, [notConnected, off, onProblem]);

  const turnOn = async () => {
    setSaveFailed(false);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/alert-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ key: 'price_alerts', muted: false }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setOff(false);
    } catch {
      setSaveFailed(true);
    }
  };

  /* Plain lines in body colour and the one action as a button, no box inside the form's box (#2875 G2, G3). */
  const line = { fontSize: 'var(--fs-caption)', color: 'var(--txt2)' } as const;
  return (
    <div role="status">
      {(notConnected || off) && (
        <div data-testid="price-alert-unreachable" style={{ display: 'grid', gap: 8, justifyItems: 'start' }}>
          {notConnected && (
            <>
              <span style={line}>{t('ALERTS_PA_NOT_CONNECTED')}</span>
              <Link href="/alerts#connect-telegram" className="tjx-outline fit" data-testid="price-alert-connect">{t('ALERTS_CONNECT_TELEGRAM_TITLE')}</Link>
            </>
          )}
          {off && (
            <>
              <span style={line}>{t('ALERTS_PA_TURNED_OFF')}</span>
              <button type="button" className="tjx-outline fit" data-testid="price-alert-turn-on" onClick={() => { void turnOn(); }}>{t('ALERTS_PA_TURN_ON')}</button>
              {saveFailed && <span style={{ ...line, color: 'var(--red)' }}>{t('ALERTS_SAVE_FAILED')}</span>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
