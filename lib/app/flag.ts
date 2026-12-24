/**
 * Which structure a tab runs. The new one is off unless switched on:
 * - for one tab, in that tab's own storage (it lasts while the tab does,
 *   through reloads): '1' on, '0' off whatever the browser's setting says;
 * - for the browser, in the site's storage: '1' on.
 * Read the same way by the script that runs before Gmail draws anything
 * and by the one that starts everything, so the two always agree.
 */
export const V2_KEY = 'tidings-v2';

type Store = Pick<Storage, 'getItem'>;

const read = (store: () => Store | null | undefined): string | null => {
  try {
    return store()?.getItem(V2_KEY) ?? null;
  } catch {
    // Storage is blocked in this tab.
    return null;
  }
};

/** `session`: the tab's own storage. `local`: the site's, shared by every tab. Each handed over as a call, because reaching for a blocked one throws. */
export function v2On(session: () => Store | null | undefined, local: () => Store | null | undefined): boolean {
  const here = read(session);
  if (here === '1') return true;
  if (here === '0') return false;
  return read(local) === '1';
}
