/**
 * Where the keys have to be once time has passed, in random use: where they were.
 * With the keys in the panel of bundles, l opens the label picker for the row the
 * list's cursor is on, and for as long as it is up the keys count as the list's, so
 * that the row is marked (lib/screen/picker.ts). They are only lent: however the
 * picker goes, they are the panel's again. It goes by itself, too, once its mail has
 * left the list, and that comes with some word of Gmail's and not with a key. So it
 * looked as if the keys had gone to the panel by themselves (seeds 2828,paged,calm
 * and 2830,tabs).
 */
import type { Zone } from '../core/view';

/** `was`: where they were. `lent`: they had been lent to the list by then, and `still`: they are now. */
export const keysDue = (was: Zone, lent: boolean, still: boolean): Zone => (lent && !still ? 'panel' : was);
