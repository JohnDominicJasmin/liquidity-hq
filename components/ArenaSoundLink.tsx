'use client';
import { useLabels } from '@/lib/labels';
import { useSettings } from '@/lib/settings';
import { unlockAudio, playPing } from '@/lib/arenaSound';

/* THE SOUND CONTROL ON THE COUNTS LINE (approved Arena layout, 2026-12-22): "Sound on" / "Sound off", one plain link that flips the same saved setting the first-visit question writes (settings.arena_sound).
 * Turning it ON runs inside the click, the one moment a browser lets audio start. Drawn only after the settings have loaded, and from 981 px (CSS); on a phone the question and Settings carry it. */
export default function ArenaSoundLink() {
  const { t } = useLabels();
  const { settings, settingsLoadStatus, update } = useSettings();
  if (settingsLoadStatus !== 'ready') return null;
  const on = settings.arena_sound === true;
  const flip = () => {
    if (!on) {
      unlockAudio();
      update({ arena_sound: true });
      window.setTimeout(() => { playPing('move'); }, 60);
    } else {
      update({ arena_sound: false });
    }
  };
  return (
    <button type="button" className="arena-sound-link" data-testid="arena-sound-link" aria-pressed={on} onClick={flip}>
      {t(on ? 'ARENA_SOUND_LINK_ON' : 'ARENA_SOUND_LINK_OFF')}
    </button>
  );
}
