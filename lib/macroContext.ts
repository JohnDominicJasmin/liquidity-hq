// Pure functions for the macro-context AI prompt, extracted from
// app/api/macro-context/route.ts so QA's unit tests can import them directly
// - a Next.js route file can't be `import`ed by `node --test` (TypeScript
// parameter properties and route-only exports aren't valid outside the
// framework's own build step). No behavior change from the extraction.

/* `chg` IS NULLABLE, AND THAT IS THE FIX FOR "NaN%" REACHING A PAID AI CALL.
   Yahoo's `range=2d&interval=1d` response does not always carry `meta.previousClose`, so
   `pctChange` was dividing by `undefined` and producing NaN. `NaN ?? null` is NaN - `??` only
   catches null and undefined - so it flowed into the prompt as "NaN%" and into the card as
   +0.00%. A price with no comparable prior close is a price whose change is UNKNOWN, and the
   type now says so instead of carrying a number that is not one. */
export interface MacroMetric { price: number; chg: number | null; /** The quote's own time (ms), when the source gave one. */ asOf?: number | null }

export function pctChange(price: number, prev: number | null | undefined): number | null {
  if (prev == null || !Number.isFinite(prev) || prev === 0) return null;
  const v = ((price - prev) / prev) * 100;
  return Number.isFinite(v) ? v : null;
}

// #1309 item 11: takes each metric as `MacroMetric | null` (null = that
// feed's fetch failed) rather than always-present numbers. Only the
// available ones get a line in the prompt - a missing feed is named as
// unavailable instead of a fabricated number, and the model is told
// explicitly not to guess at it. Before this, a fetch failure silently fell
// back to a hardcoded stand-in (DXY 103.5, VIX 18, Gold 2350, Oil 78, 10Y
// 4.3) that was fed to the AI as if it were live data.
export function buildMacroPrompt(d: {
  dxy: MacroMetric | null; vix: MacroMetric | null; gold: MacroMetric | null;
  oil: MacroMetric | null; tnx: MacroMetric | null; goldOilRatio: number | null;
}): string {
  const fmt = (n: number, dec = 2) => n.toFixed(dec);
  /* SAYS "change unavailable" RATHER THAN INVENTING ONE. The owner's copy rule applies to what
     the AI is told as much as to what a user reads: a fabricated 0.00% is a claim the data does
     not support, and the model will reason from it.
     Carries its own " today" so the unknown case does not read "change unavailable today". */
  const chgStr = (c: number | null) =>
    c == null ? 'change unavailable' : (c >= 0 ? '+' : '') + c.toFixed(2) + '% vs the previous close';
  /* Each quote with its own time (Yahoo's regularMarketTime), so a weekend or closed-market value is read as the last close it is. */
  const at = (m: MacroMetric) => (m.asOf ? `, quote of ${new Date(m.asOf).toISOString().slice(0, 16).replace('T', ' ')} UTC` : '');

  const lines: string[] = [];
  const unavailable: string[] = [];
  if (d.dxy) lines.push(`DXY (US Dollar Index): ${fmt(d.dxy.price)} (${chgStr(d.dxy.chg)}${at(d.dxy)})`); else unavailable.push('DXY');
  if (d.vix) lines.push(`VIX (Fear Index):       ${fmt(d.vix.price)} (${chgStr(d.vix.chg)}${at(d.vix)})`); else unavailable.push('VIX');
  if (d.gold) lines.push(`Gold (XAU/USD):         $${fmt(d.gold.price, 0)} (${chgStr(d.gold.chg)}${at(d.gold)})`); else unavailable.push('Gold');
  if (d.oil) lines.push(`WTI Oil:                $${fmt(d.oil.price, 1)} (${chgStr(d.oil.chg)}${at(d.oil)})`); else unavailable.push('WTI Oil');
  if (d.tnx) lines.push(`10Y Treasury Yield:     ${fmt(d.tnx.price, 2)}% (${chgStr(d.tnx.chg)}${at(d.tnx)})`); else unavailable.push('10Y Treasury Yield');
  if (d.goldOilRatio != null) lines.push(`Gold/Oil Ratio:         ${fmt(d.goldOilRatio, 1)}x`);

  return [
    'You are a macro strategist specializing in crypto market correlations. Analyze the following macro indicators and classify the current macro backdrop for crypto traders.',
    '',
    '=== MACRO DATA (Yahoo Finance; each quote with its own time) ===',
    ...lines,
    ...(unavailable.length
      ? ['', `UNAVAILABLE (could not be fetched - do not assume a value or invent one for these): ${unavailable.join(', ')}.`]
      : []),
    '',
    '=== CLASSIFICATION TASKS ===',
    '',
    '1. MACRO_SIGNAL - Classify the CURRENT macro backdrop as exactly one of: RISK_ON, RISK_OFF, or NEUTRAL.',
    '   Base this on the composite picture: DXY direction, VIX level, gold vs oil behavior.',
    '   Format: "RISK_ON" or "RISK_OFF" or "NEUTRAL" - nothing else on this line.',
    '',
    '2. MACRO_ANALYSIS - In 3-4 sentences, explain WHY you classified it that way. What is each indicator telling you?',
    '   Which indicators are conflicting? What is the dominant narrative?',
    '',
    '3. CRYPTO_IMPLICATIONS - What conditions does this macro backdrop describe for BTC and crypto? DESCRIBE conditions; never tell the reader what to do with positions.',
    '   - The correlation that matters most right now (DXY strength, VIX spike, etc.) and what it currently shows',
    '   - What the backdrop says about risk conditions (calm, stressed, mixed). Do NOT advise increasing, holding or reducing exposure or position size, and do not tell the reader to buy, sell or wait.',
    '',
    '4. WATCH_LEVEL - One level of an indicator above at which your classification would change, by the reasons you gave in MACRO_ANALYSIS. A threshold of your reading, not a forecast.',
    '',
    'Output using EXACTLY these headers:',
    'MACRO_SIGNAL:',
    '[RISK_ON or RISK_OFF or NEUTRAL]',
    'MACRO_ANALYSIS:',
    '[3-4 sentences]',
    'CRYPTO_IMPLICATIONS:',
    '[bullet points]',
    'WATCH_LEVEL:',
    '[one specific level/threshold]',
  ].join('\n');
}
