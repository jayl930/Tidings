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
/** It is looked at this often meanwhile. */
const LOOK_MS = 100;
/** And this often while there is no list to look at. */
const IDLE_MS = 500;

export class Shortcuts {
  /** 'off': they are. 'turning': they are being turned on. Null: they are on, or nobody knows yet. */
  says: 'off' | 'turning' | null = null;
  private wait: (() => void) | null = null;

  /** `list`: the inbox's list, while Gmail has it on show and nothing to do for us. `changed` runs when `says` is another. */
  constructor(
    private env: Door,
    private list: () => HTMLElement | null,
    private changed: () => void,
  ) {}

  /** They are looked for, as soon as there is a list to look at. */
  start(): void {
    this.seek(null, 0, false);
  }

  stop(): void {
    this.wait?.();
    this.wait = null;
  }

  /** `at`: the list that was there at the last look. `since`: when it was first seen, or j was pressed in it (`tried`). */
  private seek(at: HTMLElement | null, since: number, tried: boolean): void {
    const { env } = this;
    const list = this.list();
    const now = env.now();
    if (!list || !rowEls(list).length) {
      this.wait = env.after(IDLE_MS, () => this.seek(null, 0, false));
      return;
    }
    if (cursorShows(list)) return this.set(null);
    if (list !== at) {
      since = now;
      tried = false;
    } else if (now - since >= (tried ? TRY_MS : CURSOR_MS)) {
      if (tried) return this.set('off');
      pressKey(env.doc, 'j');
      since = now;
      tried = true;
    }
    this.wait = env.after(LOOK_MS, () => this.seek(list, since, tried));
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

  /** `then` gets what `find` finds, `late` runs when that is nothing for `ms`. */
  private until<T>(find: () => T | null, ms: number, late: () => void, then: (found: T) => void): void {
    const found = find();
    if (found) return then(found);
    if (ms <= 0) return late();
    this.wait = this.env.after(LOOK_MS, () => this.until(find, ms - LOOK_MS, late, then));
  }

  private set(says: Shortcuts['says']): void {
    this.stop();
    if (says === this.says) return;
    this.says = says;
    this.changed();
  }
}
