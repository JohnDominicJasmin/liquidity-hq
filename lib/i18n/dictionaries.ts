// Landing-page translation dictionaries. Only the landing page is localized
// for now - the rest of the app (dashboard, Arena, etc.) stays English-only.

/* ARABIC WAS REMOVED 2026-08-08, and the dictionary below was deliberately kept.
 *
 * `ar` shipped in this list and in the picker, but RTL was never implemented.
 * Measured on production: /ar served `<html lang="en">` with no `dir` at all,
 * and `dirForLocale` reached exactly one div inside LandingContent - so an
 * Arabic reader got Arabic text in a permanently left-to-right layout, with
 * anything portalled to <body> (modals, toasts, the consent banner) outside
 * even that one div.
 *
 * Implementing it properly is ~597 physical positioning sites (`left:`,
 * `margin-left`, `text-align`, `border-left`) against ZERO logical properties
 * in the codebase today. That is not a three-weeks-before-launch job, and
 * offering a language that renders wrong reads as neglect rather than scope.
 *
 * So the OFFER is withdrawn and the WORK is preserved: `ar` is out of
 * SUPPORTED_LOCALES, out of the picker and out of generateStaticParams, while
 * the translated dictionary and `dirForLocale` stay exactly as they are. When
 * the layout uses logical properties, putting it back is one entry in this
 * array. Deleting the dictionary would have thrown away the only part that was
 * finished. See issue #138.
 */
export const SUPPORTED_LOCALES = ['ko', 'zh', 'ru'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number] | 'en';

export function isSupportedLocale(v: string): v is (typeof SUPPORTED_LOCALES)[number] {
  return (SUPPORTED_LOCALES as readonly string[]).includes(v);
}

/* Kept, and takes a plain string on purpose. `ar` is no longer in `Locale`, so
   a typed parameter would make `locale === 'ar'` a compile error against a
   non-overlapping type - and "fixing" that by deleting the branch would quietly
   delete the RTL knowledge this function exists to hold. */
const RTL_LOCALES = new Set(['ar', 'he', 'fa', 'ur']);

export function dirForLocale(locale: string): 'ltr' | 'rtl' {
  return RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';
}

export interface LandingDict {
  nav: { signIn: string; getStarted: string; learn: string };
  hero: {
    badge: string;
    h1Line1: string;
    h1Line2: string;
    sub: string;
    ctaPrimary: string;
    ctaGhost: string;
    /** One line under the hero buttons pointing a beginner at the glossary (/learn). */
    newToTrading: string;
    stats: { coins: string; scan: string; languages: string };
  };
  features: {
    label: string;
    h2: string;
    sub: string;
    openLabel: string;
    cards: Array<{ title: string; desc: string; pills: string[] }>;
  };
  howItWorks: {
    label: string;
    h2: string;
    steps: Array<{ title: string; desc: string }>;
  };
  pricing: {
    label: string;
    h2: string;
    /* #1152: `features` is keyed by the shared FREE_PLAN_FEATURES row id (not an
       array), and carries ONLY the localized text - the row set, order and
       included/excluded flag now come from lib/planFeatures.ts so this surface
       and /upgrade can't drift. Numeric rows are templates ({quick}/{deep}/
       {chat}), interpolated at render with the real caps from lib/limits. */
    /* the per-month unit after a price ("/mo") */
    perMonth: string;
    /** row 315: the spoken name of a plan row's mark, read before the row ("Not included, Telegram alerts"); not shown */
    included: string; notIncluded: string;
    /** the trial the first account gets, under the plans (owner via PM, 31 Dec): the same words as UPGRADE_GATE_TRIAL_LINE with 14 days (a second account of the same person gets none); the landing shows only to a signed-out visitor */
    trialLine: string;
    free: { name: string; sub: string; features: Record<string, string>; cta: string };
    /** #1630 U7: ctaPlain is the button while the price is not known (loading, or the prices could not be read). */
    pro: { badge: string; name: string; sub: string; features: Record<string, string>; cta: string; ctaPlain: string };
  };
  /* The top price ticker's words for a missing quote (#1263). In the dictionary and NOT the label table, because the landing page does not read the label table (#1889). */
  ticker: { loading: string; unavailable: string; failedNote: string; noneNote: string; region: string };
  /* The live-read card's words and the header START button (#1185, PM 2026-11-13: the non-English landings still showed English there). In the dictionary and NOT the label table, because the landing page does not read the label table (#1889). */
  liveRead: {
    start: string; title: string; conf: string;
    rows: { vwap: string; oiTrend: string; funding: string; cbPrem: string; oi1h: string; setup: string };
    notes: { above: string; below: string; nOf3: string };
    verdict: { bullish: string; bearish: string; noRead: string };
    levels: { entry: string; stop: string; target: string };
    oiTrend: { strong_up: string; strong_down: string; weak_up: string; weak_down: string };
    funding: { heavyPos: string; mildPos: string; neutral: string; mildNeg: string; heavyNeg: string };
    setup: { noData: string; balanced: string; squeeze: string; flush: string };
    oi1h: { spikeUp: string; spikeDown: string; stable: string; rising: string; unwinding: string; newLongs: string; newShorts: string; shortCover: string; longExits: string };
  };
  finalCta: { h2: string; sub: string; cta: string };
  /* the screen-reader line of the session-loading screen */
  loadingSession: string;
  footer: {
    brandDesc: string;
    columns: { product: string; analysis: string; tools: string; account: string };
    links: {
      dashboard: string; arena: string; briefing: string; news: string;
      scanner: string; liq: string; funding: string; correlation: string;
      journal: string; calc: string; alerts: string; hours: string;
      learn: string;
      signIn: string; createAccount: string; pricing: string; about: string; disclaimer: string;
      terms: string; privacy: string; contact: string;
    };
    /* {year} is the current year, filled in where the footer draws it (components/LandingTerminal.tsx), so the line never shows a past year */
    copyright: string;
    fullDisclaimer: string;
    /* the "Risk disclosure" divider and the one acknowledgement sentence, with {disclaimer} {terms} {privacy} marking the three link slots (#1185); the disclosure bodies under it stay English on purpose (legal text) */
    riskTitle: string;
    /** 142ee: the five risk notices in this language, in the order Educational use, Trading risk, No advice, Data sources, No affiliation. English pages and a language without it use the component's own English. */
    notices?: { label: string; text: string }[];
    /* the six headings of the disclosure cards; the bodies under them stay English on purpose (legal text) */
    disclosureHeads: { educational: string; risk: string; advice: string; ai: string; sources: string; affiliation: string };
    ack: string;
  };
}

