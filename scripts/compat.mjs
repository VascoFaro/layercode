// Compiles generated Angular output with the real Angular compiler in an isolated environment,
// then runs the generated spec files in headless Chromium (offline, file:// only).
//
// Usage: node scripts/compat.mjs [--env angular|angular-current] [--major N] [--no-run]
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { packageBin } from './node-tools.mjs';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const envName = args.includes('--env') ? args[args.indexOf('--env') + 1] : 'angular';
const runSpecs = !args.includes('--no-run');
if (!/^angular(-current)?$/.test(envName ?? '')) {
  console.error('Unknown environment. Use --env angular or --env angular-current.');
  process.exit(2);
}
const env = join(root, 'compat', envName);
const work = join(env, '.work');

if (!existsSync(join(env, 'node_modules/@angular/compiler-cli/package.json'))) {
  console.error(
    `Angular compat environment is not installed. Run: npm ci --prefix compat/${envName}`,
  );
  process.exit(2);
}
const angularVersion = JSON.parse(
  readFileSync(join(env, 'node_modules/@angular/core/package.json'), 'utf8'),
).version;
// --major N generates output for another target than the installed one (portability check).
const major = args.includes('--major')
  ? Number(args[args.indexOf('--major') + 1])
  : Math.min(22, Number(angularVersion.split('.')[0]));
if (![18, 19, 20, 21, 22].includes(major)) {
  console.error('--major must be one of 18, 19, 20, 21, 22.');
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
const { cases, stubs } = buildCases(major);

const src = join(work, 'src');
const write = (p, c) => {
  const full = join(src, p);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, c);
};
for (const s of stubs) write(s.path, s.content);
for (const c of cases) for (const f of c.files) write(f.path, f.content);

const result = {
  environment: envName,
  angular: angularVersion,
  angularMajorOption: major,
  total: cases.length,
  sass: 'pass',
  ngc: 'pass',
  specs: runSpecs ? 'pending' : 'skipped',
  failures: [],
};

// 1. Sass: compile every stylesheet. The compiled CSS replaces the source in the work copy so that
//    the AOT output carries real CSS (ngc alone does not run a preprocessor).
let styles = 0;
const walk = (d, visit) => {
  for (const ent of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, ent.name);
    if (ent.isDirectory()) walk(p, visit);
    else visit(p, ent.name);
  }
};
walk(src, (p, name) => {
  if (!/\.(scss|css)$/.test(name)) return;
  styles += 1;
  try {
    const css = execFileSync(process.execPath, [packageBin(env, 'sass'), '--no-source-map', p], {
      stdio: 'pipe',
      encoding: 'utf8',
    });
    writeFileSync(p, css);
  } catch (e) {
    result.sass = 'fail';
    result.failures.push(`${relative(src, p)}: ${String(e.stderr || e.message).slice(0, 500)}`);
  }
});
result.styles = styles;

// 2. Angular compiler with strict templates and extended diagnostics as errors.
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
try {
  execFileSync(
    process.execPath,
    [packageBin(env, '@angular/compiler-cli', 'ngc'), '-p', join(work, 'tsconfig.json')],
    { cwd: env, stdio: 'pipe', encoding: 'utf8' },
  );
} catch (e) {
  result.ngc = 'fail';
  result.failures.push(String(e.stdout || e.stderr || e.message).slice(0, 4000));
}

