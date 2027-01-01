/**
 * The menu at the foot of the panel and the sheet of keys: which of them
 * is open, the entry of the menu the keys are on, and what an entry does.
 * One is open at a time. Folded to its rail the panel has no room for
 * either: they close. (How they look: lib/widgets/more.ts. Which key does
 * what in them: keyTable.ts.)
 */
import { viewAt, type GmailView } from '../core/gmailViews';
import { menuOf, type MenuId, type MoreState } from '../widgets/more';
import { OURS } from './ours';

/** What an entry of the menu does that is not the menu's own, and what it goes by. */
export interface MoreSource {
  /** Gmail goes to a view of its own. */
  visit(view: string): void;
  /** Where Gmail is: its address after the '#'. */
  at(): string;
  /** Our options page opens, on the user's labels where that is said. */
  options(page?: 'labels'): void;
  /** The views at the panel's foot: they are no entries of the menu. */
  views(): readonly GmailView[];
  /** The options that turn keys off. */
  off(): readonly string[];
  /** What this says is another thing than before. */
  changed(): void;
}

export class MorePlace {
  open: MoreState['open'] = null;
  /** The entry of the menu the keys are on. */
  private at = 0;
  /** They were used in it: until then they are on none. */
  private keyed = false;

  constructor(private does: MoreSource) {}

  /** The dots were clicked, or pressed with a key (`keyed`): then the keys show at once where they are, on the first entry. */
  menu(keyed = false): void {
    this.set(this.open === 'menu' ? null : 'menu', keyed);
  }

  sheet(): void {
    this.set(this.open === 'sheet' ? null : 'sheet');
  }

  close(): void {
    this.set(null);
  }

  views(): readonly GmailView[] {
    return this.does.views();
  }

  private entries(): MenuId[] {
    return menuOf(this.views());
  }

  /** The entry the keys are on, as it is drawn. Null: none yet. */
  private lit(): MenuId | null {
    return this.open === 'menu' && this.keyed ? this.entries()[this.at]! : null;
  }

  /** The keys go `by` entries on in the menu, round from the last to the first. On none yet they come in at its top, or going up at its end. */
  step(by: number): void {
    this.to(this.keyed || by < 0 ? this.at + by : by - 1);
  }

  /** The keys go to the entry `i` of the menu, counted from the first, or from the end (-1: the last). */
  to(i: number): void {
    const many = this.entries().length;
    this.at = (i + many) % many;
    this.keyed = true;
    this.does.changed();
  }

  /** What an entry says is done: the one the keys are on, if they are on one, or the one that was clicked, in the menu or at the foot. */
  choose(id = this.lit()): void {
    if (!id) return;
    this.set(id === 'keys' ? 'sheet' : null);
    if (id === 'settings') this.does.options();
    else if (id === 'labels') this.does.options('labels');
    else if (id !== 'keys') this.does.visit(id);
  }

  /** What is to be drawn. `rail`: the panel stands folded. `theirs`: a view of Gmail's own is what the user looks at. (Gmail's address by itself does not tell: it passes through such views behind our list.) */
  state(rail: boolean, theirs: boolean): MoreState {
    if (rail) this.open = null;
    const off = this.does.off();
    return {
      open: this.open,
      lit: this.lit(),
      on: theirs ? viewAt(this.does.at()) : null,
      views: this.views(),
      rows: OURS.filter((r) => !r.off || !off.includes(r.off)).map(({ what, keys }) => ({ what, keys })),
    };
  }

  private set(open: MoreState['open'], keyed = false): void {
    if (open === this.open) return;
    this.open = open;
    this.at = 0;
    this.keyed = keyed;
    this.does.changed();
  }
}
