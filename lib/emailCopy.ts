/* THE CUSTOMER EMAILS IN THE ACCOUNT'S LANGUAGE (#2962 item 142aj part 2, PM 2026-12-09). The welcome, trial-ending and suspension emails were English only, also for Korean, Chinese, Russian and Arabic accounts.
 *
 * The text lives here, in code, and not in the label tables: these are sent by the server (a cron and two routes) and the label tables are read through the browser's provider. The language is the one the
 * customer chose in Settings (lhq_user_settings.language, read by lib/accountLocale.ts); an account with none, or a language not listed here, gets English.
 *
 * `{when}` and the other braces are filled by the sender. Every string is plain text; the senders put it in the same HTML as before, escaping only what a person typed (the ban reason and the address). */
export type EmailLocale = 'en' | 'ko' | 'zh' | 'ru' | 'ar';
export const EMAIL_LOCALES: readonly EmailLocale[] = ['en', 'ko', 'zh', 'ru', 'ar'];

/** The email language for a stored setting: one of the five, else English. */
export function emailLocale(raw: unknown): EmailLocale {
  return typeof raw === 'string' && (EMAIL_LOCALES as readonly string[]).includes(raw) ? raw as EmailLocale : 'en';
}

/** Arabic reads right to left. */
export function emailDir(l: EmailLocale): 'rtl' | 'ltr' { return l === 'ar' ? 'rtl' : 'ltr'; }

export interface WelcomeCopy { subject: string; title: string; ready: string; jumpIn: string; reply: string }
export interface TrialCopy {
  tomorrow: string; inDays: (n: number) => string;
  subject: (app: string, when: string) => string; title: (when: string) => string;
  intro: string; items: readonly string[]; limits: string; keepPro: string; noAction: string;
}
export interface BanCopy { subject: (app: string) => string; title: string; body: (app: string, to: string) => string; reason: string; mistake: string }

/* The welcome text names the trial length and the AI limits as the app says them (FAQ, Upgrade): 14 days of Pro, the same daily AI limits as Free. `ready` carries <b> around the 14 days. */
export const WELCOME: Record<EmailLocale, WelcomeCopy> = {
  en: { subject: 'Welcome to {app}', title: 'Welcome to {app}',
    ready: "Your account is ready. You've got <b>14 days of Pro</b>: every Pro signal, timeframe and tool. The daily AI limits during the trial are the same as on the Free plan.",
    jumpIn: 'Jump in:', reply: 'Questions or feedback - just reply to this email.' },
  ko: { subject: '{app}에 오신 것을 환영합니다', title: '{app}에 오신 것을 환영합니다',
    ready: '계정이 준비되었습니다. <b>14일 동안 Pro</b>를 쓰실 수 있습니다: 모든 Pro 신호, 시간대, 도구. 체험 중 하루 AI 한도는 무료 플랜과 같습니다.',
    jumpIn: '바로 시작하기:', reply: '질문이나 의견이 있으면 이 이메일에 답장해 주세요.' },
  zh: { subject: '欢迎使用 {app}', title: '欢迎使用 {app}',
    ready: '您的账户已就绪。您可以使用 <b>14 天 Pro</b>：所有 Pro 信号、周期和工具。试用期间每日 AI 额度与免费版相同。',
    jumpIn: '立即开始：', reply: '有问题或建议，直接回复这封邮件即可。' },
  ru: { subject: 'Добро пожаловать в {app}', title: 'Добро пожаловать в {app}',
    ready: 'Ваш аккаунт готов. У вас <b>14 дней Pro</b>: все сигналы, таймфреймы и инструменты Pro. Дневные лимиты AI в пробный период такие же, как на бесплатном тарифе.',
    jumpIn: 'Начать:', reply: 'Вопросы или отзывы - просто ответьте на это письмо.' },
  ar: { subject: 'مرحبًا بك في {app}', title: 'مرحبًا بك في {app}',
    ready: 'حسابك جاهز. لديك <b>14 يومًا من Pro</b>: كل إشارات Pro والأطر الزمنية والأدوات. حدود الذكاء الاصطناعي اليومية خلال التجربة هي نفسها في الخطة المجانية.',
    jumpIn: 'ابدأ الآن:', reply: 'للأسئلة أو الملاحظات، ردّ على هذه الرسالة.' },
};

/* The list is what actually locks when the trial ends (audited against the LockedFeatureCard call sites and GATED_TFS): the 12 AI tools of lib/limits.ts ExtraTool, the Confluence Score, the fast
   timeframes, on-chain scores with macro context and Dry Powder, Telegram and push alerts, price alerts. Backtesting is not listed: that page is blocked, so there is nothing to keep (142be). */
