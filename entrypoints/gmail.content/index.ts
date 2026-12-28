/** Starts Tidings in a tab of Gmail (lib/app). What needs the extension's own doors, its storage and its messages, is handed over here. */
import { notesIn } from '../../lib/app/atHand';
import { noteErrand } from '../../lib/app/errand';
import { plainTab } from '../../lib/app/flag';
import { isGmailApp } from '../../lib/app/gmailApp';
import { forgetEarlier } from '../../lib/app/leftovers';
import { startSwitched } from '../../lib/app/onOff';
import { browserOutside } from '../../lib/app/outside';
import { startSorting } from '../../lib/app/sorting';
import type { Kept } from '../../lib/app/stored';
import { browserEnv } from '../../lib/engine/browser';
import { installSortRunner } from '../../lib/sort/runner';
import { storage, type StorageItemKey } from 'wxt/utils/storage';

/** The browser's storage: what the user set is read from it and kept there (lib/app/stored: the synced one; lib/app/onOff: this browser's own). */
const browserKept = (): Kept => ({
  // (It cannot be read any more once the extension was reloaded under this tab.)
  read: (key, fn) => void storage.getItem(key as StorageItemKey).then(fn, () => fn(undefined)),
  watch(key, fn) {
    try {
      const stop = storage.watch(key as StorageItemKey, (value) => fn(value));
      // (Cut off from the extension there is nothing to stop any more, and saying so must not keep the rest of ours from going.)
      return () => {
        try {
          stop();
        } catch {
          /* the extension was updated under this tab */
        }
      };
    } catch {
      return () => {};
    }
  },
  // (Refused, for too many in a minute or for the same reason: the tab goes on with what the user set.)
  write: (key, value, done) => void storage.setItem(key as StorageItemKey, value).then(done, done),
});

/** Our options page opens on this account (entrypoints/background.ts): a tab cannot open it by itself, nor ask for it once the extension was updated under it. */
const options = (account: string | null): void => {
  try {
    void browser.runtime.sendMessage({ type: 'gb:options', account }).catch(() => {});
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
    const tab = startSwitched(env, browserOutside(window, options), mine, notesIn(() => localStorage, () => sessionStorage));
    ctx.onInvalidated(() => tab.stop());
    ctx.addEventListener(window, 'pagehide', () => noteErrand(() => sessionStorage, tab.app?.engine.errand ?? null));
    // Sort existing mail runs here when the options page asks, bundles on or off.
    ctx.onInvalidated(startSorting(env, () => tab.app, installSortRunner));
  },
});
