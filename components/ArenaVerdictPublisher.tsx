'use client';
import { useEffect } from 'react';
import { publishVerdict, clearVerdict, type VerdictSlot, type VerdictEntry } from '@/lib/arenaVerdicts';

/* Renders nothing; publishes what its parent panel shows to the Arena header's verdict row (lib/arenaVerdicts.ts) and takes it away when the panel goes. */
export default function ArenaVerdictPublisher({ slot, coin, state, text, tone, short }: { slot: VerdictSlot; coin: string; state: VerdictEntry['state']; text: string; tone?: VerdictEntry['tone']; short?: string }) {
  useEffect(() => {
    publishVerdict(slot, { coin, state, text, tone, short });
    return () => clearVerdict(slot, coin);
  }, [slot, coin, state, text, tone, short]);
  return null;
}
