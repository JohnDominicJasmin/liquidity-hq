import type { LabelKey } from '@/lib/labelKeys';
import { isHiddenRoute } from './hiddenRoutes.ts';

/* The pages a Help or FAQ answer tells the visitor to go to (142gd), as links under the answer, named with the navigation's own words so no new text is needed in any
   language. Keyed by the question's id on each page. An answer not listed names no page. */
export type AnswerLink = { href: string; labelKey: LabelKey };

const DESK: AnswerLink = { href: '/dashboard', labelKey: 'TNAV_DESK_LABEL' };
const ALERTS: AnswerLink = { href: '/alerts', labelKey: 'TNAV_ALERTS_LABEL' };
const ARENA: AnswerLink = { href: '/arena', labelKey: 'TNAV_ARENA_LABEL' };
const SETTINGS: AnswerLink = { href: '/settings', labelKey: 'TNAV_SETTINGS_LABEL' };

const ALL_HELP_ANSWER_LINKS: Record<string, AnswerLink[]> = {
  start: [DESK],
  'first-look': [{ href: '/scanner', labelKey: 'TNAV_SCAN_LABEL' }, { href: '/liq', labelKey: 'TNAV_LIQ_LABEL' }],
  'set-alerts': [ALERTS, ARENA],
  telegram: [ALERTS],
  mute: [ALERTS],
  sizing: [{ href: '/calc', labelKey: 'TNAV_CALC_LABEL' }],
  password: [SETTINGS],
  language: [SETTINGS],
};

/* A hidden page (lib/hiddenRoutes.ts) is never linked; an answer left with no link names no page. */
export const HELP_ANSWER_LINKS: Record<string, AnswerLink[]> = Object.fromEntries(
  Object.entries(ALL_HELP_ANSWER_LINKS).map(([id, links]) => [id, links.filter(l => !isHiddenRoute(l.href))] as const).filter(([, links]) => links.length > 0),
);

export const FAQ_ANSWER_LINKS: Record<string, AnswerLink[]> = {
  'free-vs-pro': [DESK, { href: '/briefing', labelKey: 'TNAV_BRIEFING_LABEL' }, { href: '/news', labelKey: 'TNAV_NEWS_LABEL' }],
  'cancel-plan': [SETTINGS],
  'telegram-setup': [ALERTS],
  'alert-mismatch': [ALERTS, ARENA],
  'mute-alerts': [ALERTS],
  'alert-tf-cap': [ALERTS, ARENA],
};
