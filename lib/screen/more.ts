/**
 * The menu at the foot of the panel and the sheet of keys: which of them
 * is open, the entry of the menu the keys are on, and what an entry does.
 * One is open at a time. Folded to its rail the panel has no room for
 * either: they close. (How they look: lib/widgets/more.ts. Which key does
 * what in them: keyTable.ts.)
 */
import { MENU, type MenuId, type MoreState, type SheetRow } from '../widgets/more';
import type { KeyOption } from './keyTable';

/** What an entry of the menu does that is not the menu's own, and what it goes by. */
export interface MoreSource {
  /** Gmail goes to a view of its own. */
  visit(view: string): void;
  /** Where Gmail is: its address after the '#'. */
  at(): string;
  /** Our options page opens. */
  options(): void;
  /** The options that turn keys off. */
  off(): readonly string[];
  /** What this says is another thing than before. */
  changed(): void;
}

/**
 * What the sheet says: the keys that are ours, in the words of the sheet of
 * the structure in use (lib/keys/catalog.ts). A key goes in when it works
 * here (more.test.ts holds this list against the table of keys; Shift+\ is
 * the switch's own: lib/app/onOff.ts).
 */
export const SHEET: readonly (SheetRow & { off?: KeyOption })[] = [
  { keys: ['←'], what: 'Bundles panel' },
  { keys: ['↑', '↓'], what: 'Next, previous' },
  { keys: ['Space', '⇧Space'], what: 'Scroll the open email' },
  { keys: ['→'], what: 'Open' },
  { off: 'collapse', keys: ['\\'], what: 'Collapse panel' },
  { keys: ['⇧\\'], what: 'Bundles on/off' },
  { off: 'archiveBundle', keys: ['e'], what: 'Archive bundle' },
  { off: 'trashBundle', keys: ['d'], what: 'Trash bundle' },
  { off: 'viewAll', keys: ['v'], what: 'View all' },
  { off: 'archiveRow', keys: ['e'], what: 'Archive the row under the cursor' },
  { off: 'deleteRow', keys: ['d', '#'], what: 'Delete the row under the cursor' },
  { off: 'label', keys: ['l'], what: 'Labels' },
  { off: 'pin', keys: ['p'], what: 'Pin' },
  { off: 'refresh', keys: ['r'], what: 'Refresh' },
];

export class MorePlace {
  open: MoreState['open'] = null;
  /** The entry of the menu the keys are on. */
  private at = 0;
  /** They were used in it: until then nothing shows where they are. */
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

  /** The keys go `by` entries on in the menu, round from the last to the first. */
  step(by: number): void {
    this.to(this.at + by);
  }

  /** The keys go to the entry `i` of the menu, counted from the first, or from the end (-1: the last). */
  to(i: number): void {
    this.at = (i + MENU.length) % MENU.length;
    this.keyed = true;
    this.does.changed();
  }

  /** What an entry says is done: the one the keys are on, or the one that was clicked. */
  choose(id: MenuId = MENU[this.at]!.id): void {
    this.set(id === 'keys' ? 'sheet' : null);
    if (id === 'settings') this.does.options();
    else if (id !== 'keys') this.does.visit(id);
  }

  /** What is to be drawn. `rail`: the panel stands folded. */
  state(rail: boolean): MoreState {
    if (rail) this.open = null;
    const view = this.does.at().split('?')[0];
    const off = this.does.off();
    return {
      open: this.open,
      lit: this.open === 'menu' && this.keyed ? MENU[this.at]!.id : null,
      on: MENU.find((m) => m.id === view)?.id ?? null,
      rows: SHEET.filter((r) => !r.off || !off.includes(r.off)).map(({ what, keys }) => ({ what, keys })),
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