export const en: LandingDict = {
  loadingSession: "Loading your session…",
  ticker: { loading: 'Loading', unavailable: 'Unavailable', failedNote: 'The exchange did not answer. Retrying.', noneNote: 'No price for this instrument from our sources.', region: 'Live prices' },
  liveRead: {
    start: 'Start', title: 'Live read', conf: 'Conf',
    rows: { vwap: 'VWAP', oiTrend: 'OI trend', funding: 'Funding', cbPrem: 'CB prem', oi1h: 'OI 1h', setup: 'Setup' },
    notes: { above: 'Above', below: 'Below', nOf3: '{n} of 3 signals' },
    verdict: { bullish: 'Bullish', bearish: 'Bearish', noRead: 'No setup yet' },
    levels: { entry: 'Entry', stop: 'Stop', target: 'Target' },
    oiTrend: { strong_up: 'Strong up', strong_down: 'Strong down', weak_up: 'Weak up', weak_down: 'Weak down' },
    funding: { heavyPos: 'Heavily positive', mildPos: 'Mildly positive', neutral: 'Neutral', mildNeg: 'Mildly negative', heavyNeg: 'Heavily negative' },
    setup: { noData: 'No data', balanced: 'Balanced', squeeze: 'Short-heavy', flush: 'Long-heavy' },
    oi1h: { spikeUp: 'OI spike - rising', spikeDown: 'OI spike - unwinding', stable: 'Stable', rising: 'Rising', unwinding: 'Unwinding', newLongs: 'New longs opening ▲', newShorts: 'New shorts opening ▼', shortCover: 'Short covering', longExits: 'Long exits' },
  },
  nav: { signIn: 'Sign In', getStarted: 'Get Started Free', learn: 'Learn' },
  hero: {
    badge: '50 markets · Signals + alerts',
    h1Line1: 'Read the map.',
    h1Line2: 'See where liquidity sits.',
    sub: 'Squeeze scores, whale alerts, AI analysis, and macro events across 50 markets, all in one dashboard.',
    ctaPrimary: 'Start for free',
    ctaGhost: 'See live briefing',
    newToTrading: 'New to trading? Start with the glossary',
    stats: { coins: 'Markets tracked', scan: 'Live scanning', languages: 'Languages' },
  },
  features: {
    label: 'What you get',
    h2: 'What you get',
    sub: 'Live signals, alerts, and analysis - each tool built to answer one specific question.',
    openLabel: 'Open',
    cards: [
      { title: 'AI Arena', desc: 'Live chart and AI read for the coin you pick, its signals side by side.', pills: ['AI', 'Multi-signal', '50 markets'] },
      { title: 'Telegram Alerts', desc: 'A Telegram message when traders crowd one side, a whale trades, or news breaks.', pills: ['Squeeze alerts', 'Whale trades', 'Breaking news'] },
      { title: 'Morning Briefing', desc: "A daily look at the wider market: Bitcoin's share, the dollar, stocks, ETF flows.", pills: ['Macro events', 'ETF flows', 'Hot setups'] },
      { title: 'News Feed', desc: 'BBC, Al Jazeera, Fox News, Politico, CoinDesk, CoinTelegraph and more - all classified and scored. Breaking geo-political news that moves crypto.', pills: ['10+ sources', 'Auto-classify', 'Checked every minute'] },
      { title: 'Whale Tracker', desc: 'Large trades on 47 coins, updated about every 5 minutes, plus Telegram alerts on 48 coins checked on a timer.', pills: ['Binance + Bybit', '47 coins', 'Telegram alerts'] },
      { title: 'Trading Sessions', desc: 'Which trading session is open now and when the next one starts, in your local time.', pills: ['Local time', 'Live', 'Session windows'] },
    ],
  },
  howItWorks: {
    label: 'How it works',
    h2: 'From raw data to a clear read',
    steps: [
      { title: 'Pick your coins', desc: 'Choose from 50 markets across majors, alts, meme and gold. The squeeze score covers all of them live while you have the app open, and alerts watch the coins you pick (up to 10).' },
      { title: 'Run AI analysis', desc: 'Open AI Arena, select a coin, hit Quick or Deep. The AI reads dozens of live signals and gives you a plain-language read of where the market is leaning.' },
      { title: 'Connect Telegram', desc: 'With Pro, link Telegram on the Alerts page. Alerts then arrive on their own.' },
    ],
  },
  // #1152: the Free AND Pro feature rows now come from lib/planFeatures.ts, the
  // same source /upgrade renders, and the AI-limit numbers are interpolated from
  // lib/limits.ts at render ({quick}/{deep}/{chat}/{search}/{tools}) rather than
  // hand-typed here - so they can no longer drift per-locale. `features` below is
  // keyed by the shared row id and holds ONLY the localized text. `name`/`sub`/
  // `cta` stay local (landing-specific copy, not entitlement facts).
  pricing: {
    included: 'Included', notIncluded: 'Not included',
    perMonth: "/mo",
    trialLine: "Your first account comes with 14 days of Pro free, no card required.",
    label: 'Pricing',
    h2: 'Start free. Upgrade when ready.',
    free: {
      name: 'Free', sub: 'Always free, no card needed',
      // Keyed by FREE_PLAN_FEATURES id. English text MUST match labelDefaults.en
      // for the matching UPGRADE_FREE_* key (QA guard test pins this equal).
      features: {
        dashboard: 'Dashboard + market overview',
        briefing: 'Market briefing',
        news: 'News feed',
        scanner: 'Squeeze score on every tracked coin',
        charts: 'Charts + signals on 30 minute and higher timeframes',
        strategySignals: "Strategy signals on BTC, ETH and SOL",
        layersMajors: "Support/resistance and liquidation layers on BTC, ETH, SOL",
        aiAnalyses: '{quick} Quick + {deep} Deep AI analyses / day',
        aiChat: '{chat} AI chat messages / day',
        telegram: 'Telegram alerts',
        priceAlerts: 'Price alerts',
      },
      cta: 'Get started free',
    },
    pro: {
      badge: 'Recommended', name: 'Pro', sub: 'Every feature unlocked, generous daily limits',
      // Keyed by PRO_PLAN_FEATURES id. English text MUST match labelDefaults.en
      // for the matching UPGRADE_PRO_* key (QA guard test pins this equal).
      features: {
        everythingFree: 'Everything in Free',
        fastTimeframes: 'Signals on the 1 minute, 5 minute, and 15 minute charts',
        strategiesAll: "15 strategies on the chart (a few need futures data or certain timeframes)",
        layersAll: "Support/resistance and liquidation-cluster layers on every coin",
        aiSettings: "Quick and Deep reads use your strategy and indicator settings",
        confluence: 'Confluence Score, Order Flow, and Absorption Detector',
        onchainMacro: 'On-chain and global macro AI analysis',
        telegram: "Telegram alerts: all signal types, quiet hours, snooze, mute by type",
        unlimitedAlerts: 'Up to 50 active price alerts',
        aiAnalyses: '{quick} Quick + {deep} Deep AI analyses / day',
        aiChatSearch: '{chat} AI chat messages + {search} live searches / day',
        toolPool: '{tools} AI tool runs / day, shared across every analysis tool',
      },
      cta: 'Get Pro - {price}/mo',   // #1630: {price} from lib/pricing.ts via /api/pricing
      ctaPlain: 'Get Pro',
    },
  },
  finalCta: { h2: 'Ready to read the map?', sub: 'Free to start, no card needed.', cta: 'Create free account' },
  footer: {
    brandDesc: 'Live crypto intelligence for retail traders - squeeze scores, whale alerts, AI analysis, and macro events in one dashboard.',
    columns: { product: 'Product', analysis: 'Analysis', tools: 'Tools', account: 'Account' },
    links: {
      dashboard: 'Dashboard', arena: 'AI Arena', briefing: 'Briefing', news: 'News',
      scanner: 'Setup Scanner', liq: 'Liquidation Map', funding: 'Funding history', correlation: 'Correlation',
      journal: 'Journal', calc: 'Position Sizer', alerts: 'Alerts', hours: 'Trading Sessions',
      learn: 'Learn',
      signIn: 'Sign In', createAccount: 'Create Account', pricing: 'Pricing', about: 'About', disclaimer: 'Disclaimer',
      terms: 'Terms of Use', privacy: 'Privacy Policy', contact: 'Contact',
    },
    copyright: '© {year} LiquidityHQ · Educational content only, not financial advice ·',
    fullDisclaimer: 'Full disclaimer',
    riskTitle: 'Risk disclosure',
    disclosureHeads: { educational: "Educational Use", risk: "Trading Risk", advice: "No Investment Advice", ai: "AI Analysis", sources: "Data Sources", affiliation: "No Affiliation" },
    ack: 'By using LiquidityHQ, you acknowledge that you understand and agree to our {disclaimer}, {terms}, and {privacy}.',
  },
};

