/* The range of every number in the Edit settings box (SMA length, MACD fast/slow/signal, Bollinger std dev, SAR max, ...). The ranges live in one place,
   the registry's paramSchema (lib/strategyRegistry.ts); this file only applies them. The browser's min/max on the input are a hint and stop nothing:
   0, -5, 4001 and an empty field used to be saved as typed. Now the box does not apply a value outside its range and says so, the server refuses one
   (and keeps the last good value), and a bad value saved earlier goes back to its default when the page loads. */
import { findIndicator, type ParamSpec } from './strategyRegistry.ts';

export type NumericSpec = Extract<ParamSpec, { kind: 'int' | 'float' }>;

export function isNumericSpec(spec: ParamSpec): spec is NumericSpec {
  return spec.kind === 'int' || spec.kind === 'float';
}

/** Is this a real value for the setting: a finite number inside the range, and a whole number for an int setting. */
export function isParamValueInRange(spec: NumericSpec, n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= spec.min && n <= spec.max && (spec.kind === 'float' || Number.isInteger(n));
}

export interface InvalidParam { indicator: string; key: string; min: number; max: number }

/** Every number in strategy_params that the registry knows and that is not a real value for its setting. An indicator or key the registry does not
 *  list is not judged, and neither is a setting that is not a number (a choice, an on/off). */
export function invalidStrategyParams(params: Record<string, unknown>): InvalidParam[] {
  const bad: InvalidParam[] = [];
  for (const [indicator, values] of Object.entries(params)) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
    const schema = findIndicator(indicator)?.paramSchema ?? [];
    for (const [key, v] of Object.entries(values as Record<string, unknown>)) {
      const spec = schema.find(s => s.key === key);
      if (spec && isNumericSpec(spec) && !isParamValueInRange(spec, v)) bad.push({ indicator, key, min: spec.min, max: spec.max });
    }
  }
  return bad;
}

/** strategy_params with every bad number put back to its setting's default (what the panel shows when nothing is saved). `reset` lists them as
 *  "SMA.length"; it is empty when nothing was wrong, and then `params` is the same object. */
export function resetOutOfRangeParams<T extends Record<string, Record<string, string | number | boolean>>>(params: T): { params: T; reset: string[] } {
  const bad = invalidStrategyParams(params);
  if (bad.length === 0) return { params, reset: [] };
  const out: Record<string, Record<string, string | number | boolean>> = {};
  for (const [id, values] of Object.entries(params)) out[id] = { ...values };
  for (const b of bad) {
    const spec = findIndicator(b.indicator)?.paramSchema.find(s => s.key === b.key);
    if (spec && isNumericSpec(spec)) out[b.indicator][b.key] = spec.default;
  }
  return { params: out as T, reset: bad.map(b => `${b.indicator}.${b.key}`) };
}
