'use client';
import { useUndoDelete } from '@/components/UndoToast';
import { fmtAlertPrice } from '@/lib/alertPrice';   // B4: small prices (PEPE, DOGE) keep their digits
import ConfirmDialog from '@/components/ConfirmDialog';
import { useLivePrice, priceForInput } from '@/lib/useLivePrice';
import { useUserDraft } from '@/lib/userDraft';
import { useSessionKept } from '@/lib/useSessionKept';
import { THESES_NAME, RULES_NAME } from '@/lib/accountStorage';
import { useAccountNotes } from '@/lib/useAccountNotes';
import { useFormDraft } from '@/lib/useFormDraft';
import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { COINS, UNIVERSE_COINS, CoinId } from '@/lib/marketStore';
import { getLocalNow, getSessionName } from '@/lib/session';
import { localDateString } from '@/lib/localDate';
import { trText } from '@/lib/marketReadText';
import { getSupabase, getAuthToken } from '@/lib/supabase';
import AuthGate from './AuthGate';
import { useAuth } from './AuthProvider';
import { LockedFeatureCard, EntitlementUnknownCard } from './UpgradeGateModal';
import Tip from './Tip';
import CoinMultiSelect from './CoinMultiSelect';
import { Warn } from './icons';
import { track } from '@/lib/analytics';
import { withAlpha } from '@/lib/color';
import { T } from '@/lib/tables';
import { coinBadgeColor } from '@/lib/coinBadge';
import LoadingState from '@/components/LoadingState';
import PageHintLine from '@/components/PageHintLine';
import { putBack } from '@/lib/undoRestore';
import { useLabels } from '@/lib/labels';
import { reportShownError } from '@/lib/shownErrors';
import { aiErrorText } from '@/lib/aiErrorText';
import type { LabelKey } from '@/lib/labelKeys';
import { TEXT_LIMITS } from '@/lib/ownRowLimits';
import AiDisclaimer from '@/components/AiDisclaimer';
import { shadowPickMade } from '@/lib/shadowStrategy';
import { dateLocale } from '@/lib/dateLocale';
import { useRefetchOnResume } from '@/lib/useRefetchOnResume';
import { computeJournalStats, tradeR, decidedWinRate, isMissingColumnError, statTone, MIN_DECIDED_TRADES as MIN_DECIDED } from '@/lib/journalStats';
import { readKept, writeKept } from '@/lib/useKeptChoice';

type Direction = 'LONG' | 'SHORT';
type TradeResult = 'OPEN' | 'WIN' | 'LOSS' | 'BE';
/** The words for a result, sentence case, in the reader's language. */
const RESULT_WORD = { OPEN: 'TRADE_JOURNAL_HISTORY_RESULT_OPEN', WIN: 'TRADE_JOURNAL_HISTORY_RESULT_WIN', LOSS: 'TRADE_JOURNAL_HISTORY_RESULT_LOSS', BE: 'TRADE_JOURNAL_HISTORY_RESULT_BE' } as const;
type SetupType = 'Squeeze' | 'Breakout' | 'Reversal' | 'Range' | 'News' | 'Other';

/* ── Rule Engine types ── */
type RuleField    = 'coin' | 'direction' | 'setup_type' | 'leverage' | 'session';
type RuleOperator = 'is' | 'is_not' | 'lte' | 'gte';

interface TradingRule {
  id:       string;
  name:     string;
  field:    RuleField;
  operator: RuleOperator;
  value:    string;   // comma-separated for multi-value (coin, session)
  enabled:  boolean;
  /** A second condition the trade must also meet (the quick-add "Only long BTC/ETH" is a coin AND a direction). */
  also?:    RuleCondition;
}
type RuleCondition = Pick<TradingRule, 'field' | 'operator' | 'value'>;

/**
 * An accessible name that degrades to readable English rather than to a raw key.
 *
 * `t()` returns the KEY ITSELF when no row exists (lib/labels.ts: "key => key as
 * the ultimate fallback"). That is the right call for visible text - a legible
 * placeholder beats a blank page - but it is the wrong outcome for an
 * aria-label, where nobody would ever SEE the problem and a screen reader would
 * simply read "TRADE_JOURNAL_RULES_FIELD_ARIA" aloud.
 *
 * So these three names are decoupled from migration timing: if
 * 20260807m_labels_seed_rule_builder_names.sql has not been applied yet, or the
 * labels fetch is still in flight, the user hears English instead of a constant.
 *
 * Only used for names that are invisible by design. Visible text must NOT use
 * this - it would hide a missing translation instead of surfacing it.
 */
function ariaName(t: (k: LabelKey) => string, key: LabelKey, english: string): string {
  const value = t(key);
  return value === key ? english : value;
}

const RULE_FIELD_LABEL_KEYS: Record<RuleField, LabelKey> = {
  coin:       'TRADE_JOURNAL_RULES_FIELD_COIN',
  direction:  'TRADE_JOURNAL_RULES_FIELD_DIRECTION',
  setup_type: 'TRADE_JOURNAL_RULES_FIELD_SETUP',
  leverage:   'TRADE_JOURNAL_RULES_FIELD_LEVERAGE',
  session:    'TRADE_JOURNAL_RULES_FIELD_SESSION',
};

const RULE_OP_LABEL_KEYS: Record<RuleOperator, LabelKey> = {
  is:     'TRADE_JOURNAL_RULES_OP_IS',
  is_not: 'TRADE_JOURNAL_RULES_OP_IS_NOT',
  lte:    'TRADE_JOURNAL_RULES_OP_LTE',
  gte:    'TRADE_JOURNAL_RULES_OP_GTE',
};

const SESSIONS = ['New York', 'London', 'Asia', 'Pre-Market', 'Weekend'];
/* The stored value is the English name (rules compare it); only the option text is translated (#1185). */
const SESSION_LABEL_KEYS: Record<string, LabelKey> = { 'New York': 'JOURNAL_SESSION_NEW_YORK', London: 'JOURNAL_SESSION_LONDON', Asia: 'JOURNAL_SESSION_ASIA', 'Pre-Market': 'JOURNAL_SESSION_PRE_MARKET', Weekend: 'JOURNAL_SESSION_WEEKEND' };

/* THE LIVE SESSION NAME IS NOT THE RULE'S SESSION OPTION (PM, 2026-11-20, QA's #2741 pass): a trade stores, and the form reads, the live window name from lib/session.ts getSessionName ("NY Session", "London Open", ...), while a session rule's value is one of SESSIONS ("New York", "London", ...). Compared raw they never matched, so "NY or London only" read as violated on every trade. The live name is mapped to the option it belongs to before the compare; display and the stored value are unchanged. NY Session and Prime (the 18-21 UTC US session) are New York; God Tier (the Sunday window) is Weekend; Mon Evening (Mon 12:00-15:00 UTC, checked before NY Session) is New York, PM's fallback because the rule check only has the stored name, not the trade's time (PM would split it 12:00-13:29 Pre-Market / 13:30-15:00 New York with a timestamp); Dead Zone and anything else compare raw and match no option. */
const RULE_SESSION_OF_LIVE: Record<string, string> = {
  'NY Session': 'New York', 'Prime': 'New York', 'Mon Evening': 'New York', 'London Open': 'London', 'Asia Session': 'Asia', 'Pre-NY': 'Pre-Market', 'God Tier': 'Weekend',
};
function ruleSessionName(live: string): string {
  return RULE_SESSION_OF_LIVE[live] ?? live;
}

type RuleFields = { coin: string; direction: string; setup_type: string; leverage: number; session: string };
/* "ONLY LONG BTC/ETH" CHECKS THE DIRECTION TOO (#1185, 2026-12-29): the quick-add rule was stored as "coin is btc, eth" alone, so a SHORT on BTC passed a rule
   named "only long". It now carries its second condition (direction is LONG). A rule saved before this has no `also`; it is the quick-add rule when its name,
   field and value are the quick-add's own, and then it gets the quick-add's second condition. A custom rule keeps exactly what it says. */
function ruleAlso(rule: TradingRule): RuleCondition | undefined {
  if (rule.also) return rule.also;
  const preset = RULE_PRESETS.find(p => p.name === rule.name && p.field === rule.field && p.value === rule.value);
  return preset?.also;
}
/* Check a single rule against live form fields. Returns true = VIOLATION */
function ruleViolated(rule: TradingRule, fields: RuleFields): boolean {
  if (!rule.enabled) return false;
  if (conditionViolated(rule, fields)) return true;
  const also = ruleAlso(rule);
  return also ? conditionViolated(also, fields) : false;
}
function conditionViolated(rule: RuleCondition, fields: RuleFields): boolean {
  // An unknown is not a violation: an older trade with no stored session cannot break a session rule.
  if (rule.field === 'session' && !fields.session) return false;
  const raw = rule.field === 'session' ? ruleSessionName(fields.session) : fields[rule.field];
  const vals = rule.value.split(',').map(v => v.trim().toLowerCase());
  const cmp  = String(raw).toLowerCase();
  switch (rule.operator) {
    case 'is':     return !vals.includes(cmp);
    case 'is_not': return vals.includes(cmp);
    case 'lte':    return Number(raw) > Number(rule.value);
    case 'gte':    return Number(raw) < Number(rule.value);
  }
}

/* Human-readable rule summary: the rule's conditions, each in the words the form uses, one after the other */
function ruleLabel(r: TradingRule, t: (key: LabelKey, vars?: Record<string, string | number>) => string): string {
  const also = ruleAlso(r);
  return also ? `${conditionLabel(r, t)}; ${conditionLabel(also, t)}` : conditionLabel(r, t);
}
function conditionLabel(r: RuleCondition, t: (key: LabelKey, vars?: Record<string, string | number>) => string): string {
  const field = t(RULE_FIELD_LABEL_KEYS[r.field]);
  const op    = t(RULE_OP_LABEL_KEYS[r.operator]);
  const val   = (r.operator === 'lte' || r.operator === 'gte')
    ? (r.field === 'leverage' ? r.value + 'x' : r.value)
    : r.value.split(',').map(v => ruleValueText(r.field, v.trim(), t)).join(', ');
  return `${field} ${op} ${val}`;
}

/* B6: A RULE'S STORED WORDS ARE SHOWN IN THE PAGE'S LANGUAGE. A quick-add rule is stored with its English name and English values (LONG, Squeeze, New York): they are what the rule compares, so the stored data stays as it is; only what is shown goes through the keys the rest of the Journal already uses. A word no key knows (a custom rule's own name, an older value) is shown as it is. */
function ruleValueText(field: RuleField, v: string, t: (key: LabelKey) => string): string {
  if (field === 'direction') return v === 'LONG' ? t('TRADE_JOURNAL_LOG_DIR_LONG_BUTTON') : v === 'SHORT' ? t('TRADE_JOURNAL_LOG_DIR_SHORT_BUTTON') : v;
  if (field === 'setup_type') return SETUP_LABEL_KEYS[v] ? t(SETUP_LABEL_KEYS[v]) : v;
  if (field === 'session') return SESSION_LABEL_KEYS[v] ? t(SESSION_LABEL_KEYS[v]) : v;
  return v;
}
function ruleNameText(r: TradingRule, t: (key: LabelKey) => string): string {
  const preset = RULE_PRESETS.find(p => p.name === r.name);
  return preset ? t(preset.labelKey) : r.name;
}

/* Quick-add presets. `name` stays the stable, untranslated id used for the
   exists-check and persisted rule storage; `labelKey` is the translated
   display text shown on the button. */
const RULE_PRESETS: (Omit<TradingRule, 'id'> & { labelKey: LabelKey })[] = [
  { name: 'Only long BTC/ETH',      field: 'coin',       operator: 'is',     value: 'btc,eth',      enabled: true, labelKey: 'TRADE_JOURNAL_RULES_PRESET_LONG_BTC_ETH', also: { field: 'direction', operator: 'is', value: 'LONG' } },
  { name: 'Max 20x leverage',       field: 'leverage',   operator: 'lte',    value: '20',           enabled: true, labelKey: 'TRADE_JOURNAL_RULES_PRESET_MAX_20X_LEVERAGE' },
  { name: 'Only LONG trades',       field: 'direction',  operator: 'is',     value: 'LONG',         enabled: true, labelKey: 'TRADE_JOURNAL_RULES_PRESET_ONLY_LONG' },
  { name: 'Squeeze setups only',    field: 'setup_type', operator: 'is',     value: 'Squeeze',      enabled: true, labelKey: 'TRADE_JOURNAL_RULES_PRESET_SQUEEZE_ONLY' },
  { name: 'NY or London only',      field: 'session',    operator: 'is',     value: 'New York,London', enabled: true, labelKey: 'TRADE_JOURNAL_RULES_PRESET_NY_LONDON' },
  { name: 'No Other setup',         field: 'setup_type', operator: 'is_not', value: 'Other',        enabled: true, labelKey: 'TRADE_JOURNAL_RULES_PRESET_NO_OTHER_SETUP' },
];

interface Trade {
  id?: string;
  created_at?: string;
  coin: string;
  direction: Direction;
  setup_type: string;
  entry_price: number;
  exit_price?: number | null;
  stop_loss: number;
  take_profit?: number | null;
  position_size_usd?: number | null;
  risk_usd?: number | null;
  leverage?: number | null;
  result: TradeResult;
  pnl_usd?: number | null;
  pnl_r?: number | null;
  notes?: string;
  session?: string;
  closed_at?: string | null;
}

const SETUPS: SetupType[] = ['Squeeze', 'Breakout', 'Reversal', 'Range', 'News', 'Other'];
/* The setup names are stored in English; they are SHOWN in the page's language (path 17). A name this list does not know (an older row) is shown as it is. */
const SETUP_LABEL_KEYS: Record<string, LabelKey> = {
  Squeeze: 'TRADE_JOURNAL_SETUP_SQUEEZE', Breakout: 'TRADE_JOURNAL_SETUP_BREAKOUT', Reversal: 'TRADE_JOURNAL_SETUP_REVERSAL',
  Range: 'TRADE_JOURNAL_SETUP_RANGE', News: 'TRADE_JOURNAL_SETUP_NEWS', Other: 'TRADE_JOURNAL_SETUP_OTHER',
};
const TONE_COLOR = { good: 'var(--green-2)', bad: 'var(--red)', none: 'var(--txt3)' } as const;