export const ko: LandingDict = {
  loadingSession: "세션을 불러오는 중…",
  ticker: { loading: '불러오는 중', unavailable: '이용 불가', failedNote: '거래소가 응답하지 않았습니다. 다시 시도하는 중입니다.', noneNote: '저희 데이터 소스에는 이 상품의 가격이 없습니다.', region: '실시간 가격' },
  liveRead: {
    start: '시작', title: '실시간 분석', conf: '신뢰도',
    rows: { vwap: 'VWAP', oiTrend: 'OI 추세', funding: '펀딩', cbPrem: 'CB 프리미엄', oi1h: 'OI 1시간', setup: '셋업' },
    notes: { above: '위', below: '아래', nOf3: '신호 {n}/3' },
    verdict: { bullish: '강세', bearish: '약세', noRead: '아직 셋업 없음' },
    levels: { entry: '진입', stop: '손절', target: '목표' },
    oiTrend: { strong_up: '강한 상승', strong_down: '강한 하락', weak_up: '약한 상승', weak_down: '약한 하락' },
    funding: { heavyPos: '매우 높은 양(+)', mildPos: '약간 양(+)', neutral: '중립', mildNeg: '약간 음(-)', heavyNeg: '매우 낮은 음(-)' },
    setup: { noData: '데이터 없음', balanced: '균형', squeeze: '숏 우세', flush: '롱 우세' },
    oi1h: { spikeUp: 'OI 급증 - 증가', spikeDown: 'OI 급증 - 감소', stable: '안정', rising: '증가', unwinding: '감소', newLongs: '신규 롱 진입 ▲', newShorts: '신규 숏 진입 ▼', shortCover: '숏 커버링', longExits: '롱 청산' },
  },
  nav: { signIn: '로그인', getStarted: '무료로 시작하기', learn: '배우기' },
  hero: {
    badge: '50개 마켓 · 신호 + 알림',
    h1Line1: '지도를 읽으세요.',
    h1Line2: '유동성이 어디에 있는지 확인하세요.',
    sub: '스퀴즈 점수, 고래 알림, AI 분석, 매크로 이벤트까지, 50개 마켓을 하나의 대시보드에서 확인하세요.',
    ctaPrimary: '무료로 시작하기',
    ctaGhost: '실시간 브리핑 보기',
    newToTrading: '트레이딩이 처음이신가요? 용어집부터 시작하세요',
    stats: { coins: '추적 마켓', scan: '실시간 스캔', languages: '언어' },
  },
  features: {
    label: '제공 기능',
    h2: '제공하는 기능',
    sub: '신호, 알림, 분석까지 - 각 도구는 하나의 질문에 답하도록 만들어졌습니다.',
    openLabel: '열기',
    cards: [
      { title: 'AI 아레나', desc: '선택한 코인의 실시간 차트와 AI 분석, 시장 신호를 한눈에.', pills: ['AI', '멀티 신호', '50개 마켓'] },
      { title: '텔레그램 알림', desc: '트레이더가 한쪽에 몰리거나, 고래가 거래하거나, 뉴스가 나오면 텔레그램으로 알림.', pills: ['스퀴즈 알림', '고래 거래', '속보'] },
      { title: '모닝 브리핑', desc: '시장 전체를 매일 한눈에: 비트코인 비중, 달러, 주식, ETF 자금 흐름.', pills: ['매크로 이벤트', 'ETF 자금 흐름', '핫 셋업'] },
      { title: '뉴스 피드', desc: 'BBC, 알자지라, 폭스뉴스, 폴리티코, 코인데스크, 코인텔레그래프 등 - 모두 분류되고 점수화됩니다. 암호화폐를 움직이는 지정학적 속보까지.', pills: ['10개 이상 소스', '자동 분류', '매분 확인'] },
      { title: '고래 트래커', desc: '47개 코인의 대형 거래를 약 5분마다 갱신하며, 코인 48개를 대상으로 한 텔레그램 알림도 주기적으로 확인합니다.', pills: ['Binance + Bybit', '47개 코인', '텔레그램 알림'] },
      { title: '거래 세션', desc: '지금 열려 있는 거래 세션과 다음 세션이 시작되는 시간을 내 현지 시간으로 보여 줍니다.', pills: ['현지 시간', '실시간', '세션 구간'] },
    ],
  },
  howItWorks: {
    label: '이용 방법',
    h2: '원시 데이터에서 명확한 해석까지',
    steps: [
      { title: '마켓 선택', desc: '메이저, 알트, 밈, 금까지 50개 마켓 중에서 선택하세요. 스퀴즈 점수는 앱을 열어 둔 동안 모든 마켓에 대해 실시간으로 계산되고, 알림은 선택한 코인(최대 10개)을 감시합니다.' },
      { title: 'AI 분석 실행', desc: 'AI 아레나를 열고 마켓을 선택한 뒤 빠른 또는 심층을 누르세요. AI가 수십 개의 신호를 읽고 시장이 어느 쪽으로 기울어 있는지 쉬운 말로 설명합니다.' },
      { title: '텔레그램 연결', desc: 'Pro에서는 알림 페이지에서 텔레그램을 연결하세요. 이후 알림이 자동으로 도착합니다.' },
    ],
  },
  pricing: {
    included: '포함', notIncluded: '포함되지 않음',
    perMonth: "/월",
    trialLine: "첫 계정에는 Pro 14일 무료가 포함되며, 카드가 필요 없습니다.",
    label: '요금제',
    h2: '무료로 시작하고, 준비되면 업그레이드하세요.',
    free: {
      name: '무료', sub: '항상 무료, 카드 필요 없음',
      features: {
        dashboard: '대시보드 + 시장 개요',
        briefing: '모닝 브리핑',
        news: '뉴스 피드',
        scanner: '추적하는 모든 코인의 스퀴즈 점수',
        charts: '30분 이상 시간대 차트 + 시그널',
        strategySignals: "BTC, ETH, SOL 전략 신호",
        layersMajors: "BTC, ETH, SOL의 지지/저항 및 청산 레이어",
        aiAnalyses: '일일 빠른 분석 {quick}회 + 심층 분석 {deep}회',
        aiChat: '일일 AI 채팅 {chat}회',
        telegram: '텔레그램 알림',
        priceAlerts: '가격 알림',
      },
      cta: '무료로 시작하기',
    },
    pro: {
      badge: '추천', name: 'Pro', sub: '모든 기능 잠금 해제, 넉넉한 일일 한도',
      features: {
        everythingFree: '무료 플랜의 모든 기능',
        fastTimeframes: '1분, 5분, 15분 차트 시그널',
        strategiesAll: "차트에 표시되는 전략 15개 (일부는 선물 데이터나 특정 시간대가 필요합니다)",
        layersAll: "모든 코인의 지지/저항 및 청산 클러스터 레이어",
        aiSettings: "빠른·심층 분석이 내 전략과 지표 설정을 사용",
        confluence: '컨플루언스 점수, 주문 흐름, 흡수 감지기',
        onchainMacro: '온체인 및 글로벌 매크로 AI 분석',
        telegram: "텔레그램 알림: 전체 신호 유형, 방해 금지 시간, 일시중지, 유형별 음소거",
        unlimitedAlerts: '활성 가격 알림 최대 50개',
        aiAnalyses: '일일 빠른 분석 {quick}회 + 심층 분석 {deep}회',
        aiChatSearch: '일일 AI 채팅 {chat}회 + 실시간 검색 {search}회',
        toolPool: '일일 AI 도구 실행 {tools}회 (공용)',
      },
      cta: 'Pro 시작하기 - {price}/월',
      ctaPlain: 'Pro 시작하기',
    },
  },
  finalCta: { h2: '지도를 읽을 준비가 되셨나요?', sub: '무료로 시작하고, 카드 등록도 필요 없습니다.', cta: '무료 계정 만들기' },
  footer: {
    brandDesc: '리테일 트레이더를 위한 실시간 암호화폐 인텔리전스 - 스퀴즈 점수, 고래 알림, AI 분석, 매크로 이벤트를 하나의 대시보드에서.',
    columns: { product: '제품', analysis: '분석', tools: '도구', account: '계정' },
    links: {
      dashboard: '대시보드', arena: 'AI 아레나', briefing: '브리핑', news: '뉴스',
      scanner: '셋업 스캐너', liq: '청산 맵', funding: '펀딩비 히스토리', correlation: '상관관계',
      journal: '매매일지', calc: '포지션 사이저', alerts: '알림', hours: '거래 세션',
      learn: '배우기',
      signIn: '로그인', createAccount: '계정 만들기', pricing: '요금제', about: '소개', disclaimer: '면책조항',
      terms: '이용약관', privacy: '개인정보 처리방침', contact: '문의',
    },
    copyright: '© {year} LiquidityHQ · 교육 목적의 콘텐츠이며 투자 자문이 아닙니다 ·',
    fullDisclaimer: '전체 면책조항 보기',
    riskTitle: '위험 고지',
    notices: [
      { label: '교육용', text: '신호, 점수, 알림, AI 해설을 포함한 모든 콘텐츠는 정보 제공 목적일 뿐입니다. 어떤 자산의 매수, 매도, 보유를 권유하는 내용이 아닙니다.' },
      { label: '거래 위험', text: '암호화폐 거래에는 상당한 위험이 따릅니다. 가격 변동이 크고, 레버리지는 손실을 키우며, 대부분의 적극적 트레이더는 돈을 잃습니다. 잃어도 되는 자금으로만 거래하세요.' },
      { label: '투자 자문 아님', text: '당사는 등록된 투자자문업자가 아니며, 거래를 실행하거나 고객 자금을 보관하지 않습니다. 거래 결정에 대한 책임은 전적으로 본인에게 있습니다. 투자 결정을 내리기 전에 자격을 갖춘 전문가와 상담하세요.' },
      { label: '데이터 출처', text: '가격, 펀딩, 미결제약정 데이터는 Binance와 Bybit에서, 뉴스는 Finnhub에서, 공포·탐욕 지수는 Alternative.me에서 가져옵니다. 제3자 피드의 정확성, 완전성, 가용성은 보장하지 않습니다.' },
      { label: '제휴 관계 없음', text: 'LiquidityHQ는 여기에 언급된 어떤 거래소나 데이터 제공업체와도 제휴, 보증, 후원 관계가 없습니다. 모든 상표는 각 소유자에게 있습니다.' },
    ],
    disclosureHeads: { educational: "교육 목적", risk: "거래 위험", advice: "투자 자문 아님", ai: "AI 분석", sources: "데이터 출처", affiliation: "제휴 관계 없음" },
    ack: 'LiquidityHQ를 이용하면 {disclaimer}, {terms} 및 {privacy}의 내용을 이해하고 동의하는 것으로 간주됩니다.',
  },
};