// 3. Runtime checks in headless Chromium, offline (file:// only, any other request fails the run):
//    a) every generated spec runs with Jasmine and TestBed. TestBed compiles its testing module
//       just in time, so this page allows eval, exactly like a normal Angular unit-test runner;
//    b) every generated component is rendered from the AOT output in a page whose CSP forbids
//       eval and inline scripts, with styles allowed only through a nonce (Angular CSP_NONCE).
if (runSpecs && result.ngc === 'pass') {
  const out = join(work, 'out');
  const runDir = join(work, 'run');
  mkdirSync(runDir, { recursive: true });
  const specs = [];
  const components = [];
  walk(out, (p, name) => {
    if (name.endsWith('.spec.js')) specs.push(p);
    else if (
      /\.component\.js$|^(?!.*\.spec\.js$)(?!.*\.module\.js$)[a-z0-9-]+\.js$/.test(name) &&
      !p.includes(`${join(out, 'ui')}`)
    )
      components.push(p);
  });
  specs.sort();

  // Link partially compiled Angular packages ahead of time, as the Angular CLI does.
  const envRequire = createRequire(join(env, 'package.json'));
  const babel = await import(pathToFileURL(envRequire.resolve('@babel/core')).href);
  const transformAsync = babel.transformAsync ?? babel.default.transformAsync;
  const linker = await import(
    pathToFileURL(envRequire.resolve('@angular/compiler-cli/linker/babel')).href
  );
  const linkerPlugin = (linkerJitMode) => ({
    name: 'angular-linker',
    setup(b) {
      b.onLoad({ filter: /[\\/]node_modules[\\/]@angular[\\/].*\.m?js$/ }, async (a) => {
        const code = readFileSync(a.path, 'utf8');
        if (!code.includes('\u0275\u0275ngDeclare')) return { contents: code, loader: 'js' };
        const r = await transformAsync(code, {
          filename: a.path,
          configFile: false,
          babelrc: false,
          compact: false,
          sourceMaps: false,
          plugins: [[linker.default, { linkerJitMode }]],
        });
        return { contents: r.code, loader: 'js' };
      });
    },
  });
  const bundleTo = async (entry, outfile, jit) => {
    await build({
      entryPoints: [entry],
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: 'es2022',
      outfile,
      nodePaths: [join(env, 'node_modules')],
      plugins: [linkerPlugin(jit)],
      logLevel: 'error',
    });
  };

  // a) specs
  const specLines = [
    "import '@angular/compiler';",
    "import 'zone.js';",
    "import 'zone.js/testing';",
    "import './spec-harness.js';",
  ];
  specs.forEach((p, i) => {
    const id = relative(out, p).split('/')[0];
    writeFileSync(
      join(out, `case-${i}.js`),
      `globalThis.__layercodeCase = ${JSON.stringify(id)};\n`,
    );
    specLines.push(`import './case-${i}.js';`, `import './${relative(out, p)}';`);
  });
  writeFileSync(join(out, 'spec-entry.js'), `${specLines.join('\n')}\n`);
  writeFileSync(
    join(out, 'spec-harness.js'),
    `import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';

getTestBed().initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting(), {
  errorOnUnknownElements: true,
  errorOnUnknownProperties: true,
});

const describeOriginal = globalThis.describe;
globalThis.describe = (name, fn) => describeOriginal(globalThis.__layercodeCase + ' :: ' + name, fn);

const fixtures = [];
const createOriginal = TestBed.createComponent.bind(TestBed);
TestBed.createComponent = (type) => {
  const fixture = createOriginal(type);
  fixtures.push(fixture);
  return fixture;
};
globalThis.afterEach(() => {
  let styled = 0;
  let measured = 0;
  for (const fixture of fixtures.splice(0)) {
    const rootEl = fixture.nativeElement.firstElementChild;
    if (!rootEl) continue;
    // Containers carry no stylesheet of their own.
    const def = fixture.componentRef.componentType.ɵcmp;
    if (!def || !def.styles || def.styles.length === 0) continue;
    styled += 1;
    // TestBed keeps only the latest fixture in the document; earlier ones of a spec that
    // creates several (for example to compare instances) cannot be measured.
    if (!fixture.nativeElement.isConnected) continue;
    measured += 1;
    if (getComputedStyle(rootEl).boxSizing !== 'border-box') fail('component stylesheet was not applied');
    // A closed native <dialog> is not rendered until it is opened, so it has no box yet.
    const closedDialog = rootEl.tagName === 'DIALOG' && !rootEl.open;
    if (!closedDialog && rootEl.getBoundingClientRect().width <= 0) fail('rendered root element has no width');
  }
  if (styled > 0 && measured === 0) fail('no rendered fixture left in the document to measure');
});
`,
  );
  // The generator references image placeholders under assets/; provide them so pages load cleanly.
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  );
  walk(src, (p, name) => {
    if (!name.endsWith('.html')) return;
    for (const m of readFileSync(p, 'utf8').matchAll(/src="(assets\/[a-z0-9-]+\.png)"/g)) {
      mkdirSync(join(runDir, 'assets'), { recursive: true });
      writeFileSync(join(runDir, m[1]), pixel);
    }
  });
  const jasmineDir = join(dirname(envRequire.resolve('jasmine-core')), 'jasmine-core');
  for (const f of ['jasmine.js', 'jasmine-html.js', 'boot0.js'])
    writeFileSync(join(runDir, f), readFileSync(join(jasmineDir, f)));
  writeFileSync(
    join(runDir, 'spec-reporter.js'),
    `window.__results = { done: false, passed: 0, failed: [], total: 0 };
jasmine.getEnv().configure({ random: false });
jasmine.getEnv().addReporter({
  specDone(r) {
    window.__results.total += 1;
    if (r.status === 'passed') window.__results.passed += 1;
    else window.__results.failed.push(r.fullName + ': ' + r.status + ' ' + r.failedExpectations.map((f) => f.message).join(' | '));
  },
  jasmineDone(r) { window.__results.done = true; window.__results.overall = r.overallStatus; },
});
`,
  );
  writeFileSync(join(runDir, 'spec-run.js'), 'jasmine.getEnv().execute();\n');
  writeFileSync(
    join(runDir, 'specs.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>LayerCode specs</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'; img-src 'self'">
<script src="jasmine.js"></script><script src="jasmine-html.js"></script><script src="boot0.js"></script><script src="spec-reporter.js"></script>
<script src="specs.js"></script><script src="spec-run.js"></script>
</head><body></body></html>`,
  );

  // b) strict render of every component from the AOT output
  const renderLines = [
    "import 'zone.js';",
    "import { CSP_NONCE, createComponent, provideZoneChangeDetection } from '@angular/core';",
    "import { createApplication } from '@angular/platform-browser';",
    'const cases = [];',
  ];
  const caseDirs = readdirSync(out, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'ui')
    .map((d) => d.name)
    .sort();
  caseDirs.forEach((dir, i) => {
    const files = readdirSync(join(out, dir));
    // The presentation component: not a spec, module, model, API/service, mock or container file.
    const comp = files.find(
      (f) =>
        f.endsWith('.js') &&
        !/(\.spec|\.module|\.service|-container(\.component)?|-mock|^models|^api-config)\.js$/.test(
          f,
        ) &&
        !/^(models|api-config)\.js$/.test(f),
    );
    const mod = files.find((f) => f.endsWith('.module.js'));
    if (!comp) return;
    renderLines.push(`import * as c${i} from './${dir}/${comp}';`);
    if (mod) renderLines.push(`import './${dir}/${mod}';`);
    renderLines.push(`cases.push({ id: ${JSON.stringify(dir)}, mod: c${i} });`);
  });
  renderLines.push(`
window.__render = { done: false, rendered: 0, failed: [] };
(async () => {
  const app = await createApplication({
    providers: [provideZoneChangeDetection({ eventCoalescing: true }), { provide: CSP_NONCE, useValue: 'layercode' }],
  });
  for (const c of cases) {
    try {
      const type = Object.values(c.mod).find((v) => typeof v === 'function' && v.ɵcmp);
      if (!type) throw new Error('no component class exported');
      const host = document.createElement('div');
      // Fluid output must fit a narrow phone screen; tables may scroll inside themselves.
      const fluid = c.id.includes('-fluid--');
      if (fluid) host.style.width = '360px';
      document.body.append(host);
      const ref = createComponent(type, { environmentInjector: app.injector, hostElement: host });
      app.attachView(ref.hostView);
      ref.changeDetectorRef.detectChanges();
      const rootEl = host.firstElementChild;
      if (rootEl) {
        if (getComputedStyle(rootEl).boxSizing !== 'border-box') throw new Error('stylesheet not applied');
        const closedDialog = rootEl.tagName === 'DIALOG' && !rootEl.open;
        if (!closedDialog && rootEl.getBoundingClientRect().width <= 0) throw new Error('root element has no width');
        if (fluid && !closedDialog) {
          const widest = () => {
            let w = null;
            for (const e of rootEl.querySelectorAll('*')) {
              const r = e.getBoundingClientRect();
              if (!w || r.width > w.width) w = { width: Math.round(r.width), name: e.tagName.toLowerCase() + '.' + (e.getAttribute('class') || '') };
            }
            return w ? ' (widest: ' + w.name + ' ' + w.width + 'px)' : '';
          };
          // 320px phone, 768px tablet and 1440px desktop containers.
          for (const w of [320, 768, 1440]) {
            host.style.width = w + 'px';
            const width = rootEl.getBoundingClientRect().width;
            if (width > w + 1) throw new Error('fluid root is ' + Math.round(width) + 'px wide in a ' + w + 'px container' + widest());
            if (rootEl.scrollWidth > rootEl.clientWidth + 1) throw new Error('fluid content overflows a ' + w + 'px container by ' + (rootEl.scrollWidth - rootEl.clientWidth) + 'px' + widest());
            for (const t of host.querySelectorAll('[role=table]'))
              if (getComputedStyle(t).overflowX !== 'auto') throw new Error('fluid table does not scroll horizontally');
            for (const e of rootEl.querySelectorAll('*')) {
              const cs = getComputedStyle(e);
              if (!(e.getAttribute('class') || '').includes('visually-hidden') && cs.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 1 && e.textContent.trim())
                throw new Error('fluid text is clipped in ' + e.tagName.toLowerCase() + '.' + (e.getAttribute('class') || '') + ' at ' + w + 'px');
            }
          }
          host.style.width = '360px';
        }
      } else if (!c.id.startsWith('empty-board')) throw new Error('nothing rendered');
      // Hostile design text must arrive as inert text, character for character.
      const expectText = {
        'hostile-input': ["{{ constructor.constructor('alert(1)')() }}", '</p><img src=x onerror=alert(1)> @for (a of b; track a) {', "Save' + alert(1) + '"],
        typography: ['{{ 1 + 1 }}', '@if (x) { y }'],
        'long-values': ['Assets & "tools" <beta>', 'Values longer than their column wrap'],
      }[c.id.split('--')[0].replace(/-(functional|events|presentation|fluid)$/, '')] ?? [];
      for (const t of expectText) if (!host.textContent.includes(t)) throw new Error('text not rendered literally: ' + t);
      if (c.id.startsWith('hostile-input')) {
        const input = host.querySelector('input[type=email]');
        const want = '"; DROP TABLE users; -- \\\\u2028 ' + '$' + '{process.env.SECRET}';
        if (!input || input.getAttribute('placeholder') !== want) throw new Error('placeholder not literal: ' + (input && input.getAttribute('placeholder')));
        if (host.querySelector('img[src=x], script')) throw new Error('markup injected');
      }
      window.__render.rendered += 1;
      app.detachView(ref.hostView);
      ref.destroy();
      host.remove();
    } catch (e) {
      window.__render.failed.push(c.id + ': ' + (e && e.message ? e.message : String(e)));
    }
  }
  window.__render.total = cases.length;
  window.__render.done = true;
})().catch((e) => { window.__render.failed.push('bootstrap: ' + e.message); window.__render.done = true; });
`);
  writeFileSync(join(out, 'render-entry.js'), renderLines.join('\n'));
  writeFileSync(
    join(runDir, 'render.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>LayerCode render</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'nonce-layercode'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<script src="render.js" defer></script>
</head><body></body></html>`,
  );

  try {
    // TestBed resolves NgModule scopes at run time, so the test bundle keeps JIT scope metadata.
    await bundleTo(join(out, 'spec-entry.js'), join(runDir, 'specs.js'), true);
    await bundleTo(join(out, 'render-entry.js'), join(runDir, 'render.js'), false);
  } catch (e) {
    result.specs = 'fail';
    result.failures.push(`bundle: ${String(e.message).slice(0, 2000)}`);
  }

  const executablePath = findChromium();
  if (result.specs === 'fail') {
    // reported above
  } else if (!executablePath) {
    result.specs = 'skipped (no Chromium found; set CHROMIUM_PATH)';
  } else {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
    const openPage = async (file, flag) => {
      const page = await browser.newPage();
      const errors = [];
      const requests = [];
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('request', (r) => {
        if (!r.url().startsWith('file:')) requests.push(r.url());
      });
      await page.goto(pathToFileURL(join(runDir, file)).href);
      await page.waitForFunction((f) => globalThis[f]?.done === true, flag, { timeout: 180000 });
      const r = await page.evaluate((f) => globalThis[f], flag);
      await page.close();
      return { r, errors, requests };
    };
    const spec = await openPage('specs.html', '__results');
    result.specsTotal = spec.r.total;
    result.specsPassed = spec.r.passed;
    result.specs =
      spec.r.failed.length === 0 && spec.r.total > 0 && spec.r.overall === 'passed'
        ? 'pass'
        : 'fail';
    result.failures.push(...spec.r.failed.slice(0, 50));

    const render = await openPage('render.html', '__render');
    result.strictRenderTotal = render.r.total;
    result.strictRendered = render.r.rendered;
    result.strictRender =
      render.r.failed.length === 0 && render.r.rendered === render.r.total ? 'pass' : 'fail';
    result.failures.push(...render.r.failed.slice(0, 50));

    for (const [label, run] of [
      ['specs', spec],
      ['render', render],
    ]) {
      if (run.errors.length) {
        result[label === 'specs' ? 'specs' : 'strictRender'] = 'fail';
        result.failures.push(...run.errors.slice(0, 20).map((e) => `${label} console: ${e}`));
      }
      if (run.requests.length) {
        result[label === 'specs' ? 'specs' : 'strictRender'] = 'fail';
        result.failures.push(
          ...run.requests.map((u) => `${label} network request attempted: ${u}`),
        );
      }
    }
    result.networkRequests = spec.requests.length + render.requests.length;
    await browser.close();
  }
}

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = '/opt/pw-browsers';
  if (!existsSync(base)) return undefined;
  for (const d of readdirSync(base).filter((n) => /^chromium-\d+$/.test(n))) {
    for (const dir of ['chrome-linux64', 'chrome-linux']) {
      const p = join(base, d, dir, 'chrome');
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}

writeFileSync(join(work, 'results.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
const ok =
  result.ngc === 'pass' &&
  result.sass === 'pass' &&
  ((result.specs === 'pass' && result.strictRender === 'pass') ||
    (!runSpecs && result.specs === 'skipped'));
process.exit(ok ? 0 : 1);
