/**
 * Whether the panel of bundles stands folded to its rail. Two things fold
 * it, as in the structure in use (lib/state.ts):
 * - The user, by hand: that is kept, and holds everywhere until it is
 *   unfolded by hand again, here or on the options page.
 * - An email read beside our list, where the room is needed, unless the
 *   user turned that off. It ends with the email.
 *
 * By hand it unfolds in both cases. Unfolded while an email stands beside
 * the list, the panel stays wide until no email stands there any more, and
 * that much is not kept: the next email folds it again.
 */

/** What is kept about it. */
export interface FoldLook {
  /** Folded by hand. */
  collapsed: boolean;
  /** It folds by itself while an email is read beside the list. */
  autoCollapse: boolean;
}

export interface Folded {
  /** The panel stands folded to its rail. */
  rail: boolean;
  /** An email beside the list folds it at the moment, whatever the user made of that by hand. */
  auto: boolean;
}

export class Fold {
  /** An email folds the panel by itself, as things stood when that was last asked. */
  private auto = false;
  /** Unfolded by hand all the same. */
  private wide = false;

  /** `keep`: folded by hand (true) or unfolded, from now on. */
  constructor(
    private look: () => FoldLook,
    private keep: (collapsed: boolean) => void,
  ) {}

  /** How the panel stands. `beside`: an email stands beside our list, or its place there is kept between two. */
  stand(beside: boolean): Folded {
    const look = this.look();
    this.auto = look.autoCollapse && beside;
    if (!this.auto) this.wide = false;
    return { rail: look.collapsed || (this.auto && !this.wide), auto: this.auto };
  }

  /** The user folds it, or unfolds it. */
  toggle(): void {
    if (this.look().collapsed || (this.auto && !this.wide)) this.unfold();
    else if (this.auto) this.wide = false;
    else this.keep(true);
  }

  /** The user unfolds it, whatever folded it. */
  unfold(): void {
    this.wide = this.auto;
    if (this.look().collapsed) this.keep(false);
  }
}
