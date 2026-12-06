// Test-only: Vite fills in `import.meta.env` when it bundles the app, but plain
// Node does not. This hook gives source files an empty env (so the default
// '/api' base URL is used) without changing any source file.
// Used by `npm test` via `node --import ./tests/vite-env.mjs`.
import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    if (!url.includes('/src/') || result.format !== 'module') return result;
    const source = String(result.source).replaceAll('import.meta.env', '({})');
    return { ...result, source };
  },
});
