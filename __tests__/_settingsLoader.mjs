/* The module stand-ins behind __tests__/settingsReadyOnlyAfterAccountRead.test.mts (row 391). Loaded AFTER __tests__/_hooksRuntime.mts, so it runs first in the loader chain. Four jobs, and nothing else is replaced:
 * (1) './AuthProvider' (useAuth) answers what the test says is signed in (globalThis.__SP.auth()); (2) '@/lib/supabase' gives the test's own client and token (getSupabase / getAuthToken);
 * (3) 'react/jsx-runtime' keeps the props of the provider element, so the test reads the context value the provider hands out (globalThis.__SP.last.value); (4) the '@/' path alias of the app is resolved to the repository's own files.
 * Everything the provider imports besides these is the REAL file. Not a test file. */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const data = (src) => ({ url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true, format: 'module' });

export async function resolve(specifier, context, next) {
  if (specifier === './AuthProvider' && /\/components\/SettingsProvider\.tsx$/.test(context.parentURL ?? '')) return data('export function useAuth() { return globalThis.__SP.auth(); }');
  if (specifier === '@/lib/supabase') return data('export function getSupabase() { return globalThis.__SP.sb(); } export async function getAuthToken() { return globalThis.__SP.token(); }');
  if (specifier === 'react/jsx-runtime') return data('export const jsx = (t, p) => { globalThis.__SP.last = p; return null; }; export const jsxs = jsx; export const Fragment = Symbol("Fragment");');
  if (specifier.startsWith('@/')) {
    for (const ext of ['.ts', '.tsx', '.mts', '.js', '.mjs', '.json']) { const u = new URL(specifier.slice(2) + ext, root); if (existsSync(fileURLToPath(u))) return next(u.href, context); }
  }
  return next(specifier, context);
}
