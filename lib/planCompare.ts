/* THE FREE / PRO TABLE ON /upgrade (#1630, the approved design). Every number comes from the code that enforces it (lib/limits.ts,
 * lib/ownRowLimits.ts, lib/signalCoinGate.ts), so the table cannot promise a limit the product does not have. */
import type { LabelKey } from './labelKeys.ts';
import { AI_LIMITS, FREE_FALLBACK_TF, GATED_TFS } from './limits.ts';
import { ACTIVE_ALERT_CAP } from './ownRowLimits.ts';
import { FREE_SIGNAL_COINS } from './signalCoinGate.ts';

export type CompareCell =
  | { kind: 'yes' } | { kind: 'no' } | { kind: 'everyCoin' }
  | { kind: 'number'; n: number }
  | { kind: 'coins'; coins: readonly string[] }
  | { kind: 'tfFrom'; tf: string };

export interface CompareRow { id: string; labelKey: LabelKey; free: CompareCell; pro: CompareCell }
export interface CompareGroup { id: string; labelKey: LabelKey; rows: CompareRow[] }

const F = AI_LIMITS.free, P = AI_LIMITS.pro;
const majors = FREE_SIGNAL_COINS.map(c => c.toUpperCase());

export const PLAN_COMPARE: CompareGroup[] = [
  { id: 'signals', labelKey: 'UPGRADE_CMP_G_SIGNALS', rows: [
    { id: 'timeframes', labelKey: 'UPGRADE_CMP_TIMEFRAMES', free: { kind: 'tfFrom', tf: FREE_FALLBACK_TF }, pro: { kind: 'tfFrom', tf: GATED_TFS[0] } },
    { id: 'strategy',   labelKey: 'UPGRADE_CMP_STRATEGY',   free: { kind: 'coins', coins: majors }, pro: { kind: 'everyCoin' } },
    { id: 'levels',     labelKey: 'UPGRADE_CMP_LEVELS',     free: { kind: 'coins', coins: majors }, pro: { kind: 'everyCoin' } },
    { id: 'channel',    labelKey: 'UPGRADE_CMP_CHANNEL',    free: { kind: 'no' }, pro: { kind: 'yes' } },
    { id: 'confluence', labelKey: 'UPGRADE_CMP_CONFLUENCE', free: { kind: 'no' }, pro: { kind: 'yes' } },
  ] },
  { id: 'ai', labelKey: 'UPGRADE_CMP_G_AI', rows: [
    { id: 'quick',  labelKey: 'UPGRADE_CMP_QUICK',  free: { kind: 'number', n: F.quick },  pro: { kind: 'number', n: P.quick } },
    { id: 'deep',   labelKey: 'UPGRADE_CMP_DEEP',   free: { kind: 'number', n: F.deep },   pro: { kind: 'number', n: P.deep } },
    { id: 'chat',   labelKey: 'UPGRADE_CMP_CHAT',   free: { kind: 'number', n: F.chat },   pro: { kind: 'number', n: P.chat } },
    { id: 'search', labelKey: 'UPGRADE_CMP_SEARCH', free: { kind: 'number', n: F.search }, pro: { kind: 'number', n: P.search } },
    { id: 'tools',  labelKey: 'UPGRADE_CMP_TOOLS',  free: F.toolPool ? { kind: 'number', n: F.toolPool } : { kind: 'no' }, pro: { kind: 'number', n: P.toolPool ?? 0 } },
    { id: 'ownSettings', labelKey: 'UPGRADE_CMP_OWN_SETTINGS', free: { kind: 'no' }, pro: { kind: 'yes' } },
  ] },
  { id: 'alerts', labelKey: 'UPGRADE_CMP_G_ALERTS', rows: [
    { id: 'telegram',    labelKey: 'UPGRADE_CMP_TELEGRAM',     free: { kind: 'no' }, pro: { kind: 'yes' } },
    { id: 'priceAlerts', labelKey: 'UPGRADE_CMP_PRICE_ALERTS', free: { kind: 'no' }, pro: { kind: 'number', n: ACTIVE_ALERT_CAP } },
  ] },
];
