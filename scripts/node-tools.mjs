// Runs command-line tools the same way on Linux, macOS and Windows. On Windows, npm and the
// node_modules/.bin entries are .cmd shims that child_process cannot start without a shell, so
// tools are started as scripts of the running Node instead.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The JavaScript file behind a package's command (for example ngc or sass) in `dir`. */
export function packageBin(dir, pkg, name = pkg.split('/').pop()) {
  const root = join(dir, 'node_modules', pkg);
  const json = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const rel = typeof json.bin === 'string' ? json.bin : json.bin?.[name];
  if (!rel) throw new Error(`${pkg} has no "${name}" command`);
  return join(root, rel);
}

/** [command, args, options] for `npm <args>`: the npm that runs this script when there is one. */
export function npmCommand(args) {
  const cli = process.env.npm_execpath;
  if (cli && /\.c?js$/.test(cli)) return [process.execPath, [cli, ...args], {}];
  if (process.platform === 'win32') return ['npm.cmd', args, { shell: true }];
  return ['npm', args, {}];
}
