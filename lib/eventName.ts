import type { LabelKey } from '@/lib/labelKeys';

/* CALENDAR EVENT NAMES IN THE READER'S LANGUAGE (#1185 item 74). The calendar sends English names (app/api/econ-calendar), which stay the
   data: keys, de-duplication and the AI's context use them. Only what is drawn goes through here; a name not listed is shown as sent. */
const KEYS: Record<string, LabelKey> = {
  'FOMC Rate Decision': 'ECON_EVENT_FOMC',
  'Nonfarm Payrolls (NFP)': 'ECON_EVENT_NFP',
  'Consumer Price Index (CPI) MoM': 'ECON_EVENT_CPI',
  'Producer Price Index (PPI)': 'ECON_EVENT_PPI',
  'Personal Consumption Expenditures (PCE)': 'ECON_EVENT_PCE',
  'Gross Domestic Product (GDP)': 'ECON_EVENT_GDP',
  'Retail Sales': 'ECON_EVENT_RETAIL',
  'Fed Speaker': 'ECON_EVENT_FED',
};

export function eventName(name: string, t: (key: LabelKey) => string): string {
  const key = KEYS[name];
  return key ? t(key) : name;
}
