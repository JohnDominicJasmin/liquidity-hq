/* ROW 312: THE UNSUBSCRIBE PAGE IN THE READER'S LANGUAGE (app/api/email/unsubscribe). The words of all four languages ship here, so the page answers in its
 * language even when the label table cannot be read; a label row that exists for that language wins (edited in the label table later). The language
 * comes from the link's `l` only, and only as one of our four codes; anything else reads English. Server only. */
import { getLabels } from './labelsServer.ts';

export type UnsubLang = 'en' | 'ko' | 'zh' | 'ru';
export type UnsubKey = keyof typeof SHIPPED['en'];

export const SHIPPED = {
  "en": {
    "EMAIL_UNSUB_PAGE_TITLE": "Email preferences",
    "EMAIL_UNSUB_BAD_TITLE": "This link is not valid",
    "EMAIL_UNSUB_BAD_BODY": "Open the link in our email again, or turn product emails off in {settings}.",
    "EMAIL_UNSUB_SETTINGS_LINK": "Settings",
    "EMAIL_UNSUB_ASK_TITLE": "Unsubscribe from product emails?",
    "EMAIL_UNSUB_ASK_BODY": "You will stop getting our welcome and trial emails. Emails about your payment or account are still sent.",
    "EMAIL_UNSUB_BUTTON": "Unsubscribe",
    "EMAIL_UNSUB_BUTTON_AGAIN": "Subscribe again",
    "EMAIL_UNSUB_TOO_MANY_TITLE": "Too many tries",
    "EMAIL_UNSUB_TOO_MANY_BODY": "Press the button again in a minute.",
    "EMAIL_UNSUB_FAILED_TITLE": "We could not save that",
    "EMAIL_UNSUB_FAILED_BODY": "Your choice has not changed.",
    "EMAIL_UNSUB_AGAIN_TITLE": "You are subscribed again",
    "EMAIL_UNSUB_AGAIN_BODY": "You will get our product emails.",
    "EMAIL_UNSUB_DONE_TITLE": "You are unsubscribed",
    "EMAIL_UNSUB_DONE_BODY": "You will not get our product emails. Emails about your payment or account are still sent."
  },
  "ko": {
    "EMAIL_UNSUB_PAGE_TITLE": "이메일 설정",
    "EMAIL_UNSUB_BAD_TITLE": "이 링크는 유효하지 않습니다",
    "EMAIL_UNSUB_BAD_BODY": "이메일의 링크를 다시 열거나, {settings}에서 제품 이메일을 끄세요.",
    "EMAIL_UNSUB_SETTINGS_LINK": "설정",
    "EMAIL_UNSUB_ASK_TITLE": "제품 이메일 수신을 해지할까요?",
    "EMAIL_UNSUB_ASK_BODY": "환영 이메일과 체험판 이메일을 더 이상 받지 않습니다. 결제나 계정에 관한 이메일은 계속 발송됩니다.",
    "EMAIL_UNSUB_BUTTON": "수신 해지",
    "EMAIL_UNSUB_BUTTON_AGAIN": "다시 구독",
    "EMAIL_UNSUB_TOO_MANY_TITLE": "시도가 너무 많습니다",
    "EMAIL_UNSUB_TOO_MANY_BODY": "1분 후에 버튼을 다시 누르세요.",
    "EMAIL_UNSUB_FAILED_TITLE": "저장하지 못했습니다",
    "EMAIL_UNSUB_FAILED_BODY": "선택은 바뀌지 않았습니다.",
    "EMAIL_UNSUB_AGAIN_TITLE": "다시 구독되었습니다",
    "EMAIL_UNSUB_AGAIN_BODY": "제품 이메일을 받게 됩니다.",
    "EMAIL_UNSUB_DONE_TITLE": "수신이 해지되었습니다",
    "EMAIL_UNSUB_DONE_BODY": "제품 이메일은 더 이상 받지 않습니다. 결제나 계정에 관한 이메일은 계속 발송됩니다."
  },
  "zh": {
    "EMAIL_UNSUB_PAGE_TITLE": "电子邮件设置",
    "EMAIL_UNSUB_BAD_TITLE": "此链接无效",
    "EMAIL_UNSUB_BAD_BODY": "请重新打开我们邮件中的链接，或在{settings}中关闭产品邮件。",
    "EMAIL_UNSUB_SETTINGS_LINK": "设置",
    "EMAIL_UNSUB_ASK_TITLE": "要退订产品邮件吗？",
    "EMAIL_UNSUB_ASK_BODY": "您将不再收到我们的欢迎邮件和试用邮件。有关付款或账户的邮件仍会发送。",
    "EMAIL_UNSUB_BUTTON": "退订",
    "EMAIL_UNSUB_BUTTON_AGAIN": "重新订阅",
    "EMAIL_UNSUB_TOO_MANY_TITLE": "尝试次数过多",
    "EMAIL_UNSUB_TOO_MANY_BODY": "请一分钟后再按一次按钮。",
    "EMAIL_UNSUB_FAILED_TITLE": "我们无法保存此设置",
    "EMAIL_UNSUB_FAILED_BODY": "您的选择没有改变。",
    "EMAIL_UNSUB_AGAIN_TITLE": "您已重新订阅",
    "EMAIL_UNSUB_AGAIN_BODY": "您将收到我们的产品邮件。",
    "EMAIL_UNSUB_DONE_TITLE": "您已退订",
    "EMAIL_UNSUB_DONE_BODY": "您将不再收到我们的产品邮件。有关付款或账户的邮件仍会发送。"
  },
  "ru": {
    "EMAIL_UNSUB_PAGE_TITLE": "Настройки писем",
    "EMAIL_UNSUB_BAD_TITLE": "Эта ссылка недействительна",
    "EMAIL_UNSUB_BAD_BODY": "Откройте ссылку из нашего письма ещё раз или отключите письма о продукте в разделе {settings}.",
    "EMAIL_UNSUB_SETTINGS_LINK": "Настройки",
    "EMAIL_UNSUB_ASK_TITLE": "Отписаться от писем о продукте?",
    "EMAIL_UNSUB_ASK_BODY": "Вы перестанете получать приветственные письма и письма о пробном периоде. Письма об оплате и аккаунте по-прежнему будут приходить.",
    "EMAIL_UNSUB_BUTTON": "Отписаться",
    "EMAIL_UNSUB_BUTTON_AGAIN": "Подписаться снова",
    "EMAIL_UNSUB_TOO_MANY_TITLE": "Слишком много попыток",
    "EMAIL_UNSUB_TOO_MANY_BODY": "Нажмите кнопку ещё раз через минуту.",
    "EMAIL_UNSUB_FAILED_TITLE": "Не удалось сохранить",
    "EMAIL_UNSUB_FAILED_BODY": "Ваш выбор не изменился.",
    "EMAIL_UNSUB_AGAIN_TITLE": "Вы снова подписаны",
    "EMAIL_UNSUB_AGAIN_BODY": "Вы будете получать письма о продукте.",
    "EMAIL_UNSUB_DONE_TITLE": "Вы отписаны",
    "EMAIL_UNSUB_DONE_BODY": "Вы больше не будете получать письма о продукте. Письма об оплате и аккаунте по-прежнему будут приходить."
  }
} as const;

/** The page's language from the link's `l`: exactly ko, zh or ru, else English (an old link has none). */
export function unsubLang(l: string | null | undefined): UnsubLang {
  return l === 'ko' || l === 'zh' || l === 'ru' ? l : 'en';
}

const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));

/** The words for one language, HTML-escaped: the label table's row for that language when it is read within `waitMs`, else the shipped word. Never throws. */
export async function unsubWords(lang: UnsubLang, waitMs = 1500): Promise<(key: UnsubKey, html?: Record<string, string>) => string> {
  let table: Record<string, string> = {};
  try {
    const got = await Promise.race([getLabels(lang), new Promise<null>(r => setTimeout(() => r(null), waitMs))]);
    if (got) table = got.data;
  } catch { /* the shipped words */ }
  return (key, html) => {
    const row = table[key];
    const text = esc(typeof row === 'string' && row.trim() ? row : SHIPPED[lang][key]);
    return html ? text.replace(/\{(\w+)\}/g, (whole, n: string) => (n in html ? html[n] : whole)) : text;
  };
}
