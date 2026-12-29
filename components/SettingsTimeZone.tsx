'use client';
import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '@/lib/settings';
import { useLabels } from '@/lib/labels';

/* THE ACCOUNT'S TIME ZONE CAN BE CHANGED (#1185, PM next batch C). TimezoneSync writes the zone of the first device that opens the account and never again
   (on purpose: a phone abroad or a VPN must not move the quiet hours), so until this row a zone saved wrongly, or a move, could never be put right. The
   device's own zone is the first choice, the full list the second, each name with its current offset. A change saves like every other Settings row
   (useSettings.update) and the alert job reads it on its next run. Built from the page's own controls: st-field, st-input, st-link-btn, st-desc. */

/** "UTC+08:00" for a zone now, or "UTC" at zero; null when the runtime cannot name the offset. */
export function utcOffsetLabel(tz: string, at: Date = new Date()): string | null {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at).find(p => p.type === 'timeZoneName')?.value;
    if (!part) return null;
    return part === 'GMT' ? 'UTC' : part.replace(/^GMT/, 'UTC');
  } catch { return null; }
}

/* Every zone, plain UTC first and once: the browsers' list leaves "UTC" out (Chrome), and /api/settings accepts it like any IANA name. */
function allZones(): string[] {
  const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  let list: string[] = [];
  try { list = fn ? fn('timeZone') : []; } catch { list = []; }
  return ['UTC', ...list.filter(z => z !== 'UTC')];
}

/* Run `fn` once the page is idle (requestIdleCallback, or a short timer where it is missing); returns the cancel. */
function whenIdle(fn: () => void): () => void {
  const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
  if (w.requestIdleCallback) { const h = w.requestIdleCallback(fn, { timeout: 3000 }); return () => w.cancelIdleCallback?.(h); }
  const h = window.setTimeout(fn, 1500); return () => window.clearTimeout(h);
}

export default function SettingsTimeZone() {
  const { settings, settingsLoadStatus, update } = useSettings();
  const { t } = useLabels();
  /* the device's zone is read after mount, so the server render and the first client render agree */
  const [deviceTz, setDeviceTz] = useState<string | null>(null);
  useEffect(() => { try { setDeviceTz(Intl.DateTimeFormat().resolvedOptions().timeZone || null); } catch { setDeviceTz(null); } }, []);
  const saved = settings.timezone;
  /* THE FULL LIST IS BUILT WHEN THE PAGE IS IDLE, NOT DURING THE RENDER (PM): each of the ~420 options needs its own Intl formatter for the offset.
     Until then the select holds only the saved zone, which is all it shows closed. Idle rather than "on the first focus or press": a phone opens
     its native picker on that same tap, before a list added by the handler could render, so the first press could show one option. Building it
     on idle has the list ready long before anyone reaches the row. */
  const [full, setFull] = useState(false);
  useEffect(() => whenIdle(() => setFull(true)), []);
  const zones = useMemo(() => {
    let list = full ? allZones() : (saved ? [saved] : []);
    /* a saved zone the runtime does not list (an alias) is still shown, so the select never pretends another zone is saved */
    if (saved && !list.includes(saved)) list = [saved, ...list];
    const now = new Date();
    return list.map(z => ({ z, label: `${z.replace(/_/g, ' ')} (${utcOffsetLabel(z, now) ?? z})` }));
  }, [saved, full]);
  if (settingsLoadStatus !== 'ready') return null;

  return (
    <div className="st-field" data-testid="settings-timezone">
      <label className="st-field-label" htmlFor="st-timezone">{t('SETTINGS_TZ_LABEL')}</label>
      {deviceTz && deviceTz !== saved && (
        <button type="button" className="st-link-btn" style={{ marginTop: 0, alignSelf: 'flex-start', cursor: 'pointer', fontFamily: 'inherit' }}
          data-testid="settings-timezone-use-device" onClick={() => update({ timezone: deviceTz })}>
          {t('SETTINGS_TZ_USE_DEVICE', { zone: `${deviceTz.replace(/_/g, ' ')} (${utcOffsetLabel(deviceTz) ?? deviceTz})` })}
        </button>
      )}
      <select id="st-timezone" className="st-input" value={saved ?? ''} onChange={e => { if (e.target.value) update({ timezone: e.target.value }); }}>
        {!saved && <option value="" disabled>{'-'}</option>}
        {zones.map(({ z, label }) => <option key={z} value={z}>{label}</option>)}
      </select>
      <div className="st-desc">{t('SETTINGS_TZ_DESC')}</div>
    </div>
  );
}
