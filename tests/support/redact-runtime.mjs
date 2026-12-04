/**
 * Runs the node test suite on @tanstack/redact instead of React, the way the
 * apps' Vite builds do. Node does not go through Vite, so this applies the
 * plugin's own alias table to module resolution.
 *
 *   node --import ./tests/support/redact-runtime.mjs --import tsx \
 *     --test --test-concurrency=1 tests/*.test.ts
 */
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const editorDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'editor');
const redactEntry = import.meta.resolve('@tanstack/redact', pathToFileURL(join(editorDir, 'package.json')).href);
const { ALIASES } = await import(new URL('../bundler-core/selection.js', redactEntry).href);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!Object.hasOwn(ALIASES, specifier)) return nextResolve(specifier, context);
    return nextResolve(ALIASES[specifier], { ...context, parentURL: import.meta.url });
  },
});
