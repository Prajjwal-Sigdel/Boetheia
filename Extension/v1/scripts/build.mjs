// Bundles each entry into ONE self-contained classic script (IIFE).
// The content script has to be a single file because chrome.scripting.executeScript
// cannot load ES modules; bundling lets src/content/* stay many small modules.
import { build, context } from 'esbuild';
import { rm } from 'node:fs/promises';

const watch = process.argv.includes('--watch');

const shared = {
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  sourcemap: true,
  logLevel: 'info',
  legalComments: 'none',
};

const entries = [
  { ...shared, entryPoints: ['src/popup/popup.ts'], outfile: 'dist/popup.js' },
  { ...shared, entryPoints: ['src/content/index.ts'], outfile: 'dist/content.js' },
];

await rm('dist', { recursive: true, force: true }); // drops the old page-inspector.js / types.js

if (watch) {
  const contexts = await Promise.all(entries.map((entry) => context(entry)));
  await Promise.all(contexts.map((c) => c.watch()));
  console.log('watching…');
} else {
  await Promise.all(entries.map((entry) => build(entry)));
}
