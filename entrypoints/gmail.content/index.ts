/** Starts Tidings in a tab of Gmail (lib/app). What needs the extension's own doors, its storage and its messages, is handed over here. */
import { notesIn } from '../../lib/app/atHand';
import { noteErrand } from '../../lib/app/errand';
import { plainTab } from '../../lib/app/flag';
import { isGmailApp } from '../../lib/app/gmailApp';
import { forgetEarlier } from '../../lib/app/leftovers';
import { startSwitched } from '../../lib/app/onOff';
import { browserOutside } from '../../lib/app/outside';
import { goAlong } from '../../lib/app/relabel';
import { startSorting } from '../../lib/app/sorting';
import { browserEnv } from '../../lib/engine/browser';
import { installLabelRunner } from '../../lib/labels/runner';
import { browserKept } from '../../lib/options/browserKept';
import { installSortRunner, type SortRunner } from '../../lib/sort/runner';

/** Our options page opens on this account (entrypoints/background.ts): a tab cannot open it by itself, nor ask for it once the extension was updated under it. */
const options = (account: string | null, page?: 'labels'): void => {
  try {
    void browser.runtime.sendMessage({ type: 'gb:options', account, page }).catch(() => {});
  } catch {
    /* until this tab is loaded again */
  }
};

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',
  main(ctx) {
    // Gmail's app page only (lib/app/gmailApp), and not in a tab that is to be Gmail as it is without us.
    if (!isGmailApp(location) || plainTab(() => sessionStorage)) return;
    const env = browserEnv(window);
    const mine = browserKept();
    forgetEarlier(mine, () => localStorage);
    let sorter: SortRunner | null = null;
    const tab = startSwitched(env, { ...browserOutside(window, options), rules: async () => !!(await sorter?.applyLabelRules()) }, mine, notesIn(() => localStorage, () => sessionStorage));
    ctx.onInvalidated(() => tab.stop());
    ctx.addEventListener(window, 'pagehide', () => noteErrand(() => sessionStorage, tab.app?.engine.reloads ?? null));
    // Sort existing mail, and what is done to the labels, runs here when the options page asks, bundles on or off.
    ctx.onInvalidated(
      startSorting(env, () => tab.app, (account, way) => {
        sorter = installSortRunner(account, way);
        const ends = [sorter.stop, installLabelRunner(account, way, goAlong(mine, account))];
        return () => ends.forEach((end) => end());
      }),
    );
  },
});
