'use client';
import { CLOSE_SKEW_MS, dropFormingBy } from '@/lib/candles';
import GrokFabIcon from '@/components/GrokFabIcon';
import SignInReturnLink from '@/components/SignInReturnLink';
import { useUndoDelete } from '@/components/UndoToast';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { useState, useRef, useEffect, useCallback } from 'react';
import { renderChatMarkdown } from '@/lib/renderChatMarkdown';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  useMarket, CoinId, COINS, computeSqueezeScore, classifyFunding, BINANCE_SYMS, BYBIT_SYMS,
} from '@/lib/marketStore';
import { getSessionName, plainSessionName } from '@/lib/session';
import { readAccountItem, writeAccountItem, CHAT_HISTORY_NAME } from '@/lib/accountStorage';
import { useLabels } from '@/lib/labels';
import { reportShownError } from '@/lib/shownErrors';
import { apiErrorText, LocalizedError } from '@/lib/apiErrorText';
import type { LabelKey } from '@/lib/labelKeys';
import { useNews, GeoEvent } from '@/components/NewsProvider';
import { useAuth } from '@/components/AuthProvider';
import { useSettings } from '@/lib/settings';
import { useGrokUsage } from '@/components/GrokUsageProvider';
import { Warn } from '@/components/icons';
import { getAuthToken } from '@/lib/supabase';
import { nextResetLocalTime } from '@/lib/resetTime';
import { putBack } from '@/lib/undoRestore';
import { chatAnswerTarget } from '@/lib/chatAnswerTarget';
import { withAlpha } from '@/lib/color';
import { computeSectorRotation } from '@/lib/sectorRotation';
import { latestStructureSignal, describeStructureSignal } from '@/lib/priceAction';
import { needsLiveSearch, type QuestionOrigin } from '@/lib/searchTriggers';
import { describeSelection, selectionForPlan } from '@/lib/strategyRegistry';
import { describeIndicatorSettings } from '@/lib/indicatorSettingsText';
import { currentArenaChatState } from '@/lib/arenaChatState';
import type { ChatArena } from '@/lib/chatPrompt';
import { binanceKlineSource } from '@/lib/coins';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import CoinMultiSelect from './CoinMultiSelect';
import { activatable } from '@/lib/activatable';
import { PAGE_COIN_EVENT, currentPageCoin } from '@/lib/pageCoin';
import { MARKET_DATA_NEEDED_EVENT } from '@/lib/marketDataNeeded';
import AiDisclaimer from '@/components/AiDisclaimer';
import { useFormDraft } from '@/lib/useFormDraft';
import { accountRatio } from '@/lib/accountRatioVenue';
import { dateLocale } from '@/lib/dateLocale';
import { useBackCloses } from '@/lib/useBackCloses';
import { useMoreToRight } from '@/lib/useMoreToRight';
import { poolReopensOn } from '@/lib/aiErrorText';

// A 429 from /api/grok-chat can mean the caller's own daily cap OR the
// app-wide circuit breaker (AI_GLOBAL_DAILY_MAX) - the server already words
// each case correctly (lib/aiUsage.ts rateLimitMessage), so use its message
// rather than assuming the personal cap. This used to hardcode "No chat
// messages left today", which told a user their quota was gone while the
// usage meter beside it still showed quota remaining.
// The reset time only makes sense for a personal cap; a breaker trip clears
// when overall load drops, not at midnight, and its message says so itself.

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  ts: string;
  /** What the user's own bubble SHOWS when it differs from what is sent (a quick-question chip: the label is in the visitor's language, `content` is the English question the server matches on). */
  display?: string;
  followUps?: string[];  // suggested follow-up question chips
}

interface SavedConvo {
  id: string;
  coin: CoinId;
  title: string;   // first user message, truncated
  messages: Msg[];
  ts: number;      // Date.now()
}

/* Both options stay on screen (#383). The old control was a single pill showing
 * one word, which left the user to work out whether "Live" was the state or the
 * action - and it was styled lighter than the coin chips 8px below it, so it did
 * not read as interactive at all. */
const MODES = [
  { id: 'fast', live: false, labelKey: 'CHAT_MODE_FAST', titleKey: 'CHAT_MODE_FAST_TITLE' },
  { id: 'live', live: true,  labelKey: 'CHAT_MODE_LIVE', titleKey: 'CHAT_MODE_LIVE_TITLE' },
] as const;

/* ── localStorage helpers ──────────────────────────────────────── */
const MAX_CONVOS = 40;

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function loadHistory(userId: string | undefined): SavedConvo[] {
  if (typeof localStorage === 'undefined') return [];
  try { return JSON.parse(readAccountItem(CHAT_HISTORY_NAME, userId) ?? '[]'); } catch { return []; }
}
function persistHistory(userId: string | undefined, convos: SavedConvo[]) {
  writeAccountItem(CHAT_HISTORY_NAME, userId, JSON.stringify(convos.slice(0, MAX_CONVOS)));
}
function relTime(ts: number, t: (k: LabelKey, v?: Record<string, string | number>) => string, loc: string | undefined): string {
  const d = Date.now() - ts;
  const m = Math.floor(d / 60000);
  const h = Math.floor(d / 3600000);
  const dy = Math.floor(d / 86400000);
  if (m < 1)  return t('ALERTS_AGO_JUST_NOW');
  if (m < 60) return t('ALERTS_AGO_MINUTES', { n: m });
  if (h < 24) return t('ALERTS_AGO_HOURS', { n: h });
  if (dy < 7) return t('ALERTS_AGO_DAYS', { n: dy });
  return new Date(ts).toLocaleDateString(loc, { month: 'short', day: 'numeric' });
}

/* Follow-up chips come from the SAME answer now (#1631 E): the server asks for a FOLLOW-UPS block and splits it off
   (lib/chatPrompt.ts). This used to be a second /api/grok-chat call after every answer - a second chat credit and xAI charge. */

/* ── Markdown renderer ─ lib/renderChatMarkdown.ts (links are validated and parked before anything is escaped) ── */

/* ── Smart detectors ──────────────────────────────────────────── */

// Educational questions don't need the full market snapshot - saves ~350 tokens
const EDUCATIONAL_TRIGGERS = [
  'what is', 'what are', 'what does', 'explain', 'how does', 'how do',
  'define', 'meaning', 'tell me about', 'difference between', 'how to',
  'what\'s the difference', 'why do traders',
];
function isEducational(text: string): boolean {
  const t = text.toLowerCase();
  return EDUCATIONAL_TRIGGERS.some(k => t.includes(k));
}

/* ── Quick prompts ─────────────────────────────────────────────── */
const QUICK_KEYS = ['CHAT_QUICK_1', 'CHAT_QUICK_2', 'CHAT_QUICK_3', 'CHAT_QUICK_4', 'CHAT_QUICK_5', 'CHAT_QUICK_6', 'CHAT_QUICK_7', 'CHAT_QUICK_8'] as const;
const QUICK = [
  'Full analysis now',
  'Where are support and resistance?',
  'Key risks?',
  'What would change the picture?',
  'Describe this setup',
  'Any whale activity?',
  'What are liq levels?',
  'Trend direction?',
];

/* ── Chat context: DATA only (#1631 E) ─────────────────────────────
   The system prompt is written on the server (lib/chatPrompt.ts) from these values; the browser no longer sends instructions. Labels that
   our own code derives (squeeze, funding class, sector rotation, structure, session) travel as short strings; the server bounds every field. */
/** The Arena page's current facts when the chat is about the SAME coin the Arena shows; otherwise nothing (a read of another coin must never be passed off as this one's). */
function arenaFactsFor(coin: string): ChatArena | undefined {
  const st = currentArenaChatState();
  if (!st || st.coin !== coin) return undefined;
  return { tf: st.tf, ...(st.read ? { read: st.read } : {}), ...(st.strategyCall ? { strategyCall: st.strategyCall } : {}), ...(st.marker ? { marker: st.marker } : {}) };
}

