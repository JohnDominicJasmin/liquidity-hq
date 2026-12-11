/* The resolve hook that makes `@/...` reachable from `node --test`.
 *
 * Registered by qa/alias-register.mjs, which is what the test script imports. Split in two
 * because `--import` RUNS a module, it does not install loader hooks - a file exporting
 * `resolve` is only picked up automatically by the deprecated `--loader` flag, so
 * registration has to be explicit.
 *
 * THE GAP THIS CLOSES. `tsconfig.json` maps `@/*` to the repo root and Next resolves it at
 * build time, but `node --test` has no idea - so ANY module importing `@/lib/...` was
 * unreachable from a unit test. Checked before writing this: not one test in `__tests__/`
 * covers a module using the alias, while `lib/` is full of them (admin-auth, aiCallLog,
 * aiUsage, confluence, email, marketSnapshot...). That is not a coincidence, it is the
 * shape of a testing gap: the modules were untestable, so they went untested, and nobody
 * ever had to decide not to test them.
 *
 * The alternative was asking app code to use relative imports for QA's convenience, which
 * trades one file's convention for a rule the next author has no reason to follow.
 *
 * TWO JOBS, and the second is the one that bites. TypeScript source imports without a file
 * extension (`@/lib/tables`, and relative `./foo` inside those files too); Node needs the
 * real filename. So this maps the alias AND probes the extensions Node's TypeScript support
 * can load. Probing is done on the resolved path only - it never invents a module that is
 * not on disk, it just finds the one that is.
 */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = pathToFileURL(path.join(import.meta.dirname, '..') + path.sep).href;
const CANDIDATES = ['.ts', '.tsx', '.mts', '.js', '.mjs', '/index.ts', '/index.tsx', '/index.js'];

/** The URL with an extension Node can actually load, or null when nothing matches. */
function withExtension(url) {
  const asPath = fileURLToPath(url);
  if (existsSync(asPath) && path.extname(asPath)) return url;
  for (const ext of CANDIDATES) {
    if (existsSync(asPath + ext)) return pathToFileURL(asPath + ext).href;
  }
  return null;
}

async function resolveInner(specifier, context, next) {
  /* `server-only` throws when plain Node imports it (it exists to make a bundler refuse a client import). A helper marked with it must still load in a unit test, so it resolves to an empty module here, ahead of every other branch (Dev, hardening PR; the real build aliases it itself). */
  if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true, format: 'module' };
  // `@/lib/x` -> <repo>/lib/x, matching tsconfig's `"@/*": ["./*"]`.
  if (specifier.startsWith('@/')) {
    const mapped = new URL(specifier.slice(2), ROOT).href;
    return next(withExtension(mapped) ?? mapped, context);
  }
  /* A relative import from inside a file we just resolved is extensionless too, and its
     parent is a .ts file, so Node cannot guess either. Only touched when the bare
     specifier does not already resolve - a package import is left entirely alone. */
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL && !path.extname(specifier)) {
    const mapped = new URL(specifier, context.parentURL).href;
    const found = withExtension(mapped);
    if (found) return next(found, context);
  }

  /* LAST RESORT, and only after Node has already refused.
   *
   * Next 16.2.6 ships NO `exports` map (checked - `Object.keys(exports)` is empty), so
   * `import 'next/server'` resolves to `node_modules/next/server` with no extension and
   * ESM will not add one. `node_modules/next/server.js` is right there; Next's own
   * bundler finds it, Node does not. Without this, no route handler can be imported by a
   * test at all, because every one of them imports `next/server`.
   *
   * Default resolution runs FIRST and this only fires on its failure, so nothing that
   * already works can change behaviour, and a genuinely missing package still throws -
   * with the ORIGINAL error, not a confusing one from here. */
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err?.code !== 'ERR_MODULE_NOT_FOUND' || specifier.startsWith('node:') || path.isAbsolute(specifier)) throw err;
    const found = withExtension(new URL('node_modules/' + specifier, ROOT).href);
    if (!found) throw err;
    return next(found, context);
  }
}

/* JSON WITHOUT AN IMPORT ATTRIBUTE. Next's bundler accepts `import labels from '@/lib/labelDefaults.en.json'`; Node
 * refuses it (ERR_IMPORT_ATTRIBUTE_MISSING) unless the import carries `with { type: 'json' }`. Three source files import
 * that JSON bare (lib/aiUsage.ts among them), so anything importing them was unreachable from a test. This is the sixth
 * kind of forgiveness, decided on purpose: bounded to `.json` files INSIDE this repo and never node_modules, so a
 * package's own JSON stays exactly as Node treats it. __tests__/aliasHookScope.test.mts fails if the set of bare JSON
 * imports in the source changes. */
export async function resolve(specifier, context, next) {
  const r = await resolveInner(specifier, context, next);
  if (r && typeof r.url === 'string' && r.url.endsWith('.json') && r.url.startsWith(ROOT)
      && !r.url.includes('/node_modules/') && context.importAttributes?.type !== 'json') {
    return { ...r, importAttributes: { ...(r.importAttributes ?? {}), type: 'json' } };
  }
  return r;
}
