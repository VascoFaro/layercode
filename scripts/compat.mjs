// Compiles generated Angular output with the real Angular compiler in an isolated environment.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const env = join(root, 'compat/angular');
const work = join(env, '.work');
const bin = (n) => join(env, 'node_modules/.bin', n);

if (!existsSync(bin('ngc'))) {
  console.error('Angular compat environment is not installed. Run: npm ci --prefix compat/angular');
  process.exit(2);
}

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
await build({
  entryPoints: [join(root, 'scripts/compat-entry.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(work, 'gen.mjs'),
  logLevel: 'error',
});
const { buildCases } = await import(pathToFileURL(join(work, 'gen.mjs')).href);
const { cases, stubs } = buildCases();

const src = join(work, 'src');
const write = (p, c) => {
  const full = join(src, p);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, c);
};
for (const s of stubs) write(s.path, s.content);
for (const c of cases) for (const f of c.files) write(f.path, f.content);

writeFileSync(
  join(work, 'tsconfig.json'),
  JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ES2022',
        moduleResolution: 'bundler',
        strict: true,
        noImplicitOverride: true,
        noImplicitReturns: true,
        noPropertyAccessFromIndexSignature: true,
        noFallthroughCasesInSwitch: true,
        skipLibCheck: true,
        experimentalDecorators: true,
        useDefineForClassFields: false,
        types: ['jasmine'],
        typeRoots: [join(env, 'node_modules/@types')],
        outDir: './out',
        rootDir: './src',
        lib: ['ES2022', 'DOM'],
      },
      angularCompilerOptions: {
        strictTemplates: true,
        strictInjectionParameters: true,
        strictInputAccessModifiers: true,
        extendedDiagnostics: { defaultCategory: 'error' },
      },
      include: ['src/**/*.ts'],
    },
    null,
    2,
  ),
);

const result = { total: cases.length, ngc: 'pass', sass: 'pass', failures: [] };
try {
  execFileSync(bin('ngc'), ['-p', join(work, 'tsconfig.json')], {
    cwd: env,
    stdio: 'pipe',
    encoding: 'utf8',
  });
} catch (e) {
  result.ngc = 'fail';
  result.failures.push(String(e.stdout || e.message).slice(0, 4000));
}

let styles = 0;
const walk = (d) => {
  for (const ent of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, ent.name);
    if (ent.isDirectory()) walk(p);
    else if (/\.(scss|css)$/.test(ent.name)) {
      styles += 1;
      try {
        execFileSync(bin('sass'), ['--no-source-map', p], { stdio: 'pipe', encoding: 'utf8' });
      } catch (e) {
        result.sass = 'fail';
        result.failures.push(`${p}: ${String(e.stderr || e.message).slice(0, 500)}`);
      }
    }
  }
};
walk(src);
result.styles = styles;
const pkg = JSON.parse(readFileSync(join(env, 'node_modules/@angular/core/package.json'), 'utf8'));
result.angular = pkg.version;
writeFileSync(join(work, 'results.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.ngc === 'pass' && result.sass === 'pass' ? 0 : 1);
