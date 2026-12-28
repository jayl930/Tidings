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

/**
 * Whether a view of Gmail's own came on show while time passed, for then the panel's keys are not its any more
 * (lib/screen/beside.ts). It is looked at whenever the core changes, and not only at the end: such a view can be gone
 * again by then, with an email coming up late over it (seed 2983,paged: g a in the panel, All Mail for 52ms, and an email
 * Gmail had been sent on from). `theirs`: the view that is on show, null: none.
 */
export function ownView(theirs: () => string | null): { look(): void; ends(): boolean } {
  let [was, came]: [string | null, boolean] = [null, false];
  const look = (): void => {
    const now = theirs();
    if (now !== null && now !== was) came = true;
  };
  return {
    look,
    /** That time is over: did one? */
    ends() {
      look();
      const did = came;
      [was, came] = [theirs(), false];
      return did;
    },
  };
}
