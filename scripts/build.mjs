// Production build: bundles the plugin sandbox code and the UI, copies static assets.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LEGAL_BANNER } from './package-contents.mjs';

const root = resolve(import.meta.dirname, '..');
// LAYERCODE_OUT_DIR lets tests build into their own folder (a directory name under the repo).
const outName = process.env.LAYERCODE_OUT_DIR ?? 'dist';
if (!/^[a-z][a-z0-9-]*$/.test(outName))
  throw new Error('LAYERCODE_OUT_DIR must be a plain folder name.');
const dist = join(root, outName);
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const common = {
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: false,
  legalComments: 'none',
  sourcemap: false,
  logLevel: 'error',
  charset: 'utf8',
  banner: { js: LEGAL_BANNER },
};

await build({
  ...common,
  entryPoints: [join(root, 'src/penpot/main.ts')],
  outfile: join(dist, 'plugin.js'),
  platform: 'neutral',
  mainFields: ['module', 'main'],
});
await build({
  ...common,
  entryPoints: [join(root, 'src/ui/main.ts')],
  outfile: join(dist, 'ui.js'),
  platform: 'browser',
});

cpSync(join(root, 'src/ui/index.html'), join(dist, 'ui.html'));
cpSync(join(root, 'src/ui/ui.css'), join(dist, 'ui.css'));
cpSync(join(root, 'public/icon.svg'), join(dist, 'icon.svg'));
cpSync(join(root, 'public/icon.png'), join(dist, 'icon.png'));

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const manifest = {
  name: 'LayerCode',
  description: 'Inspect designs and generate clean Angular source code, offline.',
  version: 2,
  code: 'plugin.js',
  icon: 'icon.png',
  permissions: ['content:read'],
};
writeFileSync(join(dist, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(join(dist, 'VERSION'), `${pkg.version}\n`);
console.log(`Built LayerCode ${pkg.version} into ${outName}/`);