export const TRIAL: Record<EmailLocale, TrialCopy> = {
  en: { tomorrow: 'tomorrow', inDays: n => `in ${n} days`,
    subject: (app, when) => `Your ${app} Pro trial ends ${when}`, title: when => `Your Pro trial ends ${when}`,
    intro: 'Your account stays open and free after that - but these go back to locked:',
    items: ['The 12 AI analysis tools', 'The Confluence Score', 'Fast timeframes (1 minute, 5 minute, 15 minute)', 'On-chain scores, macro context, and Dry Powder', 'Telegram and push alerts', 'Price alerts'],
    limits: 'Your daily Quick and Deep reads, chat and briefings do not change: the trial already uses the same limits as the Free plan.',
    keepPro: 'Keep Pro:', noAction: 'Not for you? No action needed - nothing will be charged.' },
  ko: { tomorrow: '내일', inDays: n => `${n}일 후`,
    subject: (app, when) => `${app} Pro 체험이 ${when} 끝납니다`, title: when => `Pro 체험이 ${when} 끝납니다`,
    intro: '그 후에도 계정은 열려 있고 무료입니다. 다만 아래 기능은 다시 잠깁니다:',
    items: ['AI 분석 도구 12개', '컨플루언스 점수', '빠른 시간대 (1분, 5분, 15분)', '온체인 점수, 거시 정보, 드라이 파우더', '텔레그램과 푸시 알림', '가격 알림'],
    limits: '하루 Quick·Deep 분석, 채팅, 브리핑 한도는 그대로입니다: 체험 중에도 이미 무료 플랜과 같은 한도를 씁니다.',
    keepPro: 'Pro 유지하기:', noAction: '필요 없다면 아무것도 하지 않으셔도 됩니다. 요금은 청구되지 않습니다.' },
  zh: { tomorrow: '明天', inDays: n => `${n} 天后`,
    subject: (app, when) => `您的 ${app} Pro 试用将于${when}结束`, title: when => `Pro 试用将于${when}结束`,
    intro: '之后您的账户仍然开放且免费，但以下功能会重新锁定：',
    items: ['12 个 AI 分析工具', '共振评分', '快速周期（1 分钟、5 分钟、15 分钟）', '链上评分、宏观背景和 Dry Powder', 'Telegram 与推送提醒', '价格提醒'],
    limits: '每日 Quick 与 Deep 分析、聊天和简报的额度不变：试用期间已经使用与免费版相同的额度。',
    keepPro: '保留 Pro：', noAction: '不需要？无需任何操作，不会扣费。' },
  ru: { tomorrow: 'завтра', inDays: n => `через ${n} дн.`,
    subject: (app, when) => `Пробный период Pro в ${app} закончится ${when}`, title: when => `Пробный период Pro закончится ${when}`,
    intro: 'После этого аккаунт останется открытым и бесплатным, но вот что снова заблокируется:',
    items: ['12 AI-инструментов анализа', 'Confluence Score', 'Быстрые таймфреймы (1, 5 и 15 минут)', 'Ончейн-оценки, макроконтекст и Dry Powder', 'Оповещения в Telegram и push', 'Ценовые оповещения'],
    limits: 'Дневные лимиты Quick и Deep, чата и брифингов не меняются: в пробный период уже действуют те же лимиты, что и на бесплатном тарифе.',
    keepPro: 'Сохранить Pro:', noAction: 'Не нужно? Ничего делать не требуется - списаний не будет.' },
  ar: { tomorrow: 'غدًا', inDays: n => `بعد ${n} أيام`,
    subject: (app, when) => `تنتهي تجربة Pro في ${app} ${when}`, title: when => `تنتهي تجربة Pro ${when}`,
    intro: 'يبقى حسابك مفتوحًا ومجانيًا بعد ذلك، لكن هذه الميزات ستُقفل من جديد:',
    items: ['12 أداة تحليل بالذكاء الاصطناعي', 'درجة التوافق', 'الأطر الزمنية السريعة (دقيقة و5 دقائق و15 دقيقة)', 'درجات السلسلة والسياق الكلي وDry Powder', 'تنبيهات Telegram والإشعارات', 'تنبيهات الأسعار'],
    limits: 'حدود قراءات Quick وDeep اليومية والدردشة والملخصات لا تتغير: التجربة تستخدم أصلًا حدود الخطة المجانية نفسها.',
    keepPro: 'احتفظ بـ Pro:', noAction: 'لا يناسبك؟ لا حاجة لأي إجراء - لن يُخصم أي مبلغ.' },
};

/* `to` is escaped by the sender before it reaches `body`. */
export const BAN: Record<EmailLocale, BanCopy> = {
  en: { subject: app => `Your ${app} account has been suspended`, title: 'Account suspended',
    body: (app, to) => `Your ${app} account (<b>${to}</b>) has been suspended and can no longer sign in.`, reason: 'Reason:', mistake: 'If you believe this is a mistake, reply to this email.' },
  ko: { subject: app => `${app} 계정이 정지되었습니다`, title: '계정 정지',
    body: (app, to) => `${app} 계정(<b>${to}</b>)이 정지되어 더 이상 로그인할 수 없습니다.`, reason: '사유:', mistake: '잘못된 조치라고 생각하시면 이 이메일에 답장해 주세요.' },
  zh: { subject: app => `您的 ${app} 账户已被暂停`, title: '账户已暂停',
    body: (app, to) => `您的 ${app} 账户（<b>${to}</b>）已被暂停，无法再登录。`, reason: '原因：', mistake: '如果您认为这是错误，请回复这封邮件。' },
  ru: { subject: app => `Ваш аккаунт ${app} приостановлен`, title: 'Аккаунт приостановлен',
    body: (app, to) => `Ваш аккаунт ${app} (<b>${to}</b>) приостановлен, войти в него больше нельзя.`, reason: 'Причина:', mistake: 'Если вы считаете, что это ошибка, ответьте на это письмо.' },
  ar: { subject: app => `تم تعليق حسابك في ${app}`, title: 'تم تعليق الحساب',
    body: (app, to) => `تم تعليق حسابك في ${app} (<b>${to}</b>) ولم يعد بالإمكان تسجيل الدخول.`, reason: 'السبب:', mistake: 'إذا كنت تعتقد أن هذا خطأ، ردّ على هذه الرسالة.' },
};
