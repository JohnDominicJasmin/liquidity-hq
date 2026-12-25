/* The loader hooks behind __tests__/_hooksRuntime.mts. Two jobs: (1) the module 'react' is the small hooks runtime (globalThis.__MINI_REACT__), (2) lib/ files that import a TYPE without the `type` keyword (lib/waveTrend.ts does) are read through
 * TypeScript's own transpiler, because Node's built-in type stripping refuses them. Everything else is passed through. Not a test file. */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const NAMES = ['useState', 'useRef', 'useMemo', 'useCallback', 'useEffect', 'useLayoutEffect', 'useInsertionEffect', 'useDeferredValue', 'useId', 'createContext', 'useContext', 'memo', 'forwardRef', 'Fragment', 'createElement', 'startTransition'];
const reactModule = `const R = globalThis.__MINI_REACT__; export default R; ${NAMES.map((n) => `export const ${n} = R.${n};`).join(' ')}`;

export async function resolve(specifier, context, next) {
  if (specifier === 'react') return { url: 'data:text/javascript,' + encodeURIComponent(reactModule), shortCircuit: true, format: 'module' };
  if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true, format: 'module' };
  if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true, format: 'module' };
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url.startsWith('file:') && /\.(ts|tsx|mts)$/.test(url) && !url.includes('/node_modules/') && !url.includes('/__tests__/')) {
    const file = fileURLToPath(url);
    const out = ts.transpileModule(await readFile(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, isolatedModules: true, esModuleInterop: true } });
    return { format: 'module', source: out.outputText, shortCircuit: true };
  }
  return next(url, context);
}
