// Central table name registry - switches between lhq_ (prod) and lhq_dev_ (dev)
// based on NEXT_PUBLIC_APP_ENV. Set in Render dashboard per service.
const p = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_';

export const T = {
  signals:            `${p}signals`,
  trades:             `${p}trades`,
  journal_notes:      `${p}journal_notes`,
  clusters:           `${p}clusters`,
  price_alerts:       `${p}price_alerts`,
  grok_usage:         `${p}grok_usage`,
  global_ai_usage:    `${p}global_ai_usage`,
  liq_events:         `${p}liq_events`,
  liq_buckets:        `${p}liq_buckets`,   // a FUNCTION (supabase/migrations/20261211i_liq_buckets_rpc.sql), named like the tables
  user_settings:      `${p}user_settings`,
  muted_alerts:       `${p}muted_alerts`,
  user_onboarding:    `${p}user_onboarding`,
  user_subscriptions: `${p}user_subscriptions`,
  alert_grok_log:     `${p}alert_grok_log`,
  live_signals:       `${p}live_signals`,
  hypotheses:          `${p}hypotheses`,
  hypothesis_evidence: `${p}hypothesis_evidence`,
  push_subscriptions:  `${p}push_subscriptions`,
  alert_fires:         `${p}alert_fires`,
  admin_audit_log:     `${p}admin_audit_log`,
  admin_users:         `${p}admin_users`,
  app_config:          `${p}app_config`,
  user_status:         `${p}user_status`,
  labels:              `${p}labels`,
  telegram_link_codes: `${p}telegram_link_codes`,
  ls_webhook_events:   `${p}ls_webhook_events`,
  boomfi_webhook_events: `${p}boomfi_webhook_events`,
  whop_webhook_events:   `${p}whop_webhook_events`,
  email_optouts:       `${p}email_optouts`,
  email_optout_key:    `${p}email_optout_key`,
  pending_refunds:       `${p}pending_refunds`,
  news:                `${p}news`,
  econ_snapshot:       `${p}econ_snapshot`,
  market_snapshot:     `${p}market_snapshot`,
  /* The last good Hyperliquid sweep (lib/hlSweep.ts): service role only, no policy and no grant for anon or authenticated. */
  hl_snapshot:         `${p}hl_snapshot`,
  api_health:          `${p}api_health`,
  shown_errors:        `${p}shown_errors`,
  ai_call_log:         `${p}ai_call_log`,
  problem_reports:     `${p}problem_reports`,
  hl_census:           `${p}hl_census`,   // the tracked Hyperliquid accounts (supabase/migrations/20261218c_hl_census_and_labels.sql)
} as const;