export const zh: LandingDict = {
  loadingSession: "正在加载您的会话…",
  ticker: { loading: '加载中', unavailable: '不可用', failedNote: '交易所未响应，正在重试。', noneNote: '我们的数据源没有该品种的价格。', region: '实时价格' },
  liveRead: {
    start: '开始', title: '实时解读', conf: '置信度',
    rows: { vwap: 'VWAP', oiTrend: '持仓趋势', funding: '资金费率', cbPrem: 'CB 溢价', oi1h: '1 小时持仓', setup: '形态' },
    notes: { above: '上方', below: '下方', nOf3: '{n}/3 个信号' },
    verdict: { bullish: '看涨', bearish: '看跌', noRead: '暂无形态' },
    levels: { entry: '入场', stop: '止损', target: '目标' },
    oiTrend: { strong_up: '强势上升', strong_down: '强势下降', weak_up: '弱势上升', weak_down: '弱势下降' },
    funding: { heavyPos: '明显偏正', mildPos: '轻度偏正', neutral: '中性', mildNeg: '轻度偏负', heavyNeg: '明显偏负' },
    setup: { noData: '暂无数据', balanced: '均衡', squeeze: '空头偏重', flush: '多头偏重' },
    oi1h: { spikeUp: '持仓激增 - 上升', spikeDown: '持仓激增 - 回落', stable: '稳定', rising: '上升', unwinding: '回落', newLongs: '新增多头 ▲', newShorts: '新增空头 ▼', shortCover: '空头回补', longExits: '多头离场' },
  },
  nav: { signIn: '登录', getStarted: '免费开始使用', learn: '学习' },
  hero: {
    badge: '50个市场 · 信号 + 提醒',
    h1Line1: '读懂地图。',
    h1Line2: '看清流动性所在。',
    sub: '挤压评分、巨鲸警报、AI分析和宏观事件，覆盖50个市场，尽在一个仪表盘。',
    ctaPrimary: '免费开始',
    ctaGhost: '查看实时简报',
    newToTrading: '刚接触交易？从术语表开始',
    stats: { coins: '追踪市场', scan: '实时扫描', languages: '语言' },
  },
  features: {
    label: '您将获得',
    h2: '您能获得什么',
    sub: '信号、提醒与分析，每个工具只为回答一个特定问题而生。',
    openLabel: '打开',
    cards: [
      { title: 'AI竞技场', desc: '所选币种的实时图表与AI解读,各项信号一目了然。', pills: ['AI', '多信号', '50个市场'] },
      { title: 'Telegram提醒', desc: '当交易者扎堆一边、巨鲸成交或新闻发布时,通过Telegram通知您。', pills: ['挤压提醒', '巨鲸交易', '突发新闻'] },
      { title: '晨间简报', desc: '每日市场全景:比特币占比、美元、股市、ETF资金流向。', pills: ['宏观事件', 'ETF资金流', '热门形态'] },
      { title: '新闻资讯', desc: 'BBC、半岛电视台、福克斯新闻、Politico、CoinDesk、CoinTelegraph等，全部经过分类与评分。影响加密市场的地缘政治突发新闻。', pills: ['10+信息源', '自动分类', '每分钟检查'] },
      { title: '巨鲸追踪', desc: '覆盖47种币的大额交易,约每5分钟更新一次,另有覆盖48种币的Telegram提醒,定期检查。', pills: ['Binance + Bybit', '47种币', 'Telegram提醒'] },
      { title: '交易时段', desc: '当前开放的交易时段和下一个时段的开始时间,按您的本地时间显示。', pills: ['本地时间', '实时', '时段窗口'] },
    ],
  },
  howItWorks: {
    label: '使用方法',
    h2: '从原始数据到清晰解读',
    steps: [
      { title: '选择市场', desc: '从主流币、山寨币、meme币到黄金,共50个市场可供选择。挤压评分在您打开应用时实时覆盖全部市场,提醒则监控您选择的币种(最多10个)。' },
      { title: '运行AI分析', desc: '打开AI竞技场,选择市场,点击快速或深度分析。AI读取数十个信号,用通俗的语言说明市场目前的倾向。' },
      { title: '连接Telegram', desc: 'Pro 版可在提醒页面连接Telegram。之后提醒会自动送达。' },
    ],
  },
  pricing: {
    included: '包含', notIncluded: '不包含',
    perMonth: "/月",
    trialLine: "您的首个账户可免费使用 Pro 14 天，无需绑定银行卡。",
    label: '定价',
    h2: '免费开始,准备好后再升级。',
    free: {
      name: '免费版', sub: '永久免费,无需信用卡',
      features: {
        dashboard: '仪表盘+市场概览',
        briefing: '晨间简报',
        news: '新闻资讯',
        scanner: '每个追踪币种的挤压评分',
        charts: '30分钟及以上周期的图表+信号',
        strategySignals: "BTC、ETH 和 SOL 的策略信号",
        layersMajors: "BTC、ETH、SOL 的支撑阻力与清算图层",
        aiAnalyses: '每日{quick}次快速+{deep}次深度AI分析',
        aiChat: '每日{chat}条AI聊天消息',
        telegram: 'Telegram提醒',
        priceAlerts: '价格提醒',
      },
      cta: '免费开始使用',
    },
    pro: {
      badge: '推荐', name: 'Pro', sub: '解锁全部功能,每日额度充裕',
      features: {
        everythingFree: '免费版全部功能',
        fastTimeframes: '1 分钟、5 分钟、15 分钟图表信号',
        strategiesAll: "图表上的 15 种策略（少数需要期货数据或特定时间周期）",
        layersAll: "所有币种的支撑阻力与清算集群图层",
        aiSettings: "快速与深度解读使用您的策略和指标设置",
        confluence: '共振评分、订单流与吸筹检测',
        onchainMacro: '链上数据与全球宏观 AI 分析',
        telegram: "Telegram 提醒：全部信号类型、免打扰时段、暂停、按类型静音",
        unlimitedAlerts: '最多 50 个有效价格提醒',
        aiAnalyses: '每日{quick}次快速+{deep}次深度分析',
        aiChatSearch: '每日{chat}条AI聊天消息+{search}次实时搜索',
        toolPool: '每日{tools}次AI工具调用(共享额度)',
      },
      cta: '升级Pro - {price}/月',
      ctaPlain: '升级Pro',
    },
  },
  finalCta: { h2: '准备好读懂地图了吗?', sub: '免费开始,无需信用卡。', cta: '创建免费账户' },
  footer: {
    brandDesc: '为散户交易者打造的实时加密货币情报，挤压评分、巨鲸警报、AI分析与宏观事件,尽在一个仪表盘。',
    columns: { product: '产品', analysis: '分析', tools: '工具', account: '账户' },
    links: {
      dashboard: '仪表盘', arena: 'AI竞技场', briefing: '简报', news: '新闻',
      scanner: '形态扫描器', liq: '清算地图', funding: '资金费率历史', correlation: '关联性',
      journal: '交易日志', calc: '仓位计算器', alerts: '提醒', hours: '交易时段',
      learn: '学习',
      signIn: '登录', createAccount: '创建账户', pricing: '定价', about: '关于我们', disclaimer: '免责声明',
      terms: '使用条款', privacy: '隐私政策', contact: '联系我们',
    },
    copyright: '© {year} LiquidityHQ · 仅供教育用途,非投资建议 ·',
    fullDisclaimer: '查看完整免责声明',
    riskTitle: '风险披露',
    notices: [
      { label: '教育用途', text: '所有内容（包括信号、评分、提醒和 AI 评论）仅供参考，不构成买入、卖出或持有任何资产的建议。' },
      { label: '交易风险', text: '加密货币交易风险很大。价格波动剧烈，杠杆会放大亏损，大多数活跃交易者都会亏钱。请只用您亏得起的资金交易。' },
      { label: '非投资建议', text: '我们不是注册投资顾问，不执行交易，也不托管客户资金。您须自行对交易决策负责。做出任何投资决定前，请咨询持牌专业人士。' },
      { label: '数据来源', text: '价格、资金费率和未平仓合约数据来自 Binance 和 Bybit，新闻来自 Finnhub，恐惧与贪婪指数来自 Alternative.me。我们不保证第三方数据的准确性、完整性或可用性。' },
      { label: '无关联', text: 'LiquidityHQ 与此处提到的任何交易所或数据提供商均无关联，也未获其认可或赞助。所有商标归各自所有者所有。' },
    ],
    disclosureHeads: { educational: "教育用途", risk: "交易风险", advice: "非投资建议", ai: "AI 分析", sources: "数据来源", affiliation: "无关联关系" },
    ack: '使用 LiquidityHQ 即表示您已理解并同意我们的{disclaimer}、{terms}和{privacy}。',
  },
};

