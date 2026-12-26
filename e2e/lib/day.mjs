// The extension as it is on the day everybody gets the new structure (lib/app/flag.ts): built from the files as they are,
// but for the one word, into a folder of its own beside the ordinary build (.output/chrome-mv3-runs-new).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** It is built. Returns its folder. */
export function dayBuild() {
  execFileSync(process.execPath, [path.join(root, 'node_modules/wxt/bin/wxt.mjs'), 'build', '--mode', 'runs-new'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  return path.join(root, '.output/chrome-mv3-runs-new');
}