function fmtUSD(v: number | null | undefined, showSign = true) {
  if (v == null) return '-';
  const sign = v < 0 ? '-' : showSign ? '+' : '';
  return sign + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** How many of a user's newest trades the journal loads. The stats cover these, and say so when the cap is reached.
 *  EVERY TRADE, NOT THE NEWEST 200 (#1185, 2026-12-29): the read stopped at 200, so a trader's 201st trade and older could not be seen in History (its pages
 *  ended at the 200th) and were left out of the stats. The trades are now read in pages of 1000 (the database answers at most 1000 rows a request) until a
 *  page comes back short, up to this ceiling, which only guards the browser; History's own pages show them 20 at a time as before. */
const JOURNAL_TRADES_LIMIT = 10_000;
const JOURNAL_READ_PAGE = 1000;

/** One read of the user's trades, repeated up to twice (after 2 s, then 6 s) while it answers with an error. A single failed read (a token not
 *  ready yet, a network blip) is the common case, and it used to put "Couldn't load your trades" on screen until the button was pressed. The
 *  loading state shows meanwhile; only a read that fails all three times reaches the error and its Try again button. */
async function readTradesWithRetry(db: NonNullable<ReturnType<typeof getSupabase>>) {
  const read = async () => {
    const rows: Trade[] = [];
    for (let from = 0; from < JOURNAL_TRADES_LIMIT; from += JOURNAL_READ_PAGE) {
      /* newest first, the id breaking a tie, so a page boundary never repeats or skips a trade with the same created_at */
      const page = await db.from(T.trades).select('*').order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(from, Math.min(from + JOURNAL_READ_PAGE, JOURNAL_TRADES_LIMIT) - 1);
      if (page.error) return { data: null, error: page.error };
      rows.push(...((page.data ?? []) as Trade[]));
      if ((page.data ?? []).length < JOURNAL_READ_PAGE) break;
    }
    return { data: rows, error: null };
  };
  let res = await read();
  for (const waitMs of [2_000, 6_000]) {
    if (!res.error) break;
    await new Promise(r => setTimeout(r, waitMs));
    res = await read();
  }
  return res;
}

function fmtDate(s: string, loc: string | undefined) {
  const d = new Date(s);
  // undefined locale = follow the viewer's own formatting conventions. The
  // instant was always right here (no timeZone override), but a hard-coded
  // locale forced one fixed date/time format on every user.
  return d.toLocaleDateString(loc, { month: 'short', day: 'numeric' })
    + ' ' + d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
}

/* ── Shadow Account result renderer ── */
const SHADOW_SECTIONS: { key: string; labelKey: LabelKey; color?: string }[] = [
  { key: 'IMPLICIT_RULES',       labelKey: 'TRADE_JOURNAL_SHADOW_SECTION_IMPLICIT_RULES' },
  { key: 'BEHAVIORAL_PATTERNS',  labelKey: 'TRADE_JOURNAL_SHADOW_SECTION_BEHAVIORAL_PATTERNS' },
  { key: 'SHADOW_STRATEGY',      labelKey: 'TRADE_JOURNAL_SHADOW_SECTION_STRATEGY', color: 'var(--accent)' },
  { key: 'RULE_VIOLATIONS',      labelKey: 'TRADE_JOURNAL_SHADOW_SECTION_VIOLATIONS', color: 'var(--red)' },
  { key: 'RECOMMENDATIONS',      labelKey: 'TRADE_JOURNAL_SHADOW_SECTION_RECOMMENDATIONS', color: 'var(--green)' },
  { key: 'KEY_INSIGHT',          labelKey: 'TRADE_JOURNAL_SHADOW_SECTION_KEY_INSIGHT', color: 'var(--amber)' },
];

function parseShadowSection(text: string, key: string): string {
  const regex = new RegExp(key + ':\\s*([\\s\\S]*?)(?=' + SHADOW_SECTIONS.map(s => s.key).join(':|') + ':|$)');
  return (text.match(regex)?.[1] ?? '').trim();
}

function ShadowAccountResult({ text }: { text: string }) {
  const { t } = useLabels();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {SHADOW_SECTIONS.map(({ key, labelKey, color }) => {
        const content = parseShadowSection(text, key);
        if (!content) return null;
        return (
          <div key={key} style={{
            background: 'var(--bg1)', border: '0.5px solid var(--bdr)',
            borderRadius: 'var(--radius-card)', padding: '12px 14px',
          }}>
            <div style={{
              fontSize: 'var(--fs-micro)', fontWeight: 700,
              color: color ?? 'var(--txt3)', marginBottom: 8,
            }}>
              {t(labelKey)}
            </div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {content}
            </div>
            {/* #1631: the shadow stats keep the best trade types of the same trades they are scored on, so they describe the past. Said by the page, not left to the AI.
                Only when a pick was made: under the "Not enough trades per type" fallback nothing was picked, and the note would say otherwise. */}
            {key === 'SHADOW_STRATEGY' && shadowPickMade(content) && (
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.5, marginTop: 8 }}>
                {t('TRADE_JOURNAL_SHADOW_HINDSIGHT_NOTE')}
              </div>
            )}
          </div>
        );
      })}
      <AiDisclaimer />
    </div>
  );
}

/* ── Behavioral Bias ── */
const BIAS_SECTIONS: { key: string; labelKey: LabelKey; color?: string }[] = [
  { key: 'DISPOSITION_EFFECT', labelKey: 'TRADE_JOURNAL_BIAS_SECTION_DISPOSITION_EFFECT', color: 'var(--red)' },
  { key: 'OVERTRADING',        labelKey: 'TRADE_JOURNAL_BIAS_SECTION_OVERTRADING',         color: 'var(--orange)' },
  { key: 'MOMENTUM_CHASING',   labelKey: 'TRADE_JOURNAL_BIAS_SECTION_MOMENTUM_CHASING',    color: 'var(--amber)' },
  { key: 'ANCHORING_BIAS',     labelKey: 'TRADE_JOURNAL_BIAS_SECTION_ANCHORING',           color: 'var(--accent-2)' },
  { key: 'PNL_IMPACT',         labelKey: 'TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2',         color: 'var(--accent)' },
  { key: 'PRIORITY_FIX',       labelKey: 'TRADE_JOURNAL_BIAS_SECTION_PRIORITY_FIX',        color: 'var(--green)' },
];

function parseBiasSection(text: string, key: string): string {
  const regex = new RegExp(key + ':\\s*([\\s\\S]*?)(?=' + BIAS_SECTIONS.map(s => s.key).join(':|') + ':|$)');
  return (text.match(regex)?.[1] ?? '').trim();
}

function BiasResult({ text }: { text: string }) {
  const { t } = useLabels();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {BIAS_SECTIONS.map(({ key, labelKey, color }) => {
        const content = parseBiasSection(text, key);
        if (!content) return null;
        return (
          <div key={key} style={{ background: 'var(--bg1)', border: '0.5px solid var(--bdr)', borderRadius: 'var(--radius-card)', padding: '12px 14px' }}>
            <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: color ?? 'var(--txt3)', marginBottom: 8 }}>
              {t(labelKey)}
            </div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {content}
            </div>
          </div>
        );
      })}
      <AiDisclaimer />
    </div>
  );
}

/* ── Thesis Tracker ── */
interface TradeThesis {
  id:            string;
  symbol:        string;
  direction:     'LONG' | 'SHORT';
  entryDate:     string;
  thesisText:    string;
  assumptions:   string[];
  lastScore?:    number;
  lastScoreDate?: string;
  lastFeedback?:  string;
  createdAt:     string;
}


const THESIS_CHECK_SECTIONS: { key: string; labelKey: LabelKey; color?: string }[] = [
  { key: 'ASSUMPTION_CHECK', labelKey: 'TRADE_JOURNAL_THESIS_SECTION_ASSUMPTION_CHECK' },
  { key: 'THESIS_HEALTH',    labelKey: 'TRADE_JOURNAL_THESIS_SECTION_HEALTH_SCORE', color: 'var(--accent)' },
  { key: 'KEY_RISK',         labelKey: 'TRADE_JOURNAL_THESIS_SECTION_KEY_RISK',      color: 'var(--red)' },
];

function parseThesisSection(text: string, key: string): string {
  const regex = new RegExp(key + ':\\s*([\\s\\S]*?)(?=' + THESIS_CHECK_SECTIONS.map(s => s.key).concat('RECOMMENDATION').join(':|') + ':|$)');   /* RECOMMENDATION stays a boundary so an older stored check still parses */
  return (text.match(regex)?.[1] ?? '').trim();
}

function extractScore(feedback: string): number | undefined {
  const m = feedback.match(/Score:\s*(\d+(?:\.\d+)?)\s*\/\s*10/i);
  if (!m) return undefined;
  const n = parseFloat(m[1]);
  return n >= 0 && n <= 10 ? n : undefined;   // a score outside 0-10 is not one
}


