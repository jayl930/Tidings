import { storage, type StorageItemKey } from 'wxt/utils/storage';
import type { Kept } from '../app/item';

/** The browser's storage, for a tab of Gmail and for the options page: what the user set is read from it and kept there (lib/app/stored: the synced one; lib/app/onOff: this browser's own). */
export const browserKept = (): Kept => ({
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
  write: (key, value, done) => void storage.setItem(key as StorageItemKey, value).then(() => done(true), () => done(false)),
});
