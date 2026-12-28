/**
 * Which structure a tab runs. A browser where nobody said anything runs the
 * one named by EVERYBODY: the new one, which everybody gets. (The one before
 * it is what most of the code calls "the structure in use".) Whoever asks for
 * one by name gets that:
 * - for one tab, in that tab's own storage (it lasts while the tab does,
 *   through reloads): '1' the new one, '0' the earlier one whatever the
 *   browser's setting says, 'none' neither of them: Gmail as it is without
 *   us in that tab, to measure against;
 * - for the browser, in the site's storage: '1' the new one, '0' the earlier
 *   one. The user's own way to that '0' is a line in the settings
 *   (earlier.ts).
 *
 * A tab stays with what it began with until it is loaded anew: the script
 * that runs before Gmail draws anything settles it, and the one that starts
 * everything goes by that, whatever was changed between the two (`settled`).
 */
export const V2_KEY = 'tidings-v2';
/**
 * The same for one part of the new structure, that Gmail stands on the list the
 * user looks at (lib/engine/ahead.ts): with '0' in the tab's own storage it
 * stays at its inbox there. So the two can be held against each other on real
 * Gmail with one version, in two tabs. Read as the app starts.
 */
export const AHEAD_KEY = 'tidings-ahead';

/** What a tab runs: the earlier structure, the new one, or nothing of ours. */
export type TabMode = 'old' | 'new' | 'none';

/** What a browser runs that was not told otherwise. */
const EVERYBODY: 'old' | 'new' = 'new';
/** (A build can be made to try the other word before it is changed: `npx wxt build --mode runs-new`, or runs-old. It goes to a folder of its own.) */
const trial = import.meta.env.MODE;
export const WITHOUT_WORD: 'old' | 'new' = trial === 'runs-new' ? 'new' : trial === 'runs-old' ? 'old' : EVERYBODY;

type Store = Pick<Storage, 'getItem'>;

const read = (store: () => Store | null | undefined, key = V2_KEY): string | null => {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    // Storage is blocked in this tab.
    return null;
  }
};

/** `session`: the tab's own storage. `local`: the site's, shared by every tab. Each handed over as a call, because reaching for a blocked one throws. */
export function tabMode(session: () => Store | null | undefined, local: () => Store | null | undefined, without: 'old' | 'new' = WITHOUT_WORD): TabMode {
  const here = read(session);
  if (here === '1') return 'new';
  if (here === '0') return 'old';
  if (here === 'none') return 'none';
  const all = read(local);
  return all === '1' ? 'new' : all === '0' ? 'old' : without;
}

/** Gmail may stand on the list the user looks at, in the tab this storage is of. */
export const standsAhead = (session: () => Store | null | undefined): boolean => read(session, AHEAD_KEY) !== '0';

/** The two scripts of a tab share its window, in a world of the extension's own (handOver.ts says more). */
type Tab = { tidingsRuns?: TabMode };

/** What this tab runs: worked out by the first script of it that asks, and the same for the next one. */
export function settled(tab: object, work: () => TabMode): TabMode {
  return ((tab as Tab).tidingsRuns ??= work());
}
