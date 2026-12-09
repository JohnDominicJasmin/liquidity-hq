/* The Fear & Greed index, read from alternative.me's response shape - or null.
 *
 * In lib/ rather than beside its caller so it can be unit-tested directly, the same split as
 * lib/labelOverrides.ts and lib/payerOwnsAccount.ts: the interesting decision should not need a
 * route, a fetch stand-in or credentials to exercise. (It also cannot be exported from a
 * route.ts: Next's generated route validator rejects exports that are not handlers.)
 *
 * NEVER A DEFAULT. Three places in app/api/telegram/alert/route.ts read this endpoint and two
 * of them used to write `?? '50'` for an answer they could not read - the exact middle of a
 * 0-100 scale, so an unreadable response arrived as a real neutral reading with nothing able
 * to tell the two apart. The `isNaN` guard under it never fired, because `parseInt('50')` is 50.
 *
 * THE PREDICATE IS A WHOLE-STRING MATCH, NOT A parseInt GUARD, AND THAT IS THE WHOLE POINT
 * (QA's review of #1727). `parseInt(raw, 10)` stops at the first character it cannot read and
 * returns what it has, which turns junk into a confident small number:
 *
 *     "0x1f"  -> 0    radix 10 stops at the x.       0 trips `<= 15`: FIRES extreme fear
 *     "4e1"   -> 4    means 40.                      4 trips `<= 15`: FIRES extreme fear
 *     "1e2"   -> 1    means 100, maximum GREED.      1 trips `<= 15`: fires the OPPOSITE alert
 *     "50abc" -> 50   the original defect, silent.
 *     "50%"   -> 50   same.
 *
 * The first three are a notch worse than the bug this helper was written for: that one
 * fabricated a 50, which trips none of the <=15 / >=75 / <=25 gates and so sent nothing. These
 * fabricate a value that FIRES, and `1e2` fires the alert that means the reverse of the truth.
 * Low likelihood - alternative.me will not send `0x1f` - but a proxy error body or a changed
 * response shape is exactly the case this function exists for, and "unlikely" is how the
 * previous one got written too. */

export interface FNGData { value: string; value_classification: string }

export interface FngReading {
  /** 0-100. */
  value: number;
  /** alternative.me's wording ("Extreme Fear"), or null when it sent none - callers omit the
   *  text rather than rendering an empty "F&G: 42 ()". */
  label: string | null;
}

/** THE ONE FEAR & GREED VOCABULARY (PM 2026-12-10, F13): the word for a 0-100 reading, on the provider's own scale (Extreme Fear up to 25, Fear 26-46, Neutral 47-54,
 *  Greed 55-75, Extreme Greed above). The recorded provider answers in qa/fixtures/alternative-fng.json confirm the 25/26 edge; the other edges are the provider's published scale.
 *  The Market read uses this, so it names a reading the way the Fear & Greed widget (which shows the provider's own label) does. */
export type FngWord = 'Extreme fear' | 'Fear' | 'Neutral' | 'Greed' | 'Extreme greed';
export function fngWord(value: number): FngWord {
  if (value <= 25) return 'Extreme fear';
  if (value <= 46) return 'Fear';
  if (value <= 54) return 'Neutral';
  if (value <= 75) return 'Greed';
  return 'Extreme greed';
}

/** The word for a reading, taking the provider's OWN classification when the feed sent one (alternative.me's value_classification: "Extreme Fear", "Fear", "Neutral", "Greed", "Extreme Greed"),
 *  so our words and the provider's can never drift (PM 2026-12-10). Only when it is missing, empty or not one of the five does the scale above decide. */
export function fngWordFrom(value: number, providerLabel?: string | null): FngWord {
  const l = (providerLabel ?? '').trim().toLowerCase();
  if (l === 'extreme fear') return 'Extreme fear';
  if (l === 'fear') return 'Fear';
  if (l === 'neutral') return 'Neutral';
  if (l === 'greed') return 'Greed';
  if (l === 'extreme greed') return 'Extreme greed';
  return fngWord(value);
}

export function readFng(json: { data?: FNGData[] }): FngReading | null {
  const raw = json.data?.[0]?.value;
  // Digits and nothing else. 1-3 of them, so "1234" is refused before the range check sees it.
  if (typeof raw !== 'string' || !/^\d{1,3}$/.test(raw.trim())) return null;
  const value = parseInt(raw.trim(), 10);
  if (value > 100) return null;
  const cls = json.data?.[0]?.value_classification;
  return { value, label: typeof cls === 'string' && cls.trim().length > 0 ? cls.trim() : null };
}