function buildChatContext(
  store: ReturnType<typeof useMarket>['store'],
  coin: CoinId,
  latestHeadlines: string[],
  geoEvents: GeoEvent[],
  structureLine: string,
  selection: string | null,
  indicatorSettings: string | undefined,
  strategy: string | null,
  arena: ChatArena | undefined,
) {
  const c  = store.coins[coin];
  const sq = computeSqueezeScore(c);
  const fr = c?.fundingRate != null ? classifyFunding(c.fundingRate) : null;
  return {
    coin,
    price: c?.price, change: c?.change, high: c?.high, low: c?.low,
    rsi: [c?.rsi14, c?.rsi1h, c?.rsi4h, c?.rsiDaily].map(r => (typeof r === 'number' ? r : null)),
    cvdDivergence: c?.cvdDivergence ?? undefined,
    ma20: c?.ma20, volRatio: c?.volRatio, cvd: c?.cvd,
    funding: fr?.label,
    oi: c?.oi, longRatio: accountRatio(c)?.long, shortRatio: accountRatio(c)?.short, ratioVenue: accountRatio(c)?.venue,
    squeeze: sq.enough ? sq.score + '/100 - ' + sq.label : 'unavailable',
    basisPct: c?.perpPrice && c.price && c.perpPrice !== c.price ? (c.perpPrice - c.price) / c.price * 100 : undefined,   // item W: the same quote twice is no basis
    bidWalls: c?.orderBidWalls?.map(w => w.price),
    fng: store.fng ?? undefined, fngLabel: store.fngLabel, btcDom: store.btcDom || undefined,
    btcPcRatio: store.btcPcRatio || undefined, btcMaxPain: store.btcMaxPain || undefined, btcMaxPainExpiry: store.btcMaxPainExpiry ?? undefined,
    stablecoinSupply: store.stablecoinSupply || undefined,
    stablecoinChg30d: store.stablecoinChg30d ?? undefined,
    etfNetFlow: store.etfNetFlow ?? undefined, ethEtfNetFlow: store.ethEtfNetFlow ?? undefined,
    etfFlowDate: store.etfFlowDays?.[0]?.date, ethEtfFlowDate: store.ethEtfFlowDays?.[0]?.date,
    btcExchangeNetFlow: store.btcExchangeNetFlow ?? undefined,
    sectorRotation: computeSectorRotation(store, coin).line,
    structure: structureLine,
    session: plainSessionName(getSessionName(new Date())),
    headlines: latestHeadlines.slice(0, 8),
    geo: geoEvents.slice(0, 5).map(g => `[${g.tag}] ${g.headline} (${g.timeStr})`),
    selection: selection || undefined,
    indicatorSettings,
    /* The Arena strategy picked right now, by id; the server maps it to its name and drops anything unknown. */
    strategy: strategy || undefined,
    /* What the Arena shows for this coin right now (timeframe, latest read, the strategy's call, the latest marker); read at send time, never seeded once. */
    arena,
  };
}

/* ─────────────────────────────────────────────────────────────── */
/* AN OPEN REQUEST THAT ARRIVES BEFORE THE PANEL LISTENS IS HELD, NOT LOST (QA's Arena run, PM 2026-12-15: "Ask AI" clicked while the chat was still mounting left the box empty). This listener is
   installed when the module loads, which is before the component's own (it registers in an effect), so it sees every `grok-chat` event first: it keeps the latest one, the component's handler clears it
   when it takes the event itself, and a panel that starts listening later takes what is still waiting (if it is under ten seconds old). */
/* `origin` (item V): 'news' for a question about a news story (it may search when it names news); anything else the app writes never starts a live search by itself. */
type ChatOpenDetail = { coin?: string; prompt?: string; selection?: readonly string[]; prefillOnly?: boolean; origin?: 'news' };
let waitingOpen: { detail: ChatOpenDetail; at: number } | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('grok-chat', e => { waitingOpen = { detail: ((e as CustomEvent<ChatOpenDetail>).detail ?? {}) as ChatOpenDetail, at: Date.now() }; });
}

