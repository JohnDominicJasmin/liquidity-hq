import { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { COINS } from './coins.ts';
import { FREE_SIGNAL_COINS } from './signalCoinGate.ts';

/* THE DEFAULT ALERT MUTES, WRITTEN ON THE SERVER (PM's review, 2026-12-25, Q2/Q8). They were written only by the /alerts page, so a person who turned on push in Settings, or linked Telegram, and
   never opened /alerts got every coin and timeframe. Now they are written at the first push subscribe, at the Telegram link and by the page, all through this one function, in one batch write per
   set together with its marker, so the marker can never be written for defaults that were not.
   Markers are ordinary rows under a `seeded:` prefix the alert job's mute keys can never produce, so a marker can never silence a real alert. A set already marked is never written again: the
   person's own later choices stay as they are. */
export const SEEDED_COINS = 'seeded:coins';
export const SEEDED_EMA_TFS = 'seeded:ema_signal_tfs';
export const ALERT_EMA_TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d'] as const;
export const DEFAULT_ON_TFS: readonly string[] = ['1h', '4h', '1d'];

export type SeedResult = { ok: true; muted: string[] } | { ok: false };

export async function seedAlertDefaults(userId: string): Promise<SeedResult> {
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from(T.muted_alerts).select('key').eq('user_id', userId);
    if (error) return { ok: false };
    const have = new Set((data ?? []).map(r => String(r.key)));
    const rows: Array<{ user_id: string; key: string }> = [];
    if (!have.has(SEEDED_COINS)) {
      for (const c of COINS) if (!(FREE_SIGNAL_COINS as readonly string[]).includes(c)) rows.push({ user_id: userId, key: `coin:${c}` });
      rows.push({ user_id: userId, key: SEEDED_COINS });
    }
    if (!have.has(SEEDED_EMA_TFS)) {
      for (const tf of ALERT_EMA_TFS) if (!DEFAULT_ON_TFS.includes(tf)) rows.push({ user_id: userId, key: `ema_signal_${tf}` });
      rows.push({ user_id: userId, key: SEEDED_EMA_TFS });
    }
    if (rows.length) {
      const { error: wErr } = await db.from(T.muted_alerts).upsert(rows, { onConflict: 'user_id,key', ignoreDuplicates: true });
      if (wErr) return { ok: false };
      for (const r of rows) have.add(r.key);
    }
    return { ok: true, muted: [...have] };
  } catch {
    return { ok: false };
  }
}
