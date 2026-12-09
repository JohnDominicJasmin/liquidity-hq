import type { Locale } from '@/lib/i18n/dictionaries';

/* The title and description a search result shows for the translated landing pages (/ko, /zh, /ru), written with the words a trader types in that language
   (liquidation map, funding rate, squeeze signal, open interest, whales) instead of the page's slogan, which says nothing a search can match. The English page keeps
   the root layout's. Under 60 characters with the brand so a result does not cut it; no full stop in a title. Keep these in step with the headline words in
   lib/i18n/dictionaries.ts only in meaning, not in wording. */
export const LANDING_SEO: Partial<Record<Locale, { title: string; description: string }>> = {
  ko: {
    title: "암호화폐 청산 지도, 펀딩비, 스퀴즈 알림 - LiquidityHQ",
    description: "암호화폐 청산 지도, 펀딩비, 미결제약정, 고래 거래, 스퀴즈 시그널을 한곳에서 확인하고 보고 있는 차트의 AI 분석까지 받아보세요",
  },
  zh: {
    title: "加密货币清算地图、资金费率、挤压信号 - LiquidityHQ",
    description: "查看加密货币清算地图、资金费率、持仓量、巨鲸交易和挤压信号,并获得对你正在看的图表的 AI 解读",
  },
  ru: {
    title: "Карта ликвидаций, фандинг, сквизы в крипте - LiquidityHQ",
    description: "Карта ликвидаций, ставки финансирования (фандинг), открытый интерес, сделки китов и сигналы о сквизах, плюс AI-разбор графика, который вы смотрите",
  },
};