export default function GrokChat() {
  /* On the Arena, on a phone, the floating button is hidden (the page has its own Ask AI entries; PM audit 2026-11-17; globals.css .gchat-fab-arena). */
  const onArena = usePathname() === '/arena';
  const { store }                      = useMarket();
  const { latestHeadlines, geoEvents } = useNews();
  const { user, loading: authLoading } = useAuth();
  const { entitlementStatus, entitlementsLoading } = useAuth();
  const { settings, settingsLoadStatus } = useSettings();
  const { t, locale } = useLabels();
  const undo = useUndoDelete();
  /* Row 233: the quick prompts' right-edge fade shows only while more prompts are off to the right. */
  const [quickRowRef, quickMore] = useMoreToRight<HTMLDivElement>();

  const [open,           setOpen]           = useState(false);
  // V7 (navigation plan): Back closes this window only; the page behind it does not change (lib/useBackCloses.ts).
  const [expanded,       setExpanded]       = useState(false);
  /* The chat reads the market store, which is not running on data-free pages (components/AppShell.tsx): opening it asks the shell to start it. */
  useEffect(() => { if (open) window.dispatchEvent(new Event(MARKET_DATA_NEEDED_EVENT)); }, [open]);
  const [liveSearch,     setLiveSearch]     = useState(false);
  const [histView,       setHistView]       = useState(false);
  const [coin,           setCoin]           = useState<CoinId>('btc');
  /* #1631 E: the coin of the page the trader is on - Arena announces its own ('page-coin' event), elsewhere it is the shared store's
     selected coin (Dashboard). A chat that opens with no conversation yet follows it, so a question asked on the XRP page is about XRP
     (it used to start on BTC whatever the page showed, and a Pro user spent a credit on the wrong coin). A coin chosen explicitly - the
     Ask AI event, a loaded conversation, the dropdown - is kept until the panel closes, and an ongoing conversation keeps its coin. */
  const [pageCoin,       setPageCoin]       = useState<CoinId | null>(null);
  const coinPinnedRef = useRef(false);
  useEffect(() => {
    const take = (c: string | null) => setPageCoin(c && (COINS as readonly string[]).includes(c) ? (c as CoinId) : null);
    const onPageCoin = (e: Event) => take((e as CustomEvent<{ coin: string | null }>).detail?.coin ?? null);
    window.addEventListener(PAGE_COIN_EVENT, onPageCoin);
    // QA's review of #1665: on a hard load Arena can announce before this listener exists - read the last announcement too.
    take(currentPageCoin());
    return () => window.removeEventListener(PAGE_COIN_EVENT, onPageCoin);
  }, []);
  /* #985 gap 2: seeded from the account's saved settings on mount (#1347
     item 18), then kept aligned by a live 'strategy-selection-changed' event
     Arena fires on every change, and by the 'grok-chat' open event when it
     explicitly carries one (item 3) - not just captured once at open. Read
     fresh into the system context on every sendMsg call, so a mid-
     conversation change reaches the very next turn without resending
     anything into the visible transcript. */
  const [chatSelection,  setChatSelection]  = useState<readonly string[]>([]);
  /* #1347 item 18: this component has no direct settings access other than
     the mount-seed effect below - before this, a session that never visited
     Arena had chatSelection stuck at [] forever, regardless of what the
     account actually had saved. The seed only WRITES when nothing else has
     yet (checks the ref); the two live paths (the listener below and the
     open-event handler) always write unconditionally when they fire and
     mark the ref too, so "whoever writes first owns the value" - a live
     change arriving before the slower settings read resolves must not be
     overwritten once that read finally lands. */
  const chatSelectionSeededRef = useRef(false);
  useEffect(() => {
    if (settingsLoadStatus !== 'ready' || chatSelectionSeededRef.current) return;
    chatSelectionSeededRef.current = true;
    setChatSelection(settings.strategy_selection ?? []);
  }, [settingsLoadStatus, settings.strategy_selection]);
  // Structure read needs candles, which this component otherwise has no reason
  // to hold. Fetched once per coin selection rather than per message - the
  // answer only changes on a new hourly close, so re-fetching on every send
  // would be pure waste.
  const [structureLine,  setStructureLine]  = useState('-');
  const [msgs,           setMsgs]           = useState<Msg[]>([]);
  const [input,          setInput]          = useState('');
  const [loading,        setLoading]        = useState(false);
  const [error,          setError]          = useState('');
  const [rateLimited,    setRateLimited]    = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const { usage, setUsage }                 = useGrokUsage();

  const msgCountRef = useRef(0);
  useEffect(() => { msgCountRef.current = msgs.length; }, [msgs]);
  const effectivePageCoin = pageCoin ?? store.selectedCoin;
  useEffect(() => {
    if (!open) { coinPinnedRef.current = false; return; }
    if (coinPinnedRef.current || msgCountRef.current > 0 || !effectivePageCoin) return;
    setCoin(effectivePageCoin);
  }, [open, effectivePageCoin]);

  /* ── Quotas ────────────────────────────────────────────────────────────
   * Derived, never stored. `liveActive` is the mode that will ACTUALLY be
   * used: selecting Live cannot survive the search quota running out, and
   * deriving that (rather than resetting the state in an effect) keeps the
   * request path and the control from ever disagreeing. */
  const searchRemaining = usage ? usage.search_limit - usage.search_used : null;
  const chatRemaining   = usage ? usage.chat_limit   - usage.chat_used   : null;
  const searchExhausted = searchRemaining !== null && searchRemaining <= 0;
  const liveActive      = liveSearch && !searchExhausted;

  /* conversation history */
  const [convos,     setConvos]     = useState<SavedConvo[]>([]);
  const convosRef = useRef(convos);
  useEffect(() => { convosRef.current = convos; }, [convos]);
  const currentIdRef                = useRef<string>(genId());

  const [fabVisible,    setFabVisible]    = useState(true);
  /* On a phone the circle steps aside while it sits over a SMALL control (a show-password eye, a hint's close X): those cannot be reached around it. Checked after a scroll, a resize or a change on the page. */
  const [fabCovering,   setFabCovering]   = useState(false);

  /* The string the badge should PRICE, when it is not the one in the box (#382).
   *
   * Three call sites send text the user never typed - the `grok-chat` window
   * event (EMASignal, arena, the news feed), follow-up chips and suggested
   * chips. The badge priced `input`, which is empty on all three, so it showed
   * the CHAT pool while the request billed the SEARCH pool. A user clicking a
   * chip we wrote, reading "40 messages left", spent one of ten searches. */
  const [pendingText,  setPendingText]  = useState<string | null>(null);
  const modeRefs       = useRef<(HTMLButtonElement | null)[]>([]);
  const bottomRef      = useRef<HTMLDivElement>(null);
  const inputRef       = useRef<HTMLTextAreaElement>(null);
  const msgsRef        = useRef<HTMLDivElement>(null);
  const scrollTimer    = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Load this account's history; a conversation stays with the account it was started in ── */
  const historyOwnerRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = historyOwnerRef.current;
    historyOwnerRef.current = user?.id;
    if (previous && previous !== user?.id) { currentIdRef.current = genId(); setMsgs([]); setError(''); setInput(''); }
    setConvos(loadHistory(user?.id));
  }, [user?.id]);
  // 142az: an unsent question comes back after a reload. Declared after the account reset above, so the reset runs first.
  useFormDraft('chat-question', user?.id, input, !input, kept => setInput(typed => typed || kept));

  /* ── Latest market-structure break for the selected coin ──
     Only runs while the panel is open: this is the one piece of chat context
     that costs a network request, and fetching it for a closed panel would be
     a request per coin switch that nobody ever reads. Fails silently to '-',
     which the server's prompt renders as "no data" rather than inventing a read. */
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const bn = BINANCE_SYMS[coin] as string | undefined;
        const by = BYBIT_SYMS[coin] as string | undefined;
        let raw: (string | number)[][];
        if (bn) {
          const r = await fetch(`/api/market/klines?source=${binanceKlineSource(coin)}&symbol=${bn}&interval=1h&limit=300`);
          if (!r.ok) throw new Error('binance');
          raw = await r.json();
        } else if (by) {
          // #1080: retry shared with every other Bybit-klines caller (see
          // lib/bybitKlines.ts). Exhaustion throws into the existing catch
          // below, same as the old !r.ok check did - setStructureLine('-')
          // already handles it, matching this effect's own "fails silently
          // to '-'" design.
          const d = await fetchBybitKlinesRetry(by, '60', 300, { attemptTimeoutMs: 15_000 });
          if (d === null) throw new Error('bybit');
          raw = [...(d.result?.list ?? [])].reverse();
        } else return;
        if (cancelled) return;
        const candles = raw.map(k => ({
          timestamp: Number(k[0]), open: Number(k[1]), high: Number(k[2]),
          low: Number(k[3]), close: Number(k[4]), volume: Number(k[5]),
        }));
        /* closed 1h candles only (PM's review, 2026-12-25): a break on the forming candle can undo itself */
        setStructureLine(describeStructureSignal(latestStructureSignal(dropFormingBy(candles, c => c.timestamp, 3_600_000, Date.now() - CLOSE_SKEW_MS))));
      } catch {
        if (!cancelled) setStructureLine('-');
      }
    })();
    return () => { cancelled = true; };
  }, [coin, open]);

  /* ── Hide FAB while scrolling (mobile only) ── */
  /* `open` is read through a ref rather than a dependency (#326).
   *
   * This effect used to depend on [open], and its cleanup clears the pending
   * restore timer. So if `open` changed during the 400ms the FAB was hidden,
   * the restore was cancelled and `fabVisible` stayed false - leaving the
   * button at opacity 0 with pointer-events none until the user happened to
   * scroll again. It reads as the Ask AI button being gone.
   *
   * Not hypothetical: the `grok-chat` custom event below opens the panel
   * programmatically, so `open` can flip while the user is mid-scroll and has
   * not touched the FAB at all.
   *
   * With a ref the listener is installed once and the timer is only cleared on
   * unmount, when the state is being discarded anyway. */
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; }, [open]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const onScroll = () => {
      if (!mq.matches || openRef.current) return;
      setFabVisible(false);
      if (scrollTimer.current) clearTimeout(scrollTimer.current);
      scrollTimer.current = setTimeout(() => setFabVisible(true), 400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollTimer.current) clearTimeout(scrollTimer.current);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const SMALL = 72;
    /* THE CIRCLE STEPS ASIDE FROM ANY CONTROL IT HIDES (page 2 round 2, PM 2026-12-10): it used to look under five points and only count a control that was small (72 px or less on both sides), so a footer link
       the points missed, a list button wider than 72 px ("Delete alert") or a field's edge stayed covered. Now every visible control is tested against the circle's rectangle: it counts when it is small, or
       when the circle hides at least a quarter of it. Tab bars are left out (they sit under the circle by design). */
    const CONTROLS = 'a,button,input,select,textarea,[role="button"],[role="checkbox"],[role="switch"],[role="tab"],summary';
    /* TABLE DATA COUNTS TOO (owner, 2026-12-14: the button sat on the calendar's Impact column): a cell under the circle tucks it away like a field does. */
    const CONTENT = 'td,th,.ec-row > *,.ne-row > *,.ecw-impact-chip,.ncard-grid-headline,.ncard-impact-text,.ncard-meta,.sotd-text,.ax-body,.ax-small,.ph-line,.s-name,.s-text,.macro-item-price,.csb2-price,.csb2-chg,.frh-legend';
    const check = () => {
      raf = 0;
      if (openRef.current) { setFabCovering(false); return; }   // AT EVERY WIDTH: on a desktop the circle used to cover footer links and a list's "Delete alert" (PM 2026-12-10, QA page 2/3)
      const el = launcherRef.current;
      if (!el) return;
      /* THE CIRCLE'S OWN SIZE, NOT ITS DRAWN ONE: tucked away it is scaled down, and measuring that made it come back, cover again and flicker. */
      const drawn = el.getBoundingClientRect();
      const w = el.offsetWidth || drawn.width, h = el.offsetHeight || drawn.height;
      const cx = drawn.left + drawn.width / 2, cy = drawn.top + drawn.height / 2;
      const r = { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, width: drawn.width };
      if (!r.width) { setFabCovering(false); return; }
      /* WHILE A FIELD HAS FOCUS THE CIRCLE STEPS ASIDE (#2875 G1): someone typing in a form does not need a floating button over it, on a phone least of all. */
      const typing = document.activeElement;
      let covers = !!typing && typing.matches('input,select,textarea') && !el.contains(typing);
      for (const ctl of covers ? [] : document.querySelectorAll<HTMLElement>(`${CONTROLS},${CONTENT}`)) {
        if (el.contains(ctl) || ctl.contains(el)) continue;
        const cr = ctl.getBoundingClientRect();
        if (!cr.width || !cr.height) continue;
        const ow = Math.min(r.right, cr.right) - Math.max(r.left, cr.left);
        const oh = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top);
        if (ow <= 2 || oh <= 2) continue;                                   // not under the circle (or only grazed by it)
        if (ctl.closest('.tnav-tabs,.tnav-mhead,[hidden],[aria-hidden="true"]')) continue;
        const style = getComputedStyle(ctl);
        if (style.visibility === 'hidden' || style.display === 'none' || style.pointerEvents === 'none') continue;
        const small = cr.width <= SMALL && cr.height <= SMALL;
        /* A FIELD IS COVERED BY ANY REAL OVERLAP (QA page 2): the circle hid the right edge of a full-width select and a number box, which is far under a quarter of a wide field, so it stayed put. 8 px each way is
           a thumb's width of the field; a grazing edge still does not count (the 2 px test above). */
        if (small || (ow >= 8 && oh >= 8)) { covers = true; break; }   // ANY REAL OVERLAP (owner, page 9: a wide button or a headline under it stayed covered); a grazing edge still does not count
      }
      setFabCovering(prev => (prev === covers ? prev : covers));
    };
    /* At most one check per 120 ms: the test reads every control's box, and the page changes all the time. */
    let wait = 0;
    const schedule = () => { if (wait) return; wait = window.setTimeout(() => { wait = 0; if (!raf) raf = requestAnimationFrame(check); }, 120); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    schedule();
    return () => { window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); document.removeEventListener('focusin', schedule); document.removeEventListener('focusout', schedule); mo.disconnect(); if (raf) cancelAnimationFrame(raf); if (wait) clearTimeout(wait); };
  }, []);

  /* Closing the panel always restores the FAB. Belt and braces alongside the
   * ref above: whatever else happened, the button must be reachable once the
   * thing it opens is shut. */
  useEffect(() => { if (!open) setFabVisible(true); }, [open]);


  /* ── Auto-save current conversation whenever messages change ── */
  useEffect(() => {
    if (msgs.length === 0) return;
    const convo: SavedConvo = {
      id:       currentIdRef.current,
      coin,
      title:    msgs.find(m => m.role === 'user')?.content.slice(0, 50) ?? 'Chat',
      messages: msgs,
      ts:       Date.now(),
    };
    // Saved for the account the history was loaded for.
    const owner = historyOwnerRef.current;
    const updated = [convo, ...loadHistory(owner).filter(c => c.id !== currentIdRef.current)];
    persistHistory(owner, updated);
    setConvos(updated);
  }, [msgs, coin]);

  /* ── Scroll to bottom on new message ── */
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs, loading]);

  /* ── Focus input when panel opens ── */
  useEffect(() => {
    if (open && !histView) setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      // A question brought back from before shows at its full height, as it did while typed.
      if (el.value) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 120) + 'px'; }
      el.focus();
    }, 200);
  }, [open, histView]);

  /* ── Send message ── */
  /* 142ar: a question that was not answered is not the customer's to retype. It goes back into the box and out of the thread, and Try again sends it as it was. */
  /* Which conversation the answer on its way belongs to: the thinking line shows only there. */
  const [askingId, setAskingId] = useState<string | null>(null);
  const [failedAsk, setFailedAsk] = useState<{ text: string; coin?: CoinId; display?: string; origin?: QuestionOrigin } | null>(null);
  /* THE QUESTION WE FILLED IN (item V): sent as it is, it is ours and keeps its origin; once the reader changes it, it is theirs ('typed'). */
  const prefillRef = useRef<{ text: string; origin: QuestionOrigin } | null>(null);
  const [pendingOrigin, setPendingOrigin] = useState<QuestionOrigin>('typed');

  const sendMsg = useCallback(async (text: string, coinOverride?: CoinId, display?: string, origin: QuestionOrigin = 'typed') => {
    /* ── Auth gate: show login modal if not signed in ── */
    // #1342: wait for auth to resolve before deciding. Branching on `!user`
    // alone bounced a signed-in user to the login modal if a send (or the
    // auto-open `grok-chat` event) landed in the token-resolve window - the same
    // "not yet known treated as a definite no" defect as runStrategy (#1335).
    if (authLoading) return;
    if (!user) {
      setOpen(true);
      setShowLoginModal(true);
      return;
    }

    // Price what is actually being sent, before anything can clear the box.
    setPendingText(text);
    setPendingOrigin(origin);

    const activeCoin = coinOverride ?? coin;
    const ts = new Date().toLocaleTimeString(dateLocale(locale), { hour: '2-digit', minute: '2-digit' });

    const userMsg: Msg = { role: 'user', content: text, ts, ...(display ? { display } : {}) };
    const history = [...msgs, userMsg];
    setMsgs(history);
    setInput('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    setLoading(true);
    setError('');
    setRateLimited(false);
    setFailedAsk(null);
    /* THE ANSWER BELONGS TO THE CONVERSATION THAT ASKED (code review, PM 2 Jan 2027): New chat, opening another conversation or deleting this one
       while the answer is on its way must never put it, the handed-back question or the error into another conversation (lib/chatAnswerTarget.ts). */
    const askId = currentIdRef.current;
    const onScreen = () => currentIdRef.current === askId;
    setAskingId(askId);
    const putBack = (canRetry: boolean) => {
      /* Another conversation is on screen: the question stays in the asking conversation's saved copy, nothing is handed back into this one. */
      if (!onScreen()) return;
      setMsgs(prev => prev.filter(m => m !== userMsg));
      // A prompt the app wrote for them (display) is not typed text: only Try again brings it back.
      if (!display) setInput(typed => typed || text);
      if (canRetry) setFailedAsk({ text, coin: coinOverride, display, origin });
    };

    /* Get auth token for server-side proxy */
    const token = await getAuthToken();
    const reqHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) reqHeaders['Authorization'] = `Bearer ${token}`;

    try {
      // Auto-detect live search first - needed before context decision
      /* A SEARCH WE CHOSE NEVER COSTS THE ANSWER (PM, item V): with the day's live searches used up, a question with a trigger word goes as a normal chat
         message; Live chosen by the reader's own hand is unchanged. */
      const autoSearch = !liveActive && !searchExhausted && needsLiveSearch(text, origin);
      let useSearch    = liveActive || autoSearch;

      /* #1631 E: the browser sends DATA (the context below) and the conversation; /api/grok-chat writes the system prompt
         (lib/chatPrompt.ts). An educational question with no search gets the short prompt (minimal), as before. #985 gap 2: the
         selection is read fresh on every turn. */
      const context = buildChatContext(store, activeCoin, latestHeadlines, geoEvents, structureLine, describeSelection(selectionForPlan(chatSelection, !authLoading && !entitlementsLoading && entitlementStatus === 'not_entitled')), describeIndicatorSettings(settings.strategy_params), settings.arena_strategy ?? null, arenaFactsFor(activeCoin));
      // Cap at last 8 messages (4 pairs) - prevents token cost growing unbounded
      const apiMsgs = history.slice(-8).map(m => ({ role: m.role, content: m.content }));

      // Live search → mode:'search' (web + X, the search pool); otherwise mode:'chat' (no tools, the chat pool). Same answer shape.
      const ask = (search: boolean) => fetch('/api/grok-chat', {
        method:  'POST',
        headers: reqHeaders,
        // Never waits for ever (OWNER-RULES 21): live search is allowed just over the server's own 180 s abort, a plain answer less.
        signal:  deadlineSignal(search ? 200_000 : 90_000),
        body:    JSON.stringify({
          mode:       search ? 'search' : 'chat',
          context,
          minimal:    isEducational(text) && !search,
          locale,
          messages:   apiMsgs,
          max_tokens: 600,
        }),
      });
      let res = await ask(useSearch);
      let j = await res.json().catch(() => ({}));
      /* The server says the day's live searches are used up (counts not loaded yet, another tab) for a search WE chose: the same question goes once more as a
         normal chat message. Only the daily search cap ('user'): a monthly cap or any other refusal is answered as it is, with no second try. */
      if (!res.ok && j?.code === 'RATE_LIMIT' && autoSearch && res.headers.get('x-ai-reason') === 'user') {
        if (j.usage && usage) setUsage({ ...usage, ...j.usage });
        useSearch = false;
        res = await ask(false);
        j = await res.json().catch(() => ({}));
      }
      if (!res.ok) {
        if (j?.code === 'AUTH_REQUIRED') { putBack(true); setShowLoginModal(true); setLoading(false); return; }
        if (j?.code === 'RATE_LIMIT') {
          const u = j.usage;
          if (u && usage) setUsage({ ...usage, ...u });
          setRateLimited(true);
          putBack(false);
          // F4: which limit was hit (the x-ai-reason header): a monthly cap is never worded as today's.
          if (onScreen()) setError(res.headers.get('x-ai-reason') === 'pro_monthly' ? t('AI_CAP_PRO_MONTHLY') : res.headers.get('x-ai-reason') === 'free_monthly' ? t('AI_CAP_FREE_MONTHLY', { date: poolReopensOn(locale) }) : t('CHAT_RATE_LIMIT_RESETS', { what: useSearch ? t('CHAT_NO_LIVE_SEARCHES_TODAY') : t('CHAT_NO_MESSAGES_TODAY'), time: nextResetLocalTime(locale) }));
          setLoading(false);
          return;
        }
        if (j?.usage && usage) setUsage({ ...usage, ...j.usage });   // a refused-and-handed-back answer carries the corrected counts
        if (res.status === 503) throw new LocalizedError(j?.refunded === true || j?.charged === false ? t('AI_ERR_UNAVAILABLE') : t('AI_ERR_UNAVAILABLE_PLAIN'));   // F3: "nothing was charged" only when the server says the use came back   // the service is off: say so in the customer's words, never "AI is not configured"
        /* Row 214: the AI failed, was unreachable or too slow, and the server says the use came back: the same "nothing was charged" line as a 503.
           False or missing (a refund that failed) keeps the plain fallback below, never a promise. */
        if (j?.code === 'UPSTREAM_FAILED' && j?.refunded === true) throw new LocalizedError(t('AI_ERR_UNAVAILABLE'));
        /* The server's own sentence, or the translated fallback: never a bare status code like "502 - ..." (owner sweep 2026-11-18). */
        throw new LocalizedError(apiErrorText(t, res.status, j?.code, j?.error, 'CHAT_NOT_ANSWERED', j?.refunded === true));
      }
      if (j._usage && usage) setUsage({ ...usage, ...j._usage });
      /* The server answers an empty or cut-off reply with an error (and hands the use back), so a 200 without text is not shown as an answer. */
      /* Row 215: a 200 without text is a reply the server counted (an empty one is answered as an error with the use given back), so the plain line, no promise. */
      if (typeof j.text !== 'string' || !j.text) throw new LocalizedError(t('CHAT_NOT_ANSWERED'));
      const reply: string = j.text;
      /* A cut-off answer is shown with a line saying so (it counts as a use: the trader got content). */
      const shown: string = j.cutShort === true ? `${reply}\n\n${t('CHAT_ANSWER_CUT_SHORT')}` : reply;
      const replyTs = new Date().toLocaleTimeString(dateLocale(locale), { hour: '2-digit', minute: '2-digit' });
      /* Follow-up chips come with the answer (no second call, #1631 E), and as before only on a substantial answer, not a one-liner. */
      const followUps: string[] = reply.length > 150 && Array.isArray(j.followUps)
        ? j.followUps.filter((q: unknown): q is string => typeof q === 'string').slice(0, 3)
        : [];
      const answer: Msg = { role: 'assistant', content: shown, ts: replyTs, ...(followUps.length ? { followUps } : {}) };
      const target = chatAnswerTarget(askId, currentIdRef.current, convosRef.current.map(c => c.id));
      if (target === 'screen') setMsgs(prev => [...prev, answer]);
      else if (target === 'saved') {
        const owner = historyOwnerRef.current;
        const saved = loadHistory(owner);
        if (saved.some(c => c.id === askId)) {
          const add = (c: SavedConvo) => (c.id === askId ? { ...c, messages: [...c.messages, answer], ts: Date.now() } : c);
          persistHistory(owner, saved.map(add));
          setConvos(prev => prev.map(add));
        }
      }
    } catch (e) {
      putBack(true);
      /* Only the product failing is reported: a timeout, an unreadable answer, or the service being off. A plain limit or a plan lock is the customer's own situation. */
      if (e instanceof DOMException && e.name === 'TimeoutError') reportShownError('ai-chat', 'CHAT_TIMEOUT', { source: 'timeout' });
      else if (!(e instanceof LocalizedError)) reportShownError('ai-chat', 'CHAT_UNKNOWN_ERROR', { source: 'network' });
      else if (e.message === t('AI_ERR_UNAVAILABLE')) reportShownError('ai-chat', 'AI_ERR_UNAVAILABLE', { source: 'server' });
      if (onScreen()) setError(e instanceof DOMException && e.name === 'TimeoutError' ? t('CHAT_TIMEOUT') : e instanceof LocalizedError ? e.message : t('CHAT_UNKNOWN_ERROR'));
    } finally {
      setLoading(false);
      setAskingId(null);
      setPendingText(null);
    }
  }, [msgs, coin, liveActive, searchExhausted, store, latestHeadlines, geoEvents, user, authLoading, usage, setUsage, chatSelection, entitlementStatus, entitlementsLoading, settings.strategy_params, settings.arena_strategy]);

  /* ── Open-with-prompt event from Arena ── */
  /* THE LISTENER IS ADDED ONCE (owner 2026-12-21, Arena lag): `sendMsg` is rebuilt whenever the market store changes (it lists `store` among its dependencies), and this effect used to depend on it, so the
     window listener was removed and added again on EVERY store update: about 25 to 55 times a second on /arena (counted on production). The handler now calls the latest `sendMsg` through a ref. */
  const sendMsgRef = useRef(sendMsg);
  useEffect(() => { sendMsgRef.current = sendMsg; });
  useEffect(() => {
    const handler = (e: Event) => {
      waitingOpen = null;   // taken: nothing is left waiting
      const ev = e as CustomEvent<ChatOpenDetail>;
      /* QA's review of #1665: the opener's coin is checked like the page coin. The server now refuses a coin it does not track (400), so a
         future opener sending 'bitcoin' or 'BTCUSDT' would have shown that error in the chat; such a coin is ignored and the chat keeps its
         own (the page's, or the one already open). */
      const evCoin = typeof ev.detail.coin === 'string' && (COINS as readonly string[]).includes(ev.detail.coin) ? (ev.detail.coin as CoinId) : undefined;
      if (evCoin) { coinPinnedRef.current = true; setCoin(evCoin); }
      // #1347 item 3: `?? []` used to run unconditionally, so an opener that
      // never carries a selection (EMASignal.tsx, app/news/page.tsx - both
      // dispatch with no `selection` field at all) wiped out whatever
      // chatSelection the live listener below had already correctly set
      // from Arena. "This opener doesn't know about the selection" and
      // "the trader has selected nothing" are different facts; only write
      // when the event explicitly carries one, and mark the seed ref so a
      // still-pending mount-seed (item 18) doesn't later overwrite this
      // fresher value with an account's on-disk one.
      if (ev.detail.selection !== undefined) {
        chatSelectionSeededRef.current = true;
        setChatSelection(ev.detail.selection);
      }
      setOpen(true);
      setHistView(false);
      const prompt = ev.detail.prompt;
      if (!prompt) return;
      if (ev.detail.prefillOnly) {
        /* Owner, 2026-10-21 05:18 UTC (#1631): an Ask button opens the chat with the question filled in and sends NOTHING - no daily AI use
           is spent until the trader presses Send. A click used to send it at once and spend a use. Named for Arena's button; PM applied the
           same rule to the News page and EMA Signal. Every opener in the app sets it now; an opener without it still sends. Same sizing as typing. */
        setInput(prompt);
        prefillRef.current = { text: prompt.trim(), origin: ev.detail.origin === 'news' ? 'news' : 'own' };
        setTimeout(() => {
          const el = inputRef.current;
          if (!el) return;
          el.style.height = 'auto';
          el.style.height = Math.min(el.scrollHeight, 120) + 'px';
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }, 200);
        return;
      }
      setTimeout(() => sendMsgRef.current(prompt, evCoin, undefined, ev.detail.origin === 'news' ? 'news' : 'own'), 200);
    };
    window.addEventListener('grok-chat', handler);
    /* An open request that came in before this listener existed (see waitingOpen above) is taken now. */
    const held = waitingOpen;
    if (held && Date.now() - held.at < 10_000) handler(new CustomEvent('grok-chat', { detail: held.detail }));
    waitingOpen = null;
    return () => window.removeEventListener('grok-chat', handler);
  }, []);

  /* #985 gap 2: kept aligned, not just seeded. Arena fires this on every
     strategySelection change, mount-time included, so a conversation open
     when the trader changes indicators reasons from the new set on its very
     next turn - not the set the panel had when the chat was opened. Listens
     unconditionally (this component is always mounted, per AppShell) rather
     than only while the panel is open, since the selection can change before
     the panel is ever opened for this session too. Marks the seed ref
     (#1347 item 18) for the same reason the open-event handler above does -
     a live change always wins over a slower settings read that hasn't
     resolved yet. */
  useEffect(() => {
    const handler = (e: Event) => {
      const ev = e as CustomEvent<{ selection: readonly string[] }>;
      chatSelectionSeededRef.current = true;
      setChatSelection(ev.detail.selection);
    };
    window.addEventListener('strategy-selection-changed', handler);
    return () => window.removeEventListener('strategy-selection-changed', handler);
  }, []);

  /* ── History actions ── */
  function newChat() {
    currentIdRef.current = genId();
    setFailedAsk(null);
    setMsgs([]);
    setError('');
    setHistView(false);
  }

  function loadConvo(c: SavedConvo) {
    currentIdRef.current = c.id;
    setFailedAsk(null);
    coinPinnedRef.current = true;
    setCoin(c.coin);
    setMsgs(c.messages);
    setError('');
    setHistView(false);
  }

  function deleteConvo(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    const index = convos.findIndex(c => c.id === id);
    const item = convos[index];
    if (!item) return;
    setConvos(prev => prev.filter(c => c.id !== id));
    // Gone from the screen now; what is on screen then is saved when the Undo time runs out. Undo puts back only this conversation.
    undo.start(() => persistHistory(user?.id, convosRef.current), () => setConvos(prev => putBack(prev, item, index, c => c.id)), 'conversation');
  }

  /* ── Misc ── */
  const handleSend   = () => {
    if (!input.trim() || loading) return;
    const filled = prefillRef.current;
    prefillRef.current = null;
    sendMsg(input.trim(), undefined, undefined, filled && filled.text === input.trim() ? filled.origin : 'typed');
  };
  const clearChat    = () => { const before = msgs; setMsgs([]); setError(''); setFailedAsk(null); undo.start(() => {}, () => setMsgs(before), 'chat'); };
  const closeAll     = () => { setOpen(false); setExpanded(false); setHistView(false); setShowLoginModal(false); };
  const toggleExpand = () => setExpanded(v => !v);
  // Refs, not selector strings: __tests__/testIdParity counts the literal data-testid text in the source.
  const panelRef    = useRef<HTMLDivElement>(null);
  useBackCloses(open, () => setOpen(false), 'ask-ai', { container: panelRef });   // V7, P3: links inside the chat only; the top bar is not the chat
  const launcherRef = useRef<HTMLButtonElement>(null);
  /* WHERE FOCUS GOES BACK TO (QA accessibility audit 2026-12-22, #1185): on Arena the round launcher is hidden (display:none) and the panel is opened from the page's own Ask AI button (the rail at 1280, the tab at 390), so focusing the launcher did nothing and focus fell to <body>. The last thing focused OUTSIDE the panel is remembered, and Escape returns to it while it is still on screen; the launcher is the fallback. */
  const lastOutsideRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onIn = (e: FocusEvent) => {
      const el = e.target;
      // G4: the coin list is portalled to <body>; its search box is part of the chat, never the control that opened it.
      if (el instanceof HTMLElement && el.closest('.cms-panel')) return;
      if (el instanceof HTMLElement && !panelRef.current?.contains(el)) lastOutsideRef.current = el;
    };
    document.addEventListener('focusin', onIn);
    return () => document.removeEventListener('focusin', onIn);
  }, []);
  const returnFocus = () => {
    const o = lastOutsideRef.current;
    ((o && o.isConnected && o.getClientRects().length > 0 ? o : launcherRef.current))?.focus();
  };
  /* #1309 item 3 (R-32): the chat panel had no Escape. Closes the login overlay first if it is up, then the
     panel, and puts focus back on the launcher. Only when the key came from inside the panel or the panel is
     the expanded full-screen one - a page-level Escape must not close a side panel the user is not in. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      /* From the panel, or from the control that opened it (focus stays on that button when the panel opens beside it): both are "the user is in it". */
      const fromPanel = !!(e.target instanceof Node && (panelRef.current?.contains(e.target) || e.target === lastOutsideRef.current));
      if (!fromPanel && !expanded) return;
      if (showLoginModal) { setShowLoginModal(false); return; }
      setOpen(false); setExpanded(false); setHistView(false);
      returnFocus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, expanded, showLoginModal]);

  /* ── Mode + the quota it spends ────────────────────────────────────────
   * The counter follows the SELECTED mode, because that is the quota the next
   * message actually bills (#382). It used to read `search` in both modes and
   * only dim to 0.5 opacity in Fast - so a user with searches exhausted but 40
   * chat messages left was told "None left". The meter and the limiter
   * (grok-chat/route.ts:117) now read the same field. */
  /* EFFECTIVE mode, not the selected one. Fast silently escalates to search
   * when the text trips SEARCH_TRIGGERS, so following the toggle alone would
   * still misreport the cost of exactly the messages that prompted #382 -
   * "why is BTC down today" spends a search from Fast. `needsLiveSearch` is a
   * pure local substring match, so this is free and needs no network. */
  /* `pendingText` wins while a send is in flight - it is the string the route
     will bill. Falls back to the box, which is correct for typed messages. */
  const pricedText      = pendingText ?? input;
  const inputOrigin: QuestionOrigin = prefillRef.current && prefillRef.current.text === input.trim() ? prefillRef.current.origin : 'typed';
  const willSearch      = liveActive || (!searchExhausted && needsLiveSearch(pricedText, pendingText != null ? pendingOrigin : inputOrigin));
  const activeRemaining = willSearch ? searchRemaining : chatRemaining;
  /* The quota line in the visitor's language. No plural noun: Russian and Arabic need the count first ("Осталось сообщений: 3"), so each language has one form for any n, and 0 and 1 have their own lines (the same cases `quotaLabel` makes). */
  const quotaText = (n: number, search: boolean): string => {
    if (n <= 0) return t(search ? 'CHAT_QUOTA_SEARCH_NONE' : 'CHAT_QUOTA_MSG_NONE');
    if (n === 1) return t(search ? 'CHAT_QUOTA_SEARCH_ONE' : 'CHAT_QUOTA_MSG_ONE');
    return t(search ? 'CHAT_QUOTA_SEARCH_MANY' : 'CHAT_QUOTA_MSG_MANY', { n });
  };
  const counterText     = activeRemaining === null
    ? null
    : activeRemaining <= 0
      ? t('CHAT_QUOTA_WITH_RESET', { quota: quotaText(activeRemaining, willSearch), time: nextResetLocalTime(locale) })
      : quotaText(activeRemaining, willSearch);

  const selectMode = (live: boolean) => {
    if (live && searchExhausted) return;
    setLiveSearch(live);
    modeRefs.current[live ? 1 : 0]?.focus();
  };

  /* Two options, so any arrow key moves to the other one - the radiogroup
   * pattern's expected keyboard behaviour. */
  const onModeKeys = (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    selectMode(!liveActive);
  };

  /* ── Coin badge color ── */
  const COIN_COLORS: Record<string, string> = {
    btc: '#f7931a', eth: '#627eea', sol: '#9945ff',
    xrp: '#00aae4', bnb: '#f3ba2f', hype: '#5aa3ff',
    near: '#00c08b', sui: '#6fbcf0',
  };

  return (
    <>
      {undo.node}
      {/* ── Backdrop (expanded only) ── */}
      {open && expanded && <div className="gchat-backdrop" onClick={closeAll} aria-hidden />}

      {/* ── Floating action button ──
          Hidden via CSS (.gchat-fab-open) while the panel is open, so the
          panel's own header ✕ is the single close control instead of two
          redundant ones on screen at once (item #18). onClick still toggles
          for the mini-panel case, but the button is unclickable (and
          invisible) while open, so that path is effectively unreachable. */}
      <button
        ref={launcherRef}
        data-testid="grok-launcher"
        className={`gchat-fab${onArena ? ' gchat-fab-arena' : ''}${open ? ' gchat-fab-open' : ''}${!fabVisible ? ' gchat-fab-scrolling' : ''}${fabCovering ? ' gchat-fab-covering' : ''}`}
        onClick={() => { setOpen(v => !v); if (open) { setExpanded(false); setShowLoginModal(false); } }}
        title={t('GROK_FAB_LABEL')}
        aria-label={t('GROK_FAB_LABEL')}
        aria-expanded={open}
        aria-controls="gchat-panel"
      >
        {/* ONE ICON, NO WORDS (owner, 2026-12-14: the label spilled out of the circle). A chat bubble with a chart line, ours; the name is the aria-label. */}
        <GrokFabIcon />
      </button>

      {/* ── Chat panel ── */}
      {/* inert while closed. The panel is hidden with opacity:0 and
          pointer-events:none, neither of which removes anything from the tab
          order - so 65 focusable controls inside it sat ahead of the page's own
          navigation. The first nine Tab presses on /dashboard landed on quick-
          reply buttons in an invisible chat panel. inert removes the subtree
          from both the tab order and the accessibility tree in one attribute,
          which is exactly the semantics opacity:0 was being asked to imply. */}
      <div
        ref={panelRef}
        className={`gchat-panel${open ? ' gchat-open' : ''}${expanded ? ' gchat-expanded' : ''}`}
        id="gchat-panel"
        data-testid="grok-panel"
        role="region"
        aria-label={t('GROK_FAB_LABEL')}
        inert={!open}
        aria-hidden={!open}
      >

        {/* ── Login modal overlay (shown when unauthenticated user tries to use Grok) ── */}
        {showLoginModal && (
          <div className="gchat-login-overlay">
            <button
              className="gchat-login-close"
              onClick={() => setShowLoginModal(false)}
              aria-label={t('CHAT_CLOSE')}
            >✕</button>
            <div style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--txt)' }}>
              {t('CHAT_SIGNIN_USE')}
            </div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)', lineHeight: 1.65, maxWidth: 240 }}>
              {t('CHAT_LOGIN_BODY')}
            </div>
            <SignInReturnLink
              wall
              className="auth-gate-btn"
              onClick={() => setShowLoginModal(false)}
            >
              {t('CHAT_SIGN_IN')}
            </SignInReturnLink>
          </div>
        )}

        {/* Header */}
        <div className="gchat-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {histView ? (
              <button className="gchat-icon-btn" onClick={() => setHistView(false)} title={t('CHAT_BACK')} aria-label={t('CHAT_BACK')} style={{ fontSize: '1rem', padding: '2px 4px' }}>←</button>
            ) : null}
            <span style={{ fontSize: 'var(--fs-card-title)', fontWeight: 700, color: 'var(--txt)' }}>
              {histView ? t('CHAT_TITLE_CONVOS') : 'LiquidityAI'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {!histView && (
              <>
                {msgs.length > 0 && (
                  <button className="gchat-icon-btn" onClick={clearChat} title={t('CHAT_CLEAR')} aria-label={t('CHAT_CLEAR')}>
                    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                      <path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                )}
              </>
            )}
            {histView && (
              <button
                className="gchat-new-chat-btn"
                onClick={newChat}
                title={t('CHAT_NEW')}
              >
                {t('CHAT_NEW_SHORT')}
              </button>
            )}
            <button
              className={`gchat-icon-btn${histView ? ' gchat-hist-active' : ''}`}
              onClick={() => setHistView(v => !v)}
              title={histView ? t('CHAT_BACK') : t('CHAT_HISTORY')}
              aria-label={histView ? t('CHAT_BACK') : t('CHAT_HISTORY')}
            >
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
              </svg>
            </button>
            <button
              className="gchat-icon-btn"
              onClick={toggleExpand}
              title={expanded ? t('CHAT_COLLAPSE') : t('CHAT_EXPAND')}
              aria-label={expanded ? t('CHAT_COLLAPSE') : t('CHAT_EXPAND')}
            >
              {expanded ? '⊡' : '⊞'}
            </button>
            <button className="gchat-icon-btn" onClick={closeAll} title={t('CHAT_CLOSE')} aria-label={t('CHAT_CLOSE')}>✕</button>
          </div>
        </div>

        {/* ════ HISTORY VIEW ════ */}
        {undo.inlineFor('conversation')}
        {undo.inlineFor('chat')}
        {histView ? (
          <div className="gchat-hist-view">
            {convos.length === 0 ? (
              <div className="gchat-hist-empty">
                <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>{t('CHAT_NO_SAVED')}</div>
                <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 4 }}>{t('CHAT_AUTOSAVE')}</div>
                <button className="gchat-new-chat-btn" style={{ marginTop: 16, padding: '8px 20px' }} onClick={newChat}>
                  {t('CHAT_START_NEW')}
                </button>
              </div>
            ) : (
              <div className="gchat-hist-list">
                {convos.map(c => (
                  /* #939: loading a past conversation was click-only, so the
                     whole history was unreachable from the keyboard. role and
                     tabIndex rather than a <button> because the row carries a
                     delete <button> of its own.

                     aria-label is not decoration here, it is required BECAUSE
                     of that delete button (QA on #942). Without an explicit
                     name, accname computes the row's name from its subtree,
                     which includes the delete button's own
                     aria-label="Delete conversation" - so the row announced as
                     "BTC, <title>, 5 messages · 2h ago, Delete conversation",
                     ending on the label of a DIFFERENT action. Naming the row
                     explicitly stops the subtree walk. */
                  <div
                    key={c.id}
                    className={`gchat-hist-item${c.id === currentIdRef.current ? ' gchat-hist-item-active' : ''}`}
                    aria-label={`${c.coin.toUpperCase()} - ${c.title}`}
                    {...activatable(() => loadConvo(c))}
                  >
                    <span
                      className="gchat-hist-coin"
                      style={{ background: withAlpha(COIN_COLORS[c.coin], '22'), color: COIN_COLORS[c.coin], borderColor: withAlpha(COIN_COLORS[c.coin], '44') }}
                    >
                      {c.coin.toUpperCase()}
                    </span>
                    <div className="gchat-hist-body">
                      <div className="gchat-hist-title">{c.title}</div>
                      <div className="gchat-hist-meta">
                        {t('CHAT_HISTORY_MESSAGES', { n: c.messages.length })}, {relTime(c.ts, t, dateLocale(locale))}
                      </div>
                    </div>
                    <button
                      className="gchat-hist-del"
                      onClick={(e) => deleteConvo(c.id, e)}
                      title={t('CHAT_DELETE')}
                      aria-label={t('CHAT_DELETE')}
                    >
                      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                        <path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* ════ CHAT VIEW ════ */
          <>
            {/* #995: was three stacked strings (mode pill row, quota counter,
                an escalation note up to "No searches left · resets 4:00 PM"
                long) crammed into a flex item sharing .gchat-header's row
                with the title and icon buttons. At panel width that has room
                for "48 messages" but not "48 messages left", so the note
                wrapped - and align-items: center on a row whose middle child
                had just grown taller lifted the pill above the header's own
                title. Same squeeze #746 already solved once in this exact
                panel for the coin row: give it the full panel width as its
                own strip instead of a shared one. */}
            <div className="gchat-meta-strip">
              <div className="gchat-meta-row">
                <div className="gchat-mode" role="radiogroup" aria-label={t('CHAT_RESPONSE_MODE')} onKeyDown={onModeKeys}>
                  {MODES.map((m, i) => {
                    const selected = m.live === liveActive;
                    const disabled = m.live && searchExhausted;
                    return (
                      <button
                        key={m.id}
                        ref={el => { modeRefs.current[i] = el; }}
                        role="radio"
                        aria-checked={selected}
                        aria-disabled={disabled || undefined}
                        tabIndex={selected ? 0 : -1}
                        data-testid={`grok-mode-${m.id}`}
                        className={`gchat-mode-opt${m.live ? ' live' : ''}${selected ? ' on' : ''}${disabled ? ' off' : ''}`}
                        onClick={() => selectMode(m.live)}
                        title={disabled ? t('CHAT_NO_SEARCHES_TITLE', { time: nextResetLocalTime(locale) }) : t(m.titleKey)}
                      >
                        {t(m.labelKey)}
                      </button>
                    );
                  })}
                </div>
                {counterText && (
                  <span
                    data-testid="grok-mode-count"
                    className={`gchat-mode-count${activeRemaining !== null && activeRemaining <= 0 ? ' zero' : ''}`}
                  >
                    {activeRemaining === 1 && <Warn size={10} />}
                    {counterText}
                  </span>
                )}
              </div>
              {/* The escalation the user never consented to. Fast spends a
                  SEARCH when the text trips a trigger word, so say it while
                  the message is still editable rather than after the 429. */}
              {!liveActive && willSearch && (
                <span className="gchat-mode-note" data-testid="grok-auto-search">
                  {t('CHAT_WILL_SEARCH')}
                </span>
              )}
              {/* Why the Live half is dead. A control that is present and
                  explains itself beats one that silently refuses. */}
              {searchExhausted && !liveActive && !willSearch && (
                <span className="gchat-mode-note">{t('CHAT_NO_SEARCHES_RESETS', { time: nextResetLocalTime(locale) })}</span>
              )}
            </div>
            {/* DROPDOWN ONLY (#746). Owner: "this coin selection it should be
                a searchable dropdown not a horizontal list of coin selection."

                An earlier version of this kept six quick buttons beside the
                dropdown, on a relay that turned out to describe the ARENA
                page's category tabs rather than this control - so the owner
                had approved keeping buttons that were never at risk. The
                governing sentence is the one above, and it rules the row out.

                It was also the wrong shape on its own evidence: six buttons
                plus a ~100px trigger did not fit, .gchat-coins had
                `overflow-x: auto; scrollbar-width: none`, and the owner's
                screenshot showed BNB clipped and HYPE off-screen behind a
                scroll with no scrollbar. That is #745's defect - content
                reachable only by a scroll nobody knows exists - in the panel
                filed to remove it. Deleting the row dissolves it rather than
                patching it, and hands the trigger the full width. */}
            <div className="gchat-coinbar">
              <CoinMultiSelect
                single
                value={[coin]}
                onChange={next => {
                  const c = next[0] as CoinId | undefined;
                  if (c && c !== coin) { newChat(); coinPinnedRef.current = true; setCoin(c); }
                }}
              />
            </div>

            {/* THE CHAT AND THE CHART CAN BE ABOUT DIFFERENT COINS (owner chart <-> chat sweep): picking a coin here does not move the Arena chart, so when they differ the panel says so instead of leaving a silent mismatch. */}
            {pageCoin && pageCoin !== coin && (
              <div className="gchat-coin-note" role="status" style={{ padding: '6px 14px', fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
                {t('CHAT_COIN_DIFFERS', { chat: coin.toUpperCase(), chart: pageCoin.toUpperCase() })}
              </div>
            )}

            {/* Rate-limit / error status bar - sits between coins and messages, not in chat stream */}
            {error && (
              <div style={{ padding: '6px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', background: 'rgba(255,154,146,0.06)', lineHeight: 1.6 }}>
                <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red-soft)', display: 'flex', alignItems: 'center', gap: 5 }}><Warn size={12} /> {error}</div>
                {failedAsk && !loading && (
                  <button type="button" data-testid="chat-try-again" onClick={() => { const f = failedAsk; setInput(''); void sendMsg(f.text, f.coin, f.display, f.origin); }}
                    /* A 44 px HIT AREA (QA page 2): the padding is cancelled by the margin, so the bar looks and measures as before. */
                    style={{ background: 'none', border: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 44, minWidth: 44, padding: '0 8px', margin: '-10px -8px', fontSize: 'var(--fs-caption)', color: 'var(--accent-2)', textDecoration: 'underline', cursor: 'pointer' }}>
                    {t('COMMON_TRY_AGAIN')}
                  </button>
                )}
                {rateLimited && (
                  <Link href="/upgrade" style={{ fontSize: 'var(--fs-caption)', color: 'var(--accent-2)', textDecoration: 'underline' }}>
                    {t('CHAT_UPGRADE_LIMITS2')}
                  </Link>
                )}
              </div>
            )}

            {/* Messages */}
            {/* WCAG 2.2 SC 4.1.3 Status Messages (AA). A reply streams in here
                and was never announced - a screen reader user asked a question
                and had no way to know an answer had arrived, or whether the
                model was still thinking.

                `polite`, not `assertive`: the reply arrives token by token, and
                assertive would interrupt the user on every chunk. Polite waits
                for a pause, which is what you want for a streaming answer.

                aria-atomic="false" so only the newly added text is read rather
                than the whole conversation being re-announced on each update -
                the difference between "here is the new sentence" and "here is
                everything again" once a thread is a few messages long. */}
            <div
              className="gchat-msgs"
              data-testid="grok-messages"
              ref={msgsRef}
              role="log"
              aria-live="polite"
              aria-atomic="false"
              aria-relevant="additions text"
            >
              {msgs.length === 0 && (
                <div className="gchat-empty">
                  <div style={{ marginBottom: 8, lineHeight: 0, color: 'var(--accent)' }}>
                    <svg width="32" height="32" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path d="M10 1.5C10.4 5.2 11.8 6.6 15.5 7 11.8 7.4 10.4 8.8 10 12.5 9.6 8.8 8.2 7.4 4.5 7 8.2 6.6 9.6 5.2 10 1.5Z" fill="currentColor" />
                      <path d="M15.6 12.6C15.8 14 16.2 14.4 17.6 14.6 16.2 14.8 15.8 15.2 15.6 16.6 15.4 15.2 15 14.8 13.6 14.6 15 14.4 15.4 14 15.6 12.6Z" fill="currentColor" opacity="0.65" />
                    </svg>
                  </div>
                  {/* #1342: while auth is still resolving, show a spinner - not the
                      "Sign in" branch, which would flash at a signed-in user whose
                      token hasn't landed yet (same class as runStrategy #1335). */}
                  {authLoading ? (
                    <span className="login-spinner" aria-label={t('ARENA_SCANNER_LOADING_TITLE')} />
                  ) : user ? (
                    <>
                      <div style={{ fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--txt-dim)' }}>{t('CHAT_ASK_ABOUT')}</div>
                      <div style={{ fontSize: 'var(--fs-card-title)', fontWeight: 700, color: 'var(--accent-2)', margin: '2px 0 6px' }}>
                        {coin.toUpperCase()}/USDT
                      </div>
                      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt-dim)' }}>
                        {liveActive ? t('CHAT_LIVE_ON') : t('CHAT_FAST_HINT')}
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--txt3)' }}>{t('CHAT_SIGNIN_USE')}</div>
                      <button
                        /* Border derived from the same token as the text
                           (#647): it was `#5aa3ff44`, the current design's
                           --accent-2 as a literal, on an element whose colour
                           already used var(--accent-2). Token for the text,
                           literal for the border, one element - the exact
                           pattern #641 closed on the market-structure badge.
                           withAlpha keeps 0x44, and --accent-2 IS #5aa3ff at
                           :root, so the current design is unchanged; terminal
                           aliases it to var(--accent) and now follows. */
                        style={{ marginTop: 10, fontSize: 'var(--fs-caption)', color: 'var(--accent-2)', background: 'none', border: `0.5px solid ${withAlpha('var(--accent-2)', '44')}`, borderRadius: 8, padding: '6px 16px', cursor: 'pointer' }}
                        onClick={() => setShowLoginModal(true)}
                        /* Named for what it DOES, not for what it is (#846).
                           This read "Sign In →", the same words as
                           `.usage-auth-link` on /arena - and the two do
                           different things: that one is a <Link> to /login,
                           this one opens a modal in place. Two controls with
                           one name on the same screen is a coin flip for anyone
                           navigating by name rather than by position.
                           aria-label as well as visible text, so the accessible
                           name is right regardless of how a checker computes
                           it. */
                        aria-label={t('CHAT_SIGNIN_CHAT_ARIA')}
                      >
                        {t('CHAT_SIGNIN_CHAT2')}
                      </button>
                    </>
                  )}
                </div>
              )}

              {msgs.map((m, i) => (
                <div key={i} className={`gchat-msg gchat-msg-${m.role}`}>
                  {m.role === 'assistant' && (
                    <div className="gchat-grok-label">{t('CHAT_AI_LABEL')}, {m.ts}</div>
                  )}

                  {/* Bubble */}
                  {m.role === 'assistant' ? (
                    <div
                      className="gchat-bubble"
                      dangerouslySetInnerHTML={{ __html: renderChatMarkdown(m.content) }}
                    />
                  ) : (
                    <div className="gchat-bubble">{m.display ?? m.content}</div>
                  )}

                  {m.role === 'user' && (
                    <div className="gchat-user-ts">{m.ts}</div>
                  )}

                  {/* Follow-up question chips - appear below each assistant response */}
                  {m.role === 'assistant' && m.followUps && m.followUps.length > 0 && !loading && (
                    <div className="gchat-followup-row">
                      {m.followUps.map((q, qi) => (
                        <button
                          key={qi}
                          className="gchat-followup-chip"
                          onClick={() => sendMsg(q, undefined, undefined, 'followup')}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {loading && askingId === currentIdRef.current && (
                <div className="gchat-msg gchat-msg-assistant">
                  <div className="gchat-grok-label">{t('CHAT_AI_LABEL')}, {t('CHAT_THINKING')}</div>
                  <div className="gchat-bubble gchat-thinking">
                    <span className="gchat-dot" />
                    <span className="gchat-dot" />
                    <span className="gchat-dot" />
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {/* Quick prompts */}
            <div className={`hscroll-fade-outer${quickMore ? ' more' : ''}`}>
              <div className="gchat-quick-row" ref={quickRowRef}>
                {QUICK.map((q, qi) => (
                  /* The chip's LABEL is in the visitor's language; the question it sends stays the English `q`, because the server's live-search triggers and the chat prompt match English words. */
                  <button
                    key={q}
                    className="gchat-quick"
                    onClick={() => !loading && sendMsg(q, undefined, t(QUICK_KEYS[qi]), 'own')}
                    disabled={loading}
                  >
                    {t(QUICK_KEYS[qi])}
                  </button>
                ))}
              </div>
              <div className="hscroll-fade" />
            </div>

            {/* Input */}
            <div className="gchat-input-row">
              <textarea
                ref={inputRef}
                className="gchat-input"
                aria-label={t('CHAT_ASK_ARIA')}
                value={input}
                onChange={e => {
                  setInput(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
                }}
                rows={user ? 1 : 2}
                placeholder={user ? t('CHAT_PLACEHOLDER', { coin: coin.toUpperCase() }) : t('CHAT_SIGNIN_USE')}
                disabled={loading}
              />
              <button
                className="gchat-send"
                onClick={handleSend}
                disabled={loading || !input.trim()}
                title={t('CHAT_SEND')}
                aria-label={t('CHAT_SEND')}
              >↑</button>
            </div>
            {/* #1631: ONCE per thread, under the input where it stays visible without scrolling - not under every bubble. PM's call
                and the reasoning holds: a chat already frames itself as a model (the user opened it, every answer carries a GROK
                byline), so a fifth footnote adds nothing - and a disclaimer repeated until it is wallpaper stops being read on the
                Arena panel, where a verdict with a confidence number genuinely can be mistaken for an instrument reading. */}
            <AiDisclaimer style={{ marginTop: 8, padding: '0 14px 8px' }} />
          </>
        )}
      </div>
    </>
  );
}
