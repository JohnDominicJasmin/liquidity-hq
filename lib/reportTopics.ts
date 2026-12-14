import type { LabelKey } from '@/lib/labelKeys';

/* The topics a "Report a problem" link can preset (142gb, 142gc): the link carries one in the address, the form shows it and sends it, and the server accepts only these. */
export const REPORT_TOPICS = ['billing', 'security', 'accessibility', 'status'] as const;
export type ReportTopic = (typeof REPORT_TOPICS)[number];

export const REPORT_TOPIC_LABEL_KEYS: Record<ReportTopic, LabelKey> = {
  billing: 'REPORT_PROBLEM_TOPIC_BILLING',
  security: 'REPORT_PROBLEM_TOPIC_SECURITY',
  accessibility: 'REPORT_PROBLEM_TOPIC_ACCESSIBILITY',
  status: 'REPORT_PROBLEM_TOPIC_STATUS',
};

export function parseReportTopic(v: unknown): ReportTopic | '' {
  return typeof v === 'string' && (REPORT_TOPICS as readonly string[]).includes(v) ? (v as ReportTopic) : '';
}
