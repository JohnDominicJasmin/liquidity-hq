import defaults from './labelDefaults.en.json';

/* THE AI-PROCESSOR DISCLOSURE, READ FROM ITS ONE SOURCE (#1185, PM). The landing page and the platform footer each hardcoded their own copy of "LiquidityAI is powered by xAI Grok...", a vendor mention outside the four legal keys that would go stale if the engine switch (#2235) is ever turned on. The legal key DISCLAIMER_SECTION_AI_ANALYSIS_BODY is the one place the wording lives; the footer reads it through t(), and the landing page (which takes its copy as a prop, not from the label table) gets the shipped default of that key from this module. SERVER ONLY: import it from a server page and pass it down, never from a client component, so the label file does not ship in the landing bundle. The landing's own copy in ko, zh and ru is machine-translated (owner, 2026-12-09: "Translations: YES", the footer risk sentence and the machine-translated legal text; Arabic follows when it is switched on): see aiAnalysisBodyFor below. The processor's name stays exact in every language. */
export const AI_ANALYSIS_BODY: string = (defaults as Record<string, string>).DISCLAIMER_SECTION_AI_ANALYSIS_BODY;

/* THE SAME SENTENCE ON THE KO, ZH, RU AND AR LANDINGS (PM 2026-12-22, from QA's language audit): the three landings showed it in English. These are the wording the label table already carries for the Disclaimer page (DISCLAIMER_SECTION_AI_ANALYSIS_BODY), with the processor's name taken OUT of them and read from the English default above, so the name still lives in one place. */
const AI_ANALYSIS_BODY_BY_LOCALE: Record<string, string> = {
  ko: 'LiquidityAI 기능(퀵 리서치, 딥 리서치, 자동 알림 코멘터리)은 제3자 대규모 언어 모델({processor})에 의해 생성됩니다. AI 출력은 불완전하거나, 오래되었거나, 단순히 틀릴 수 있으며 거래 결정의 유일한 근거가 되어서는 안 됩니다. 항상 함께 제공되는 원본 데이터로 확인하세요.',
  zh: 'LiquidityAI 功能(快速研究、深度研究及自动提醒评论)由第三方大语言模型({processor})生成。AI 输出可能不完整、过时甚至错误,不应作为交易决策的唯一依据,请务必与旁边显示的原始数据进行核对。',
  ru: 'Функции LiquidityAI (быстрое исследование, глубокое исследование и автоматические комментарии к оповещениям) создаются сторонней большой языковой моделью ({processor}). Ответ ИИ может быть неполным, устаревшим или просто неверным и никогда не должен быть единственным основанием для торгового решения. Всегда сверяйте его с исходными данными, показанными рядом.',
  ar: 'ميزات LiquidityAI (البحث السريع، البحث المعمّق، والتعليقات الآلية على التنبيهات) مولّدة بواسطة نموذج لغوي كبير تابع لطرف ثالث ({processor}). قد تكون مخرجات الذكاء الاصطناعي ناقصة أو قديمة أو خاطئة، ولا يجب أن تكون أبداً الأساس الوحيد لأي قرار تداولي. تحقق دائماً من البيانات الخام المعروضة إلى جانبها.',
};
const AI_PROCESSOR_NAME: string = /language model \(([^()]+)\)/.exec(AI_ANALYSIS_BODY)?.[1] ?? '';
/** The disclosure for a landing's language; English for any language without its own wording, and English if the processor's name cannot be read from the default (never a sentence with a hole in it). */
export function aiAnalysisBodyFor(locale: string): string {
  const own = AI_ANALYSIS_BODY_BY_LOCALE[locale];
  return own && AI_PROCESSOR_NAME ? own.replace('{processor}', AI_PROCESSOR_NAME) : AI_ANALYSIS_BODY;
}