/* ── inner component (needs useSearchParams) ── */
function Inner() {
  const sp     = useSearchParams();
  const router = useRouter();
  const { t, locale }  = useLabels();
  const { user, entitlementStatus, entitlementsLoading, retryEntitlements, loading: authLoading } = useAuth();

  /* Shadow Account, Bias Diagnostics and Thesis Check all run on Pro-only
     endpoints (403 PRO_REQUIRED). Entitlement is one thing for all three, so
     one flag covers the mid-session case (a trial ending while the page is
     open) and swaps every one of those tabs to the locked card.

     #1119: toolsLocked stays a CONFIRMED lock only (a real 403, or a
     confirmed not_entitled) - toolsUnknown is a separate, later-checked state
     so 'unknown' gets its own "couldn't verify" card instead of quietly
     joining the locked branch.

     #1263: entitlementStatus also reads 'not_entitled' while the plan is
     still LOADING (AuthProvider: role defaults to free until the read
     settles), and authLoading ends before that read does - so a Pro or trial
     account saw these tabs locked for the plan-load window. Waiting for
     entitlementsLoading too (the Arena's timeframe clamp guards the same way)
     makes the lock act on the answer, not the placeholder. Until then the
     tabs render as they already did during authLoading, and the run handlers
     below leave it to the server's PRO_REQUIRED answer. */
  const [proLocked, setProLocked] = useState(false);
  const confirmedNotEntitled = !entitlementsLoading && !authLoading && entitlementStatus === 'not_entitled';
  const toolsLocked  = proLocked || confirmedNotEntitled;
  const toolsUnknown = !proLocked && !authLoading && entitlementStatus === 'unknown';

  /* Opens on History (the owner-approved picture). A link can ask for another tab by name (?tab=log, ?tab=stats ...): see the effect below. */
  const [tab,       setTab]       = useState<'log' | 'history' | 'stats' | 'rules' | 'shadow' | 'bias' | 'thesis'>('history');
  /* V13 (navigation plan, 2026-12-25): the open tab is kept for this browser tab and read back after mount; a link that names a tab (?tab=, ?entry=)
     still wins, since those effects run after this one. The log form is never brought back on its own: the Journal opens on History (#2973). */
  useEffect(() => {
    const kept = readKept('journal_tab', ['stats', 'rules', 'shadow', 'bias', 'thesis'] as const);
    if (kept) setTab(kept);
  }, []);
  useEffect(() => { writeKept('journal_tab', tab); }, [tab]);
  const [trades,    setTrades]    = useState<Trade[]>([]);
  const [loading,   setLoading]   = useState(false);
  const [saving,    setSaving]    = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [exitInvalid, setExitInvalid] = useState(false);
  const [exitInput, setExitInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ result: TradeResult; exit_price: string; pnl_usd: string; notes: string }>(
    { result: 'OPEN', exit_price: '', pnl_usd: '', notes: '' }
  );
  const [noDb,      setNoDb]      = useState(false);
  // #1342: a failed/401 trades read is distinct from a genuinely empty journal.
  // Without this the History/Stats tabs render "no trades yet" on a read error -
  // the same confident-empty defect as loadPriceAlerts (#1165).
  const [tradesError, setTradesError] = useState(false);
  useEffect(() => { if (tradesError) reportShownError('journal', 'TRADE_JOURNAL_HISTORY_LOAD_FAILED'); }, [tradesError]);
  const [historyPage, setHistoryPage] = useState(0);

  /* Behavioral Bias state */
  const [biasLoading,  setBiasLoading]  = useState(false);
  const [biasAnalysis, setBiasAnalysis] = useSessionKept<string | null>('journal-bias', user?.id, null);
  const [biasError,    setBiasError]    = useState<string | null>(null);

  /* Thesis Tracker state */
  /* Saved to the account, with the browser copy as the offline cache (lib/useAccountNotes.ts). */
  const { notes: theses, save: saveTheses, saveFailed: thesesUnsaved, retry: retryTheses, show: showTheses, current: currentTheses, reread: rereadTheses } = useAccountNotes<TradeThesis>('theses', THESES_NAME, user?.id);
  const [showThesisForm,   setShowThesisForm]   = useState(false);
  const [checkingThesisId, setCheckingThesisId] = useState<string | null>(null);
  // #1168: checkThesisHealth used to fail silently on a non-403 !res.ok (a
  // timeout or server error) - same defect family as loadPriceAlerts/#1107.
  // Keyed by thesis id so one thesis's failure doesn't paint over another's.
  const [thesisError, setThesisError] = useState<{ id: string; message: string } | null>(null);
  const [thesisFormSymbol,     setThesisFormSymbol]     = useState('');
  const [thesisFormDirection,  setThesisFormDirection]  = useState<'LONG' | 'SHORT'>('LONG');
  const [thesisFormDate,       setThesisFormDate]       = useState(() => localDateString());
  const [thesisFormText,       setThesisFormText]       = useState('');
  const [thesisFormAssumptions, setThesisFormAssumptions] = useState(['', '', '']);

  /* Shadow Account state */
  const [shadowLoading,  setShadowLoading]  = useState(false);
  const [shadowAnalysis, setShadowAnalysis] = useSessionKept<string | null>('journal-shadow', user?.id, null);
  const [shadowError,    setShadowError]    = useState<string | null>(null);

  /* Rule Engine state */
  const { notes: rules, save: persistRules, saveFailed: rulesUnsaved, retry: retryRules, show: showRules, current: currentRules, reread: rereadRules } = useAccountNotes<TradingRule>('rules', RULES_NAME, user?.id);
  const undo = useUndoDelete();
  const [ruleField,    setRuleField]    = useState<RuleField>('coin');
  const [ruleOp,       setRuleOp]       = useState<RuleOperator>('is');
  const [ruleValue,    setRuleValue]    = useState('');
  const [ruleName,     setRuleName]     = useState('');
  const [showRuleForm, setShowRuleForm] = useState(false);
  // 142ay: a half-filled custom rule comes back, with its form open.
  useFormDraft('journal-rule', user?.id, { field: ruleField, op: ruleOp, value: ruleValue, name: ruleName }, !ruleValue && !ruleName, kept => {
    setRuleField(kept.field); setRuleOp(kept.op); setRuleValue(kept.value); setRuleName(kept.name); setShowRuleForm(true);
  });

  /* Form state - pre-fill from URL params (from Position Sizer) */
  /* B1: a link from the position sizer (it always carries `entry`) brings its coin, or none when none was picked there: it is never filed under BTC by default. A coin id this app does not know is the same as none. */
  const [coin,      setCoin]      = useState<CoinId>(() => {
    const c = (sp.get('coin') || '').toLowerCase();
    if (c && (UNIVERSE_COINS.includes(c) || COINS.includes(c))) return c;
    return sp.get('entry') ? '' : 'btc';
  });
  const [direction, setDirection] = useState<Direction>((sp.get('dir') as Direction) || 'LONG');
  const [setup,     setSetup]     = useState<SetupType>('Squeeze');
  const [entry,     setEntry]     = useState(sp.get('entry') || '');
  // 142ac (PM, 2026-12-10): the entry price box stays EMPTY. The coin's current price is its placeholder, never its value, so a hurried save cannot record a wrong entry price into the stats.
  const [stopLoss,  setStopLoss]  = useState(sp.get('stop') || '');
  const [tpPrice,   setTpPrice]   = useState(sp.get('tp') || '');
  const [posUSD,    setPosUSD]    = useState(() => { const s = parseFloat(sp.get('size') || ''); return s > 0 ? String(s) : ''; });
  const [leverage,  setLeverage]  = useState(8);
  const entryLive = useLivePrice(coin);
  const notesDraft = useUserDraft('journal-note', user?.id);
  const notes = notesDraft.value;

  /* 142at: what is typed and not yet sent is kept (the note has its own draft above). A link from the position sizer carries its own numbers, which win. */
  // The entry box starts empty (the live price is only its placeholder), so what is in it is the customer's own text and is kept.
  const typedEntry = entry;
  useFormDraft('journal-trade', user?.id, { coin, direction, setup, entry: typedEntry, stopLoss, tpPrice, posUSD, leverage }, !typedEntry && !stopLoss && !tpPrice && !posUSD, kept => {
    if (sp.get('entry')) return;
    setCoin(kept.coin); setDirection(kept.direction); setSetup(kept.setup); if (kept.entry) setEntry(kept.entry); setStopLoss(kept.stopLoss); setTpPrice(kept.tpPrice); setPosUSD(kept.posUSD); setLeverage(kept.leverage);
  });
  useFormDraft('journal-thesis', user?.id,
    { symbol: thesisFormSymbol, direction: thesisFormDirection, date: thesisFormDate, text: thesisFormText, assumptions: thesisFormAssumptions },
    !thesisFormSymbol && !thesisFormText && thesisFormAssumptions.every(a => !a), kept => {
      setThesisFormSymbol(kept.symbol); setThesisFormDirection(kept.direction); setThesisFormDate(kept.date); setThesisFormText(kept.text); setThesisFormAssumptions(kept.assumptions);
      setShowThesisForm(true);
    });

  /* Auto risk_usd if coming from Position Sizer */
  const autoRiskUSD = useMemo(() => {
    const acc  = sp.get('acc');
    const risk = sp.get('risk');
    return acc && risk ? parseFloat(acc) * (parseFloat(risk) / 100) : null;
  }, [sp]);

  /* True $ at risk for THIS trade - derived from entry/stop/position size
     whenever all three are known, so it's correct regardless of how the
     trade was logged. Falls back to the sizer's account×risk% only when no
     position size is set. Without this, any trade logged without a URL
     acc+risk pair (e.g. direct entry, or the sizer used without an account
     size filled in) saved risk_usd=null - pnl_r then never computes on
     close, silently dropping the trade out of every R-multiple stat. */
  const riskFromLevels = useMemo(() => {
    const e = parseFloat(entry), s = parseFloat(stopLoss), p = parseFloat(posUSD);
    if (!e || !s || !p || e === s) return null;
    return (p / e) * Math.abs(e - s);
  }, [entry, stopLoss, posUSD]);
  const riskUsd = riskFromLevels ?? autoRiskUSD;

  /* Load trades */
  const loadTrades = async (quiet = false) => {
    const db = getSupabase();
    if (!db) { setNoDb(true); return; }
    if (!quiet) setLoading(true);   // a re-read on resume is quiet: the trades on screen stay until the new ones replace them
    setTradesError(false);
    const { data, error } = await readTradesWithRetry(db);
    // #1342: an error (a failed read, a 401 before the token is ready) must NOT
    // leave `trades` at [] and fall through to the "no trades yet" empty state -
    // that reads as "you have no trades" to someone who has trades. Flag it so
    // the tabs can show an error + retry instead, the way the sibling GETs in
    // this file already do (#1168).
    /* A FAILED RE-READ KEEPS THE LOADED TRADES (failing-text sweep 2, owner's rule: last good value, not a failure line): the error state is for a first read with nothing on screen. */
    if (error) { if (trades.length === 0) setTradesError(true); setLoading(false); return; }
    setTrades((data ?? []) as Trade[]);
    setLoading(false);
  };

  /* THE TRADES ARE READ AGAIN (bounty hunt, PM 2026-12-10): they were read once at mount, so the stats, the compliance score and the list kept what was loaded before a sleep or an edit on another device,
     and a different account signing in on the same page kept the previous account's trades. They are read again when the account changes and on coming back after a minute away (a failed re-read keeps
     the loaded trades, see loadTrades). */
  /* A DIFFERENT ACCOUNT NEVER SEES THE PREVIOUS ONE'S TRADES (QA, #3121): when the account id changes the list is cleared first, so a failed first read for the new account shows the error state, not the old account's trades. */
  const tradesOwnerRef = useRef<string | undefined | null>(null);
  const [accountReadTick, setAccountReadTick] = useState(0);
  useEffect(() => {
    if (tradesOwnerRef.current !== null && tradesOwnerRef.current !== user?.id) {
      /* CLEAR FIRST, READ IN THE NEXT RENDER (QA, #3121): loadTrades decides from `trades` whether anything is on screen to keep. Called here, in the same tick as the clear, it would still see the OLD account's
         list, and a failed first read for the new account would show "no trades yet" instead of the error. The tick makes the read start after the cleared list has rendered. */
      tradesOwnerRef.current = user?.id;
      setTrades([]);
      setAccountReadTick(n => n + 1);
      return;
    }
    tradesOwnerRef.current = user?.id;
    loadTrades();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (accountReadTick > 0) loadTrades(); }, [accountReadTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useRefetchOnResume(() => { void loadTrades(true); rereadTheses(); rereadRules(); }, 60_000);   // B3: the theses and the rules are read again with the trades


  const addRule = (partial: Omit<TradingRule, 'id'>) => {
    // Date.now() as an id source is impure by definition - that is the entire
    // point of an id. This only ever runs from a click or a form submit (see
    // addPreset and the "add rule" button), never during render, so the purity
    // rule is being conservative about a function it cannot prove is a handler.
    // eslint-disable-next-line react-hooks/purity
    persistRules([...rules, { ...partial, id: Date.now().toString() }]);
  };

  const deleteRule = (id: string) => {
    const index = rules.findIndex(r => r.id === id);
    const item = rules[index];
    if (!item) return;
    showRules(rules.filter(r => r.id !== id));
    // Off the screen now; the CURRENT list is saved when the Undo time runs out (a rule added meanwhile is kept); Undo puts back only this rule, at its old place.
    undo.start(() => persistRules(currentRules()), () => persistRules(putBack(currentRules(), item, index, r => r.id)), 'rule');
  };

  const toggleRule = (id: string) =>
    persistRules(rules.map(r => r.id === id ? { ...r, enabled: !r.enabled } : r));

  const addPreset = (preset: Omit<TradingRule, 'id'>) => {
    if (rules.some(r => r.name === preset.name)) return;
    addRule(preset);
  };

  /* Live violations for the current form state */
  const localNow     = typeof window !== 'undefined' ? getLocalNow() : new Date();
  const session = getSessionName(localNow) ?? '';

  const activeViolations = useMemo(() => {
    const liveFields = { coin, direction, setup_type: setup, leverage, session };
    return rules.filter(r => r.enabled && ruleViolated(r, liveFields));
  }, [rules, coin, direction, setup, leverage, session]);

  /* QA-2: flag price levels that are nonsensical for the chosen direction -
     e.g. a take-profit below entry on a LONG. Advisory only (same pattern as
     rule violations above), not a hard block, since the user may be logging
     a trade after the fact with approximate levels. */
  const levelWarnings = useMemo(() => {
    const warnings: string[] = [];
    const e = parseFloat(entry), s = parseFloat(stopLoss), tp = parseFloat(tpPrice);
    const long = direction === 'LONG';
    if (e && s) {
      if (long && s >= e)  warnings.push(t('TRADE_JOURNAL_WARN_STOP_ABOVE_ENTRY_LONG', { stop: s, entry: e }));
      if (!long && s <= e) warnings.push(t('TRADE_JOURNAL_WARN_STOP_BELOW_ENTRY_SHORT', { stop: s, entry: e }));
    }
    if (e && tpPrice && tp) {
      if (long && tp <= e)  warnings.push(t('TRADE_JOURNAL_WARN_TP_BELOW_ENTRY_LONG', { tp, entry: e }));
      if (!long && tp >= e) warnings.push(t('TRADE_JOURNAL_WARN_TP_ABOVE_ENTRY_SHORT', { tp, entry: e }));
    }
    return warnings;
  }, [entry, stopLoss, tpPrice, direction, t]);

  /* Which closed trades violate at least one active rule */
  const violatingTradeIds = useMemo(() => {
    const active = rules.filter(r => r.enabled);
    if (!active.length) return new Set<string>();
    return new Set(
      trades
        .filter(tr => tr.result !== 'OPEN' && tr.id && active.some(r =>
          ruleViolated(r, {
            coin:       tr.coin,
            direction:  tr.direction,
            setup_type: tr.setup_type,
            leverage:   tr.leverage ?? NaN,   // a trade with no stored leverage is unknown, not 1x: the number rules skip it
            session:    tr.session ?? '',
          })
        ))
        .map(tr => tr.id!)
    );
  }, [rules, trades]);

  /* Compliance score over closed trades */
  const complianceScore = useMemo(() => {
    const closed = trades.filter(tr => tr.result !== 'OPEN');
    if (!closed.length || !rules.some(r => r.enabled)) return null;
    const clean = closed.filter(tr => !violatingTradeIds.has(tr.id!));
    return { pct: Math.round((clean.length / closed.length) * 100), clean: clean.length, total: closed.length };
  }, [trades, violatingTradeIds, rules]);

  const runShadowAccount = async () => {
    // Pro-only server-side, so a free user's click never reaches it - show the
    // locked card instead of burning a round trip on a guaranteed 403.
    // 'unknown' is not intercepted here (#1119), nor is a plan still loading
    // (#1263) - let the real request answer via the PRO_REQUIRED check below
    // rather than guessing locked.
    if (confirmedNotEntitled) { setProLocked(true); return; }
    setShadowLoading(true);
    setShadowError(null);
    try {
      // getAuthToken(), not a raw getSession() - #1168.
      const token = await getAuthToken();
      const res = await fetch('/api/shadow-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ locale }),   // the reply language (lib/toolLanguage.ts)
      });
      const json = await res.json() as { analysis?: string; error?: string; count?: number };
      if (!res.ok) {
        if (res.status === 403 && json.error === 'PRO_REQUIRED') {
          setProLocked(true);
        } else if (json.error === 'NEED_MORE_TRADES') {
          setShadowError(t('TRADE_JOURNAL_SHADOW_NEED_MORE_TRADES', { count: json.count ?? 0 }));
        } else {
          setShadowError(aiErrorText(t, res, json, 'TRADE_JOURNAL_ANALYSIS_FAILED', locale));
        }
      } else {
        setShadowAnalysis(json.analysis ?? null);
      }
    } catch {
      reportShownError('journal', 'TRADE_JOURNAL_NETWORK_ERROR', { source: 'network' });
      setShadowError(t('TRADE_JOURNAL_NETWORK_ERROR'));
    } finally {
      setShadowLoading(false);
    }
  };

  /* Behavioral Bias runner */
  const runBiasAnalysis = async () => {
    // Pro-only server-side - same skip-the-round-trip reasoning as above.
    // 'unknown' is not intercepted here (#1119), nor is a plan still loading
    // (#1263) - let the real request answer via the PRO_REQUIRED check below
    // rather than guessing locked.
    if (confirmedNotEntitled) { setProLocked(true); return; }
    setBiasLoading(true);
    setBiasError(null);
    try {
      // getAuthToken(), not a raw getSession() - #1168.
      const token = await getAuthToken();
      const res = await fetch('/api/behavioral-bias', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ locale }),   // the reply language (lib/toolLanguage.ts)
      });
      const json = await res.json() as { analysis?: string; error?: string; count?: number };
      if (!res.ok) {
        if (res.status === 403 && json.error === 'PRO_REQUIRED') {
          setProLocked(true);
        } else if (json.error === 'NEED_MORE_TRADES') {
          setBiasError(t('TRADE_JOURNAL_BIAS_NEED_MORE_TRADES', { count: json.count ?? 0 }));
        } else {
          setBiasError(aiErrorText(t, res, json, 'TRADE_JOURNAL_ANALYSIS_FAILED', locale));
        }
      } else {
        setBiasAnalysis(json.analysis ?? null);
      }
    } catch {
      reportShownError('journal', 'TRADE_JOURNAL_NETWORK_ERROR', { source: 'network' });
      setBiasError(t('TRADE_JOURNAL_NETWORK_ERROR'));
    } finally {
      setBiasLoading(false);
    }
  };

  /* Thesis helpers */
  const addThesis = () => {
    if (!thesisFormSymbol.trim() || !thesisFormText.trim()) return;
    const validAssumptions = thesisFormAssumptions.filter(a => a.trim());
    if (validAssumptions.length < 1) return;
    const thesis: TradeThesis = {
      id:          crypto.randomUUID(),
      symbol:      thesisFormSymbol.toUpperCase().trim(),
      direction:   thesisFormDirection,
      entryDate:   thesisFormDate,
      thesisText:  thesisFormText.trim(),
      assumptions: validAssumptions,
      createdAt:   new Date().toISOString(),
    };
    const updated = [thesis, ...theses];
    saveTheses(updated);
    setShowThesisForm(false);
    setThesisFormSymbol('');
    setThesisFormText('');
    setThesisFormAssumptions(['', '', '']);
    setThesisFormDate(localDateString());
  };

  const deleteThesis = (id: string) => {
    const index = theses.findIndex(th => th.id === id);
    const item = theses[index];
    if (!item) return;
    // Off the screen now, saved when the Undo time runs out (what is on screen then, so anything added meanwhile is kept); Undo puts back only this thesis.
    showTheses(theses.filter(th => th.id !== id));
    undo.start(() => saveTheses(currentTheses()), () => saveTheses(putBack(currentTheses(), item, index, th => th.id)), 'thesis');
  };

  const checkThesisHealth = async (thesis: TradeThesis) => {
    // Pro-only server-side - same skip-the-round-trip reasoning as above.
    // 'unknown' is not intercepted here (#1119), nor is a plan still loading
    // (#1263) - let the real request answer via the PRO_REQUIRED check below
    // rather than guessing locked.
    if (confirmedNotEntitled) { setProLocked(true); return; }
    setCheckingThesisId(thesis.id);
    setThesisError(null);
    try {
      // getAuthToken(), not a raw getSession() - #1168.
      const token = await getAuthToken();
      const res = await fetch('/api/thesis-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          symbol:      thesis.symbol,
          direction:   thesis.direction,
          entryDate:   thesis.entryDate,
          thesisText:  thesis.thesisText,
          assumptions: thesis.assumptions,
          locale,
        }),
      });
      const json = await res.json() as { analysis?: string; error?: string };
      if (res.status === 403 && json.error === 'PRO_REQUIRED') { setProLocked(true); return; }
      if (!res.ok) {
        // #1168: used to `return` here silently - same defect family as
        // loadPriceAlerts/#1107's Binance work, a non-OK response falling
        // through with no visible signal instead of its own branch.
        setThesisError({ id: thesis.id, message: aiErrorText(t, res, json, 'TRADE_JOURNAL_ANALYSIS_FAILED', locale) });
        return;
      }
      const feedback = json.analysis ?? '';
      const score    = extractScore(feedback);
      /* B3: the list as it is NOW, not as it was when the check was tapped: a thesis added, edited or deleted while the check ran is kept. */
      const updated  = currentTheses().map(th => th.id === thesis.id
        /* NO SCORE IN THE ANSWER CLEARS THE OLD ONE (path 10 hunt): when no assumption could be judged the check says "n/a", and the score from an earlier check must not stay on the card under today's date. */
        ? { ...th, lastFeedback: feedback, lastScore: score, lastScoreDate: score !== undefined ? localDateString() : undefined }
        : th,
      );
      saveTheses(updated);
    } catch {
      setThesisError({ id: thesis.id, message: t('TRADE_JOURNAL_NETWORK_ERROR') });
    } finally {
      setCheckingThesisId(null);
    }
  };

  /* Go to log tab if pre-filled from calc */
  useEffect(() => { if (sp.get('entry')) setTab('log'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* A link that names a tab opens it (?tab=log, stats, rules, shadow, bias, thesis); anything else stays on History. */
  useEffect(() => {
    const asked = sp.get('tab');
    if (asked === 'log' || asked === 'stats' || asked === 'rules' || asked === 'shadow' || asked === 'bias' || asked === 'thesis') setTab(asked);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Save new trade */
  const saveTrade = async () => {
    const db = getSupabase();
    if (!db || !user) return;
    const entryNum = parseFloat(entry);
    const stopNum  = parseFloat(stopLoss);
    /* SAY WHAT IS WRONG, KEEP THE FORM (paying customer bug hunt, PM 2026-12-11): a zero or empty price used to do nothing at all, and a stop on the wrong side of the entry was saved, so its risk and R read as a
       normal trade. The line sits under the fields and the typed numbers stay. */
    if (!coin) { setLogError('coin'); return; }   // B1: a sizer link without a coin picks none; the trade is never filed under a coin nobody chose
    if (!(entryNum > 0) || !(stopNum > 0)) { setLogError('prices'); return; }
    if (direction === 'LONG' ? stopNum >= entryNum : stopNum <= entryNum) { setLogError(direction === 'LONG' ? 'stopLong' : 'stopShort'); return; }
    setLogError(null);

    const localNow     = getLocalNow();
    const session = getSessionName(localNow);

    setSaving(true);
    const payload = {
      user_id: user.id,
      coin, direction, setup_type: setup,
      entry_price: entryNum, stop_loss: stopNum,
      exit_price:       null,
      take_profit:      tpPrice ? parseFloat(tpPrice) : null,
      position_size_usd: posUSD ? parseFloat(posUSD) : null,
      risk_usd:         riskUsd,
      leverage,
      result:           'OPEN',
      pnl_usd:          null,
      pnl_r:            null,
      notes, session,
    };

    let { error } = await db.from(T.trades).insert(payload);

    // Graceful fallback: if leverage column doesn't exist yet, retry without it
    if (error && error.message?.includes('leverage')) {
      const { leverage: _lev, ...payloadNoLev } = payload;
      const res2 = await db.from(T.trades).insert(payloadNoLev);
      error = res2.error;
    }

    if (error) setSaveFailed(true);
    if (!error) {
      setSaveFailed(false);
      track.journalSaved('OPEN');
      await loadTrades();
      setEntry(''); setStopLoss(''); setTpPrice(''); setPosUSD(''); setLeverage(8); notesDraft.clear();
      setTab('history');
      router.replace('/journal');
    }
    setSaving(false);
  };

  /* Close an open trade */
  const closeTrade = async (trade: Trade) => {
    const db = getSupabase();
    if (!db || !trade.id) return;
    const exitNum = parseFloat(exitInput);
    if (!(exitNum > 0)) { setExitInvalid(true); return; }   // 0, empty or negative: say what is needed, keep the form open
    setExitInvalid(false);

    const dir = trade.direction === 'LONG' ? 1 : -1;
    let pnl_usd: number | null = null;

    if (trade.position_size_usd && trade.entry_price) {
      const units = trade.position_size_usd / trade.entry_price;
      pnl_usd = (exitNum - trade.entry_price) * units * dir;
    }

    // R-multiple from price levels alone - doesn't need risk_usd (which was
    // often unset - see QA-1), since units cancel out in the true ratio.
    const stopDist = Math.abs(trade.entry_price - trade.stop_loss);
    const pnl_r = stopDist > 0 ? ((exitNum - trade.entry_price) * dir) / stopDist : null;

    let result: TradeResult;
    if (pnl_usd != null) {
      result = pnl_usd > 0.01 ? 'WIN' : pnl_usd < -0.01 ? 'LOSS' : 'BE';
    } else {
      const profitable = (exitNum > trade.entry_price) === (trade.direction === 'LONG');
      result = exitNum === trade.entry_price ? 'BE' : profitable ? 'WIN' : 'LOSS';
    }

    setSaveFailed(false);
    /* The close time is recorded from now on (`closed_at`, additive column): the Bias report and the streaks read it. A database that does not have the column yet answers with a missing-column error, and the close is written again
       without it, so closing a trade never depends on the order of a deploy and a migration. */
    const closeFields = { exit_price: exitNum, result, pnl_usd, pnl_r };
    let { error: closeErr } = await db.from(T.trades).update({ ...closeFields, closed_at: new Date().toISOString() }).eq('id', trade.id);
    if (closeErr && isMissingColumnError(closeErr)) ({ error: closeErr } = await db.from(T.trades).update(closeFields).eq('id', trade.id));
    if (closeErr) { setSaveFailed(true); return; }   // keep the exit price typed and the form open
    setClosingId(null);
    setExitInput('');
    await loadTrades();
  };

  /* #1309 item 21: the row was removed from the screen whether or not the delete happened, so a failed delete
     looked like a success until the next reload brought the trade back. Only a delete the database confirmed
     removes it, and a failure says so. */
  const [deleteFailed, setDeleteFailed] = useState(false);
  /* J2: a failed save, close or edit used to look like it worked (the form cleared, the list reloaded, the trade silently stayed as it was). Only a write the database confirmed closes the form; a failure says so and keeps what was typed. */
  const [saveFailed, setSaveFailed] = useState(false);
  const [logError, setLogError] = useState<null | 'coin' | 'prices' | 'stopLong' | 'stopShort'>(null);
  useEffect(() => { setLogError(null); }, [coin, entry, stopLoss, direction]);
  // Asked first with our own dialog (OWNER-RULES 30); the delete itself runs when it is confirmed.
  const [confirmTradeId, setConfirmTradeId] = useState<string | null>(null);
  const deleteTrade = (id: string) => setConfirmTradeId(id);
  const doDeleteTrade = async (id: string) => {
    const db = getSupabase();
    if (!db) return;
    setDeleteFailed(false);
    const { error } = await db.from(T.trades).delete().eq('id', id);
    if (error) { setDeleteFailed(true); return; }
    setTrades(prev => prev.filter(tr => tr.id !== id));
  };

  const startEdit = (trade: Trade) => {
    setEditDraft({
      result:     trade.result,
      exit_price: trade.exit_price?.toString() ?? '',
      pnl_usd:    trade.pnl_usd?.toString()   ?? '',
      notes:      trade.notes                  ?? '',
    });
    setEditingId(trade.id ?? null);
  };

  const saveEdit = async (trade: Trade) => {
    const db = getSupabase();
    if (!db || !trade.id) return;
    const exitNum = editDraft.exit_price ? parseFloat(editDraft.exit_price) : null;
    const pnlTyped = editDraft.pnl_usd ? parseFloat(editDraft.pnl_usd) : null;
    const exitChanged = (exitNum ?? null) !== (trade.exit_price ?? null);
    const pnlTouched = (pnlTyped ?? null) !== (trade.pnl_usd ?? null);
    const resultTouched = editDraft.result !== trade.result;
    const patch: Record<string, unknown> = {
      result:     editDraft.result,
      exit_price: exitNum,
      pnl_usd:    pnlTyped,
      notes:      editDraft.notes || null,
    };
    /* J1: the stored R and PnL followed the OLD exit price, so an edited exit left the result, the PnL and the R contradicting each other (the stats read the stored pnl_r first). When the exit price changed, they are
       recomputed with the same formulas closeTrade uses. A PnL the user typed by hand is theirs and is kept; a result they changed by hand is kept too. */
    if (exitChanged) {
      const dir = trade.direction === 'LONG' ? 1 : -1;
      const stopDist = Math.abs(trade.entry_price - trade.stop_loss);
      if (exitNum != null && Number.isFinite(exitNum) && exitNum > 0) {
        patch.pnl_r = stopDist > 0 ? ((exitNum - trade.entry_price) * dir) / stopDist : null;
        if (!pnlTouched && trade.position_size_usd && trade.entry_price) {
          patch.pnl_usd = (exitNum - trade.entry_price) * (trade.position_size_usd / trade.entry_price) * dir;
        }
        if (!resultTouched) {
          const usd = patch.pnl_usd as number | null;
          patch.result = usd != null
            ? (usd > 0.01 ? 'WIN' : usd < -0.01 ? 'LOSS' : 'BE')
            : (exitNum === trade.entry_price ? 'BE' : ((exitNum > trade.entry_price) === (trade.direction === 'LONG') ? 'WIN' : 'LOSS'));
        }
      } else {
        patch.pnl_r = null;   // no exit price: no R to report
      }
    }
    /* Changing an open trade to a closed result records when; changing it back to open clears it. A trade edited while already closed keeps the time it has (or none, for an older one). */
    // R4: the result being SAVED (patch.result: an edited exit can set it), not the one the form showed.
    if (trade.result === 'OPEN' && patch.result !== 'OPEN') patch.closed_at = new Date().toISOString();
    else if (trade.result !== 'OPEN' && patch.result === 'OPEN') patch.closed_at = null;
    setSaveFailed(false);
    let { error: editErr } = await db.from(T.trades).update(patch).eq('id', trade.id);
    if (editErr && 'closed_at' in patch && isMissingColumnError(editErr)) {
      const { closed_at: _omit, ...withoutCloseTime } = patch; void _omit;
      ({ error: editErr } = await db.from(T.trades).update(withoutCloseTime).eq('id', trade.id));
    }
    if (editErr) { setSaveFailed(true); return; }   // keep the edit form and what was typed
    setEditingId(null);
    await loadTrades();
  };

  /* Trade history pagination */
  const HISTORY_PAGE_SIZE = 20;
  const historyPageCount = Math.max(1, Math.ceil(trades.length / HISTORY_PAGE_SIZE));
  const historyPageSafe  = Math.min(historyPage, historyPageCount - 1);
  const pagedTrades = trades.slice(historyPageSafe * HISTORY_PAGE_SIZE, historyPageSafe * HISTORY_PAGE_SIZE + HISTORY_PAGE_SIZE);

  /* Stats */
  const stats = useMemo(() => computeJournalStats(trades), [trades]);

  /* 142dl: too few closed trades is said before a button is pressed, with the way to add or close one. Five is what both analyses need. */
  const tooFewForAnalysis = !!user && !loading && !tradesError && stats.closed < 5;
  const stepStyle = { minHeight: 32, padding: '0 12px', background: 'var(--bg3)', border: 'none', borderRadius: 6, color: 'var(--txt2)', fontSize: 'var(--fs-caption)', cursor: 'pointer' } as const;
  const tradeSteps = (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
      <button type="button" style={stepStyle} onClick={() => setTab('log')}>{t('TRADE_JOURNAL_TAB_LOG')}</button>
      {trades.length > 0 && <button type="button" style={stepStyle} onClick={() => setTab('history')}>{t('TRADE_JOURNAL_TAB_HISTORY', { count: trades.length })}</button>}
    </div>
  );

  /* No Supabase */
  if (noDb) return (
    <div style={{ padding: '2rem 0', textAlign: 'center', color: 'var(--txt3)', fontSize: 'var(--fs-label)' }}>
      
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{t('TRADE_JOURNAL_NO_DB_TITLE')}</div>
      <div>{t('TRADE_JOURNAL_NO_DB_MESSAGE')}</div>
      <button
        onClick={() => { setNoDb(false); void loadTrades(); }}
        style={{ marginTop: 12, fontSize: 'var(--fs-caption)', color: 'var(--txt3)', background: 'transparent', border: '0.5px solid var(--bdr)', borderRadius: 4, padding: '3px 8px', cursor: 'pointer' }}
      >
        {t('TRADE_JOURNAL_HISTORY_LOAD_RETRY')}
      </button>
    </div>
  );

  return (
    // lhq-private: every rendered figure below is this user's own trading data.
    // Masked wholesale in session replay - see lib/sessionRecording.ts.
    <div className="lhq-private">
      {undo.node}
      <ConfirmDialog
        open={confirmTradeId !== null}
        title={t('TRADE_JOURNAL_CONFIRM_DELETE_TRADE')}
        body={t('TRADE_JOURNAL_CONFIRM_DELETE_TRADE_BODY')}
        keepLabel={t('TRADE_JOURNAL_KEEP_TRADE_BUTTON')}
        confirmLabel={t('TRADE_JOURNAL_DELETE_TRADE_BUTTON')}
        onCancel={() => setConfirmTradeId(null)}
        onConfirm={() => { const id = confirmTradeId; setConfirmTradeId(null); if (id) void doDeleteTrade(id); }}
      />
      {/* Header: the title with the one primary action beside it, the tip as one line, the tabs on one row that slides sideways (owner-approved picture, 2026-12-10) */}
      <div className="tjx-head">
        <h1 className="tjx-title">{t('TRADE_JOURNAL_PAGE_TITLE')}</h1>
        <button type="button" className="tjx-primary" data-testid="journal-log-trade" onClick={() => setTab('log')}>{t('TRADE_JOURNAL_TAB_LOG')}</button>
      </div>
      <PageHintLine pageKey="journal" body={t('JOURNAL_HINT_BODY')} />

      {(thesesUnsaved || rulesUnsaved) && (
        <div role="alert" data-testid="journal-notes-unsaved" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 'var(--fs-caption)', color: 'var(--red)' }}>
          {t('TRADE_JOURNAL_NOTES_NOT_SAVED')}
          <button type="button" onClick={() => { if (thesesUnsaved) retryTheses(); if (rulesUnsaved) retryRules(); }}
            style={{ background: 'none', border: 'none', padding: 0, minHeight: 44, color: 'var(--accent-2)', textDecoration: 'underline', cursor: 'pointer', fontSize: 'var(--fs-caption)' }}>
            {t('COMMON_TRY_AGAIN')}
          </button>
        </div>
      )}

      <div className="tj-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'history'} data-testid="journal-tab" className={`tj-tab${tab === 'history' ? ' on' : ''}`} onClick={() => setTab('history')}>{t('TRADE_JOURNAL_TAB_HISTORY', { count: trades.length })}</button>
        <button role="tab" aria-selected={tab === 'stats'} data-testid="journal-tab" className={`tj-tab${tab === 'stats' ? ' on' : ''}`} onClick={() => setTab('stats')}>{t('TRADE_JOURNAL_TAB_STATS')}</button>
        <button role="tab" aria-selected={tab === 'rules'} data-testid="journal-tab" className={`tj-tab${tab === 'rules' ? ' on' : ''}`} onClick={() => setTab('rules')}>
          {t('TRADE_JOURNAL_TAB_RULES')}{rules.filter(r => r.enabled).length > 0 && <span className="tjx-count">{rules.filter(r => r.enabled).length}</span>}
        </button>
        <button role="tab" aria-selected={tab === 'shadow'} data-testid="journal-tab" className={`tj-tab${tab === 'shadow' ? ' on' : ''}`} onClick={() => setTab('shadow')}>{t('TRADE_JOURNAL_TAB_SHADOW')}</button>
        <button role="tab" aria-selected={tab === 'bias'} data-testid="journal-tab" className={`tj-tab${tab === 'bias' ? ' on' : ''}`} onClick={() => setTab('bias')}>{t('TRADE_JOURNAL_TAB_BIAS')}</button>
        <button role="tab" aria-selected={tab === 'thesis'} data-testid="journal-tab" className={`tj-tab${tab === 'thesis' ? ' on' : ''}`} onClick={() => setTab('thesis')}>
          {t('TRADE_JOURNAL_TAB_THESIS')}{theses.length > 0 && <span className="tjx-count">{theses.length}</span>}
        </button>
      </div>

      {/* ──────── LOG TAB ──────── */}
      {tab === 'log' && (
        <div>
          {/* Coin + Direction */}
          <div className="tj-card">
            <div className="tj-card-lbl">{t('TRADE_JOURNAL_LOG_COIN_DIRECTION_LABEL')}</div>
            {/* The search-and-pick dropdown Alerts and Settings use, in single mode (owner, 2026-10-22, #1673 item 4: "too many selections
                put it into drop down with combination of search field and checkbox of items"). It was a wall of ~45 coin chips. */}
            <div style={{ marginBottom: 10 }}>
              <CoinMultiSelect single value={coin ? [coin] : []} onChange={([c]) => { if (c) setCoin(c as CoinId); }} />
            </div>
            <div className="tj-dir-row">
              <button className={`tj-dir-btn${direction === 'LONG' ? ' tj-long' : ''}`} onClick={() => setDirection('LONG')}>▲ {t('TRADE_JOURNAL_LOG_DIR_LONG_BUTTON')}</button>
              <button className={`tj-dir-btn${direction === 'SHORT' ? ' tj-short' : ''}`} onClick={() => setDirection('SHORT')}>▼ {t('TRADE_JOURNAL_LOG_DIR_SHORT_BUTTON')}</button>
            </div>
          </div>

          {/* Setup type */}
          <div className="tj-card">
            <div className="tj-card-lbl">{t('TRADE_JOURNAL_LOG_SETUP_TYPE_LABEL')}</div>
            <div className="tj-setups">
              {SETUPS.map(s => (
                <button key={s} className={`tj-setup-btn${setup === s ? ' on' : ''}`} onClick={() => setSetup(s)}>{SETUP_LABEL_KEYS[s] ? t(SETUP_LABEL_KEYS[s]) : s}</button>
              ))}
            </div>
          </div>

          {/* Price levels */}
          <div className="tj-card">
            <div className="tj-card-lbl">{t('TRADE_JOURNAL_LOG_PRICE_LEVELS_LABEL')}</div>
            <div className="tj-price-grid">
              <div className="tj-field" data-testid="journal-field">
                <label className="tj-lbl">{t('TRADE_JOURNAL_LOG_ENTRY_LABEL')}</label>
                <div className="tj-irow"><span className="tj-affix">$</span>
                  <input className="tj-inp" data-testid="journal-input" aria-label={t('TRADE_JOURNAL_LOG_ENTRY_ARIA')} type="number" placeholder={entryLive != null ? priceForInput(entryLive) : '0.00'} value={entry} onChange={e => setEntry(e.target.value)} />
                </div>
              </div>
              <div className="tj-field" data-testid="journal-field">
                <label className="tj-lbl">{t('TRADE_JOURNAL_LOG_STOP_LOSS_LABEL')}</label>
                <div className="tj-irow"><span className="tj-affix">$</span>
                  <input className="tj-inp tj-inp-stop" data-testid="journal-input" aria-label={t('TRADE_JOURNAL_LOG_STOP_LOSS_ARIA')} type="number" placeholder="0.00" value={stopLoss} onChange={e => setStopLoss(e.target.value)} />
                </div>
              </div>
              <div className="tj-field" data-testid="journal-field">
                <label className="tj-lbl">{t('TRADE_JOURNAL_LOG_TAKE_PROFIT_LABEL')}</label>
                <div className="tj-irow"><span className="tj-affix">$</span>
                  <input className="tj-inp tj-inp-tp" data-testid="journal-input" aria-label={t('TRADE_JOURNAL_LOG_TAKE_PROFIT_LABEL')} type="number" placeholder="0.00" value={tpPrice} onChange={e => setTpPrice(e.target.value)} />
                </div>
              </div>
              <div className="tj-field" data-testid="journal-field">
                <label className="tj-lbl">{t('TRADE_JOURNAL_LOG_POSITION_SIZE_LABEL')}</label>
                <div className="tj-irow"><span className="tj-affix">$</span>
                  <input className="tj-inp" data-testid="journal-input" aria-label={t('TRADE_JOURNAL_LOG_POSITION_SIZE_ARIA')} type="number" placeholder={t('TRADE_JOURNAL_LOG_POSITION_SIZE_PLACEHOLDER')} value={posUSD} onChange={e => setPosUSD(e.target.value)} />
                </div>
              </div>
            </div>
            {logError && (
              <div className="tj-autofill" role="alert" data-testid="journal-log-error" style={{ color: 'var(--red-fg)' }}>
                {t(logError === 'coin' ? 'TRADE_JOURNAL_RULES_SELECT_COIN_PLACEHOLDER' : logError === 'prices' ? 'TRADE_JOURNAL_LOG_ERR_PRICES' : logError === 'stopLong' ? 'TRADE_JOURNAL_LOG_ERR_STOP_LONG' : 'TRADE_JOURNAL_LOG_ERR_STOP_SHORT')}
              </div>
            )}
            {riskUsd != null && (
              <div className="tj-autofill">
                {t('TRADE_JOURNAL_LOG_RISK_LINE', { amount: riskUsd.toFixed(2) })}{riskFromLevels == null ? ` ${t('TRADE_JOURNAL_LOG_RISK_AUTO_SUFFIX')}` : ''}
              </div>
            )}
          </div>

          {/* Leverage */}
          {(() => {
            const levColor = leverage >= 25 ? 'var(--red)' : leverage >= 10 ? 'var(--amber)' : 'var(--green-2)';
            const levPct   = ((leverage - 1) / (125 - 1)) * 100;
            const trackBg  = `linear-gradient(to right, ${levColor} 0%, ${levColor} ${levPct}%, rgba(255,255,255,0.08) ${levPct}%, rgba(255,255,255,0.08) 100%)`;
            return (
              <div className="tj-card">
                <div className="tj-card-lbl" style={{ margin: '0 0 14px' }}>{t('TRADE_JOURNAL_LOG_LEVERAGE_LABEL')}</div>

                {/* Slider */}
                <div className="tj-lev-slider-wrap">
                  <input
                    type="range"
                    className="tj-lev-slider"
                    aria-label={t('TRADE_JOURNAL_LOG_LEVERAGE_LABEL')}
                    min={1} max={125} step={1}
                    value={leverage}
                    onChange={e => setLeverage(Number(e.target.value))}
                    style={{ background: trackBg, color: levColor }}
                  />
                  <div className="tj-lev-ticks">
                    {['1×', '25×', '50×', '75×', '100×', '125×'].map(tick => (
                      <span key={tick}>{tick}</span>
                    ))}
                  </div>
                </div>

                {/* Preset chips + number input */}
                <div className="tj-lev-row">
                  <div className="tj-lev-presets">
                    {[1, 3, 5, 10, 20, 50, 75, 100, 125].map(v => (
                      <button
                        key={v}
                        className={`tj-lev-preset${leverage === v ? ' on' : ''}`}
                        style={leverage === v ? { background: withAlpha(levColor, '18'), color: levColor, borderColor: withAlpha(levColor, '44') } : {}}
                        onClick={() => setLeverage(v)}
                      >
                        {v}×
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    className="tj-lev-num"
                    aria-label={t('TRADE_JOURNAL_LOG_LEVERAGE_VALUE_ARIA')}
                    min={1} max={125}
                    value={leverage}
                    onChange={e => setLeverage(Math.max(1, Math.min(125, parseInt(e.target.value) || 1)))}
                  />
                </div>

                {/* Risk warning */}
                {leverage >= 25 && (
                  <div className="tj-lev-warn" style={{ color: levColor, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Warn />
                    {leverage >= 75
                      ? t('TRADE_JOURNAL_LOG_LEV_WARN_EXTREME')
                      : leverage >= 50
                      ? t('TRADE_JOURNAL_LOG_LEV_WARN_VERY_HIGH')
                      : t('TRADE_JOURNAL_LOG_LEV_WARN_HIGH2')}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Notes */}
          <div className="tj-card">
            <div className="tj-card-lbl">{t('TRADE_JOURNAL_LOG_NOTES_LABEL')}</div>
            <textarea
              className="tj-notes"
              aria-label={t('TRADE_JOURNAL_LOG_NOTES_ARIA')}
              rows={3}
              maxLength={TEXT_LIMITS.tradeNotes}
              placeholder={t('TRADE_JOURNAL_LOG_NOTES_PLACEHOLDER')}
              value={notes}
              onChange={e => notesDraft.type(e.target.value)}
            />
          </div>

          {levelWarnings.length > 0 && (
            <div style={{
              background: 'rgba(217,119,6,0.08)', border: '0.5px solid rgba(217,119,6,0.3)',
              borderRadius: 8, padding: '10px 12px', marginBottom: 12,
            }}>
              <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--amber)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Warn /> {t('TRADE_JOURNAL_LOG_LEVEL_WARNINGS_TITLE')}
              </div>
              {levelWarnings.map((w, i) => (
                <div key={i} style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)', opacity: 0.85, lineHeight: 1.5 }}>
                  · {w}
                </div>
              ))}
            </div>
          )}

          {activeViolations.length > 0 && (
            <div style={{
              background: 'rgba(248,113,113,0.08)', border: '0.5px solid rgba(248,113,113,0.3)',
              borderRadius: 8, padding: '10px 12px', marginBottom: 12,
            }}>
              <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--red)', marginBottom: 6 }}>
                {t('TRADE_JOURNAL_LOG_RULE_VIOLATION_TITLE', { plural: activeViolations.length > 1 ? 's' : '' })}
              </div>
              {activeViolations.map(r => (
                <div key={r.id} style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', opacity: 0.85, lineHeight: 1.5 }}>
                  · {ruleNameText(r, t)} ({ruleLabel(r, t)})
                </div>
              ))}
            </div>
          )}

          <button className="tj-submit" onClick={saveTrade} disabled={saving || !entry || !stopLoss}>
            {saving
              ? t('TRADE_JOURNAL_LOG_SAVING_BUTTON')
              : activeViolations.length > 0
              ? t('TRADE_JOURNAL_LOG_SUBMIT_WITH_VIOLATIONS', { count: activeViolations.length, plural: activeViolations.length > 1 ? 's' : '' })
              : t('TRADE_JOURNAL_LOG_SUBMIT_BUTTON')}
          </button>
        </div>
      )}

      {saveFailed && (
        <div role="alert" data-testid="journal-save-failed" style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 8 }}>
          {t('TRADE_JOURNAL_NETWORK_ERROR')}
        </div>
      )}
      {/* ──────── HISTORY TAB ──────── */}
      {tab === 'history' && (
        <div>
          {deleteFailed && (
            <div role="alert" style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginBottom: 8 }}>
              {t('TRADE_JOURNAL_NETWORK_ERROR')}
            </div>
          )}
          {loading && (
            <>
              <LoadingState message={t('TRADE_JOURNAL_HISTORY_LOADING_MESSAGE')} />
              <div className="tjx-list" aria-hidden="true">
                {[0, 1].map(i => <div key={i} className="tj-trade tjx-sk"><i className="w40" /><i className="w70" /><i className="w100" /></div>)}
              </div>
            </>
          )}
          {/* #1342: a read error shows retry, NOT the "no trades yet" empty state. */}
          {!loading && tradesError && (
            <div className="tjx-empty">
              <p>{t('TRADE_JOURNAL_HISTORY_LOAD_FAILED')}</p>
              <button type="button" className="tjx-outline fit" onClick={() => { void loadTrades(); }}>{t('TRADE_JOURNAL_HISTORY_LOAD_RETRY')}</button>
            </div>
          )}
          {!loading && !tradesError && trades.length === 0 && (
            <div className="tjx-empty">
              <h4>{t('TRADE_JOURNAL_HISTORY_EMPTY_TITLE')}</h4>
              <p>{t('TRADE_JOURNAL_HISTORY_EMPTY_DESC')}</p>
              <ul>
                {(['TRADE_JOURNAL_HISTORY_EMPTY_BULLET_PNL', 'TRADE_JOURNAL_HISTORY_EMPTY_BULLET_WINRATE', 'TRADE_JOURNAL_HISTORY_EMPTY_BULLET_BIAS'] as const).map(bulletKey => (
                  <li key={bulletKey}>{t(bulletKey)}</li>
                ))}
              </ul>
              <button type="button" className="tjx-primary" onClick={() => setTab('log')}>{t('TRADE_JOURNAL_HISTORY_EMPTY_CTA')}</button>
            </div>
          )}
          <div className="tjx-list">
          {pagedTrades.map(trade => (
            <div key={trade.id} className="tj-trade">
              <div className="tjx-top">
                <span className="tjx-coin">{trade.coin.toUpperCase()}</span>
                <span className={`tjx-dir ${trade.direction === 'LONG' ? 'up' : 'dn'}`}>
                  {trade.direction === 'LONG' ? '▲' : '▼'} {t(trade.direction === 'LONG' ? 'TRADE_JOURNAL_DIR_LONG' : 'TRADE_JOURNAL_DIR_SHORT')}
                </span>
                {trade.leverage != null && trade.leverage > 1 && <span className="tjx-lev">{trade.leverage}×</span>}
                <span className={`tjx-status ${trade.result.toLowerCase()}`}>{(RESULT_WORD as Record<string, LabelKey | undefined>)[trade.result] ? t((RESULT_WORD as Record<string, LabelKey>)[trade.result]) : String(trade.result ?? "")}</span>
                <button type="button" className="tj-edit-btn" data-testid="journal-edit" title={t('TRADE_JOURNAL_HISTORY_EDIT_TITLE')} aria-label={t('TRADE_JOURNAL_HISTORY_EDIT_TITLE')} onClick={() => editingId === trade.id ? setEditingId(null) : startEdit(trade)}>
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" /></svg>
                </button>
                <button type="button" className="tj-del-btn" aria-label={t('A11Y_DELETE_TRADE')} onClick={() => trade.id && deleteTrade(trade.id)}>
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" /></svg>
                </button>
              </div>

              <div className="tjx-meta">
                {trade.setup_type && <span>{SETUP_LABEL_KEYS[trade.setup_type] ? t(SETUP_LABEL_KEYS[trade.setup_type]) : trade.setup_type}</span>}
                {trade.created_at && <span>{fmtDate(trade.created_at, dateLocale(locale))}</span>}
                {trade.session && <span>{trText(t, trade.session)}</span>}
                {trade.id && violatingTradeIds.has(trade.id) && <span className="tjx-rule" title={t('TRADE_JOURNAL_HISTORY_RULE_VIOLATION_TITLE')}>{t('TRADE_JOURNAL_HISTORY_RULE_BADGE')}</span>}
              </div>

              <div className="tjx-figs">
                <div className="tjx-fig"><span>{t('TRADE_JOURNAL_HISTORY_TP_ENTRY_LABEL')}</span><b>${fmtAlertPrice(trade.entry_price)}</b></div>
                <div className="tjx-fig"><span>{t('TRADE_JOURNAL_HISTORY_TP_STOP_LABEL')}</span><b className="dn">${fmtAlertPrice(trade.stop_loss)}</b></div>
                {trade.take_profit != null && <div className="tjx-fig"><span>{t('TRADE_JOURNAL_HISTORY_TP_TP_LABEL')}</span><b className="up">${fmtAlertPrice(trade.take_profit)}</b></div>}
                {trade.exit_price != null && <div className="tjx-fig"><span>{t('TRADE_JOURNAL_HISTORY_TP_EXIT_LABEL')}</span><b>${fmtAlertPrice(trade.exit_price)}</b></div>}
                {trade.pnl_usd != null && (
                  <div className="tjx-fig"><span>{t('TRADE_JOURNAL_HISTORY_TP_PNL_LABEL')}</span><b className={trade.pnl_usd >= 0 ? 'up' : 'dn'}>{fmtUSD(trade.pnl_usd)}</b></div>
                )}
                {(() => {
                  const r = tradeR(trade);
                  if (r == null || Math.abs(r) < 0.005) return null;
                  return <div className="tjx-fig"><span>{t('TRADE_JOURNAL_HISTORY_TP_R_LABEL')}</span><b className={r >= 0 ? 'up' : 'dn'}>{r >= 0 ? '+' : ''}{r.toFixed(2)}R</b></div>;
                })()}
              </div>

              {trade.notes && <p className="tjx-note">{trade.notes}</p>}

              {/* Close trade */}
              {trade.result === 'OPEN' && (
                closingId === trade.id ? (
                  <div className="tj-close-row">
                    <div className="tj-irow" style={{ flex: 1 }}>
                      <span className="tj-affix">$</span>
                      <input
                        className="tj-inp"
                        data-testid="journal-input"
                        type="number"
                        placeholder={t('TRADE_JOURNAL_HISTORY_EXIT_PRICE_PLACEHOLDER')}
                        value={exitInput}
                        onChange={e => { setExitInput(e.target.value); setExitInvalid(false); }}
                        onKeyDown={e => e.key === 'Enter' && closeTrade(trade)}
                        autoFocus
                      />
                    </div>
                    <button className="tj-confirm-btn" onClick={() => closeTrade(trade)}>✓ {t('TRADE_JOURNAL_HISTORY_CLOSE_CONFIRM_BUTTON')}</button>
                    <button className="tj-cancel-btn" onClick={() => { setClosingId(null); setExitInput(''); setExitInvalid(false); }}>{t('TRADE_JOURNAL_HISTORY_CANCEL_BUTTON')}</button>
                    {exitInvalid && <div role="alert" data-testid="journal-exit-invalid" style={{ flexBasis: '100%', fontSize: 'var(--fs-caption)', color: 'var(--red)' }}>{t('TRADE_JOURNAL_CLOSE_EXIT_INVALID')}</div>}
                  </div>
                ) : (
                  <button type="button" className="tjx-outline" onClick={() => { setClosingId(trade.id ?? null); setExitInput(''); setExitInvalid(false); }}>
                    {t('TRADE_JOURNAL_HISTORY_CLOSE_TRADE_BUTTON')}
                  </button>
                )
              )}

              {/* Inline edit form */}
              {editingId === trade.id && (
                <div className="tj-edit-form" data-testid="journal-edit-form">
                  {/* WCAG 2.2 SC 4.1.2 Name, Role, Value (Level A), issue #48.
                      The visible labels were already here - they just named
                      nothing: no htmlFor, wrapping no control. A screen reader
                      announced each of these as "edit text, blank", and voice
                      control had no phrase to match, so they could not be
                      operated by voice at all.

                      Fixed with id/htmlFor pairs and NOT with aria-label. Adding
                      aria-label alongside a real association overrides it, so
                      the visible text stops being the accessible name - that is
                      the docs/HANDOVER.md section 14 defect, and QA's U2 test
                      asserts no field ends up carrying both.

                      ids are scoped by trade.id because this block renders
                      inside a map over trades; a static id would produce
                      duplicates the moment two rows exist, and a duplicate id
                      makes htmlFor resolve to whichever comes first. */}
                  <div className="tj-edit-row">
                    <div className="tj-edit-field">
                      <label className="tj-lbl" htmlFor={`tj-edit-result-${trade.id}`}>{t('TRADE_JOURNAL_HISTORY_EDIT_RESULT_LABEL')}</label>
                      <select
                        id={`tj-edit-result-${trade.id}`}
                        className="tj-edit-select"
                        value={editDraft.result}
                        onChange={e => setEditDraft(p => ({ ...p, result: e.target.value as TradeResult }))}
                      >
                        {(['OPEN','WIN','LOSS','BE'] as TradeResult[]).map(r => (
                          <option key={r} value={r}>
                            {r === 'OPEN' ? t('TRADE_JOURNAL_HISTORY_RESULT_OPEN')
                              : r === 'WIN' ? t('TRADE_JOURNAL_HISTORY_RESULT_WIN')
                              : r === 'LOSS' ? t('TRADE_JOURNAL_HISTORY_RESULT_LOSS')
                              : t('TRADE_JOURNAL_HISTORY_RESULT_BE')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="tj-edit-field">
                      <label className="tj-lbl" htmlFor={`tj-edit-exit-${trade.id}`}>{t('TRADE_JOURNAL_HISTORY_EDIT_EXIT_PRICE_LABEL')}</label>
                      <div className="tj-irow"><span className="tj-affix">$</span>
                        <input id={`tj-edit-exit-${trade.id}`} className="tj-inp" data-testid="journal-input" type="number" placeholder="0.00"
                          value={editDraft.exit_price}
                          onChange={e => setEditDraft(p => ({ ...p, exit_price: e.target.value }))} />
                      </div>
                    </div>
                    <div className="tj-edit-field">
                      <label className="tj-lbl" htmlFor={`tj-edit-pnl-${trade.id}`}>{t('TRADE_JOURNAL_HISTORY_EDIT_PNL_LABEL')}</label>
                      <div className="tj-irow"><span className="tj-affix">$</span>
                        <input id={`tj-edit-pnl-${trade.id}`} className="tj-inp" data-testid="journal-input" type="number" placeholder="0.00"
                          value={editDraft.pnl_usd}
                          onChange={e => setEditDraft(p => ({ ...p, pnl_usd: e.target.value }))} />
                      </div>
                    </div>
                  </div>
                  <div className="tj-edit-field" style={{ marginTop: 8 }}>
                    {/* A textarea's text is its VALUE, not its name. An earlier
                        verification pass scored this as labelled because it read
                        the content back - and the fixture trade has notes in it.
                        Worth knowing if anyone checks this by eye. */}
                    <label className="tj-lbl" htmlFor={`tj-edit-notes-${trade.id}`}>{t('TRADE_JOURNAL_HISTORY_EDIT_NOTES_LABEL')}</label>
                    <textarea id={`tj-edit-notes-${trade.id}`} className="tj-notes" rows={2} maxLength={TEXT_LIMITS.tradeNotes}
                      value={editDraft.notes}
                      onChange={e => setEditDraft(p => ({ ...p, notes: e.target.value }))} />
                  </div>
                  <div className="tj-edit-btns">
                    <button className="tj-confirm-btn" onClick={() => saveEdit(trade)}>{t('TRADE_JOURNAL_HISTORY_SAVE_BUTTON')}</button>
                    <button className="tj-cancel-btn" onClick={() => setEditingId(null)}>{t('TRADE_JOURNAL_HISTORY_CANCEL_BUTTON')}</button>
                  </div>
                </div>
              )}
            </div>
          ))}
          </div>

          {/* Pagination */}
          {trades.length > HISTORY_PAGE_SIZE && (
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              gap: 10, flexWrap: 'wrap', padding: '14px 2px 0', marginTop: 4,
              borderTop: '0.5px solid var(--bdr)',
            }}>
              <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', fontFamily: 'var(--font-mono), monospace' }}>
                {t('TRADE_JOURNAL_HISTORY_PAGE_RANGE', {
                  start: historyPageSafe * HISTORY_PAGE_SIZE + 1,
                  end: Math.min(trades.length, historyPageSafe * HISTORY_PAGE_SIZE + HISTORY_PAGE_SIZE),
                  total: trades.length,
                })}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  onClick={() => setHistoryPage(p => Math.max(0, p - 1))}
                  disabled={historyPageSafe === 0}
                  style={{
                    padding: '5px 10px', fontSize: 'var(--fs-caption)', borderRadius: 6,
                    border: '0.5px solid var(--bdr)', background: 'transparent',
                    color: historyPageSafe === 0 ? 'var(--txt3)' : 'var(--txt2)',
                    cursor: historyPageSafe === 0 ? 'default' : 'pointer', opacity: historyPageSafe === 0 ? 0.4 : 1,
                  }}
                >
                  ← {t('TRADE_JOURNAL_HISTORY_PREV_BUTTON')}
                </button>
                {Array.from({ length: historyPageCount }, (_, i) => i).map(i => (
                  <button
                    key={i}
                    onClick={() => setHistoryPage(i)}
                    style={{
                      width: 26, height: 26, fontSize: 'var(--fs-caption)', fontWeight: 700, borderRadius: 6,
                      border: `0.5px solid ${i === historyPageSafe ? 'var(--accent-bdr)' : 'var(--bdr)'}`,
                      /* --accent-solid, not --accent, and --on-accent, not
                         '#fff' (#775). This is a FILLED control, which is what
                         --accent-solid exists for. The pairing matters because
                         --on-accent alone does not rescue --accent here:

                           on --accent        3.98 / 6.82 / 8.95 / 7.38
                           on --accent-solid  5.09 / 5.09 / 8.95 / 7.38

                         Current dark stays below the bar on --accent whatever
                         the foreground, because #1a7aff is simply too light for
                         white and --on-accent IS white in that context. Moving
                         the background is what fixes it, and it also moves this
                         button onto the token every other filled control uses.
                         White here was 2.23 in terminal dark, where
                         --accent-solid is aliased to --accent. */
                      background: i === historyPageSafe ? 'var(--accent-solid)' : 'transparent',
                      color: i === historyPageSafe ? 'var(--on-accent)' : 'var(--txt3)',
                      cursor: 'pointer',
                    }}
                  >
                    {i + 1}
                  </button>
                ))}
                <button
                  onClick={() => setHistoryPage(p => Math.min(historyPageCount - 1, p + 1))}
                  disabled={historyPageSafe >= historyPageCount - 1}
                  style={{
                    padding: '5px 10px', fontSize: 'var(--fs-caption)', borderRadius: 6,
                    border: '0.5px solid var(--bdr)', background: 'transparent',
                    color: historyPageSafe >= historyPageCount - 1 ? 'var(--txt3)' : 'var(--txt2)',
                    cursor: historyPageSafe >= historyPageCount - 1 ? 'default' : 'pointer', opacity: historyPageSafe >= historyPageCount - 1 ? 0.4 : 1,
                  }}
                >
                  {t('TRADE_JOURNAL_HISTORY_NEXT_BUTTON')} →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ──────── RULES TAB ──────── */}
      {tab === 'rules' && (
        <div style={{ paddingTop: 8 }}>

          {/* Header */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--txt)', marginBottom: 4 }}>{t('TRADE_JOURNAL_RULES_PAGE_TITLE')}</div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
              {t('TRADE_JOURNAL_RULES_PAGE_SUBTITLE')}
            </div>
          </div>

          {/* Quick-add presets */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 8 }}>{t('TRADE_JOURNAL_RULES_QUICK_ADD_LABEL')}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {RULE_PRESETS.map(p => {
                const exists = rules.some(r => r.name === p.name);
                return (
                  <button
                    key={p.name}
                    onClick={() => addPreset(p)}
                    disabled={exists}
                    style={{
                      fontSize: 'var(--fs-caption)', fontWeight: 600, padding: '4px 10px', borderRadius: 20,
                      border: `0.5px solid ${exists ? 'var(--bdr)' : 'var(--accent-bdr)'}`,
                      background: exists ? 'transparent' : 'var(--accent-bg)',
                      color: exists ? 'var(--txt3)' : 'var(--accent)',
                      cursor: exists ? 'default' : 'pointer', opacity: exists ? 0.4 : 1,
                    }}
                  >
                    {exists ? '✓ ' : '+ '}{t(p.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Deleting the LAST rule empties the list and the block below unmounts with the phone Undo row inside it (QA, 142h): the row is shown here instead while the list is empty. */}
          {rules.length === 0 && undo.inlineFor('rule') ? <div style={{ marginBottom: 16 }}>{undo.inlineFor('rule')}</div> : null}
          {/* Active rules list */}
          {rules.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 8 }}>
                {t('TRADE_JOURNAL_RULES_ACTIVE_RULES_LABEL', { enabled: rules.filter(r => r.enabled).length, total: rules.length })}
              </div>
              {undo.inlineFor('rule')}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {rules.map(r => (
                  <div key={r.id} style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    background: 'var(--bg1)', border: `0.5px solid ${r.enabled ? 'var(--bdr)' : 'var(--bdr)'}`,
                    borderRadius: 8, padding: '8px 12px', opacity: r.enabled ? 1 : 0.45,
                  }}>
                    <button
                      onClick={() => toggleRule(r.id)}
                      title={r.enabled ? t('TRADE_JOURNAL_RULES_TOGGLE_DISABLE_TITLE') : t('TRADE_JOURNAL_RULES_TOGGLE_ENABLE_TITLE')}
                      style={{
                        width: 28, height: 16, borderRadius: 8, flexShrink: 0, cursor: 'pointer',
                        background: r.enabled ? 'var(--accent)' : 'rgba(255,255,255,0.12)',
                        border: 'none', position: 'relative', transition: 'background 0.15s',
                      }}
                    >
                      <span style={{
                        position: 'absolute', top: 2, left: r.enabled ? 14 : 2,
                        width: 12, height: 12, borderRadius: '50%', background: '#fff',
                      }} />
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt)', marginBottom: 1 }}>{ruleNameText(r, t)}</div>
                      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', fontFamily: 'var(--font-mono), monospace' }}>{ruleLabel(r, t)}</div>
                    </div>
                    <button
                      onClick={() => deleteRule(r.id)}
                      aria-label={t('A11Y_DELETE_RULE')}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--txt3)', fontSize: '0.875rem', padding: '2px 4px', lineHeight: 1 }}
                    >✕</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {rules.length === 0 && (
            <div style={{ color: 'var(--txt3)', fontSize: 'var(--fs-caption)', marginBottom: 16 }}>{t('TRADE_JOURNAL_RULES_EMPTY_STATE')}</div>
          )}

          {/* Custom rule form */}
          <button
            onClick={() => setShowRuleForm(v => !v)}
            style={{
              fontSize: 'var(--fs-caption)', fontWeight: 600, padding: '7px 14px', borderRadius: 8,
              border: '0.5px solid var(--bdr)', background: 'transparent',
              color: 'var(--txt2)', cursor: 'pointer', marginBottom: showRuleForm ? 12 : 0,
            }}
          >
            {showRuleForm ? `− ${t('TRADE_JOURNAL_RULES_CANCEL_BUTTON')}` : `+ ${t('TRADE_JOURNAL_RULES_CUSTOM_RULE_BUTTON')}`}
          </button>

          {showRuleForm && (
            <div style={{
              background: 'var(--bg1)', border: '0.5px solid var(--bdr)',
              borderRadius: 8, padding: '12px 14px',
            }}>
              <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 10 }}>{t('TRADE_JOURNAL_RULES_FORM_TITLE')}</div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                {/* Field.
                    These three selects are a sentence-shaped row -
                    [field] [condition] [value] - with no visible label of any
                    kind, no class and no id. A screen reader announced each as
                    "combo box" and nothing else; voice control had no phrase to
                    match, so they could not be operated by voice at all.
                    WCAG 2.2 SC 4.1.2, Level A. Issue #48.

                    aria-label is correct HERE precisely because there is no
                    visible label to override. The inline-edit fields fixed in
                    the same commit had visible labels, so they got id/htmlFor
                    instead - adding aria-label there would have overridden the
                    visible text and broken voice control (HANDOVER section 14). */}
                <select
                  aria-label={ariaName(t, 'TRADE_JOURNAL_RULES_FIELD_ARIA', 'Rule field')}
                  value={ruleField}
                  onChange={e => { const f = e.target.value as RuleField; setRuleField(f); setRuleValue(''); setRuleOp(f === 'leverage' ? 'lte' : 'is'); /* B2: the operator follows the field (Leverage has max/min, the others is/is not), so "max 20x" is never saved as "is 20x" */ }}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                >
                  {(Object.entries(RULE_FIELD_LABEL_KEYS) as [RuleField, LabelKey][]).map(([k, v]) => (
                    <option key={k} value={k}>{t(v)}</option>
                  ))}
                </select>

                {/* Operator */}
                <select
                  aria-label={ariaName(t, 'TRADE_JOURNAL_RULES_OPERATOR_ARIA', 'Rule condition')}
                  value={ruleOp}
                  onChange={e => setRuleOp(e.target.value as RuleOperator)}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                >
                  {(ruleField === 'leverage'
                    ? (['lte', 'gte'] as RuleOperator[])
                    : (['is', 'is_not'] as RuleOperator[])
                  ).map(op => (
                    <option key={op} value={op}>{t(RULE_OP_LABEL_KEYS[op])}</option>
                  ))}
                </select>

                {/* Value - context-sensitive */}
                {ruleField === 'coin' && (
                  <select
                    aria-label={ariaName(t, 'TRADE_JOURNAL_RULES_VALUE_ARIA', 'Rule value')}
                    value={ruleValue}
                    onChange={e => setRuleValue(e.target.value)}
                    style={{ padding: '6px 8px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                  >
                    <option value="">{t('TRADE_JOURNAL_RULES_SELECT_COIN_PLACEHOLDER')}</option>
                    {COINS.map(c => <option key={c} value={c}>{c.toUpperCase()}</option>)}
                  </select>
                )}
                {ruleField === 'direction' && (
                  <select
                    aria-label={ariaName(t, 'TRADE_JOURNAL_RULES_VALUE_ARIA', 'Rule value')}
                    value={ruleValue}
                    onChange={e => setRuleValue(e.target.value)}
                    style={{ padding: '6px 8px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                  >
                    <option value="">{t('TRADE_JOURNAL_RULES_SELECT_DIRECTION_PLACEHOLDER')}</option>
                    <option value="LONG">{t('TRADE_JOURNAL_RULES_DIRECTION_LONG')}</option>
                    <option value="SHORT">{t('TRADE_JOURNAL_RULES_DIRECTION_SHORT')}</option>
                  </select>
                )}
                {ruleField === 'setup_type' && (
                  <select
                    aria-label={ariaName(t, 'TRADE_JOURNAL_RULES_VALUE_ARIA', 'Rule value')}
                    value={ruleValue}
                    onChange={e => setRuleValue(e.target.value)}
                    style={{ padding: '6px 8px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                  >
                    <option value="">{t('TRADE_JOURNAL_RULES_SELECT_SETUP_PLACEHOLDER')}</option>
                    {SETUPS.map(s => <option key={s} value={s}>{t(SETUP_LABEL_KEYS[s])}</option>)}
                  </select>
                )}
                {ruleField === 'session' && (
                  <select
                    aria-label={ariaName(t, 'TRADE_JOURNAL_RULES_VALUE_ARIA', 'Rule value')}
                    value={ruleValue}
                    onChange={e => setRuleValue(e.target.value)}
                    style={{ padding: '6px 8px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                  >
                    <option value="">{t('TRADE_JOURNAL_RULES_SELECT_SESSION_PLACEHOLDER')}</option>
                    {SESSIONS.map(s => <option key={s} value={s}>{t(SESSION_LABEL_KEYS[s])}</option>)}
                  </select>
                )}
                {ruleField === 'leverage' && (
                  /* Not in issue #48's count - QA's U4 sweep looked at <select>
                     only, and this variant renders in place of one. Same defect
                     though: a placeholder is the accessible name until the user
                     types, and then the field has no name at all.
                     Reuses the placeholder's own key rather than adding another
                     seeded row - the text already describes the field. */
                  <input
                    type="number" min={1} max={125}
                    aria-label={t('TRADE_JOURNAL_RULES_LEVERAGE_PLACEHOLDER')}
                    value={ruleValue}
                    onChange={e => setRuleValue(e.target.value)}
                    placeholder={t('TRADE_JOURNAL_RULES_LEVERAGE_PLACEHOLDER')}
                    style={{ width: 70, padding: '6px 8px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)' }}
                  />
                )}
              </div>

              {/* Same again - placeholder-only naming. Also outside #48's count. */}
              <input
                type="text"
                aria-label={t('TRADE_JOURNAL_RULES_NAME_PLACEHOLDER')}
                placeholder={t('TRADE_JOURNAL_RULES_NAME_PLACEHOLDER')}
                value={ruleName}
                onChange={e => setRuleName(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', marginBottom: 10 }}
              />

              <button
                disabled={!ruleValue || !ruleName.trim()}
                onClick={() => {
                  if (!ruleValue || !ruleName.trim()) return;
                  addRule({ name: ruleName.trim(), field: ruleField, operator: ruleOp, value: ruleValue, enabled: true });
                  setRuleName(''); setRuleValue(''); setShowRuleForm(false);
                }}
                style={{
                  padding: '7px 16px', borderRadius: 8, fontSize: 'var(--fs-caption)', fontWeight: 700, cursor: 'pointer',
                  background: !ruleValue || !ruleName.trim() ? 'rgba(255,255,255,0.04)' : 'var(--accent-bg)',
                  color: !ruleValue || !ruleName.trim() ? 'var(--txt3)' : 'var(--accent)',
                  border: `0.5px solid ${!ruleValue || !ruleName.trim() ? 'var(--bdr)' : 'var(--accent-bdr)'}`,
                }}
              >
                {t('TRADE_JOURNAL_RULES_ADD_RULE_BUTTON')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ──────── SHADOW ACCOUNT TAB ──────── */}
      {tab === 'shadow' && (
        toolsUnknown ? (
        <div style={{ padding: '12px 0 16px' }}>
          <EntitlementUnknownCard title={t('TRADE_JOURNAL_SHADOW_PAGE_TITLE')} onRetry={retryEntitlements} />
        </div>
        ) : toolsLocked ? (
        <div style={{ padding: '12px 0 16px' }}>
          <LockedFeatureCard
            title={t('TRADE_JOURNAL_SHADOW_PAGE_TITLE')}
            description={t('TRADE_JOURNAL_SHADOW_LOCKED_DESC')}
            onUnlock={() => router.push('/upgrade')}
          />
        </div>
        ) : (
        <div>
          <div style={{ padding: '12px 0 16px' }}>
            <div style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--txt)', marginBottom: 4 }}>{t('TRADE_JOURNAL_SHADOW_PAGE_TITLE')}</div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 16, maxWidth: 520 }}>
              {t('TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE')}
            </div>
            {!shadowAnalysis && (
              <button
                onClick={runShadowAccount}
                disabled={shadowLoading || tooFewForAnalysis}
                style={{
                  background: shadowLoading ? 'rgba(255,255,255,0.06)' : 'rgba(26,122,255,0.12)',
                  color: shadowLoading ? 'var(--txt3)' : 'var(--accent)',
                  border: `1px solid ${shadowLoading ? 'var(--bdr)' : 'rgba(26,122,255,0.35)'}`,
                  borderRadius: 8, padding: '10px 20px', fontSize: 'var(--fs-label)', fontWeight: 700,
                  cursor: shadowLoading ? 'default' : 'pointer',
                }}
              >
                {shadowLoading ? t('TRADE_JOURNAL_SHADOW_ANALYZING_BUTTON') : t('TRADE_JOURNAL_SHADOW_ANALYZE_BUTTON')}
              </button>
            )}
            {shadowAnalysis && (
              <button
                // 142dk: it runs. It used to only erase the answer on screen.
                onClick={runShadowAccount}
                disabled={shadowLoading}
                style={{
                  background: 'transparent', color: 'var(--txt3)',
                  border: '0.5px solid var(--bdr)', borderRadius: 6,
                  padding: '6px 12px', fontSize: 'var(--fs-caption)', cursor: 'pointer', marginBottom: 16,
                }}
              >
                {shadowLoading ? t('TRADE_JOURNAL_SHADOW_ANALYZING_BUTTON') : t('TRADE_JOURNAL_SHADOW_RERUN_BUTTON')}
              </button>
            )}
            {shadowError && (
              <div style={{ color: 'var(--red)', fontSize: 'var(--fs-caption)', marginTop: 8 }}>{shadowError}</div>
            )}
            {tooFewForAnalysis && !shadowAnalysis && (
              <div style={{ color: 'var(--txt2)', fontSize: 'var(--fs-caption)', marginTop: 8 }}>{t('TRADE_JOURNAL_SHADOW_NEED_MORE_TRADES', { count: stats.closed })}{tradeSteps}</div>
            )}
          </div>

          {shadowAnalysis && <ShadowAccountResult text={shadowAnalysis} />}
        </div>
        )
      )}

      {/* ──────── BIAS DIAGNOSTICS TAB ──────── */}
      {tab === 'bias' && (
        toolsUnknown ? (
        <div style={{ padding: '12px 0 16px' }}>
          <EntitlementUnknownCard title={t('TRADE_JOURNAL_BIAS_PAGE_TITLE')} onRetry={retryEntitlements} />
        </div>
        ) : toolsLocked ? (
        <div style={{ padding: '12px 0 16px' }}>
          <LockedFeatureCard
            title={t('TRADE_JOURNAL_BIAS_PAGE_TITLE')}
            description={t('TRADE_JOURNAL_BIAS_LOCKED_DESC')}
            onUnlock={() => router.push('/upgrade')}
          />
        </div>
        ) : (
        <div>
          <div style={{ padding: '12px 0 16px' }}>
            <div style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--txt)', marginBottom: 4 }}>{t('TRADE_JOURNAL_BIAS_PAGE_TITLE')}</div>
            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 16, maxWidth: 520 }}>
              {t('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2')}
            </div>
            {!biasAnalysis && (
              <button
                onClick={runBiasAnalysis}
                disabled={biasLoading || tooFewForAnalysis}
                style={{
                  background: biasLoading ? 'rgba(255,255,255,0.06)' : 'rgba(26,122,255,0.12)',
                  color: biasLoading ? 'var(--txt3)' : 'var(--accent)',
                  border: `1px solid ${biasLoading ? 'var(--bdr)' : 'rgba(26,122,255,0.35)'}`,
                  borderRadius: 8, padding: '10px 20px', fontSize: 'var(--fs-label)', fontWeight: 700,
                  cursor: biasLoading ? 'default' : 'pointer',
                }}
              >
                {biasLoading ? t('TRADE_JOURNAL_BIAS_ANALYZING_BUTTON') : t('TRADE_JOURNAL_BIAS_RUN_BUTTON')}
              </button>
            )}
            {biasAnalysis && (
              <button
                onClick={runBiasAnalysis}
                disabled={biasLoading}
                style={{ background: 'transparent', color: 'var(--txt3)', border: '0.5px solid var(--bdr)', borderRadius: 6, padding: '6px 12px', fontSize: 'var(--fs-caption)', cursor: 'pointer', marginBottom: 16 }}
              >
                {biasLoading ? t('TRADE_JOURNAL_BIAS_ANALYZING_BUTTON') : t('TRADE_JOURNAL_BIAS_RERUN_BUTTON')}
              </button>
            )}
            {biasError && (
              <div style={{ color: 'var(--red)', fontSize: 'var(--fs-caption)', marginTop: 8 }}>{biasError}</div>
            )}
            {tooFewForAnalysis && !biasAnalysis && (
              <div style={{ color: 'var(--txt2)', fontSize: 'var(--fs-caption)', marginTop: 8 }}>{t('TRADE_JOURNAL_BIAS_NEED_MORE_TRADES', { count: stats.closed })}{tradeSteps}</div>
            )}
          </div>
          {biasAnalysis && <BiasResult text={biasAnalysis} />}
        </div>
        )
      )}

      {/* ──────── THESIS TRACKER TAB ──────── */}
      {tab === 'thesis' && (
        toolsUnknown ? (
        <div style={{ padding: '12px 0 16px' }}>
          <EntitlementUnknownCard title={t('TRADE_JOURNAL_THESIS_PAGE_TITLE')} onRetry={retryEntitlements} />
        </div>
        ) : toolsLocked ? (
        <div style={{ padding: '12px 0 16px' }}>
          <LockedFeatureCard
            title={t('TRADE_JOURNAL_THESIS_PAGE_TITLE')}
            description={t('TRADE_JOURNAL_THESIS_LOCKED_DESC')}
            onUnlock={() => router.push('/upgrade')}
          />
        </div>
        ) : (
        <div>
          <div style={{ padding: '12px 0 4px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--txt)', marginBottom: 4 }}>{t('TRADE_JOURNAL_THESIS_PAGE_TITLE')}</div>
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', maxWidth: 480 }}>
                {t('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2')}
              </div>
            </div>
            <button
              onClick={() => setShowThesisForm(v => !v)}
              style={{
                background: showThesisForm ? 'rgba(255,255,255,0.06)' : 'rgba(26,122,255,0.12)',
                color: showThesisForm ? 'var(--txt3)' : 'var(--accent)',
                border: `1px solid ${showThesisForm ? 'var(--bdr)' : 'rgba(26,122,255,0.35)'}`,
                borderRadius: 8, padding: '8px 16px', fontSize: 'var(--fs-caption)', fontWeight: 700, cursor: 'pointer', flexShrink: 0,
              }}
            >
              {showThesisForm ? t('TRADE_JOURNAL_THESIS_CANCEL_BUTTON') : t('TRADE_JOURNAL_THESIS_NEW_BUTTON')}
            </button>
          </div>

          {/* New thesis form */}
          {showThesisForm && (
            <div style={{ background: 'var(--bg1)', border: '0.5px solid var(--bdr)', borderRadius: 'var(--radius-card)', padding: '14px', marginBottom: 16, marginTop: 12 }}>
              <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 12 }}>{t('TRADE_JOURNAL_THESIS_FORM_TITLE')}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                <input
                  value={thesisFormSymbol}
                  onChange={e => setThesisFormSymbol(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                  placeholder={t('TRADE_JOURNAL_THESIS_TICKER_PLACEHOLDER')}
                  aria-label={t('TRADE_JOURNAL_THESIS_TICKER_ARIA')}
                  maxLength={10}
                  style={{ width: 110, padding: '7px 10px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', fontFamily: 'var(--font-mono), monospace', fontWeight: 700 }}
                />
                <select
                  value={thesisFormDirection}
                  aria-label={t('TRADE_JOURNAL_THESIS_DIRECTION_ARIA')}
                  onChange={e => setThesisFormDirection(e.target.value as 'LONG' | 'SHORT')}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                >
                  <option value="LONG">{t('TRADE_JOURNAL_THESIS_DIRECTION_LONG')}</option>
                  <option value="SHORT">{t('TRADE_JOURNAL_THESIS_DIRECTION_SHORT')}</option>
                </select>
                <input
                  type="date"
                  aria-label={t('TRADE_JOURNAL_THESIS_DATE_ARIA')}
                  value={thesisFormDate}
                  onChange={e => setThesisFormDate(e.target.value)}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)' }}
                />
              </div>
              <textarea
                value={thesisFormText}
                onChange={e => setThesisFormText(e.target.value)}
                placeholder={t('TRADE_JOURNAL_THESIS_TEXT_PLACEHOLDER')}
                rows={3}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', resize: 'vertical', marginBottom: 10 }}
              />
              <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 6 }}>
                {t('TRADE_JOURNAL_THESIS_ASSUMPTIONS_LABEL')}
              </div>
              {thesisFormAssumptions.map((a, i) => (
                <input
                  key={i}
                  value={a}
                  onChange={e => {
                    const copy = [...thesisFormAssumptions];
                    copy[i] = e.target.value;
                    setThesisFormAssumptions(copy);
                  }}
                  placeholder={t('TRADE_JOURNAL_THESIS_ASSUMPTION_PLACEHOLDER', { n: i + 1 })}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 6, border: '0.5px solid var(--bdr)', background: 'var(--bg2)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', marginBottom: 6 }}
                />
              ))}
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                {thesisFormAssumptions.length < 5 && (
                  <button
                    onClick={() => setThesisFormAssumptions(a => [...a, ''])}
                    style={{ fontSize: 'var(--fs-caption)', color: 'var(--accent)', background: 'transparent', border: '0.5px solid rgba(26,122,255,0.3)', borderRadius: 5, padding: '4px 10px', cursor: 'pointer' }}
                  >
                    {t('TRADE_JOURNAL_THESIS_ADD_ASSUMPTION_BUTTON')}
                  </button>
                )}
                {thesisFormAssumptions.length > 1 && (
                  <button
                    onClick={() => setThesisFormAssumptions(a => a.slice(0, -1))}
                    style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', background: 'transparent', border: '0.5px solid var(--bdr)', borderRadius: 5, padding: '4px 10px', cursor: 'pointer' }}
                  >
                    {t('TRADE_JOURNAL_THESIS_REMOVE_LAST_BUTTON')}
                  </button>
                )}
              </div>
              <button
                onClick={addThesis}
                disabled={!thesisFormSymbol.trim() || !thesisFormText.trim() || !thesisFormAssumptions.some(a => a.trim())}
                style={{
                  display: 'block', marginTop: 14, width: '100%',
                  background: 'rgba(26,122,255,0.12)', color: 'var(--accent)',
                  border: '1px solid rgba(26,122,255,0.35)', borderRadius: 8,
                  padding: '10px', fontSize: 'var(--fs-label)', fontWeight: 700, cursor: 'pointer',
                }}
              >
                {t('TRADE_JOURNAL_THESIS_SAVE_BUTTON')}
              </button>
            </div>
          )}

          {/* Thesis list */}
          {theses.length === 0 && !showThesisForm && (
            <div className="tj-empty-state" style={{ marginTop: 16 }}>{t('TRADE_JOURNAL_THESIS_EMPTY_STATE')}</div>
          )}

          {undo.inlineFor('thesis')}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
            {theses.map(thesis => {
              const score     = thesis.lastScore;
              const scoreCol  = score == null ? 'var(--txt3)' : score >= 8 ? 'var(--green-2)' : score >= 5 ? 'var(--amber)' : 'var(--red)';
              const isChecking = checkingThesisId === thesis.id;
              return (
                <div key={thesis.id} style={{ background: 'var(--bg1)', border: '0.5px solid var(--bdr)', borderRadius: 'var(--radius-card)', padding: '12px 14px' }}>
                  {/* Header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 'var(--fs-label)', fontWeight: 800, color: 'var(--txt)', fontFamily: 'var(--font-mono), monospace' }}>{thesis.symbol}</span>
                    <span style={{
                      fontSize: 'var(--fs-caption)', padding: '2px 6px', borderRadius: 10, fontWeight: 700,
                      background: thesis.direction === 'LONG' ? 'rgba(52,211,153,0.1)' : 'rgba(248,113,113,0.1)',
                      color: thesis.direction === 'LONG' ? 'var(--green-2)' : 'var(--red)',
                      border: `0.5px solid ${thesis.direction === 'LONG' ? 'rgba(52,211,153,0.3)' : 'rgba(248,113,113,0.3)'}`,
                    }}>
                      {thesis.direction}
                    </span>
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('TRADE_JOURNAL_THESIS_ENTRY_DATE_LABEL', { date: thesis.entryDate })}</span>
                    {score != null && (
                      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 800, color: scoreCol, fontFamily: 'var(--font-mono), monospace', marginLeft: 'auto' }}>
                        {score}/10
                      </span>
                    )}
                  </div>

                  {/* Thesis text - masked because it is inside lhq-private, not
                      because of its own class. See lib/sessionRecording.ts. */}
                  <div className="tj-thesis-text" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.5, marginBottom: 8 }}>{thesis.thesisText}</div>

                  {/* Assumptions */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 10 }}>
                    {thesis.assumptions.map((a, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', flexShrink: 0, marginTop: 1 }}>A{i + 1}</span>
                        <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{a}</span>
                      </div>
                    ))}
                  </div>

                  {/* Grok feedback */}
                  {thesis.lastFeedback && (
                    <div style={{ borderTop: '0.5px solid var(--bdr)', paddingTop: 10, marginBottom: 10 }}>
                      <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--txt3)', marginBottom: 8 }}>
                        {t('TRADE_JOURNAL_THESIS_LAST_CHECKED_LABEL', { date: thesis.lastScoreDate ?? '' })}
                      </div>
                      {THESIS_CHECK_SECTIONS.map(({ key, labelKey, color }) => {
                        const content = parseThesisSection(thesis.lastFeedback!, key);
                        if (!content) return null;
                        return (
                          <div key={key} style={{ marginBottom: 8 }}>
                            <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: color ?? 'var(--txt3)', marginBottom: 3 }}>{t(labelKey)}</div>
                            <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{content}</div>
                          </div>
                        );
                      })}
                      {/* #1631: the check has no live price, so its score is not a reading of the market today. */}
                      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.5, marginBottom: 8 }}>{t('TRADE_JOURNAL_THESIS_NO_LIVE_PRICE_NOTE')}</div>
                      <AiDisclaimer />
                    </div>
                  )}

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      onClick={() => checkThesisHealth(thesis)}
                      disabled={isChecking}
                      style={{
                        background: isChecking ? 'rgba(255,255,255,0.06)' : 'rgba(26,122,255,0.10)',
                        color: isChecking ? 'var(--txt3)' : 'var(--accent)',
                        border: `0.5px solid ${isChecking ? 'var(--bdr)' : 'rgba(26,122,255,0.3)'}`,
                        borderRadius: 6, padding: '5px 12px', fontSize: 'var(--fs-caption)', fontWeight: 700, cursor: isChecking ? 'default' : 'pointer',
                      }}
                    >
                      {isChecking ? t('TRADE_JOURNAL_THESIS_CHECKING_BUTTON') : thesis.lastFeedback ? t('TRADE_JOURNAL_THESIS_RECHECK_BUTTON') : t('TRADE_JOURNAL_THESIS_CHECK_HEALTH_BUTTON')}
                    </button>
                    <button
                      onClick={() => deleteThesis(thesis.id)}
                      style={{ background: 'transparent', color: 'var(--txt3)', border: '0.5px solid var(--bdr)', borderRadius: 6, padding: '5px 10px', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}
                    >
                      {t('TRADE_JOURNAL_THESIS_DELETE_BUTTON')}
                    </button>
                  </div>
                  {thesisError?.id === thesis.id && (
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 6 }}>
                      {thesisError.message}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        )
      )}

      {/* ──────── STATS TAB ──────── */}
      {tab === 'stats' && (
        <div>
          {/* #1342: a read error is not "no stats yet" - offer retry instead. */}
          {tradesError ? (
            <div className="tj-empty-state">
              {t('TRADE_JOURNAL_HISTORY_LOAD_FAILED')}{' '}
              <button
                onClick={() => { void loadTrades(); }}
                style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', background: 'transparent', border: '0.5px solid var(--bdr)', borderRadius: 4, padding: '3px 8px', cursor: 'pointer' }}
              >
                {t('TRADE_JOURNAL_HISTORY_LOAD_RETRY')}
              </button>
            </div>
          ) : stats.closed === 0 ? (
            /* R7: while the trades load there are none yet, which is not "no closed trades": the loading state, as on History. */
            loading && trades.length === 0
              ? <LoadingState message={t('TRADE_JOURNAL_HISTORY_LOADING_MESSAGE')} />
              : <div className="tj-empty-state">{t('TRADE_JOURNAL_STATS_EMPTY_STATE')}{tradeSteps}</div>
          ) : (
            <>
              {complianceScore && (
                <div style={{
                  background: complianceScore.pct >= 80 ? 'rgba(52,211,153,0.07)' : complianceScore.pct >= 60 ? 'rgba(251,191,36,0.07)' : 'rgba(248,113,113,0.07)',
                  border: `0.5px solid ${complianceScore.pct >= 80 ? 'rgba(52,211,153,0.25)' : complianceScore.pct >= 60 ? 'rgba(251,191,36,0.25)' : 'rgba(248,113,113,0.25)'}`,
                  borderRadius: 'var(--radius-card)', padding: '10px 14px', marginBottom: 14,
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                }}>
                  <div>
                    <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 2 }}>{t('TRADE_JOURNAL_STATS_RULE_COMPLIANCE_LABEL')}</div>
                    <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('TRADE_JOURNAL_STATS_RULE_COMPLIANCE_DESC', { clean: complianceScore.clean, total: complianceScore.total })}</div>
                  </div>
                  <div style={{
                    fontSize: '1.625rem', fontWeight: 800, fontFamily: 'var(--font-mono), monospace',
                    color: complianceScore.pct >= 80 ? 'var(--green-2)' : complianceScore.pct >= 60 ? 'var(--amber)' : 'var(--red)',
                  }}>
                    {complianceScore.pct}%
                  </div>
                </div>
              )}

              {trades.length >= JOURNAL_TRADES_LIMIT && (
                <div data-testid="journal-stats-capped" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 10 }}>
                  {t('TRADE_JOURNAL_STATS_NEWEST_NOTE', { n: JOURNAL_TRADES_LIMIT })}
                </div>
              )}
              <div className="tj-stats-grid">
                <div className="tj-stat">
                  <div className="tj-stat-lbl"><Tip width={230} text={t('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP')}>{t('TRADE_JOURNAL_STATS_WIN_RATE_LABEL')}</Tip></div>
                  <div className="tj-stat-val" style={{ color: TONE_COLOR[statTone(stats.wins, stats.losses, stats.rSumAll, stats.rCountAll)] }}>
                    {stats.winRate == null ? '-' : stats.winRate.toFixed(0) + '%'}
                  </div>
                </div>
                <div className="tj-stat">
                  <div className="tj-stat-lbl">{t('TRADE_JOURNAL_STATS_TOTAL_PNL_LABEL')}</div>
                  <div className="tj-stat-val" style={{ color: stats.totalPnL >= 0 ? 'var(--green-2)' : 'var(--red)' }}>
                    {fmtUSD(stats.totalPnL)}
                  </div>
                  {stats.noSize > 0 && <div data-testid="journal-no-size-note" style={{ fontSize: 'var(--fs-micro)', color: 'var(--txt3)', marginTop: 2 }}>{t('TRADE_JOURNAL_STATS_NO_SIZE_NOTE', { n: stats.noSize })}</div>}
                </div>
                <div className="tj-stat">
                  <div className="tj-stat-lbl"><Tip width={230} text={t('TRADE_JOURNAL_STATS_AVG_R_TOOLTIP')}>{t('TRADE_JOURNAL_STATS_AVG_R_LABEL')}</Tip></div>
                  <div className="tj-stat-val" style={{ color: stats.avgR == null ? 'var(--txt3)' : stats.avgR >= 0 ? 'var(--green-2)' : 'var(--red)' }}>
                    {stats.avgR == null ? '-' : `${stats.avgR >= 0 ? '+' : ''}${stats.avgR.toFixed(2)}R`}
                  </div>
                </div>
                <div className="tj-stat">
                  <div className="tj-stat-lbl">{t('TRADE_JOURNAL_STATS_RECORD_LABEL')}</div>
                  <div className="tj-stat-val">
                    <span style={{ color: 'var(--green-2)' }}>{stats.wins}W</span>
                    <span style={{ color: 'var(--txt3)' }}> · </span>
                    <span style={{ color: 'var(--red)' }}>{stats.losses}L</span>
                    {stats.be > 0 && (<>
                      <span style={{ color: 'var(--txt3)' }}> · </span>
                      <span style={{ color: 'var(--txt3)' }}>{stats.be}BE</span>
                    </>)}
                  </div>
                </div>
                <div className="tj-stat">
                  <div className="tj-stat-lbl"><Tip width={230} text={t('TRADE_JOURNAL_STATS_STREAK_TIP')}>{t('TRADE_JOURNAL_STATS_CURRENT_STREAK_LABEL')}</Tip></div>
                  <div className="tj-stat-val" style={{ color: stats.streak.dir === 'W' ? 'var(--green-2)' : stats.streak.dir === 'L' ? 'var(--red)' : 'var(--txt3)' }}>
                    {stats.streak.dir === 'W' ? `${stats.streak.current}W` : stats.streak.dir === 'L' ? `${stats.streak.current}L` : '-'}
                  </div>
                </div>
                <div className="tj-stat">
                  <div className="tj-stat-lbl"><Tip width={230} text={t('TRADE_JOURNAL_STATS_STREAK_TIP')}>{t('TRADE_JOURNAL_STATS_BEST_WIN_STREAK_LABEL')}</Tip></div>
                  <div className="tj-stat-val" style={{ color: stats.streak.bestWin > 0 ? 'var(--green-2)' : 'var(--txt3)' }}>
                    {stats.streak.bestWin > 0 ? `${stats.streak.bestWin}W` : '-'}
                  </div>
                </div>
              </div>
              {stats.noCloseTime > 0 && (
                <div data-testid="journal-no-close-time-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 6 }}>
                  {t('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE', { n: stats.noCloseTime })}
                </div>
              )}

              {/* P&L Equity Curve */}
              {stats.cumPnL.length >= 2 && (() => {
                const pts  = stats.cumPnL;
                const minV = Math.min(0, ...pts.map(p => p.value));
                const maxV = Math.max(0, ...pts.map(p => p.value));
                const range = maxV - minV || 1;
                const W = 300, H = 56, PAD = 4;
                const x = (i: number) => PAD + (i / (pts.length - 1)) * (W - PAD * 2);
                const y = (v: number) => H - PAD - ((v - minV) / range) * (H - PAD * 2);
                const polyline = pts.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
                const lastV    = pts[pts.length - 1].value;
                const lineCol  = lastV >= 0 ? 'var(--green-2)' : 'var(--red)';
                const zeroY    = y(0);
                return (
                  <div className="tj-breakdown" style={{ marginBottom: 0 }}>
                    <div className="tj-breakdown-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{t('TRADE_JOURNAL_STATS_EQUITY_CURVE_LABEL')}{stats.noSize > 0 && <span style={{ fontWeight: 400, color: 'var(--txt3)' }}> - {t('TRADE_JOURNAL_STATS_NO_SIZE_NOTE', { n: stats.noSize })}</span>}</span>
                      <span style={{ color: lastV >= 0 ? 'var(--green-2)' : 'var(--red)', fontWeight: 700 }}>
                        {lastV >= 0 ? '+' : ''}{lastV.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <svg role="img" aria-label={t('TRADE_JOURNAL_STATS_EQUITY_CURVE_LABEL')} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 60, display: 'block' }}>
                      {/* Zero baseline */}
                      <line x1={PAD} y1={zeroY} x2={W - PAD} y2={zeroY} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                      {/* Curve fill */}
                      <polyline
                        points={`${x(0)},${zeroY} ${polyline} ${x(pts.length - 1)},${zeroY}`}
                        fill={withAlpha(lineCol, '18')} stroke="none"
                      />
                      {/* Curve line */}
                      <polyline points={polyline} fill="none" stroke={lineCol} strokeWidth="1.5" strokeLinejoin="round" />
                    </svg>
                  </div>
                );
              })()}

              {Object.keys(stats.byCoin).length > 0 && (
                <div className="tj-breakdown">
                  <div className="tj-breakdown-title">{t('TRADE_JOURNAL_STATS_PERFORMANCE_BY_COIN_LABEL')}{stats.noSize > 0 && <span style={{ fontWeight: 400, color: 'var(--txt3)' }}> - {t('TRADE_JOURNAL_STATS_NO_SIZE_NOTE', { n: stats.noSize })}</span>}</div>
                  {Object.entries(stats.byCoin).sort(([,a],[,b]) => (b.sized > 0 ? b.pnl : -Infinity) - (a.sized > 0 ? a.pnl : -Infinity)).map(([c, d]) => {
                    const wr = decidedWinRate(d.wins, d.losses);
                    return (
                    <div key={c} className="tj-breakdown-row">
                      <span className="tj-breakdown-name">{c.toUpperCase()}</span>
                      <div className="tj-breakdown-bar-wrap">
                        <div className="tj-breakdown-bar" style={{ width: `${wr ?? 0}%` }} />
                      </div>
                      <span className="tj-breakdown-sub">{wr == null ? '-' : wr.toFixed(0) + '%'} · {d.wins}/{d.wins + d.losses}</span>
                      <span className="tj-breakdown-pnl" style={{ color: d.sized === 0 ? 'var(--txt3)' : d.pnl >= 0 ? 'var(--green-2)' : 'var(--red)' }}>{d.sized === 0 ? '-' : fmtUSD(d.pnl)}</span>
                    </div>
                    );
                  })}
                </div>
              )}

              {Object.keys(stats.bySetup).length > 0 && (
                <div className="tj-breakdown">
                  <div className="tj-breakdown-title">{t('TRADE_JOURNAL_STATS_PERFORMANCE_BY_SETUP_LABEL')}</div>
                  {Object.entries(stats.bySetup).sort(([,a],[,b]) => {
                    /* NO RANK UNDER 5 DECIDED TRADES (path 17): a setup with one win of one does not outrank twenty of thirty. Rows with a sample are ordered by win rate; the rest follow, by how many trades they have. */
                    const sa = a.wins + a.losses >= MIN_DECIDED, sb = b.wins + b.losses >= MIN_DECIDED;
                    if (sa !== sb) return sa ? -1 : 1;
                    return sa ? (decidedWinRate(b.wins, b.losses) ?? -1) - (decidedWinRate(a.wins, a.losses) ?? -1) : b.total - a.total;
                  }).map(([s, d]) => (
                    <div key={s} className="tj-breakdown-row">
                      <span className="tj-breakdown-name">{SETUP_LABEL_KEYS[s] ? t(SETUP_LABEL_KEYS[s]) : s}</span>
                      <span className="tj-breakdown-sub">{t('TRADE_JOURNAL_STATS_TRADES_COUNT', { wins: d.wins, total: d.wins + d.losses })}</span>
                      <span className="tj-breakdown-pnl" style={{ color: TONE_COLOR[statTone(d.wins, d.losses, d.rSum, d.rCount)] }}>
                        {decidedWinRate(d.wins, d.losses) == null ? '-' : t('TRADE_JOURNAL_STATS_WIN_RATE', { pct: decidedWinRate(d.wins, d.losses)!.toFixed(0) })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* Suspense wrapper required for useSearchParams in App Router */
export default function TradeJournal() {
  const { t } = useLabels();
  return (
    <AuthGate
      title={t('TRADE_JOURNAL_AUTH_TITLE')}
      desc={t('TRADE_JOURNAL_AUTH_DESC')}
    >
      <Suspense fallback={<LoadingState message={t('TRADE_JOURNAL_LOADING_MESSAGE')} fullPage />}>
        <Inner />
      </Suspense>
    </AuthGate>
  );
}
