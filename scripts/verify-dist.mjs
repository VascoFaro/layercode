// Verifies the built plugin: file set, manifest, permissions and absence of remote references.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGAL_BANNER, RUNTIME_FILES } from './package-contents.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const expected = RUNTIME_FILES;
const problems = [];
const actual = readdirSync(dist).sort();
if (JSON.stringify(actual) !== JSON.stringify(expected))
  problems.push(`unexpected file set: ${actual.join(', ')}`);

const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
if (JSON.stringify(manifest.permissions) !== '["content:read"]')
  problems.push('permissions must be exactly ["content:read"]');
for (const key of ['code', 'icon'])
  if (/^(https?:)?\/\//.test(String(manifest[key] ?? '')))
    problems.push(`manifest.${key} must be relative`);

const html = readFileSync(join(dist, 'ui.html'), 'utf8');
if (!html.includes("connect-src 'none'")) problems.push('CSP must contain connect-src none');
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) problems.push('inline script found in ui.html');
if (/\s(href|src)=["']https?:/i.test(html)) problems.push('remote reference in ui.html');

for (const f of ['ui.css', 'icon.svg']) {
  const text = readFileSync(join(dist, f), 'utf8');
  if (/@import|url\(\s*['"]?(https?:)?\/\//i.test(text)) problems.push(`${f}: remote reference`);
  if (/<script|\son[a-z]+=|href=["']https?:/i.test(text)) problems.push(`${f}: active content`);
}
for (const f of ['plugin.js', 'ui.js']) {
  const text = readFileSync(join(dist, f), 'utf8');
  if (!text.startsWith(`${LEGAL_BANNER}\n`)) problems.push(`${f}: missing MIT licence banner`);
  for (const pat of [
    /\beval\s*\(/,
    /new Function\s*\(/,
    /\bfetch\s*\(/,
    /XMLHttpRequest/,
    /WebSocket/,
    /sendBeacon/,
    /localStorage/,
    /\.innerHTML\s*=/,
  ]) {
    if (pat.test(text)) problems.push(`${f}: forbidden pattern ${pat}`);
  }
}
const sizes = Object.fromEntries(expected.map((f) => [f, statSync(join(dist, f)).size]));
if (problems.length) {
  console.error('verify:dist FAILED\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('verify:dist OK', JSON.stringify(sizes));
// Hashes let builds on different platforms (Linux and Windows CI) be compared byte for byte.
for (const f of expected)
  console.log(
    `${createHash('sha256')
      .update(readFileSync(join(dist, f)))
      .digest('hex')}  ${f}`,
  );
