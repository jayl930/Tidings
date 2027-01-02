/**
 * Gmail's own keyboard shortcuts, which are turned off for a new account
 * until someone turns them on in its settings.
 *
 * Our own keys do without them: Gmail is told by its buttons. The keys that
 * are left to Gmail do not: r, a and f in an email, /, c, g t, and whatever
 * is pressed in a view of Gmail's own (lib/screen/keyTable.ts, theirs.ts).
 * So the panel says when they are off, and has a button that turns them on
 * (lib/widgets/keysCard.ts).
 *
 * How it is found out (live 2026-12-12): Gmail marks a row of a list with its
 * cursor only with the setting on. Where it has not done so by itself, a j
 * makes it. The list this is tried on is the inbox's, which Gmail has on
 * show behind ours: its cursor is of no use to anyone there, and j moves
 * nothing else. It is tried once, and only while Gmail has that list on show
 * and nothing to do for us. With an email up, j would open the next one.
 *
 * How they are turned on (live 2026-12-12): Settings, General, "Keyboard
 * shortcuts on" (a radio button, bx_hs with the value 1), and "Save Changes",
 * which can be pressed a moment after that. The user is taken there and sees
 * it happen.
 */
import { cursorShows, rowEls } from './dom';
import type { Door } from './env';
import { pressKey, tap } from './press';

/** Gmail's cursor gets this long to show by itself, and this long after a j. */
export const CURSOR_MS = 1_500;
export const TRY_MS = 600;
/** The settings get this long to come, and their "Save Changes" to be ready. */
export const SETTINGS_MS = 8_000;
export const SAVE_MS = 3_000;

export class Shortcuts {
  /** 'off': they are. 'turning': they are being turned on. Null: they are on, or nobody knows yet. */
  says: 'off' | 'turning' | null = null;
  private wait: (() => void) | null = null;
  /** They are looked for. */
  private seeks = false;
  /** The list that gets its time to show a cursor. Null: there is none with a row to put it on. */
  private at: HTMLElement | null = null;

  /** `list`: the inbox's list, while Gmail has it on show and nothing to do for us. `changed` runs when `says` is another. */
  constructor(
    private env: Door,
    private list: () => HTMLElement | null,
    private changed: () => void,
  ) {}

  /** They are looked for, as soon as there is a list to look at. */
  start(): void {
    this.seeks = true;
    this.look();
  }

  stop(): void {
    this.wait?.();
    this.wait = this.at = null;
    this.seeks = false;
  }

  /** Asked after each look the engine has had at Gmail. */
  look(): void {
    if (!this.seeks) return;
    const list = this.list();
    const at = list && rowEls(list).length ? list : null;
    if (at && cursorShows(at)) return this.set(null);
    if (at === this.at) return;
    this.wait?.();
    this.wait = null;
    this.at = at;
    if (!at) return;
    this.still(CURSOR_MS, () => {
      pressKey(this.env.doc, 'j');
      this.still(TRY_MS, () => this.set('off'));
    });
  }

  /** `then` runs where that list has shown no cursor for `ms`, and is there all that time. */
  private still(ms: number, then: () => void): void {
    const { at } = this;
    this.wait = this.env.after(ms, () => {
      this.look();
      if (this.seeks && at === this.at) then();
    });
  }

  /** The user pressed the button. */
  turnOn(): void {
    if (this.says !== 'off') return;
    this.set('turning');
    const { env } = this;
    const no = (): void => this.set('off');
    env.go('user', 'settings/general', true, true);
    const radio = (): HTMLInputElement | null => env.doc.querySelector<HTMLInputElement>('input[type="radio"][name="bx_hs"][value="1"]');
    const save = (): HTMLButtonElement | null => env.doc.querySelector<HTMLButtonElement>('button[guidedhelpid="save_changes_button"]:not([disabled])');
    this.until(radio, SETTINGS_MS, no, (on) => {
      on.scrollIntoView({ block: 'center' });
      if (!on.checked) tap(on);
      this.until(save, SAVE_MS, no, (button) => {
        tap(button);
        this.set(null);
      });
    });
  }

  /** `then` gets what `find` finds as soon as it is on the page, `late` runs when that is not within `ms`. */
  private until<T>(find: () => T | null, ms: number, late: () => void, then: (found: T) => void): void {
    const look = (): void => {
      const found = find();
      if (!found) return;
      this.stop();
      then(found);
    };
    const stops = [this.env.watch(this.env.doc.body, look), this.env.after(ms, late)];
    this.wait = () => stops.forEach((stop) => stop());
    look();
  }

  private set(says: Shortcuts['says']): void {
    this.stop();
    if (says === this.says) return;
    this.says = says;
    this.changed();
  }
}
