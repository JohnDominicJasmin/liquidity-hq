import type { LabelKey } from './labelKeys.ts';

/* THE NEWS PAGE'S WAR AND GEOPOLITICS TAGS AND NOTES, AND THE EVENTS TABLE'S ONE-LINE NOTES (#1185 item 74).
   lib/classify.ts stays the English source and the matcher (it is also read by the ingest route and the AI prompts); these map each English tag or
   event type to the label that carries its translation. One not listed here shows its English, so a new tag added in classify.ts is never blank. */
export const GEO_TAG_KEYS: Record<string, LabelKey> = {
  'FED SPEECH': 'NEWS_GEO_TAG_FED_SPEECH',
  'TRUMP/TARIFF': 'NEWS_GEO_TAG_TRUMP_TARIFF',
  'GEOPOLITICAL': 'NEWS_GEO_TAG_GEOPOLITICAL',
  'SHIPPING/BLOCKADE': 'NEWS_GEO_TAG_SHIPPING_BLOCKADE',
  'ENERGY/CYBER': 'NEWS_GEO_TAG_ENERGY_CYBER',
  'OPEC': 'NEWS_GEO_TAG_OPEC',
  'CRYPTO REG': 'NEWS_GEO_TAG_CRYPTO_REG',
  'MACRO SUMMIT': 'NEWS_GEO_TAG_MACRO_SUMMIT',
  'TAIWAN/CHINA': 'NEWS_GEO_TAG_TAIWAN_CHINA',
};

export const GEO_NOTE_KEYS: Record<string, LabelKey> = {
  'FED SPEECH': 'NEWS_GEO_NOTE_FED_SPEECH',
  'TRUMP/TARIFF': 'NEWS_GEO_NOTE_TRUMP_TARIFF',
  'GEOPOLITICAL': 'NEWS_GEO_NOTE_GEOPOLITICAL',
  'SHIPPING/BLOCKADE': 'NEWS_GEO_NOTE_SHIPPING_BLOCKADE',
  'ENERGY/CYBER': 'NEWS_GEO_NOTE_ENERGY_CYBER',
  'OPEC': 'NEWS_GEO_NOTE_OPEC',
  'CRYPTO REG': 'NEWS_GEO_NOTE_CRYPTO_REG',
  'MACRO SUMMIT': 'NEWS_GEO_NOTE_MACRO_SUMMIT',
  'TAIWAN/CHINA': 'NEWS_GEO_NOTE_TAIWAN_CHINA',
};

/** By the event type lib/classify.ts ECON_NOTES is keyed on. FED reads the same sentence as the Fed speech tag. */
export const ECON_NOTE_KEYS: Record<string, LabelKey> = {
  FOMC: 'NEWS_ECON_NOTE_FOMC',
  CPI: 'NEWS_ECON_NOTE_CPI',
  PPI: 'NEWS_ECON_NOTE_PPI',
  NFP: 'NEWS_ECON_NOTE_NFP',
  PCE: 'NEWS_ECON_NOTE_PCE',
  GDP: 'NEWS_ECON_NOTE_GDP',
  FED: 'NEWS_GEO_NOTE_FED_SPEECH',
  OPTIONS: 'NEWS_ECON_NOTE_OPTIONS',
  RETAIL: 'NEWS_ECON_NOTE_RETAIL',
  MACRO: 'NEWS_ECON_NOTE_MACRO',
};