export const ar: LandingDict = {
  loadingSession: "جارٍ تحميل جلستك…",
  ticker: { loading: 'جارٍ التحميل', unavailable: 'غير متاح', failedNote: 'لم تستجب البورصة. نعيد المحاولة.', noneNote: 'لا يتوفر سعر لهذه الأداة من مصادرنا.', region: 'الأسعار المباشرة' },
  liveRead: {
    start: 'ابدأ', title: 'القراءة المباشرة', conf: 'الثقة',
    rows: { vwap: 'VWAP', oiTrend: 'اتجاه OI', funding: 'التمويل', cbPrem: 'علاوة CB', oi1h: 'OI لساعة', setup: 'الإعداد' },
    notes: { above: 'أعلى', below: 'أدنى', nOf3: '{n} من 3 إشارات' },
    verdict: { bullish: 'صاعد', bearish: 'هابط', noRead: 'لا إعداد بعد' },
    levels: { entry: 'الدخول', stop: 'الوقف', target: 'الهدف' },
    oiTrend: { strong_up: 'صعود قوي', strong_down: 'هبوط قوي', weak_up: 'صعود ضعيف', weak_down: 'هبوط ضعيف' },
    funding: { heavyPos: 'إيجابي بشدة', mildPos: 'إيجابي بدرجة طفيفة', neutral: 'محايد', mildNeg: 'سلبي بدرجة طفيفة', heavyNeg: 'سلبي بشدة' },
    setup: { noData: 'لا بيانات', balanced: 'متوازن', squeeze: 'غلبة مراكز البيع', flush: 'غلبة مراكز الشراء' },
    oi1h: { spikeUp: 'قفزة في OI - ارتفاع', spikeDown: 'قفزة في OI - تراجع', stable: 'مستقر', rising: 'يرتفع', unwinding: 'يتراجع', newLongs: 'مراكز شراء جديدة ▲', newShorts: 'مراكز بيع جديدة ▼', shortCover: 'تغطية مراكز بيع', longExits: 'خروج من الشراء' },
  },
  nav: { signIn: 'تسجيل الدخول', getStarted: 'ابدأ مجانًا', learn: 'تعلّم' },
  hero: {
    badge: 'مباشر · 50 عملة · إشارات لحظية',
    h1Line1: 'اقرأ الخريطة.',
    h1Line2: 'اصطد نقاط وقف الخسارة.',
    sub: 'درجات الانضغاط، تنبيهات الحيتان، تحليل الذكاء الاصطناعي، والأحداث الاقتصادية الكلية - كل ذلك في لوحة تحكم واحدة.',
    ctaPrimary: 'ابدأ مجانًا',
    ctaGhost: 'شاهد الموجز المباشر',
    newToTrading: 'جديد في التداول؟ ابدأ بالقاموس',
    stats: { coins: 'عملات متتبعة', scan: 'مسح مباشر', languages: 'لغات' },
  },
  features: {
    label: 'ما ستحصل عليه',
    h2: 'ما الذي تحصل عليه',
    sub: 'إشارات وتنبيهات وتحليلات مباشرة - كل أداة مصمّمة للإجابة عن سؤال محدد بدقة تفوق أي بديل آخر. كل ذلك متاح مجانًا.',
    openLabel: 'افتح',
    cards: [
      { title: 'AI Arena', desc: 'مخطط مباشر وقراءة AI للعملة التي تختارها، مع إشاراتها جنبًا إلى جنب.', pills: ['AI', '35 إشارة', '50 عملة'] },
      { title: 'تنبيهات تيليجرام', desc: 'رسالة على تيليجرام عندما يتكدس المتداولون في جهة، أو يتداول حوت، أو يصدر خبر.', pills: ['تنبيهات الانضغاط', 'صفقات الحيتان', 'أخبار عاجلة'] },
      { title: 'الموجز الصباحي', desc: 'نظرة يومية على السوق: حصة البيتكوين، الدولار، الأسهم، تدفقات صناديق ETF.', pills: ['أحداث اقتصادية كلية', 'تدفقات ETF', 'إعدادات رائجة'] },
      { title: 'خلاصة الأخبار', desc: 'رويترز، أسوشيتد برس، الجزيرة، فوكس نيوز، بوليتيكو، تروث سوشال، كوين ديسك، والمزيد - مصنّفة ومقيّمة بالكامل. أخبار جيوسياسية عاجلة تحرك سوق العملات الرقمية.', pills: ['+12 مصدر', 'تصنيف تلقائي', 'تأخير ~دقيقة واحدة'] },
      { title: 'متتبع الحيتان', desc: 'صفقات كبيرة على 47 عملة، تُحدَّث تقريبًا كل 5 دقائق، إضافة إلى تنبيهات تيليجرام على 48 عملة تُفحص بمؤقّت.', pills: ['Binance + Bybit', '47 عملة', 'تنبيهات تيليجرام'] },
      { title: 'جلسات التداول', desc: 'أي جلسة تداول مفتوحة الآن ومتى تبدأ التالية، بتوقيتك المحلي.', pills: ['توقيتك المحلي', 'مباشر', 'نوافذ الجلسات'] },
    ],
  },
  howItWorks: {
    label: 'كيف يعمل',
    h2: 'من الإشارة إلى الصفقة في ثوانٍ',
    steps: [
      { title: 'اختر عملاتك', desc: 'اختر من بين 50 عملة تشمل العملات الرئيسية والبديلة وعملات الميم. تُحسب درجة الانضغاط لجميعها مباشرة طالما كان التطبيق مفتوحًا لديك، وتراقب التنبيهات العملات التي تختارها (حتى 10).' },
      { title: 'شغّل تحليل الذكاء الاصطناعي', desc: 'افتح AI Arena، اختر عملة، واضغط سريع أو عميق. يقرأ الذكاء الاصطناعي عشرات الإشارات المباشرة ويقدّم لك قراءة بلغة بسيطة لاتجاه ميل السوق.' },
      { title: 'اربط تيليجرام', desc: 'مع Pro، اربط تيليجرام من صفحة التنبيهات. بعدها تصل التنبيهات تلقائيًا.' },
    ],
  },
  pricing: {
    included: 'مشمول', notIncluded: 'غير مشمول',
    perMonth: "/شهر",
    trialLine: "يحصل حسابك الأول على 14 يومًا من Pro مجانًا، دون الحاجة إلى بطاقة.",
    label: 'الأسعار',
    h2: 'ابدأ مجانًا. قم بالترقية عندما تكون جاهزًا.',
    free: {
      name: 'مجاني', sub: 'مجاني دائمًا، بدون الحاجة لبطاقة',
      features: {
        dashboard: 'لوحة التحكم + نظرة عامة على السوق',
        briefing: 'الموجز الصباحي',
        news: 'خلاصة الأخبار',
        scanner: 'درجة الانضغاط لكل عملة متتبَّعة',
        charts: 'الرسوم البيانية والإشارات على الأطر الزمنية 30 دقيقة فأعلى',
        strategySignals: "إشارات الاستراتيجيات على BTC وETH وSOL",
        layersMajors: "طبقات الدعم/المقاومة والتصفية على BTC وETH وSOL",
        aiAnalyses: '{quick} تحليلات سريعة + {deep} تحليلات معمّقة يوميًا',
        aiChat: '{chat} رسائل دردشة ذكاء اصطناعي يوميًا',
        telegram: 'تنبيهات تيليجرام',
        priceAlerts: 'تنبيهات الأسعار',
      },
      cta: 'ابدأ مجانًا',
    },
    pro: {
      badge: 'الأكثر شيوعًا', name: 'Pro', sub: 'كل الميزات مفتوحة، بحدود يومية سخية',
      features: {
        everythingFree: 'كل ما في الخطة المجانية',
        fastTimeframes: 'إشارات على الرسوم البيانية لدقيقة و5 دقائق و15 دقيقة',
        strategiesAll: "15 استراتيجية على الرسم البياني (بعضها يحتاج بيانات العقود الآجلة أو أطرًا زمنية معينة)",
        layersAll: "طبقات الدعم/المقاومة وتجمعات التصفية لكل عملة",
        aiSettings: "قراءتا Quick وDeep تستخدمان استراتيجيتك وإعدادات مؤشراتك",
        confluence: 'درجة التقاطع، تدفق الأوامر، وكاشف الامتصاص',
        onchainMacro: 'تحليل ذكاء اصطناعي للبيانات على السلسلة والاقتصاد الكلي العالمي',
        telegram: "تنبيهات تيليجرام: جميع أنواع الإشارات، ساعات الهدوء، الإيقاف المؤقت، كتم حسب النوع",
        unlimitedAlerts: 'حتى 50 تنبيه سعر نشط',
        aiAnalyses: '{quick} تحليلًا سريعًا + {deep} تحليلات معمّقة يوميًا',
        aiChatSearch: '{chat} رسالة دردشة ذكاء اصطناعي + {search} عمليات بحث مباشر يوميًا',
        toolPool: '{tools} تشغيلًا لأدوات الذكاء الاصطناعي يوميًا (رصيد مشترك)',
      },
      cta: 'احصل على Pro - {amount}$/شهريًا',
      ctaPlain: 'احصل على Pro',
    },
  },
  finalCta: { h2: 'هل أنت مستعد لقراءة الخريطة؟', sub: 'انضم إلى المتداولين الذين يرون السيولة قبل أن تتحرك.', cta: 'أنشئ حسابًا مجانيًا' },
  footer: {
    brandDesc: 'معلومات لحظية عن العملات الرقمية للمتداولين الأفراد - درجات الانضغاط، تنبيهات الحيتان، تحليل الذكاء الاصطناعي، والأحداث الاقتصادية الكلية في لوحة تحكم واحدة.',
    columns: { product: 'المنتج', analysis: 'التحليل', tools: 'الأدوات', account: 'الحساب' },
    links: {
      dashboard: 'لوحة التحكم', arena: 'AI Arena', briefing: 'الموجز', news: 'الأخبار',
      scanner: 'ماسح الإعدادات', liq: 'خريطة التصفية', funding: 'سجل معدل التمويل', correlation: 'الارتباط',
      journal: 'سجل التداول', calc: 'حاسبة حجم المركز', alerts: 'التنبيهات', hours: 'جلسات التداول',
      learn: 'تعلّم',
      signIn: 'تسجيل الدخول', createAccount: 'إنشاء حساب', pricing: 'الأسعار', about: 'من نحن', disclaimer: 'إخلاء المسؤولية',
      terms: 'شروط الاستخدام', privacy: 'سياسة الخصوصية', contact: 'اتصل بنا',
    },
    copyright: '© {year} LiquidityHQ · محتوى تعليمي فقط، وليس نصيحة مالية ·',
    fullDisclaimer: 'إخلاء المسؤولية الكامل',
    riskTitle: 'الإفصاح عن المخاطر',
    disclosureHeads: { educational: "للأغراض التعليمية", risk: "مخاطر التداول", advice: "ليست نصيحة استثمارية", ai: "تحليل الذكاء الاصطناعي", sources: "مصادر البيانات", affiliation: "لا ارتباط" },
    ack: 'باستخدامك LiquidityHQ، فإنك تقرّ بأنك تفهم وتوافق على {disclaimer} و{terms} و{privacy} الخاصة بنا.',
  },
};

