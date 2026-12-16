import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';
import { execSync } from 'node:child_process';
import pkg from './package.json';

// The version is never edited by hand (hand bumps made every pull request
// conflict). package.json holds only MAJOR.MINOR; the third number is the
// count of commits on the branch that was built, so every build of main gets a
// new, higher number. version_name adds the commit id, which Chrome shows on
// the extension's card, so "which build is this?" is one look.

// Builds before the history was restarted reached 1.0.144; counting on from
// there keeps every new version higher than any build already installed.
const HISTORY_OFFSET = 144;

function buildVersion(): { version: string; version_name: string } {
  const [major, minor] = pkg.version.split('.');
  try {
    const git = (cmd: string) => execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const count = HISTORY_OFFSET + Number(git('rev-list --count HEAD'));
    const sha = git('rev-parse --short=7 HEAD');
    const dirty = git('status --porcelain --untracked-files=no') ? '+' : '';
    const version = `${major}.${minor}.${count}`;
    return { version, version_name: `${version} (${sha}${dirty})` };
  } catch {
    return { version: pkg.version, version_name: pkg.version };
  }
}

// https://wxt.dev/api/config.html
export default defineConfig({
  manifest: {
    name: 'Tidings for Gmail™',
    short_name: 'Tidings',
    description: "Bundle your Gmail inbox by label, start each day at Home, and clear mail fast with arrow keys. Runs fully in your browser.",
    permissions: ['storage'],
    host_permissions: ['https://mail.google.com/*'],
    icons: { 16: 'icon-16.png', 32: 'icon-32.png', 48: 'icon-48.png', 128: 'icon-128.png' },
    ...buildVersion(),
  },
  vite: () => ({
    plugins: [preact()],
  }),
});