/* RUSSIAN, TRANSLATED FROM THE ENGLISH ABOVE AND NOW LIVE (#1740).
 *
 * THIS PARAGRAPH SAID THE OPPOSITE UNTIL 2026-11-12, and it is corrected rather than deleted because
 * the stale version is what caused a defect. `ru` is in `SUPPORTED_LOCALES` (line 25) and in the
 * `dictionaries` map below, so `/ru` has been served for some time - but the pre-paint landing
 * redirect in components/RootDocument.tsx was written against this comment's three languages and
 * never gained /ru, so signed-in Russian visitors kept the flash it exists to remove (#1173). A
 * comment describing a state that has ended is not harmless: it is what the next reader checks
 * instead of the code.
 *
 * `ar` IS still held out, of both this map and `SUPPORTED_LOCALES`, and the type is what enforces it:
 * the map is keyed by `Locale`, so adding a language here without adding it to `SUPPORTED_LOCALES` is
 * a compile error rather than a half-released language. Adding one to `SUPPORTED_LOCALES` is what
 * makes its landing route real - and now also what puts it in the redirect's path list.
 *
 * WHY IT IS DRAFTED AT ALL. Russian already works throughout the APP - 2,416 `lhq_labels` rows live
 * since 2026-08-03 - and only the landing page is missing, because the landing is a separate
 * build-time-static system that does not read the label table. So this is the one piece standing
 * between a working Russian product and a Russian entry point.
 *
 * TRANSLATED WORD FOR WORD IN MEANING, WITH NO NEW CLAIMS. Every number, product name and limit is
 * the English one: 50 markets, 47 coins on the whale feed, 10+ sources, updated about every 5 minutes, 4h cooldown, the Pro price (lib/pricing.ts). The
 * `{quick}` `{deep}` `{chat}` `{search}` `{tools}` placeholders are untouched - they interpolate from
 * `lib/limits.ts` at render, so a hand-typed number here would be the per-locale drift #1152 removed.
 *
 * NOT REVIEWED BY A RUSSIAN SPEAKER. PM/DevOps holds translation sign-off (owner delegated, 2026-11-05)
 * and reviews all 107 strings before this is switched on. Until then it ships as dead code that
 * nothing imports, which is the safe state: wrong copy nobody can reach costs nothing, wrong copy on a
 * live page is worse than no page.
 *
 * Latin left as-is where Russian traders use it that way and the Korean dictionary does the same:
 * LiquidityHQ, Telegram, Binance, Bybit, BTC, DXY, S&P 500, ETF, GEX, CVD, RSI, EMA, FR, L/S. AI is ИИ, as in the app's own labels
 * (PM 2026-12-29), and Quick / Deep are «Быстрый» / «Глубокий», the names of the Arena's buttons. */
export const ru: LandingDict = {
  loadingSession: "Загрузка сессии…",
  ticker: { loading: 'Загрузка', unavailable: 'Недоступно', failedNote: 'Биржа не ответила. Повторяем попытку.', noneNote: 'В наших источниках нет цены для этого инструмента.', region: 'Цены в реальном времени' },
  liveRead: {
    start: 'Старт', title: 'Живой обзор', conf: 'Увер.',
    rows: { vwap: 'VWAP', oiTrend: 'Тренд OI', funding: 'Фандинг', cbPrem: 'Премия CB', oi1h: 'OI 1ч', setup: 'Сетап' },
    notes: { above: 'Выше', below: 'Ниже', nOf3: '{n} из 3 сигналов' },
    verdict: { bullish: 'Бычий', bearish: 'Медвежий', noRead: 'Пока нет сетапа' },
    levels: { entry: 'Вход', stop: 'Стоп', target: 'Цель' },
    oiTrend: { strong_up: 'Сильный рост', strong_down: 'Сильное падение', weak_up: 'Слабый рост', weak_down: 'Слабое падение' },
    funding: { heavyPos: 'Сильно положительный', mildPos: 'Слабо положительный', neutral: 'Нейтральный', mildNeg: 'Слабо отрицательный', heavyNeg: 'Сильно отрицательный' },
    setup: { noData: 'Нет данных', balanced: 'Баланс', squeeze: 'Перекос в шорты', flush: 'Перекос в лонги ↓' },
    oi1h: { spikeUp: 'Всплеск OI - рост', spikeDown: 'Всплеск OI - сокращение', stable: 'Стабильно', rising: 'Растёт', unwinding: 'Сокращается', newLongs: 'Новые лонги ▲', newShorts: 'Новые шорты ▼', shortCover: 'Закрытие шортов', longExits: 'Выход из лонгов' },
  },
  nav: { signIn: 'Войти', getStarted: 'Начать бесплатно', learn: 'Обучение' },
  hero: {
    badge: '50 рынков · Сигналы + оповещения',
    h1Line1: 'Читайте карту.',
    h1Line2: 'Смотрите, где сосредоточена ликвидность.',
    sub: 'Оценки сквиза, оповещения о китах, ИИ-анализ и макрособытия по 50 рынкам - всё в одной панели.',
    ctaPrimary: 'Начать бесплатно',
    ctaGhost: 'Посмотреть брифинг',
    newToTrading: 'Впервые в трейдинге? Начните со словаря',
    stats: { coins: 'Отслеживаемых рынков', scan: 'Сканирование в реальном времени', languages: 'Языков' },
  },
  features: {
    label: 'Что вы получаете',
    h2: 'Что вы получаете',
    sub: 'Сигналы, оповещения и анализ в реальном времени - каждый инструмент отвечает на один конкретный вопрос.',
    openLabel: 'Открыть',
    cards: [
      { title: 'ИИ-арена', desc: 'Живой график и ИИ-разбор выбранной монеты, сигналы рядом друг с другом.', pills: ['ИИ', 'Мультисигнал', '50 рынков'] },
      { title: 'Оповещения в Telegram', desc: 'Сообщение в Telegram, когда трейдеры скапливаются на одной стороне, кит торгует или выходит новость.', pills: ['Оповещения о сквизе', 'Сделки китов', 'Срочные новости'] },
      { title: 'Утренний брифинг', desc: 'Ежедневный обзор рынка: доля биткоина, доллар, акции, потоки ETF.', pills: ['Макрособытия', 'Потоки ETF', 'Горячие сетапы'] },
      { title: 'Лента новостей', desc: 'BBC, Al Jazeera, Fox News, Politico, CoinDesk, CoinTelegraph и другие - всё классифицировано и оценено. Срочные геополитические новости, которые двигают крипторынок.', pills: ['10+ источников', 'Автоклассификация', 'Проверка каждую минуту'] },
      { title: 'Трекер китов', desc: 'Крупные сделки по 47 монетам обновляются примерно каждые 5 минут, плюс оповещения в Telegram по 48 монетам по таймеру.', pills: ['Binance + Bybit', '47 монет', 'Оповещения в Telegram'] },
      { title: 'Торговые сессии', desc: 'Какая торговая сессия открыта сейчас и когда начнётся следующая, по вашему местному времени.', pills: ['Местное время', 'Онлайн', 'Окна сессий'] },
    ],
  },
  howItWorks: {
    label: 'Как это работает',
    h2: 'От сырых данных к ясной картине',
    steps: [
      { title: 'Выберите монеты', desc: 'Выберите из 50 рынков: мейджоры, альты, мемкоины и золото. Оценка сквиза считается по всем в реальном времени, пока приложение у вас открыто, а оповещения следят за выбранными вами монетами (до 10).' },
      { title: 'Запустите ИИ-анализ', desc: 'Откройте ИИ-арену, выберите монету, нажмите «Быстрый» или «Глубокий». ИИ читает десятки живых сигналов и даёт понятную картину того, куда склоняется рынок.' },
      { title: 'Подключите Telegram', desc: 'В Pro привяжите Telegram на странице оповещений. Дальше оповещения приходят сами.' },
    ],
  },
  pricing: {
    included: 'Включено', notIncluded: 'Не включено',
    perMonth: "/мес",
    trialLine: "Первый аккаунт получает Pro бесплатно на 14 дней, без карты.",
    label: 'Тарифы',
    h2: 'Начните бесплатно. Перейдите на Pro, когда будете готовы.',
    free: {
      name: 'Бесплатный', sub: 'Всегда бесплатно, без банковской карты',
      features: {
        dashboard: 'Панель + обзор рынка',
        briefing: 'Утренний брифинг',
        news: 'Лента новостей',
        scanner: 'Оценка сквиза по каждой отслеживаемой монете',
        charts: 'Графики + сигналы на таймфреймах от 30 минут и выше',
        strategySignals: "Сигналы стратегий по BTC, ETH и SOL",
        layersMajors: "Слои поддержки/сопротивления и ликвидаций на BTC, ETH, SOL",
        aiAnalyses: '{quick} быстрых + {deep} глубоких ИИ-разборов в день',
        aiChat: '{chat} сообщений ИИ-чата в день',
        telegram: 'Оповещения в Telegram',
        priceAlerts: 'Оповещения о цене',
      },
      cta: 'Начать бесплатно',
    },
    pro: {
      badge: 'Рекомендуем', name: 'Pro', sub: 'Все функции открыты, щедрые дневные лимиты',
      features: {
        everythingFree: 'Всё, что входит в бесплатный тариф',
        fastTimeframes: 'Сигналы на графиках 1, 5 и 15 минут',
        strategiesAll: "15 стратегий на графике (несколько требуют данных по фьючерсам или определённых таймфреймов)",
        layersAll: "Слои поддержки/сопротивления и кластеров ликвидаций на каждой монете",
        aiSettings: "Быстрый и Глубокий разборы используют вашу стратегию и настройки индикаторов",
        confluence: 'Оценка совпадения сигналов, поток ордеров и детектор поглощения',
        onchainMacro: 'ИИ-анализ ончейн-данных и глобального макро',
        telegram: "Оповещения в Telegram: все типы сигналов, тихие часы, пауза, отключение по типу",
        unlimitedAlerts: 'До 50 активных оповещений о цене',
        aiAnalyses: '{quick} быстрых + {deep} глубоких ИИ-разборов в день',
        aiChatSearch: '{chat} сообщений ИИ-чата + {search} веб-поисков в день',
        toolPool: '{tools} запусков ИИ-инструментов в день, общий лимит на все инструменты анализа',
      },
      cta: 'Получить Pro - {price}/мес',
      ctaPlain: 'Получить Pro',
    },
  },
  finalCta: { h2: 'Готовы читать карту?', sub: 'Бесплатно, без банковской карты.', cta: 'Создать бесплатный аккаунт' },
  footer: {
    brandDesc: 'Живая крипто-аналитика для частных трейдеров - оценки сквиза, оповещения о китах, ИИ-анализ и макрособытия в одной панели.',
    columns: { product: 'Продукт', analysis: 'Анализ', tools: 'Инструменты', account: 'Аккаунт' },
    links: {
      dashboard: 'Панель', arena: 'ИИ-арена', briefing: 'Брифинг', news: 'Новости',
      scanner: 'Сканер сетапов', liq: 'Карта ликвидаций', funding: 'История фандинга', correlation: 'Корреляция',
      journal: 'Дневник сделок', calc: 'Расчёт позиции', alerts: 'Оповещения', hours: 'Торговые сессии',
      learn: 'Обучение',
      signIn: 'Войти', createAccount: 'Создать аккаунт', pricing: 'Тарифы', about: 'О нас', disclaimer: 'Отказ от ответственности',
      terms: 'Условия использования', privacy: 'Политика конфиденциальности', contact: 'Контакты',
    },
    copyright: '© {year} LiquidityHQ · Только образовательный контент, не финансовая рекомендация ·',
    fullDisclaimer: 'Полный отказ от ответственности',
    riskTitle: 'Раскрытие рисков',
    notices: [
      { label: 'Образовательная цель', text: 'Весь контент - сигналы, оценки, оповещения и ИИ-комментарии - носит только информационный характер. Ничто не является рекомендацией покупать, продавать или удерживать какой-либо актив.' },
      { label: 'Риск торговли', text: 'Торговля криптовалютой связана со значительным риском. Цены волатильны, плечо увеличивает убытки, а большинство активных трейдеров теряют деньги. Торгуйте только теми средствами, которые можете позволить себе потерять.' },
      { label: 'Не инвестиционный совет', text: 'Мы не являемся зарегистрированным инвестиционным советником, не совершаем сделки и не храним средства клиентов. Вы несёте полную ответственность за свои торговые решения. Перед любым инвестиционным решением проконсультируйтесь с лицензированным специалистом.' },
      { label: 'Источники данных', text: 'Данные о ценах, фандинге и открытом интересе берутся с Binance и Bybit, новости - из Finnhub, индекс страха и жадности - из Alternative.me. Мы не гарантируем точность, полноту и доступность сторонних источников.' },
      { label: 'Нет связи с биржами', text: 'LiquidityHQ не связан с упомянутыми здесь биржами и поставщиками данных, не одобрен и не спонсируется ими. Все товарные знаки принадлежат их владельцам.' },
    ],
    disclosureHeads: { educational: "Образовательная цель", risk: "Торговые риски", advice: "Не инвестиционная рекомендация", ai: "Анализ ИИ", sources: "Источники данных", affiliation: "Отсутствие аффилированности" },
    ack: 'Используя LiquidityHQ, вы подтверждаете, что понимаете и принимаете наши {disclaimer}, {terms} и {privacy}.',
  },
};

/* `ar` AND `ru` are deliberately absent, and the type is what enforces that: this
   is keyed by `Locale`, so adding either translation here without also adding it
   to SUPPORTED_LOCALES is a compile error rather than a half-released language.
   Both dictionaries are exported above and untouched.
     ar - withdrawn by owner decision #138: RTL is unimplemented, so Arabic text
          rendered in a left-to-right layout. Not a translation gap.
     ru - SWITCHED ON 2026-11-08 after PM/DevOps reviewed all 107 strings and
          returned nine edits (#1740). It is listed above and in the map below,
          so /ru now renders. Four places had to move together - see the
          hreflang comment in app/(main)/page.tsx. */
export const dictionaries: Record<Locale, LandingDict> = { en, ko, zh, ru };

export function getDictionary(locale: string): LandingDict {
  return isSupportedLocale(locale) ? dictionaries[locale] : dictionaries.en;
}
